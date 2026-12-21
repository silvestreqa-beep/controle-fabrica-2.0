-- Perfil COMERCIAL: usa só o módulo Comercial (propostas, serviços por obra, kick-off, medições e pleitos).
-- Também tranca a marca "obra com montagem" (obras.tem_montagem): só ADMIN e COMERCIAL mudam.
-- Rodar no Supabase (SQL Editor) por ÚLTIMO, depois de perfis_pcp_montagem.sql; se um .sql antigo for rodado de novo, rodar este outra vez.
-- Pode rodar de novo sem problema. Não altera nem apaga dados.
-- JUNTO COM ESTE ARQUIVO: na Edge Function admin-auth, conferir se "COMERCIAL" está em PERFIS_VALIDOS.
-- ORDEM: publicar o programa novo e rodar este arquivo juntos; com o programa antigo, a Montagem e a Engenharia recebem erro ao marcar montagem.
begin;

-- 1) aceita o perfil novo onde a lista de perfis é conferida (usuários, convites)
do $$
declare r record; v_def text;
begin
  if exists (select 1 from pg_attribute a join pg_type t on t.oid = a.atttypid where a.attrelid = 'public.perfis'::regclass and a.attname = 'perfil' and t.typtype = 'e') then
    raise exception 'A coluna perfil é um enum: inclua COMERCIAL no tipo antes de rodar este arquivo.';
  end if;
  for r in select c.conname, c.conrelid::regclass as tabela, pg_get_constraintdef(c.oid) as def from pg_constraint c
    where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''ENGENHARIA''%' and pg_get_constraintdef(c.oid) not like '%''COMERCIAL''%'
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'perfil' and a.attnum = any(c.conkey))
  loop
    v_def := regexp_replace(r.def, '''ENGENHARIA''((::[a-z]+( varying)?)?)', '''ENGENHARIA''\1, ''COMERCIAL''\1');
    execute format('alter table %s drop constraint %I, add constraint %I %s', r.tabela, r.conname, r.conname, v_def);
  end loop;
end $$;

-- 2) o que o perfil lê e grava
create or replace function public.com_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil = 'COMERCIAL');
$$;
revoke all on function public.com_pode() from public, anon;
grant execute on function public.com_pode() to authenticated;

do $$
declare t text; c text;
begin
  foreach t in array array['com_propostas', 'com_revisoes', 'com_contatos', 'com_eventos', 'com_documentos', 'com_kickoff'] loop
    execute format('drop policy if exists comercial_tudo on public.%I', t);
    execute format('create policy comercial_tudo on public.%I for all to authenticated using ((select public.com_pode())) with check ((select public.com_pode()))', t);
  end loop;
  -- obras (nascem da proposta) e clientes: lê, cria e altera, mas não exclui
  foreach t in array array['obras', 'empresas'] loop
    foreach c in array array['select', 'insert', 'update'] loop
      execute format('drop policy if exists comercial_%s on public.%I', c, t);
      execute format('create policy comercial_%s on public.%I for %s to authenticated %s', c, t, c,
        case c when 'select' then 'using ((select public.com_pode()))' when 'insert' then 'with check ((select public.com_pode()))'
          else 'using ((select public.com_pode())) with check ((select public.com_pode()))' end);
    end loop;
  end loop;
end $$;

-- 3) medições, pleitos e contratos: entra em med_pode e med_ver, na lista "perfil in (...)" que cita a ENGENHARIA
do $$
declare r record;
begin
  for r in select p.oid, pg_get_functiondef(p.oid) as def from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('med_pode', 'med_ver') and p.prosrc not like '%''COMERCIAL''%'
  loop
    execute regexp_replace(r.def, '(perfil\s+in\s*\([^)]*)''ENGENHARIA''', '\1''ENGENHARIA'', ''COMERCIAL''', 'gi');
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('med_pode', 'med_ver') and prosrc like '%''COMERCIAL''%') <> 2 then
    raise exception 'med_pode e med_ver não receberam o COMERCIAL. Rode antes o medicoes.sql. Nada foi gravado.';
  end if;
end $$;

-- 4) setor de cada perfil no kick-off (ADMIN vê e marca tudo)
create or replace function public.kickoff_setor_de(p_perfil text) returns text
language sql immutable as $$
  select case p_perfil when 'ENGENHARIA' then 'ENGENHARIA' when 'QUALIDADE' then 'QUALIDADE' when 'PLANEJAMENTO' then 'PLANEJAMENTO'
    when 'PCP' then 'PLANEJAMENTO' when 'COORD_PCP' then 'PLANEJAMENTO' when 'COMERCIAL' then 'COMERCIAL'
    when 'FROTAS' then 'LOGISTICA' when 'MONTAGEM' then 'MONTAGEM' when 'ENC_MONTAGEM' then 'MONTAGEM' when 'COORDENADOR' then 'FABRICA' when 'ENCARREGADO' then 'FABRICA'
    when 'FINANCEIRO' then 'FINANCEIRO' when 'ADMINISTRATIVO' then 'FINANCEIRO' when 'COORD_ADM' then 'FINANCEIRO' when 'SEGURANCA' then 'SEGURANCA' end;
$$;

-- 5) só ADMIN e COMERCIAL mudam a marca de montagem da obra (auth.uid() nulo = manutenção pelo painel)
create or replace function public.obras_montagem_contrato() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or exists (select 1 from perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'COMERCIAL')) then return new; end if;
  if (tg_op = 'INSERT' and coalesce(new.tem_montagem, false)
      and not exists (select 1 from obras where abreviacao = new.abreviacao and tem_montagem)) -- gravação em lote de obra que já existe: quem decide é o UPDATE
     or (tg_op = 'UPDATE' and new.tem_montagem is distinct from old.tem_montagem) then
    raise exception 'O serviço de montagem da obra é definido pelo Comercial.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.obras_montagem_contrato() from public, anon, authenticated;
drop trigger if exists obras_montagem_contrato on public.obras;
create trigger obras_montagem_contrato before insert or update on public.obras for each row execute function public.obras_montagem_contrato();

commit;
