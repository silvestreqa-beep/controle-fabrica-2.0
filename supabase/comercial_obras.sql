-- Comercial › obra — Controle Fábrica 2.0.
-- Proposta com quantidade, valor unitário, forma de faturamento e % de adiantamento; cliente com CNPJ e contato; site da empresa do grupo;
-- kick-off com o setor responsável, visto e marcado por cada setor na tela inicial; aviso no sino quando a proposta é aprovada.
-- Rodar no Supabase (SQL Editor > New query > colar > Run) DEPOIS de avisos.sql, caixa2.sql, empresas_grupo.sql e medicoes.sql.
-- Só cria ou amplia: não apaga nem altera dados. Pode rodar de novo.

-- 1) campos novos
alter table public.com_propostas add column if not exists quantidade numeric(12,2) check (quantidade >= 0);
alter table public.com_propostas add column if not exists unidade text check (length(unidade) <= 20);
alter table public.com_propostas add column if not exists valor_unitario numeric(14,2) check (valor_unitario >= 0);
alter table public.com_propostas add column if not exists forma_faturamento text check (forma_faturamento in ('NOTA_ENTREGA', 'NOTA_FABRICACAO', 'ETAPAS', 'MENSAL'));
alter table public.com_propostas add column if not exists adiantamento_pct numeric(5,2) check (adiantamento_pct between 0 and 100);
alter table public.com_kickoff add column if not exists setor text check (setor in ('COMERCIAL', 'FINANCEIRO', 'ENGENHARIA', 'PLANEJAMENTO', 'QUALIDADE', 'FABRICA', 'LOGISTICA', 'MONTAGEM', 'SEGURANCA'));
alter table public.empresas add column if not exists cnpj text check (length(cnpj) <= 20);
alter table public.empresas add column if not exists contato text check (length(contato) <= 80);
alter table public.empresas add column if not exists telefone text check (length(telefone) <= 30);
alter table public.empresas add column if not exists email text check (length(email) <= 80);
alter table public.empresas add column if not exists cidade_uf text check (length(cidade_uf) <= 60);
alter table public.empresas_grupo add column if not exists site text check (length(site) <= 80);

-- site da empresa do grupo: mesma regra de quem cadastra a empresa (salvar_empresa_grupo)
create or replace function public.salvar_empresa_grupo_site(p_id text, p_site text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from perfis where user_id = auth.uid() and perfil in ('ADMIN', 'ADMINISTRATIVO') and ativo) then
    raise exception 'Só o ADMIN e o ADMINISTRATIVO cadastram empresas do grupo.' using errcode = '42501';
  end if;
  update empresas_grupo set site = nullif(left(trim(coalesce(p_site, '')), 80), '') where empresa_id = p_id;
end;
$$;

-- 2) setor de cada perfil no kick-off (ADMIN vê e marca tudo)
create or replace function public.kickoff_setor_de(p_perfil text) returns text
language sql immutable as $$
  select case p_perfil when 'ENGENHARIA' then 'ENGENHARIA' when 'QUALIDADE' then 'QUALIDADE' when 'PLANEJAMENTO' then 'PLANEJAMENTO'
    when 'FROTAS' then 'LOGISTICA' when 'MONTAGEM' then 'MONTAGEM' when 'COORDENADOR' then 'FABRICA' when 'ENCARREGADO' then 'FABRICA'
    when 'FINANCEIRO' then 'FINANCEIRO' when 'ADMINISTRATIVO' then 'FINANCEIRO' when 'COORD_ADM' then 'FINANCEIRO' when 'SEGURANCA' then 'SEGURANCA' end;
$$;

-- tarefas do kick-off das propostas aprovadas, para a tela inicial de cada setor
create or replace function public.kickoff_lista()
returns table (id text, obra text, ref text, cliente text, item text, setor text, status text, prazo text, feito_em text, responsavel text)
language sql stable security definer set search_path = public as $$
  select k.id::text, coalesce(nullif(trim(p.obra_abrev), ''), p.obra)::text, p.ref::text, p.cliente::text, k.item::text, k.setor, coalesce(k.status, 'PENDENTE')::text,
         k.prazo::text, k.feito_em::text, k.responsavel::text
    from public.com_kickoff k join public.com_propostas p on p.id = k.id_proposta
   where p.status = 'APROVADA'
     and exists (select 1 from public.perfis u where u.user_id = auth.uid() and u.ativo and u.perfil not in ('VISITANTE', 'APONTADOR'))
   order by 2, k.setor nulls first, k.item;
$$;

-- marcar uma tarefa: o ADMIN marca qualquer uma; os outros, só as do próprio setor
create or replace function public.kickoff_marcar(p_id text, p_feito boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_perfil text; v_setor text;
begin
  select perfil into v_perfil from perfis where user_id = auth.uid() and ativo;
  select k.setor into v_setor from com_kickoff k where k.id = p_id;
  if not found then raise exception 'Tarefa do kick-off não encontrada. Atualize a tela.'; end if;
  if v_perfil is distinct from 'ADMIN' and (v_setor is null or v_setor is distinct from public.kickoff_setor_de(v_perfil)) then
    raise exception 'Essa tarefa é de outro setor.' using errcode = '42501';
  end if;
  update com_kickoff set status = case when p_feito then 'FEITO' else 'PENDENTE' end, feito_em = case when p_feito then public.avisos_hoje() end where id = p_id;
end;
$$;

-- 3) aviso no sino quando a proposta passa a APROVADA: grupo OBRAS = todos os perfis, menos visitante e apontador
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.avisos'::regclass and contype = 'c' and (pg_get_constraintdef(oid) like '%grupo%' or pg_get_constraintdef(oid) like '%tipo%') loop
    execute format('alter table public.avisos drop constraint %I', c);
  end loop;
end $$;
alter table public.avisos add constraint avisos_grupo_check check (grupo in ('PESSOAS', 'FROTA', 'CAIXA', 'APROVA', 'USUARIO', 'OBRAS'));
alter table public.avisos add constraint avisos_tipo_check check (tipo in ('CONTRATACAO', 'DESLIGADO', 'PRESO', 'VEICULO_NOVO', 'VEICULO_VENDIDO', 'DEFEITO', 'MANUTENCAO',
  'CONTAGEM', 'A_PAGAR', 'PEDIDO_NOVO', 'PEDIDO_APROVADO', 'PEDIDO_RECUSADO', 'PEDIDO_PAGO', 'PROPOSTA_APROVADA'));
-- igual ao de caixa2.sql, mais o grupo OBRAS
create or replace function public.avisos_pode(p_grupo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.ativo and (
    (p_grupo in ('PESSOAS', 'FROTA') and p.perfil in ('ADMIN', 'ENGENHARIA', 'COORDENADOR'))
    or (p_grupo = 'PESSOAS' and p.perfil = 'APONTADOR')
    or (p_grupo = 'FROTA' and public.caixa_pode())
    or (p_grupo = 'CAIXA' and public.caixa_pode())
    or (p_grupo = 'APROVA' and p.perfil in ('ADMIN', 'ADMINISTRATIVO'))
    or (p_grupo = 'OBRAS' and p.perfil not in ('VISITANTE', 'APONTADOR'))));
$$;

create or replace function public.avisos_proposta() returns trigger
language plpgsql security definer set search_path = public as $$
declare n jsonb := to_jsonb(new); v_val text;
begin
  if coalesce(n->>'status', '') <> 'APROVADA' or coalesce(to_jsonb(old)->>'status', '') = 'APROVADA' then return null; end if;
  if (n->>'valor_total') ~ '^[0-9]+(\.[0-9]+)?$' then v_val := public.caixa_brl((n->>'valor_total')::numeric); end if;
  perform public.avisos_gravar('OBRAS', 'PROPOSTA_APROVADA', n->>'id', public.avisos_hoje(), coalesce(nullif(trim(n->>'obra_abrev'), ''), n->>'obra', n->>'ref'),
    concat_ws(' · ', 'Proposta ' || (n->>'ref') || ' REV ' || coalesce(n->>'rev', '00'), nullif(n->>'cliente', ''), v_val, 'Kick-off aberto: veja as tarefas do seu setor na tela inicial'));
  return null;
exception when others then raise warning 'avisos_proposta: %', sqlerrm; return null;
end;
$$;
drop trigger if exists avisos_proposta on public.com_propostas;
create trigger avisos_proposta after update of status on public.com_propostas for each row execute function public.avisos_proposta();

revoke all on function public.salvar_empresa_grupo_site(text, text), public.kickoff_setor_de(text), public.kickoff_lista(), public.kickoff_marcar(text, boolean),
  public.avisos_proposta() from public, anon, authenticated;
grant execute on function public.salvar_empresa_grupo_site(text, text), public.kickoff_lista(), public.kickoff_marcar(text, boolean), public.avisos_pode(text) to authenticated;
