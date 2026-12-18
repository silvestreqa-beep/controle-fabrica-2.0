-- Perfis novos de Planejamento e Montagem:
--   PCP           (PCP): edita e vê Planejamento e Montagem = PLANEJAMENTO + MONTAGEM
--   COORD_PCP     (Coordenador de PCP e Montagem): o mesmo que o PCP
--   ENC_MONTAGEM  (Encarregado de Montagem): vê a Montagem; na tela só grava o RDO (com o apontamento do dia) e as fotos.
--                 No banco tem as regras do MONTAGEM; quem trava o resto é a tela (so-leitura.js, svRecusa).
-- Aqui cada perfil novo entra em toda lista "perfil in (...)" que hoje cita o perfil de origem, e o kick-off ganha o setor deles.
-- Rodar no Supabase (SQL Editor) depois dos outros .sql; se um .sql antigo for rodado de novo, rodar este outra vez.
-- Pode rodar de novo sem problema. Não altera nem apaga dados.
-- JUNTO COM ESTE ARQUIVO: na Edge Function admin-auth, incluir "PCP", "COORD_PCP" e "ENC_MONTAGEM" em PERFIS_VALIDOS.
begin;

do $$
declare
  par text[];
  pares text[][] := array[['MONTAGEM', 'PCP'], ['MONTAGEM', 'COORD_PCP'], ['MONTAGEM', 'ENC_MONTAGEM'], ['PLANEJAMENTO', 'PCP'], ['PLANEJAMENTO', 'COORD_PCP']];
  r record; v_def text;
begin
  if exists (select 1 from pg_attribute a join pg_type t on t.oid = a.atttypid where a.attrelid = 'public.perfis'::regclass and a.attname = 'perfil' and t.typtype = 'e') then
    raise exception 'A coluna perfil é um enum: inclua os perfis novos no tipo antes de rodar este arquivo.';
  end if;
  foreach par slice 1 in array pares loop
    -- 1) aceita o perfil novo onde a lista de perfis é conferida (usuários, convites)
    for r in select c.conname, c.conrelid::regclass as tabela, pg_get_constraintdef(c.oid) as def from pg_constraint c
      where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''' || par[1] || '''%'
        and pg_get_constraintdef(c.oid) not like '%''' || par[2] || '''%'
        and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'perfil' and a.attnum = any(c.conkey))
    loop
      v_def := regexp_replace(r.def, '''' || par[1] || '''((::[a-z]+( varying)?)?)', '''' || par[1] || '''\1, ''' || par[2] || '''\1');
      execute format('alter table %s drop constraint %I, add constraint %I %s', r.tabela, r.conname, r.conname, v_def);
    end loop;
    -- 2) funções: só a lista que vem logo depois de "perfil in (" (listas de setor ou de tipo de medição não são tocadas)
    for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
        and p.prosrc ~* ('perfil\s+in\s*\([^)]*''' || par[1] || '''')
        and p.prosrc !~* ('perfil\s+in\s*\([^)]*''' || par[2] || '''')
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    loop
      v_def := regexp_replace(r.def, '(perfil\s+in\s*\([^)]*)''' || par[1] || '''', '\1''' || par[1] || ''', ''' || par[2] || '''', 'gi');
      execute v_def;
      raise notice '% incluído em %', par[2], r.proname;
    end loop;
    -- 2b) regras de tabela: a lista de tem_perfil(...) (ex.: montagem_rdo, montagem_rdo_fotos, plan_dias, obras_update).
    --     O ENC_MONTAGEM não ganha obras_update (habilitar obra de montagem é do MONTAGEM).
    for r in select tablename, policyname, qual, with_check from pg_policies
      where schemaname = 'public'
        and (coalesce(qual, '') like '%''' || par[1] || '''::text%' or coalesce(with_check, '') like '%''' || par[1] || '''::text%')
        and coalesce(qual, '') || coalesce(with_check, '') not like '%''' || par[2] || '''::text%'
        and not (par[2] = 'ENC_MONTAGEM' and tablename = 'obras')
    loop
      execute format('alter policy %I on public.%I', r.policyname, r.tablename)
        || case when r.qual is not null then ' using (' || replace(r.qual, '''' || par[1] || '''::text', '''' || par[1] || '''::text, ''' || par[2] || '''::text') || ')' else '' end
        || case when r.with_check is not null then ' with check (' || replace(r.with_check, '''' || par[1] || '''::text', '''' || par[1] || '''::text, ''' || par[2] || '''::text') || ')' else '' end;
      raise notice '% incluído na regra %.%', par[2], r.tablename, r.policyname;
    end loop;
  end loop;
end $$;

-- 3) setor de cada perfil no kick-off (ADMIN vê e marca tudo)
create or replace function public.kickoff_setor_de(p_perfil text) returns text
language sql immutable as $$
  select case p_perfil when 'ENGENHARIA' then 'ENGENHARIA' when 'QUALIDADE' then 'QUALIDADE' when 'PLANEJAMENTO' then 'PLANEJAMENTO'
    when 'PCP' then 'PLANEJAMENTO' when 'COORD_PCP' then 'PLANEJAMENTO'
    when 'FROTAS' then 'LOGISTICA' when 'MONTAGEM' then 'MONTAGEM' when 'ENC_MONTAGEM' then 'MONTAGEM' when 'COORDENADOR' then 'FABRICA' when 'ENCARREGADO' then 'FABRICA'
    when 'FINANCEIRO' then 'FINANCEIRO' when 'ADMINISTRATIVO' then 'FINANCEIRO' when 'COORD_ADM' then 'FINANCEIRO' when 'SEGURANCA' then 'SEGURANCA' end;
$$;

-- 4) conferência: o que cita MONTAGEM ou PLANEJAMENTO direto é avisado; o RDO da montagem tem de aceitar os perfis novos
do $$
declare v text;
begin
  select string_agg(p.proname, ', ') into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosrc ~* 'perfil\s*=\s*''(MONTAGEM|PLANEJAMENTO)''';
  if v is not null then raise notice 'Funções com perfil = MONTAGEM/PLANEJAMENTO direto (conferir à mão): %', v; end if;
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
   where schemaname = 'public' and (coalesce(qual, '') ~ '''(MONTAGEM|PLANEJAMENTO)''' or coalesce(with_check, '') ~ '''(MONTAGEM|PLANEJAMENTO)''');
  if v is not null then raise notice 'Regras de tabela que citam MONTAGEM/PLANEJAMENTO direto (conferir à mão): %', v; end if;
  -- o RDO da montagem precisa aceitar os três perfis novos; senão nada foi gravado
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'montagem_rdo' and policyname = 'montagem_rdo_insert'
                   and with_check like '%''ENC_MONTAGEM''%' and with_check like '%''PCP''%' and with_check like '%''COORD_PCP''%') then
    raise exception 'A regra montagem_rdo_insert não recebeu os perfis novos. Nada foi gravado.';
  end if;
end $$;

commit;
