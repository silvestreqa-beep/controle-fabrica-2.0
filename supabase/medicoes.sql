-- Medições e pleitos das obras (abas MEDIÇÕES E PLEITOS no Comercial, Engenharia, Montagem, Planejamento e Logística)
-- Rodar no Supabase (SQL Editor > New query > colar > Run). Pode rodar de novo: não apaga nada.
-- Quem grava: ADMIN (Comercial) e ENGENHARIA. Quem vê: também MONTAGEM, PLANEJAMENTO, FROTAS e ADMINISTRATIVO.
-- O Comercial continua fechado: daqui só sai o valor e o volume das propostas aprovadas (med_contratos).
begin;

create or replace function public.med_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'ENGENHARIA'));
$$;
create or replace function public.med_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'ENGENHARIA', 'MONTAGEM', 'PLANEJAMENTO', 'FROTAS', 'ADMINISTRATIVO'));
$$;
create or replace function public.med_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
revoke all on function public.med_pode(), public.med_ver(), public.med_autor() from public, anon, authenticated;
grant execute on function public.med_pode(), public.med_ver() to authenticated;

-- dados do contrato de cada obra (o que não vem da proposta ou o que mudou nela)
create table if not exists public.obra_contratos (
  obra              text primary key check (length(trim(obra)) between 1 and 40),
  valor_contrato    numeric(14,2) check (valor_contrato >= 0),          -- vazio: usa a soma das propostas aprovadas
  valor_m3          numeric(12,2) check (valor_m3 >= 0),                -- vazio: usa o da proposta
  retencao_pct      numeric(5,2) not null default 0 check (retencao_pct between 0 and 30),
  adiantamento      numeric(14,2) not null default 0 check (adiantamento >= 0),
  pct_fabricacao    numeric(5,2) not null default 0 check (pct_fabricacao between 0 and 100), -- quanto do valor se mede em cada etapa
  pct_entrega       numeric(5,2) not null default 0 check (pct_entrega between 0 and 100),
  pct_montagem      numeric(5,2) not null default 0 check (pct_montagem between 0 and 100),
  prazo_notificacao int not null default 15 check (prazo_notificacao between 1 and 120),   -- dias para avisar o cliente de um pleito
  obs               text check (length(obs) <= 500),
  atualizado_por    text,
  atualizado_em     timestamptz not null default now(),
  check (pct_fabricacao + pct_entrega + pct_montagem <= 100)
);

create table if not exists public.obra_medicoes (
  id                 bigint generated always as identity primary key,
  obra               text not null check (length(trim(obra)) between 1 and 40),
  numero             int not null check (numero between 1 and 999),
  tipo               text not null check (tipo in ('FABRICACAO', 'ENTREGA', 'MONTAGEM', 'MARCO', 'EXTRA')),
  setor              text not null check (setor in ('COMERCIAL', 'ENGENHARIA')),
  periodo_ini        date,
  corte              date not null,
  descricao          text check (length(descricao) <= 500),
  quantidade_m3      numeric(12,3) check (quantidade_m3 >= 0),
  valor_bruto        numeric(14,2) not null check (valor_bruto >= 0),
  glosa              numeric(14,2) not null default 0 check (glosa >= 0),
  glosa_motivo       text check (length(glosa_motivo) <= 300),
  retencao_pct       numeric(5,2) not null default 0 check (retencao_pct between 0 and 30),
  amortizacao        numeric(14,2) not null default 0 check (amortizacao >= 0),
  status             text not null default 'RASCUNHO' check (status in ('RASCUNHO', 'ENVIADA', 'APROVADA', 'FATURADA', 'PAGA', 'CANCELADA')),
  enviada_em         date,
  aprovada_em        date,
  nf                 text check (length(nf) <= 60),
  pagamento_previsto date,
  pago_em            date,
  obs                text check (length(obs) <= 1000),
  atualizado_por     text,
  atualizado_em      timestamptz not null default now(),
  unique (obra, numero),
  check (glosa <= valor_bruto),
  check (amortizacao <= valor_bruto - glosa),
  check (periodo_ini is null or periodo_ini <= corte)
);
alter table public.obra_medicoes add column if not exists valor_liquido numeric(14,2)
  generated always as (round(valor_bruto - glosa - (valor_bruto - glosa) * retencao_pct / 100 - amortizacao, 2)) stored;
create index if not exists obra_medicoes_obra on public.obra_medicoes (obra);

create table if not exists public.obra_pleitos (
  id               bigint generated always as identity primary key,
  obra             text not null check (length(trim(obra)) between 1 and 40),
  titulo           text not null check (length(trim(titulo)) between 3 and 160),
  motivo           text not null check (motivo in ('PROJETO', 'FRENTE', 'GUINDASTE', 'MOBILIZACAO', 'EXTRA', 'INSUMOS', 'CHUVA', 'OUTRO')),
  setor            text not null check (setor in ('COMERCIAL', 'ENGENHARIA')),
  fato_em          date not null,
  notificar_ate    date,
  notificado_em    date,
  valor_pleiteado  numeric(14,2) not null default 0 check (valor_pleiteado >= 0),
  dias_pleiteados  int not null default 0 check (dias_pleiteados between 0 and 999),
  valor_aprovado   numeric(14,2) check (valor_aprovado >= 0),
  dias_aprovados   int check (dias_aprovados between 0 and 999),
  status           text not null default 'ELABORACAO' check (status in ('ELABORACAO', 'ENVIADO', 'NEGOCIACAO', 'APROVADO', 'PARCIAL', 'RECUSADO')),
  aditivo          text check (length(aditivo) <= 60),
  rdo_datas        date[] not null default '{}' check (cardinality(rdo_datas) <= 60),   -- dias de RDO que servem de prova
  descricao        text check (length(descricao) <= 2000),
  provas           text check (length(provas) <= 1000),                                 -- e-mails, atas, fotos, notas
  atualizado_por   text,
  atualizado_em    timestamptz not null default now(),
  check (notificar_ate is null or notificar_ate >= fato_em),
  check (notificado_em is null or notificado_em >= fato_em)
);
create index if not exists obra_pleitos_obra on public.obra_pleitos (obra);

do $$
declare t text;
begin
  foreach t in array array['obra_contratos', 'obra_medicoes', 'obra_pleitos'] loop
    execute format('drop trigger if exists med_autor on public.%I', t);
    execute format('create trigger med_autor before insert or update on public.%I for each row execute function public.med_autor()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists med_ler on public.%I', t);
    execute format('create policy med_ler on public.%I for select to authenticated using ((select public.med_ver()))', t);
    execute format('drop policy if exists med_gravar on public.%I', t);
    execute format('create policy med_gravar on public.%I for all to authenticated using ((select public.med_pode())) with check ((select public.med_pode()))', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- valor e volume das propostas aprovadas, por obra (só o necessário; números gravados como texto ruim ficam de fora)
-- depois de comercial_ciclo.sql vale a versão de lá, com os aditivos (rodar este arquivo de novo exige rodar o outro em seguida)
drop function if exists public.med_contratos();
create function public.med_contratos()
returns table (obra text, cliente text, valor numeric, volume_m3 numeric, valor_m3 numeric)
language sql stable security definer set search_path = public as $$
  with p as (
    select upper(trim(coalesce(nullif(trim(obra_abrev), ''), obra))) as obra, cliente,
           case when valor_total::text ~ '^-?[0-9]+(\.[0-9]+)?$' then valor_total::text::numeric end as valor,
           case when volume_m3::text ~ '^-?[0-9]+(\.[0-9]+)?$' then volume_m3::text::numeric end as volume,
           case when valor_m3::text ~ '^-?[0-9]+(\.[0-9]+)?$' then valor_m3::text::numeric end as vm3
      from public.com_propostas where status = 'APROVADA' and public.med_ver())
  select obra, string_agg(distinct cliente, ' / '), sum(valor), sum(volume), max(vm3) from p where obra <> '' group by obra order by obra;
$$;

-- datas para o Calendário da empresa
create or replace function public.med_calendario()
returns table (data date, tipo text, titulo text, obra text)
language sql stable security definer set search_path = public as $$
  select corte, 'MEDICAO', 'Medição nº ' || numero || ' (corte)', obra from public.obra_medicoes where status <> 'CANCELADA' and public.med_ver()
  union all
  select pagamento_previsto, 'MEDICAO', 'Pagamento previsto da medição nº ' || numero, obra from public.obra_medicoes
   where pagamento_previsto is not null and status not in ('PAGA', 'CANCELADA') and public.med_ver()
  union all
  select notificar_ate, 'PLEITO', 'Prazo para notificar o pleito: ' || titulo, obra from public.obra_pleitos
   where notificar_ate is not null and notificado_em is null and status = 'ELABORACAO' and public.med_ver()
  order by 1;
$$;
revoke all on function public.med_contratos(), public.med_calendario() from public, anon;
grant execute on function public.med_contratos(), public.med_calendario() to authenticated;

commit;
