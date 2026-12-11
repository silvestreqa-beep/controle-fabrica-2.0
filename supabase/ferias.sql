-- Férias e baixada (Administração › Férias e baixada) — Controle Fábrica 2.0.
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar > Run. Só cria objetos novos; não mexe em dados existentes.
-- Só o ADMIN ativo lê e grava. O nome não é ligado à tabela pessoas de propósito: renomear ou excluir alguém
-- no cadastro não pode apagar o histórico de férias (a tela avisa quando um registro ficou sem pessoa).

create or replace function public.ferias_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil = 'ADMIN' and ativo);
$$;

-- regra da baixada da empresa (uma linha só); começa vazia porque depende da convenção ou do acordo coletivo
create table if not exists public.ferias_regra (
  id           integer primary key default 1 check (id = 1),
  baixada_cada integer check (baixada_cada between 7 and 365), -- a cada quantos dias corridos
  baixada_dias integer check (baixada_dias between 1 and 60)   -- quantos dias em casa
);

create table if not exists public.ferias_pessoas (
  nome          text primary key,
  contar_desde  date,                          -- início do 1º período de férias ainda não quitado
  faltas        jsonb not null default '{}',   -- {"início do período": faltas sem justificativa}, quando corrigidas à mão
  baixada       boolean not null default false,
  baixada_cada  integer check (baixada_cada between 7 and 365), -- vazio = regra da empresa
  baixada_dias  integer check (baixada_dias between 1 and 60)
);

create table if not exists public.ferias_registros (
  id         bigint generated always as identity primary key,
  nome       text not null check (length(trim(nome)) > 0),
  tipo       text not null check (tipo in ('FERIAS', 'BAIXADA')),
  inicio     date not null,
  dias       integer not null check (dias between 1 and 60),
  abono      integer not null default 0 check (abono between 0 and 10), -- dias vendidos
  periodo    date,          -- início do período aquisitivo a que as férias pertencem
  aviso_em   date,          -- dia em que o aviso por escrito foi entregue
  pago_em    date,
  criado_por text not null,
  criado_em  timestamptz not null default now(),
  check ((tipo = 'FERIAS' and periodo is not null) or (tipo = 'BAIXADA' and periodo is null and abono = 0))
);
create index if not exists ferias_registros_nome on public.ferias_registros (nome);

-- autor e hora vêm do servidor, nunca do navegador
create or replace function public.ferias_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select usuario into new.criado_por from public.perfis where user_id = auth.uid();
  new.criado_em := now();
  return new;
end;
$$;
drop trigger if exists ferias_autor on public.ferias_registros;
create trigger ferias_autor before insert on public.ferias_registros for each row execute function public.ferias_autor();

alter table public.ferias_regra enable row level security;
alter table public.ferias_pessoas enable row level security;
alter table public.ferias_registros enable row level security;
drop policy if exists ferias_admin on public.ferias_regra;
create policy ferias_admin on public.ferias_regra for all to authenticated using ((select public.ferias_pode())) with check ((select public.ferias_pode()));
drop policy if exists ferias_admin on public.ferias_pessoas;
create policy ferias_admin on public.ferias_pessoas for all to authenticated using ((select public.ferias_pode())) with check ((select public.ferias_pode()));
drop policy if exists ferias_admin on public.ferias_registros;
create policy ferias_admin on public.ferias_registros for all to authenticated using ((select public.ferias_pode())) with check ((select public.ferias_pode()));

revoke all on public.ferias_regra, public.ferias_pessoas, public.ferias_registros from anon, authenticated;
grant select, insert, update on public.ferias_regra, public.ferias_pessoas to authenticated;
grant select, delete on public.ferias_registros to authenticated;
grant insert (nome, tipo, inicio, dias, abono, periodo), update (nome, aviso_em, pago_em) on public.ferias_registros to authenticated;
revoke all on function public.ferias_pode(), public.ferias_autor() from public, anon;
grant execute on function public.ferias_pode() to authenticated;
