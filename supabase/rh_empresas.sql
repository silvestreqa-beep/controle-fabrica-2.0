-- Dados das empresas e empreiteiros (Administração › Cadastro) — Controle Fábrica 2.0.
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar > Run.
-- O nome continua na tabela listas (coluna empresa), que alimenta a lista de Pessoas; aqui ficam CNPJ, endereço etc.
-- Só o ADMIN ativo lê e grava (CNPJ/CPF de empreiteiro é dado sensível).

create table if not exists public.rh_empresas (
  nome          text primary key,
  tipo          text not null default 'EMPRESA' check (tipo in ('EMPRESA', 'EMPREITEIRO')),
  documento     text,  -- CNPJ (14 dígitos) ou CPF (11), só números
  razao_social  text,
  endereco      text,
  cidade_uf     text,
  telefone      text,
  contato       text,
  email         text,
  observacao    text,
  atualizado_em timestamptz not null default now()
);

alter table public.rh_empresas enable row level security;

drop policy if exists rh_empresas_admin on public.rh_empresas;
create policy rh_empresas_admin on public.rh_empresas
  for all to authenticated
  using (exists (select 1 from public.perfis where user_id = auth.uid() and perfil = 'ADMIN' and ativo))
  with check (exists (select 1 from public.perfis where user_id = auth.uid() and perfil = 'ADMIN' and ativo));

revoke all on public.rh_empresas from anon;
grant select, insert, update, delete on public.rh_empresas to authenticated;
