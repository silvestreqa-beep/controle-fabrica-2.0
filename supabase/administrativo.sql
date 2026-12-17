-- Perfil ADMINISTRATIVO (edita o módulo Administração, só visualiza os outros) e nomes de empresa em Pessoas — Controle Fábrica 2.0.
-- Rodar no Supabase (SQL Editor > New query > colar > Run) DEPOIS de rh_empresas, caixa, avisos, ferias e empresas_grupo. Pode rodar de novo sem problema.
-- Não altera nem apaga dados. As regras dos outros perfis continuam iguais: só soma permissões para este.
-- JUNTO COM ESTE ARQUIVO: na Edge Function admin-auth, incluir "ADMINISTRATIVO" em PERFIS_VALIDOS; sem isso o convite responde "Perfil inválido."
-- Ficam só com o ADMIN: usuários e convites, quem acessa o caixa e a conexão com o Google Drive.
begin;

-- 1) aceita o nome novo onde a lista de perfis é conferida (usuários, convites)
do $$
declare r record; v_def text;
begin
  if exists (select 1 from pg_attribute a join pg_type t on t.oid = a.atttypid where a.attrelid = 'public.perfis'::regclass and a.attname = 'perfil' and t.typtype = 'e') then
    raise exception 'A coluna perfil é um enum: inclua ADMINISTRATIVO no tipo antes de rodar este arquivo.';
  end if;
  for r in select c.conname, c.conrelid::regclass as tabela, pg_get_constraintdef(c.oid) as def from pg_constraint c
    where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''PLANEJAMENTO''%' and pg_get_constraintdef(c.oid) not like '%''ADMINISTRATIVO''%'
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'perfil' and a.attnum = any(c.conkey))
  loop
    v_def := regexp_replace(r.def, '''PLANEJAMENTO''((::[a-z]+( varying)?)?)', '''PLANEJAMENTO''\1, ''ADMINISTRATIVO''\1');
    execute format('alter table %s drop constraint %I, add constraint %I %s', r.tabela, r.conname, r.conname, v_def);
  end loop;
end $$;

-- 2) quem manda na Administração
create or replace function public.adm_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil in ('ADMIN', 'ADMINISTRATIVO') and ativo);
$$;
revoke all on function public.adm_pode() from public, anon;
grant execute on function public.adm_pode() to authenticated;

create or replace function public.so_administrativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil in ('ADMINISTRATIVO', 'COORD_ADM')); -- COORD_ADM: ver coord_adm.sql
$$;
revoke all on function public.so_administrativo() from public, anon;
grant execute on function public.so_administrativo() to authenticated;

-- 3) visualizar os módulos: libera a leitura e tranca a gravação deste perfil, mesmo que outra regra da tabela deixasse (restrictive); os outros perfis não são afetados
do $$
declare t text; c text;
begin
  foreach t in array array['pessoas', 'apontamentos', 'obras', 'funcoes', 'situacoes', 'atividades', 'listas', 'concreto', 'empresas', 'fabrica_rdf', 'fabrica_rdf_fotos',
    'frota_veiculos', 'frota_motoristas', 'frota_apontamentos', 'frota_custos', 'frota_fotos', 'frota_rda', 'frota_relatorios', 'frota_solicitacoes',
    'qual_pecas', 'qual_instrumentos', 'plan_itens', 'plan_dias', 'montagem_rdo', 'montagem_rdo_fotos',
    'com_propostas', 'com_contatos', 'com_documentos', 'com_eventos', 'com_kickoff', 'com_revisoes'] loop
    if to_regclass('public.' || t) is null then raise exception 'Tabela % não encontrada.', t; end if;
    execute format('drop policy if exists administrativo_ler on public.%I', t);
    execute format('create policy administrativo_ler on public.%I for select to authenticated using ((select public.adm_pode()))', t);
    foreach c in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists administrativo_nao_%s on public.%I', c, t);
      execute format('create policy administrativo_nao_%s on public.%I as restrictive for %s to authenticated %s (not (select public.so_administrativo()))', c, t, c, case when c = 'insert' then 'with check' else 'using' end);
    end loop;
  end loop;
end $$;

-- 4) editar a Administração: dados pessoais, empresas de fora do grupo, férias e caixa
alter table public.rh_empresas add column if not exists logo text; -- imagem pequena em texto, como em empresas.logo
drop policy if exists administrativo_editar on public.rh_pessoas;
create policy administrativo_editar on public.rh_pessoas for all to authenticated using ((select public.adm_pode())) with check ((select public.adm_pode()));
drop policy if exists administrativo_editar on public.rh_empresas;
create policy administrativo_editar on public.rh_empresas for all to authenticated using ((select public.adm_pode())) with check ((select public.adm_pode()));

create or replace function public.ferias_pode() returns boolean
language sql stable security definer set search_path = public as $$ select public.adm_pode(); $$;

create or replace function public.caixa_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.ativo and p.perfil <> 'VISITANTE'
    and (p.perfil in ('ADMIN', 'ADMINISTRATIVO') or exists (select 1 from public.caixa_acessos a where a.user_id = p.user_id)));
$$;

create or replace function public.caixa_cancelar(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_usuario text;
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
  select usuario into v_usuario from public.perfis where user_id = auth.uid();
  update public.caixa_lancamentos set cancelado_em = now(), cancelado_por = v_usuario, cancelado_motivo = left(trim(p_motivo), 200)
   where id = p_id and cancelado_em is null and (criado_por = v_usuario or public.adm_pode());
  if not found then raise exception 'Só quem lançou, o ADMIN ou o ADMINISTRATIVO pode cancelar, e uma única vez.'; end if;
end;
$$;

create or replace function public.avisos_pode(p_grupo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.ativo and (
    p.perfil in ('ADMIN', 'ADMINISTRATIVO', 'ENGENHARIA', 'COORDENADOR')
    or (p_grupo = 'PESSOAS' and p.perfil = 'APONTADOR')
    or (p_grupo = 'FROTA' and public.caixa_pode())));
$$;

-- registro do que este perfil fez, sempre em nome próprio
drop policy if exists administrativo_registrar on public.atividade_log;
create policy administrativo_registrar on public.atividade_log for insert to authenticated
  with check ((select public.adm_pode()) and usuario = (select p.usuario from public.perfis p where p.user_id = (select auth.uid())));

-- 5) nome da empresa em Pessoas: incluir (p_de vazio), renomear, ou excluir (p_para vazio); tudo ou nada
create or replace function public.salvar_nome_empresa(p_de text, p_para text, p_tipo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_de text := nullif(trim(p_de), '');
  v_para text := nullif(trim(p_para), '');
begin
  if not public.adm_pode() then raise exception 'Sem permissão no cadastro de empresas.' using errcode = '42501'; end if;
  if v_de is null and v_para is null then raise exception 'Informe a empresa.'; end if;
  if length(v_para) > 60 then raise exception 'Use até 60 letras no nome da empresa.'; end if;
  lock table listas in share row exclusive mode; -- dois cadastros ao mesmo tempo não criam o nome repetido
  if v_de is not null and exists (select 1 from empresas_grupo where nome_pessoas = v_de) then raise exception '% é empresa do grupo: edite em Empresas do grupo.', v_de; end if;
  if v_de is not null and not exists (select 1 from listas where trim(empresa) = v_de) then raise exception 'Empresa % não encontrada. Atualize a tela.', v_de; end if;
  if v_para is not null and exists (select 1 from listas where lower(trim(empresa)) = lower(v_para) and trim(empresa) is distinct from v_de) then
    raise exception 'O nome % já está cadastrado.', v_para;
  end if;

  if v_de is null then
    insert into listas (empresa) values (v_para);
    insert into rh_empresas (nome, tipo) values (v_para, coalesce(p_tipo, 'EMPRESA')) on conflict (nome) do update set tipo = excluded.tipo;
  elsif v_para is null then
    if exists (select 1 from pessoas where trim(empresa) = v_de) then raise exception 'Ainda há pessoas em %. Troque a empresa delas antes de excluir.', v_de; end if;
    delete from listas where trim(empresa) = v_de and nullif(trim(equipe), '') is null and nullif(trim(tc), '') is null;
    update listas set empresa = null where trim(empresa) = v_de; -- a linha também guarda equipe ou TC: só esvazia a empresa
    delete from rh_empresas where nome = v_de;
  else
    update listas set empresa = v_para where trim(empresa) = v_de;
    update pessoas set empresa = v_para where trim(empresa) = v_de;
    update rh_empresas set nome = v_para, atualizado_em = now() where nome = v_de;
  end if;
end;
$$;
revoke all on function public.salvar_nome_empresa(text, text, text) from public, anon;
grant execute on function public.salvar_nome_empresa(text, text, text) to authenticated;

commit;
