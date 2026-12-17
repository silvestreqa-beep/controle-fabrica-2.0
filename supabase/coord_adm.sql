-- Perfil COORD_ADM (Coordenação Administrativa): tudo o que o ADMINISTRATIVO tem (vê todos os módulos, edita a Administração)
-- e também edita o Financeiro (fin_pode em financeiro.sql: o ADMINISTRATIVO só lê, por fin_ver). Aqui o perfil novo
-- entra em toda regra que hoje cita o ADMINISTRATIVO. Rodar DEPOIS do financeiro.sql novo. Quem trava a gravação nos outros módulos é a tela (so-leitura.js)
-- e as regras "administrativo_nao_*" (so_administrativo), que passam a valer também para ele.
-- Rodar no Supabase (SQL Editor) por ÚLTIMO, depois de todos os outros .sql; se um .sql antigo for rodado de novo, rodar este outra vez.
-- Pode rodar de novo sem problema. Não altera nem apaga dados.
-- JUNTO COM ESTE ARQUIVO: na Edge Function admin-auth, incluir "COORD_ADM" em PERFIS_VALIDOS; sem isso o convite responde "Perfil inválido."
begin;

-- 1) aceita o perfil novo onde a lista de perfis é conferida (usuários, convites)
do $$
declare r record; v_def text;
begin
  if exists (select 1 from pg_attribute a join pg_type t on t.oid = a.atttypid where a.attrelid = 'public.perfis'::regclass and a.attname = 'perfil' and t.typtype = 'e') then
    raise exception 'A coluna perfil é um enum: inclua COORD_ADM no tipo antes de rodar este arquivo.';
  end if;
  for r in select c.conname, c.conrelid::regclass as tabela, pg_get_constraintdef(c.oid) as def from pg_constraint c
    where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''ADMINISTRATIVO''%' and pg_get_constraintdef(c.oid) not like '%''COORD_ADM''%'
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'perfil' and a.attnum = any(c.conkey))
  loop
    v_def := regexp_replace(r.def, '''ADMINISTRATIVO''((::[a-z]+( varying)?)?)', '''ADMINISTRATIVO''\1, ''COORD_ADM''\1');
    execute format('alter table %s drop constraint %I, add constraint %I %s', r.tabela, r.conname, r.conname, v_def);
  end loop;
end $$;

-- 2) toda função que lista o ADMINISTRATIVO entre os perfis (perfil in (..., 'ADMINISTRATIVO', ...)) passa a listar também o COORD_ADM.
--    Só troca item de lista entre parênteses: "perfil = 'ADMINISTRATIVO'" e "when 'ADMINISTRATIVO'" não são tocados (tratados no passo 3).
do $$
declare r record; v_def text;
begin
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and p.prosrc ~ '[(,]\s*''ADMINISTRATIVO''' and p.prosrc not like '%''COORD_ADM''%'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    v_def := regexp_replace(r.def, '([(,]\s*)''ADMINISTRATIVO''', '\1''ADMINISTRATIVO'', ''COORD_ADM''', 'g');
    execute v_def;
    raise notice 'COORD_ADM incluído em %', r.proname;
  end loop;
end $$;

-- 3) só leitura fora da Administração e do Financeiro: as regras "administrativo_nao_*" valem para os dois perfis
create or replace function public.so_administrativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil in ('ADMINISTRATIVO', 'COORD_ADM'));
$$;
revoke all on function public.so_administrativo() from public, anon;
grant execute on function public.so_administrativo() to authenticated;

-- 4) conferência: nenhuma função pode continuar citando o ADMINISTRATIVO sem o COORD_ADM; regra de tabela (policy) com a lista escrita nela é só avisada
do $$
declare v text;
begin
  select string_agg(p.proname, ', ') into v from pg_proc p -- cada 'ADMINISTRATIVO' precisa de um 'COORD_ADM' ao lado
   where p.pronamespace = 'public'::regnamespace
     and length(p.prosrc) - length(replace(p.prosrc, '''ADMINISTRATIVO''', '')) > (length(p.prosrc) - length(replace(p.prosrc, '''COORD_ADM''', ''))) * 16 / 11;
  if v is null and not exists (select 1 from pg_proc where proname = 'fin_ver' and pronamespace = 'public'::regnamespace) then
    raise exception 'Rode antes o supabase/financeiro.sql novo (fin_ver). Nada foi gravado.';
  end if;
  if v is not null then raise exception 'Ficaram sem o COORD_ADM: %. Nada foi gravado.', v; end if;
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
   where schemaname = 'public' and (coalesce(qual, '') like '%ADMINISTRATIVO%' or coalesce(with_check, '') like '%ADMINISTRATIVO%');
  if v is not null then raise notice 'Regras de tabela que citam o ADMINISTRATIVO direto (conferir à mão): %', v; end if;
end $$;

commit;
