-- DOCUMENTOS DA OBRA: ART (Engenharia) e carta traço (Qualidade), com o arquivo em PDF ou foto.
-- Rodar no Supabase (SQL Editor) ANTES de publicar o programa novo. Só cria objetos novos; pode rodar de novo.
-- ART:         grava ADMIN e ENGENHARIA; vê também o Administrativo.
-- Carta traço: grava ADMIN e QUALIDADE;  vê também o Administrativo.
begin;

create or replace function public.obra_doc_pode(p_tipo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo
    and (perfil = 'ADMIN' or (p_tipo = 'ART' and perfil = 'ENGENHARIA') or (p_tipo = 'CARTA_TRACO' and perfil = 'QUALIDADE')));
$$;
create or replace function public.obra_doc_ver(p_tipo text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_doc_pode(p_tipo) or exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMINISTRATIVO', 'COORD_ADM'));
$$;

create table if not exists public.obra_documentos (
  id           bigint generated always as identity primary key,
  tipo         text not null check (tipo in ('ART', 'CARTA_TRACO')),
  obra         text not null check (length(trim(obra)) between 1 and 40),
  numero       text not null check (length(trim(numero)) between 1 and 60),
  rev          text not null default '' check (length(rev) <= 10),
  status       text not null default 'ATIVA' check (status in ('ATIVA', 'BAIXADA', 'CANCELADA', 'SUBSTITUIDA')),
  empresa      text check (length(empresa) <= 120),       -- ART: empresa contratada; carta traço: concreteira
  data         date,                                      -- registro da ART ou emissão da carta
  obs          text check (length(obs) <= 500),
  -- ART
  atividade    text check (atividade in ('PROJETO', 'FABRICACAO', 'MONTAGEM', 'PROJETO_EXECUCAO', 'OUTRA')),
  responsavel  text check (length(responsavel) <= 120),
  registro     text check (length(registro) <= 40),       -- CREA
  inicio       date,
  fim          date,
  assinada     boolean not null default false,
  baixa_em     date,
  -- carta traço (por m³)
  fck          numeric(5,1) check (fck between 5 and 150),
  cimento      numeric(6,1) check (cimento between 50 and 1000),
  cimento_tipo text check (length(cimento_tipo) <= 80),
  agua         numeric(6,1) check (agua between 20 and 500),
  ac           numeric(4,2) check (ac between 0.15 and 1.5),
  slump        text check (length(slump) <= 40),
  r7           numeric(5,1) check (r7 between 0 and 200),
  r28          numeric(5,1) check (r28 between 0 and 200),
  arquivo_nome text check (length(arquivo_nome) <= 200),
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio),
  check (tipo <> 'ART' or (atividade is not null and fim is not null and status <> 'SUBSTITUIDA')),
  check (tipo <> 'CARTA_TRACO' or (fck is not null and status in ('ATIVA', 'SUBSTITUIDA'))),
  check (status <> 'BAIXADA' or baixa_em is not null),
  unique (tipo, obra, numero, rev)
);
-- arquivo à parte, para a lista continuar leve (PDF ou imagem, até 4 MB)
create table if not exists public.obra_documentos_arq (
  id_documento bigint primary key references public.obra_documentos(id) on delete cascade,
  dados text not null check (length(dados) <= 5700000 and left(dados, 40) ~ '^data:(application/pdf|image/(jpeg|png|webp));base64,')
);

create or replace function public.obra_doc_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.tipo <> old.tipo then raise exception 'O tipo do documento não pode mudar.'; end if;
  new.obra := upper(trim(new.obra)); new.numero := trim(new.numero);
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
drop trigger if exists obra_doc_autor on public.obra_documentos;
create trigger obra_doc_autor before insert or update on public.obra_documentos for each row execute function public.obra_doc_autor();

alter table public.obra_documentos enable row level security;
alter table public.obra_documentos_arq enable row level security;
drop policy if exists obra_doc_ler on public.obra_documentos;
create policy obra_doc_ler on public.obra_documentos for select to authenticated using (public.obra_doc_ver(tipo));
drop policy if exists obra_doc_gravar on public.obra_documentos;
create policy obra_doc_gravar on public.obra_documentos for all to authenticated using (public.obra_doc_pode(tipo)) with check (public.obra_doc_pode(tipo));
drop policy if exists obra_doc_arq_ler on public.obra_documentos_arq; -- vê o arquivo quem vê o documento
create policy obra_doc_arq_ler on public.obra_documentos_arq for select to authenticated using (exists (select 1 from public.obra_documentos d where d.id = id_documento));
drop policy if exists obra_doc_arq_gravar on public.obra_documentos_arq;
create policy obra_doc_arq_gravar on public.obra_documentos_arq for all to authenticated
  using (exists (select 1 from public.obra_documentos d where d.id = id_documento and public.obra_doc_pode(d.tipo)))
  with check (exists (select 1 from public.obra_documentos d where d.id = id_documento and public.obra_doc_pode(d.tipo)));
revoke all on public.obra_documentos, public.obra_documentos_arq from public, anon, authenticated;
grant select, insert, update, delete on public.obra_documentos, public.obra_documentos_arq to authenticated;

-- grava os dados e o arquivo juntos: tudo ou nada. Sem p_dados, o arquivo que já existe continua.
create or replace function public.obra_doc_salvar(p jsonb, p_dados text default null) returns bigint
language plpgsql security invoker set search_path = public as $$
declare r public.obra_documentos := jsonb_populate_record(null::public.obra_documentos, p); v_id bigint;
begin
  if p_dados is not null and coalesce(trim(r.arquivo_nome), '') = '' then raise exception 'Falta o nome do arquivo.'; end if;
  if r.id is null then
    insert into obra_documentos (tipo, obra, numero, rev, status, empresa, data, obs, atividade, responsavel, registro, inicio, fim, assinada, baixa_em, fck, cimento, cimento_tipo, agua, ac, slump, r7, r28, arquivo_nome)
    values (r.tipo, r.obra, r.numero, coalesce(r.rev, ''), coalesce(r.status, 'ATIVA'), r.empresa, r.data, r.obs, r.atividade, r.responsavel, r.registro, r.inicio, r.fim, coalesce(r.assinada, false), r.baixa_em,
      r.fck, r.cimento, r.cimento_tipo, r.agua, r.ac, r.slump, r.r7, r.r28, case when p_dados is not null then r.arquivo_nome end)
    returning id into v_id;
  else
    update obra_documentos d set tipo = r.tipo, obra = r.obra, numero = r.numero, rev = coalesce(r.rev, ''), status = coalesce(r.status, 'ATIVA'), empresa = r.empresa, data = r.data, obs = r.obs,
      atividade = r.atividade, responsavel = r.responsavel, registro = r.registro, inicio = r.inicio, fim = r.fim, assinada = coalesce(r.assinada, false), baixa_em = r.baixa_em,
      fck = r.fck, cimento = r.cimento, cimento_tipo = r.cimento_tipo, agua = r.agua, ac = r.ac, slump = r.slump, r7 = r.r7, r28 = r.r28,
      arquivo_nome = case when p_dados is not null then r.arquivo_nome else d.arquivo_nome end
    where d.id = r.id returning d.id into v_id;
    if v_id is null then raise exception 'Documento não encontrado ou sem permissão para alterar.'; end if;
  end if;
  if p_dados is not null then
    insert into obra_documentos_arq (id_documento, dados) values (v_id, p_dados) on conflict (id_documento) do update set dados = excluded.dados;
  end if;
  return v_id;
end;
$$;

-- fim do prazo das ARTs em aberto, para o Calendário da empresa
create or replace function public.obra_doc_calendario() returns table (data date, tipo text, titulo text, obra text)
language sql stable security invoker set search_path = public as $$
  select d.fim, 'ART', 'Fim do prazo da ART ' || d.numero, d.obra from public.obra_documentos d where d.tipo = 'ART' and d.status = 'ATIVA' order by 1;
$$;

revoke all on function public.obra_doc_pode(text), public.obra_doc_ver(text), public.obra_doc_autor(), public.obra_doc_salvar(jsonb, text), public.obra_doc_calendario() from public, anon, authenticated;
grant execute on function public.obra_doc_pode(text), public.obra_doc_ver(text), public.obra_doc_salvar(jsonb, text), public.obra_doc_calendario() to authenticated;

commit;
