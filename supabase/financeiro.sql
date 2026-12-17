-- Módulo FINANCEIRO, etapa 1: fornecedores e tabela de preços com data de início (reajustes ficam no histórico).
-- Rodar no Supabase (SQL Editor > New query > colar > Run). Pode rodar de novo: não apaga nada.
-- Preços são confidenciais: ADMIN, FINANCEIRO e COORD_ADM leem e gravam; o ADMINISTRATIVO só lê. O perfil FINANCEIRO também
-- precisa entrar em PERFIS_VALIDOS na Edge Function admin-auth (painel do Supabase) para poder ser convidado.
begin;

-- 1) aceita o perfil novo onde a lista de perfis é conferida (usuários, convites); igual ao seguranca.sql
do $$
declare r record; v_def text;
begin
  for r in select c.conname, c.conrelid::regclass as tabela, pg_get_constraintdef(c.oid) as def from pg_constraint c
    where c.contype = 'c' and c.connamespace = 'public'::regnamespace and pg_get_constraintdef(c.oid) like '%''ADMINISTRATIVO''%' and pg_get_constraintdef(c.oid) not like '%''FINANCEIRO''%'
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'perfil' and a.attnum = any(c.conkey))
  loop
    v_def := regexp_replace(r.def, '''ADMINISTRATIVO''((::[a-z]+( varying)?)?)', '''ADMINISTRATIVO''\1, ''FINANCEIRO''\1');
    execute format('alter table %s drop constraint %I, add constraint %I %s', r.tabela, r.conname, r.conname, v_def);
  end loop;
end $$;

-- 2) quem lê e grava
create or replace function public.fin_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'FINANCEIRO', 'COORD_ADM'));
$$;
-- quem só lê: também o ADMINISTRATIVO (vê todos os módulos)
create or replace function public.fin_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'FINANCEIRO', 'ADMINISTRATIVO', 'COORD_ADM'));
$$;
revoke all on function public.fin_ver() from public, anon;
grant execute on function public.fin_ver() to authenticated;
create or replace function public.fin_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
revoke all on function public.fin_pode(), public.fin_autor() from public, anon, authenticated;
grant execute on function public.fin_pode() to authenticated;

create table if not exists public.fin_fornecedores (
  id             bigint generated always as identity primary key,
  nome           text not null unique check (length(trim(nome)) between 2 and 60),
  razao_social   text check (length(razao_social) <= 120),
  cnpj           text check (cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$'),
  contato        text check (length(contato) <= 120),
  categoria      text not null default 'CONCRETO' check (categoria in ('CONCRETO', 'MATERIAL', 'SERVICO', 'OUTRO')),
  iss_pct        numeric(5,2) not null default 0 check (iss_pct between 0 and 10),       -- alíquota do ISS retido
  iss_base_pct   numeric(5,2) not null default 100 check (iss_base_pct between 1 and 100), -- parte da nota que é base do ISS (dedução de material)
  inss_pct       numeric(5,2) not null default 0 check (inss_pct between 0 and 20),
  desc_frete_m3  numeric(10,2) not null default 0 check (desc_frete_m3 >= 0),           -- desconto por m³ quando o frete é da empresa (motorista, caminhão e diesel)
  ativo          boolean not null default true,
  obs            text check (length(obs) <= 500),
  atualizado_por text,
  atualizado_em  timestamptz not null default now()
);

create table if not exists public.fin_precos (
  id             bigint generated always as identity primary key,
  fornecedor_id  bigint not null references public.fin_fornecedores (id) on delete cascade,
  produto        text not null check (length(trim(produto)) between 3 and 120),
  codigo         text check (length(codigo) <= 20),                                       -- ex.: 40B0 (FCK e brita)
  unidade        text not null default 'M3' check (unidade in ('M3', 'UN', 'KG', 'T', 'H', 'VB', 'MES')),
  preco          numeric(12,2) not null check (preco >= 0),
  vigencia       date not null,                                                           -- vale a partir deste dia
  obs            text check (length(obs) <= 300),
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  unique (fornecedor_id, produto, vigencia)
);
create index if not exists fin_precos_fornecedor on public.fin_precos (fornecedor_id);

do $$
declare t text;
begin
  foreach t in array array['fin_fornecedores', 'fin_precos'] loop
    execute format('drop trigger if exists fin_autor on public.%I', t);
    execute format('create trigger fin_autor before insert or update on public.%I for each row execute function public.fin_autor()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists fin_tudo on public.%I', t); -- regra antiga (ler e gravar juntos)
    execute format('drop policy if exists fin_ler on public.%I', t);
    execute format('create policy fin_ler on public.%I for select to authenticated using ((select public.fin_ver()))', t);
    execute format('drop policy if exists fin_gravar on public.%I', t);
    execute format('create policy fin_gravar on public.%I for all to authenticated using ((select public.fin_pode())) with check ((select public.fin_pode()))', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;
