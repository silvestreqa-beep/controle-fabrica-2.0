-- Bandeirinha de atenção nas pessoas (Apontamento e Equipes) — Controle Fábrica 2.0.
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar > Run. Só cria objetos novos; não mexe em dados existentes.
-- Vê, coloca e tira: ADMIN, APONTADOR, COORDENADOR e ENCARREGADO. Visitante e os demais perfis não veem nem o motivo.

create table if not exists public.pessoas_atencao (
  nome       text primary key references public.pessoas(nome) on update cascade on delete cascade,
  motivo     text not null check (length(trim(motivo)) between 3 and 160),
  criado_por text not null,
  criado_em  timestamptz not null default now()
);

create or replace function public.atencao_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'APONTADOR', 'COORDENADOR', 'ENCARREGADO'));
$$;

-- autor e hora vêm do servidor, nunca do navegador
create or replace function public.atencao_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select usuario into new.criado_por from public.perfis where user_id = auth.uid();
  new.criado_em := now();
  return new;
end;
$$;
drop trigger if exists atencao_autor on public.pessoas_atencao;
create trigger atencao_autor before insert or update of motivo on public.pessoas_atencao for each row execute function public.atencao_autor();

alter table public.pessoas_atencao enable row level security;
drop policy if exists atencao_equipe on public.pessoas_atencao;
create policy atencao_equipe on public.pessoas_atencao for all to authenticated using ((select public.atencao_pode())) with check ((select public.atencao_pode()));

revoke all on public.pessoas_atencao from anon, authenticated;
grant select, delete on public.pessoas_atencao to authenticated;
grant insert (nome, motivo), update (nome, motivo) on public.pessoas_atencao to authenticated;
revoke all on function public.atencao_pode(), public.atencao_autor() from public, anon;
grant execute on function public.atencao_pode() to authenticated;
