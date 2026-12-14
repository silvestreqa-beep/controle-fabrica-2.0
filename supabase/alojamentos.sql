-- Alojamentos e casas de locação (Administração › Alojamentos) — Controle Fábrica 2.0.
-- Rodar no Supabase (SQL Editor > New query > colar > Run) DEPOIS de administrativo.sql (usa adm_pode). Pode rodar de novo sem problema.
-- Só cria objetos novos e cadastra os códigos que já existem; não mexe em outros dados.
-- Lê e grava: ADMIN e ADMINISTRATIVO. O morador é um nome de texto, de propósito: pode ser funcionário ou não, e o histórico não some se a pessoa sair do cadastro.
begin;

create table if not exists public.aloj_unidades (
  codigo        text primary key check (codigo = upper(trim(codigo)) and length(codigo) between 1 and 20),
  tipo          text check (tipo in ('CASA_SUITE', 'VAGA', 'KITNET', 'LOCACAO', 'SITIO')), -- vazio = ainda não definido
  endereco      text,
  capacidade    integer check (capacidade between 1 and 99), -- vagas (camas)
  area          numeric(8, 2) check (area > 0),              -- m²
  observacao    text,
  ativa         boolean not null default true,
  itens         jsonb not null default '{}' check (jsonb_typeof(itens) = 'object'), -- {"CAMA": {"precisa": 2, "tem": 2, "em": "2026-12-14"}}
  atualizado_em timestamptz not null default now()
);

create table if not exists public.aloj_estadias (
  id         bigint generated always as identity primary key,
  codigo     text not null references public.aloj_unidades (codigo) on update cascade on delete restrict,
  nome       text not null check (length(trim(nome)) > 1),
  entrada    date not null,
  saida      date,           -- vazio = ainda mora lá
  observacao text,
  criado_por text not null,
  criado_em  timestamptz not null default now(),
  check (saida is null or saida >= entrada)
);
create index if not exists aloj_estadias_codigo on public.aloj_estadias (codigo);

create table if not exists public.aloj_manutencoes (
  id         bigint generated always as identity primary key,
  codigo     text not null references public.aloj_unidades (codigo) on update cascade on delete restrict,
  tipo       text not null check (tipo in ('ELETRICA', 'HIDRAULICA', 'LIMPEZA')),
  data       date not null,
  situacao   text not null check (situacao in ('OK', 'PROBLEMA')),
  descricao  text,
  criado_por text not null,
  criado_em  timestamptz not null default now()
);
create index if not exists aloj_manutencoes_codigo on public.aloj_manutencoes (codigo);

-- autor e hora vêm do servidor, nunca do navegador
create or replace function public.aloj_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.criado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema'); -- pelo painel do Supabase não há usuário
  new.criado_em := now();
  return new;
end;
$$;
drop trigger if exists aloj_autor on public.aloj_estadias;
create trigger aloj_autor before insert on public.aloj_estadias for each row execute function public.aloj_autor();
drop trigger if exists aloj_autor on public.aloj_manutencoes;
create trigger aloj_autor before insert on public.aloj_manutencoes for each row execute function public.aloj_autor();

alter table public.aloj_unidades enable row level security;
alter table public.aloj_estadias enable row level security;
alter table public.aloj_manutencoes enable row level security;
drop policy if exists aloj_adm on public.aloj_unidades;
create policy aloj_adm on public.aloj_unidades for all to authenticated using ((select public.adm_pode())) with check ((select public.adm_pode()));
drop policy if exists aloj_adm on public.aloj_estadias;
create policy aloj_adm on public.aloj_estadias for all to authenticated using ((select public.adm_pode())) with check ((select public.adm_pode()));
drop policy if exists aloj_adm on public.aloj_manutencoes;
create policy aloj_adm on public.aloj_manutencoes for all to authenticated using ((select public.adm_pode())) with check ((select public.adm_pode()));

revoke all on public.aloj_unidades, public.aloj_estadias, public.aloj_manutencoes from anon, authenticated;
grant select, insert, update, delete on public.aloj_unidades to authenticated;
grant select, delete on public.aloj_estadias, public.aloj_manutencoes to authenticated;
grant insert (codigo, nome, entrada, saida, observacao), update (codigo, nome, entrada, saida, observacao) on public.aloj_estadias to authenticated;
grant insert (codigo, tipo, data, situacao, descricao), update (codigo, tipo, data, situacao, descricao) on public.aloj_manutencoes to authenticated;
revoke all on function public.aloj_autor() from public, anon, authenticated;

-- códigos que já existem (tipo, vagas e endereço ficam para completar na tela)
insert into public.aloj_unidades (codigo, tipo) values
  ('01', null), ('02', null), ('03', null), ('04', null), ('05', null), ('06', null), ('07', null), ('08', 'KITNET'),
  ('09C', null), ('10C', null), ('11C', null), ('12C', null), ('CASA PRE1', null)
on conflict (codigo) do nothing;

commit;
