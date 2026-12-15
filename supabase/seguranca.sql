-- Módulo SEGURANÇA DO TRABALHO: ASOs e treinamentos dos funcionários, documentos (PGR, PCMSO...) e o efetivo para consulta.
-- Rodar no Supabase (SQL Editor > New query > colar > Run) DEPOIS de supabase/administrativo.sql. Pode rodar de novo.
-- JUNTO COM ESTE ARQUIVO: na Edge Function admin-auth, incluir "SEGURANCA" em PERFIS_VALIDOS; sem isso o convite responde "Perfil inválido."
-- Quem grava: ADMIN e SEGURANCA (Técnico de Segurança). Quem só vê: ADMINISTRATIVO. Os outros perfis não enxergam nada daqui.
-- O nome não é ligado à tabela pessoas: há gente que tem ASO e ainda não está no cadastro.
begin;

-- Também: equipamentos e controles com alerta próprio (extintores, talhas, cintos...) e as entregas de EPI (ficha da NR-06).
-- 1) aceita o perfil novo onde a lista de perfis é conferida (usuários, convites)
do $$
declare r record; v_def text;
begin
  for r in select c.conname, c.conrelid::regclass as tabela, pg_get_constraintdef(c.oid) as def from pg_constraint c
    where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''ADMINISTRATIVO''%' and pg_get_constraintdef(c.oid) not like '%''SEGURANCA''%'
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'perfil' and a.attnum = any(c.conkey))
  loop
    v_def := regexp_replace(r.def, '''ADMINISTRATIVO''((::[a-z]+( varying)?)?)', '''ADMINISTRATIVO''\1, ''SEGURANCA''\1');
    execute format('alter table %s drop constraint %I, add constraint %I %s', r.tabela, r.conname, r.conname, v_def);
  end loop;
end $$;

-- 2) quem grava e quem vê
create or replace function public.seg_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil in ('ADMIN', 'SEGURANCA') and ativo);
$$;
create or replace function public.seg_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil in ('ADMIN', 'SEGURANCA', 'ADMINISTRATIVO') and ativo);
$$;
revoke all on function public.seg_pode() from public, anon;
revoke all on function public.seg_ver() from public, anon;
grant execute on function public.seg_pode() to authenticated;
grant execute on function public.seg_ver() to authenticated;

-- 3) ASOs e treinamentos numa tabela só: assim dá para ver juntos ou separados
create table if not exists public.seg_registros (
  id            bigint generated always as identity primary key,
  tipo          text not null check (tipo in ('ASO', 'TREINAMENTO')),
  nome          text not null check (length(trim(nome)) between 2 and 120),   -- como no cadastro de Pessoas
  item          text not null check (length(trim(item)) between 2 and 120),   -- tipo do exame (PERIÓDICO...) ou o treinamento (NR-35 · Trabalho em altura)
  realizado     date,                                                         -- data do exame ou do treinamento
  vencimento    date,                                                         -- próximo exame / reciclagem
  agendado      date,                                                         -- já marcado para esta data
  obs           text check (length(obs) <= 300),
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  check (realizado is not null or vencimento is not null),
  check (vencimento is null or realizado is null or vencimento >= realizado)
);
create index if not exists seg_registros_nome on public.seg_registros (nome);

-- 4) documentos da empresa com validade (PGR, PCMSO, LTCAT, laudos, AVCB...)
create table if not exists public.seg_documentos (
  id            bigint generated always as identity primary key,
  documento     text not null check (length(trim(documento)) between 2 and 120),
  empresa       text check (length(empresa) <= 40),
  emissao       date,
  validade      date,
  responsavel   text check (length(responsavel) <= 120),
  obs           text check (length(obs) <= 300),
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  check (validade is null or emissao is null or validade >= emissao)
);

-- 4b) equipamentos e controles que o técnico cria: cada inspeção/recarga é uma linha; a mais recente de cada item vale
create table if not exists public.seg_controles (
  id            bigint generated always as identity primary key,
  item          text not null check (length(trim(item)) between 2 and 120),       -- Ex.: Extintor PQS 6 kg · recarga
  categoria     text check (length(categoria) <= 60),                             -- Ex.: Extintores, Içamento, Cintos e talabartes
  identificacao text check (length(identificacao) <= 80),                         -- nº, TAG ou série: separa itens iguais
  local         text check (length(local) <= 80),
  ultima        date,                                                             -- última inspeção / recarga / manutenção
  periodicidade integer check (periodicidade between 1 and 3650),                 -- a cada quantos dias
  vencimento    date,                                                             -- próxima
  aviso         integer not null default 30 check (aviso between 1 and 365),      -- avisar quantos dias antes
  responsavel   text check (length(responsavel) <= 120),
  obs           text check (length(obs) <= 300),
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  check (ultima is not null or vencimento is not null),
  check (vencimento is null or ultima is null or vencimento >= ultima)
);

-- 4c) entregas de EPI (ficha de EPI da NR-06): uma linha por entrega
create table if not exists public.seg_epis (
  id            bigint generated always as identity primary key,
  nome          text not null check (length(trim(nome)) between 2 and 120),       -- como no cadastro de Pessoas
  epi           text not null check (length(trim(epi)) between 2 and 120),
  ca            text check (length(ca) <= 20),                                    -- Certificado de Aprovação
  ca_validade   date,
  quantidade    integer not null default 1 check (quantidade between 1 and 999),
  entregue      date not null,
  troca         date,                                                             -- troca prevista (vida útil)
  devolvido     date,
  motivo        text check (length(motivo) <= 40),                                -- Admissão, Desgaste, Perda, Dano...
  obs           text check (length(obs) <= 300),
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  check (troca is null or troca >= entregue),
  check (devolvido is null or devolvido >= entregue)
);
create index if not exists seg_epis_nome on public.seg_epis (nome);

-- quem gravou vem do servidor, não do navegador
create or replace function public.seg_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
revoke all on function public.seg_autor() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['seg_registros', 'seg_documentos', 'seg_controles', 'seg_epis'] loop
    execute format('drop trigger if exists seg_autor on public.%I', t);
    execute format('create trigger seg_autor before insert or update on public.%I for each row execute function public.seg_autor()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists seg_ler on public.%I', t);
    execute format('create policy seg_ler on public.%I for select to authenticated using ((select public.seg_ver()))', t);
    execute format('drop policy if exists seg_gravar on public.%I', t);
    execute format('create policy seg_gravar on public.%I for all to authenticated using ((select public.seg_pode())) with check ((select public.seg_pode()))', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 5) efetivo para a Segurança: só os dados básicos (sem CPF, PIS, salário ou telefone)
create or replace function public.seg_efetivo()
returns table (nome text, funcao text, empresa text, equipe text, tc text, ativo boolean, desligado_em date, data_nascimento date, data_admissao date)
language sql stable security definer set search_path = public as $$
  select p.nome, p.funcao, p.empresa, p.equipe, p.tc, coalesce(p.ativo, true), p.desligado_em, r.data_nascimento, r.data_admissao
  from public.pessoas p left join public.rh_pessoas r on r.nome = p.nome
  where public.seg_ver()
  order by p.nome;
$$;
revoke all on function public.seg_efetivo() from public, anon;
grant execute on function public.seg_efetivo() to authenticated;

commit;
