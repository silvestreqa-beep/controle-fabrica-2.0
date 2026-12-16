-- DDS · Diálogo Diário de Segurança (módulo Segurança do Trabalho)
-- Rodar DEPOIS de supabase/seguranca.sql (usa seg_pode, seg_ver e seg_autor). Pode rodar de novo: não apaga nada.
-- Quem grava: ADMIN e SEGURANCA. Quem vê: também o ADMINISTRATIVO (igual ao resto da Segurança).
begin;

create table if not exists public.seg_dds (
  uid            uuid primary key,                                                -- criado no aparelho: o mesmo DDS guardado sem internet nunca entra em dobro
  data           date not null,
  hora_inicio    time,
  hora_fim       time,
  local          text check (length(local) <= 80),                                -- frente, setor ou obra
  conduzido_por  text not null check (length(trim(conduzido_por)) between 2 and 120),
  tema           text not null check (length(trim(tema)) between 2 and 160),
  resumo         text check (length(resumo) <= 2000),
  riscos         text check (length(riscos) <= 2000),                             -- riscos, quase-acidentes e sugestões que a equipe levantou
  equipes        text[] not null default '{}',
  presentes      text[] not null default '{}' check (cardinality(presentes) <= 500),
  ausentes       text[] not null default '{}' check (cardinality(ausentes) <= 500), -- da(s) equipe(s) chamada(s), quem não participou
  foto           text check (length(foto) <= 700000),                             -- foto do grupo, já compactada (data:image/...)
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  check (hora_fim is null or hora_inicio is null or hora_fim >= hora_inicio),
  check (foto is null or foto like 'data:image/%')
);
alter table public.seg_dds add column if not exists tem_foto boolean generated always as (foto is not null) stored; -- a lista não precisa baixar a foto
create index if not exists seg_dds_data on public.seg_dds (data);

drop trigger if exists seg_autor on public.seg_dds;
create trigger seg_autor before insert or update on public.seg_dds for each row execute function public.seg_autor();
alter table public.seg_dds enable row level security;
drop policy if exists seg_ler on public.seg_dds;
create policy seg_ler on public.seg_dds for select to authenticated using ((select public.seg_ver()));
drop policy if exists seg_gravar on public.seg_dds;
create policy seg_gravar on public.seg_dds for all to authenticated using ((select public.seg_pode())) with check ((select public.seg_pode()));
revoke all on public.seg_dds from public, anon, authenticated;
grant select, insert, update, delete on public.seg_dds to authenticated;

commit;
