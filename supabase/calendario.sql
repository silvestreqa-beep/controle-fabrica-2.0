-- CALENDÁRIO DA EMPRESA: eventos, feriados da cidade/estado, pontes e datas importantes, para todos os usuários verem.
-- Rodar no Supabase (SQL Editor > New query > colar > Run) DEPOIS de supabase/administrativo.sql. Pode rodar de novo.
-- Feriados nacionais NÃO ficam aqui: o programa calcula sozinho (calendario.js).
-- Quem vê: todos os usuários ativos, menos VISITANTE. Quem cadastra: ADMIN e ADMINISTRATIVO (cal_pode: para dar a outro perfil, mude só ela).
-- Obras (vem do Comercial, só propostas APROVADAS): assinatura do contrato, previsão de início e itens do kick-off ainda pendentes; só data e nome da obra, sem valores nem cliente.
-- Aniversários: só nome, dia e mês dos funcionários ativos (nunca o ano nem a idade), por uma função que não abre o cadastro.
begin;

create table if not exists public.calendario_eventos (
  id             bigint generated always as identity primary key,
  titulo         text not null check (length(trim(titulo)) between 2 and 120),
  tipo           text not null default 'EVENTO' check (tipo in ('EVENTO', 'FERIADO', 'PONTE', 'SEGURANCA', 'PRAZO')),
  inicio         date not null,
  fim            date,                                                   -- vazio = um dia só
  dia_parado     boolean not null default false,                         -- fábrica não trabalha
  anual          boolean not null default false,                         -- repete todo ano no mesmo dia (ex.: aniversário da cidade)
  local          text check (length(local) <= 80),
  obs            text check (length(obs) <= 500),
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  check (fim is null or fim >= inicio),
  check (not anual or fim is null or fim - inicio < 366)
);
create index if not exists calendario_eventos_inicio on public.calendario_eventos (inicio);
-- horário do evento (opcional; vazio = dia inteiro). Pode rodar de novo: não mexe no que já existe.
alter table public.calendario_eventos add column if not exists hora_inicio time;
alter table public.calendario_eventos add column if not exists hora_fim time;
alter table public.calendario_eventos drop constraint if exists calendario_eventos_hora_chk;
alter table public.calendario_eventos add constraint calendario_eventos_hora_chk
  check ((hora_fim is null or hora_inicio is not null) and (hora_fim is null or (fim is not null and fim > inicio) or hora_fim >= hora_inicio));

create or replace function public.cal_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil <> 'VISITANTE');
$$;
create or replace function public.cal_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'ADMINISTRATIVO'));
$$;

-- quem gravou vem do servidor, não do navegador
create or replace function public.cal_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
drop trigger if exists cal_autor on public.calendario_eventos;
create trigger cal_autor before insert or update on public.calendario_eventos for each row execute function public.cal_autor();

alter table public.calendario_eventos enable row level security;
drop policy if exists cal_ler on public.calendario_eventos;
create policy cal_ler on public.calendario_eventos for select to authenticated using ((select public.cal_ver()));
drop policy if exists cal_gravar on public.calendario_eventos;
create policy cal_gravar on public.calendario_eventos for all to authenticated using ((select public.cal_pode())) with check ((select public.cal_pode()));
revoke all on public.calendario_eventos from public, anon, authenticated;
grant select, insert, update, delete on public.calendario_eventos to authenticated;

-- aniversários: só o necessário para o calendário
create or replace function public.cal_aniversarios()
returns table (nome text, dia int, mes int)
language sql stable security definer set search_path = public as $$
  select p.nome, extract(day from r.data_nascimento)::int, extract(month from r.data_nascimento)::int
  from public.pessoas p join public.rh_pessoas r on r.nome = p.nome
  where public.cal_ver() and coalesce(p.ativo, true) and r.data_nascimento is not null
  order by 3, 2, 1;
$$;

-- datas das obras para o calendário: o Comercial continua fechado; daqui só sai o necessário
create or replace function public.cal_comercial()
returns table (data date, tipo text, titulo text, obra text)
language sql stable security definer set search_path = public as $$
  with p as (select id, coalesce(nullif(trim(obra_abrev), ''), obra) as obra, previsao_inicio::text as inicio from public.com_propostas where status = 'APROVADA' and public.cal_ver()),
  -- as datas podem estar gravadas como texto: só entra o que for AAAA-MM-DD (o resto fica de fora, sem quebrar o calendário)
  t(data, tipo, titulo, obra) as (
    select d.data::text, 'CONTRATO', 'Assinatura do contrato', p.obra from public.com_documentos d join p on p.id = d.id_proposta where d.tipo = 'CONTRATO'
    union all select p.inicio, 'INICIO', 'Início da obra', p.obra from p
    union all select k.prazo::text, 'KICKOFF', 'Kick-off: ' || k.item, p.obra from public.com_kickoff k join p on p.id = k.id_proposta where coalesce(k.status, '') <> 'FEITO')
  select left(data, 10)::date, tipo, titulo, obra from t where data ~ '^\d{4}-\d{2}-\d{2}'
  order by 1;
$$;

revoke all on function public.cal_ver(), public.cal_pode(), public.cal_autor(), public.cal_aniversarios(), public.cal_comercial() from public, anon;
grant execute on function public.cal_ver(), public.cal_pode(), public.cal_aniversarios(), public.cal_comercial() to authenticated;

commit;
