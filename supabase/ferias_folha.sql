-- Férias › Controle da folha: uma linha por período aquisitivo, como na planilha de controle de férias das empresas do grupo.
-- Rodar no Supabase (SQL Editor > New query > colar > Run) DEPOIS de supabase/ferias.sql e supabase/administrativo.sql. Pode rodar de novo.
-- Quem lê e grava: ferias_pode() (ADMIN e ADMINISTRATIVO). O nome não é ligado à tabela pessoas: há gente só na folha.
begin;

create table if not exists public.ferias_folha (
  id            bigint generated always as identity primary key,
  empresa       text not null check (length(trim(empresa)) between 1 and 40),
  matricula     text check (length(matricula) <= 20),
  nome          text not null check (length(trim(nome)) between 2 and 120),  -- como no programa (casa com Pessoas)
  nome_folha    text not null check (length(trim(nome_folha)) between 2 and 120), -- como na planilha (casa a importação)
  admissao      date,
  aq_inicio     date not null,
  aq_fim        date not null,
  direito       numeric(4,1) check (direito between 0 and 30),            -- dias de direito informados pela folha (proporcional)
  gozados       numeric(4,1) not null default 0 check (gozados between 0 and 30),
  restantes     numeric(4,1) not null default 0 check (restantes between 0 and 30),
  faltas        integer not null default 0 check (faltas between 0 and 366),
  limite        date,                                                      -- último dia para começar as férias
  mes           date check (mes = date_trunc('month', mes)::date),       -- mês escolhido (dia 1)
  inicio        date,
  fim           date,
  status        text check (status in ('Pendente', 'Programado', 'Confirmado', 'Gozado')),
  abono         boolean,
  obs           text check (length(obs) <= 300),
  ativo         boolean not null default true,                            -- falso: saiu da empresa (o histórico fica)
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  check (aq_fim >= aq_inicio),
  check (fim is null or inicio is null or fim >= inicio),
  unique (nome_folha, aq_inicio)
);
create index if not exists ferias_folha_nome on public.ferias_folha (nome);

-- quem gravou vem do servidor, não do navegador
create or replace function public.ferias_folha_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
drop trigger if exists ferias_folha_autor on public.ferias_folha;
create trigger ferias_folha_autor before insert or update on public.ferias_folha for each row execute function public.ferias_folha_autor();
revoke all on function public.ferias_folha_autor() from public, anon, authenticated;

alter table public.ferias_folha enable row level security;
drop policy if exists ferias_folha_adm on public.ferias_folha;
create policy ferias_folha_adm on public.ferias_folha for all to authenticated using (public.ferias_pode()) with check (public.ferias_pode());
revoke all on public.ferias_folha from public, anon, authenticated;
grant select, insert, update, delete on public.ferias_folha to authenticated;

commit;
