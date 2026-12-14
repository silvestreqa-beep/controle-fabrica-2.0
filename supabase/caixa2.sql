-- Caixa físico, parte 2: centro de custo, veículo, dinheiro a devolver, agenda e repetição, contagem, pedidos de reembolso e avisos.
-- Rodar no Supabase DEPOIS de caixa.sql, avisos.sql e administrativo.sql. Só cria ou amplia; não apaga lançamentos. Pode rodar duas vezes.
begin;

-- autor vindo do servidor; pelo painel do Supabase (importação) não há usuário
create or replace function public.caixa_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.criado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.criado_em := now();
  return new;
end;
$$;

-- ---- centro de custo (códigos da contabilidade; nome se completa depois) ----
create table if not exists public.caixa_centros (
  codigo    text primary key check (codigo ~ '^[0-9A-Z.\-]{1,20}$'),
  nome      text check (nome is null or length(trim(nome)) between 1 and 60),
  criado_em timestamptz not null default now()
);

-- ---- lançamento: campos novos ----
alter table public.caixa_lancamentos add column if not exists centro_custo  text;
alter table public.caixa_lancamentos add column if not exists veiculo       text;          -- placa ou código do veículo da Frota
alter table public.caixa_lancamentos add column if not exists devolver      boolean not null default false; -- dinheiro que precisa voltar (adiantamento, "devendo")
alter table public.caixa_lancamentos add column if not exists acerto_de     bigint references public.caixa_lancamentos (id); -- troco ou complemento de um adiantamento
alter table public.caixa_lancamentos add column if not exists acertado_em   timestamptz;
alter table public.caixa_lancamentos add column if not exists acertado_por  text;
alter table public.caixa_lancamentos add column if not exists acerto_gasto  numeric(12,2);
alter table public.caixa_lancamentos add column if not exists acerto_obs    text;
alter table public.caixa_lancamentos add column if not exists agenda_id     bigint;
alter table public.caixa_lancamentos add column if not exists pedido_id     bigint;
alter table public.caixa_lancamentos add column if not exists origem        text not null default 'APP';
alter table public.caixa_lancamentos add column if not exists item_planilha integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'caixa_lanc_origem') then
    alter table public.caixa_lancamentos add constraint caixa_lanc_origem check (origem in ('APP', 'PLANILHA', 'CONTAGEM'));
    alter table public.caixa_lancamentos add constraint caixa_lanc_devolver check (not devolver or tipo = 'SAIDA');
  end if;
end $$;
create index if not exists caixa_lanc_pendentes on public.caixa_lancamentos (id) where devolver and acertado_em is null;

-- saldo até uma data (para o saldo de cada linha da lista)
create or replace function public.caixa_saldo_ate(p_ate date) returns numeric
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(case when tipo = 'ENTRADA' then valor else -valor end), 0) from public.caixa_lancamentos where cancelado_em is null and data <= p_ate;
$$;

-- acerto de dinheiro adiantado: quanto foi gasto (com nota) e quanto voltou; sobra vira entrada, falta vira saída
create or replace function public.caixa_acertar(p_id bigint, p_gasto numeric, p_data date, p_obs text) returns void
language plpgsql security definer set search_path = public as $$
declare l public.caixa_lancamentos; v_dif numeric; v_usuario text;
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  if p_gasto is null or p_gasto < 0 then raise exception 'Informe quanto foi gasto (zero se nada).'; end if;
  select * into l from public.caixa_lancamentos where id = p_id for update;
  if not found or not l.devolver or l.cancelado_em is not null then raise exception 'Este lançamento não tem dinheiro a devolver.'; end if;
  if l.acertado_em is not null then raise exception 'Este adiantamento já foi acertado.'; end if;
  select usuario into v_usuario from public.perfis where user_id = auth.uid();
  v_dif := round(l.valor - p_gasto, 2);
  if v_dif <> 0 then
    insert into public.caixa_lancamentos (data, tipo, valor, favorecido, funcionario, obra, categoria, centro_custo, veiculo, descricao, acerto_de)
    values (coalesce(p_data, public.avisos_hoje()), case when v_dif > 0 then 'ENTRADA' else 'SAIDA' end, abs(v_dif), l.favorecido, l.funcionario, l.obra,
            case when v_dif > 0 then 'Devolução / troco' else l.categoria end, l.centro_custo, l.veiculo,
            case when v_dif > 0 then 'Devolveu o que sobrou do lançamento nº ' else 'Complemento do lançamento nº ' end || l.id, l.id);
  end if;
  update public.caixa_lancamentos set acertado_em = now(), acertado_por = v_usuario, acerto_gasto = round(p_gasto, 2), acerto_obs = left(nullif(trim(p_obs), ''), 200) where id = p_id;
end;
$$;

-- ---- agenda: pagamentos marcados e que se repetem ----
create table if not exists public.caixa_agenda (
  id           bigint generated always as identity primary key,
  proxima      date not null,
  repete       text not null default 'NAO' check (repete in ('NAO', 'SEMANAL', 'QUINZENAL', 'MENSAL')),
  tipo         text not null default 'SAIDA' check (tipo in ('ENTRADA', 'SAIDA')),
  valor        numeric(12,2) not null check (valor > 0),
  favorecido   text not null check (length(trim(favorecido)) between 1 and 80),
  funcionario  boolean not null default false,
  obra         text,
  categoria    text not null,
  centro_custo text,
  veiculo      text,
  descricao    text,
  ativo        boolean not null default true,
  criado_por   text not null,
  criado_em    timestamptz not null default now()
);
drop trigger if exists caixa_autor on public.caixa_agenda;
create trigger caixa_autor before insert on public.caixa_agenda for each row execute function public.caixa_autor();

-- paga itens da agenda de uma vez (lote): cada item com o valor e a data da hora; o que repete anda para a próxima data
create or replace function public.caixa_pagar_agenda(p_itens jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare i jsonb; a public.caixa_agenda; n integer := 0; v_data date; v_valor numeric;
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha ao menos um pagamento.'; end if;
  for i in select * from jsonb_array_elements(p_itens) loop
    select * into a from public.caixa_agenda where id = (i->>'id')::bigint and ativo for update;
    if not found then raise exception 'Um dos pagamentos não está mais na agenda. Atualize a tela.'; end if;
    v_data := coalesce((i->>'data')::date, public.avisos_hoje()); v_valor := coalesce((i->>'valor')::numeric, a.valor);
    if v_valor <= 0 then raise exception 'Valor inválido para %.', a.favorecido; end if;
    insert into public.caixa_lancamentos (data, tipo, valor, favorecido, funcionario, obra, categoria, centro_custo, veiculo, descricao, agenda_id)
    values (v_data, a.tipo, round(v_valor, 2), a.favorecido, a.funcionario, a.obra, a.categoria, a.centro_custo, a.veiculo, a.descricao, a.id);
    update public.caixa_agenda set ativo = repete <> 'NAO',
      proxima = case repete when 'SEMANAL' then proxima + 7 when 'QUINZENAL' then proxima + 15 when 'MENSAL' then (proxima + interval '1 month')::date else proxima end
     where id = a.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---- contagem do dinheiro ----
create table if not exists public.caixa_contagens (
  id         bigint generated always as identity primary key,
  contado    numeric(12,2) not null check (contado >= 0),
  saldo      numeric(12,2) not null,
  notas      jsonb not null default '{}' check (jsonb_typeof(notas) = 'object'), -- {"200": 3, "0.50": 4}
  obs        text,
  ajuste_id  bigint references public.caixa_lancamentos (id),
  criado_por text not null,
  criado_em  timestamptz not null default now()
);
create or replace function public.caixa_contar(p_contado numeric, p_notas jsonb, p_obs text, p_ajustar boolean) returns public.caixa_contagens
language plpgsql security definer set search_path = public as $$
declare v_saldo numeric; v_dif numeric; v_aj bigint; r public.caixa_contagens; v_usuario text;
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  if p_contado is null or p_contado < 0 then raise exception 'Informe quanto dinheiro foi contado.'; end if;
  select usuario into v_usuario from public.perfis where user_id = auth.uid();
  v_saldo := public.caixa_saldo(); v_dif := round(p_contado - v_saldo, 2);
  if p_ajustar and v_dif <> 0 then
    if length(trim(coalesce(p_obs, ''))) < 3 then raise exception 'Para acertar o saldo, explique a diferença.'; end if;
    insert into public.caixa_lancamentos (data, tipo, valor, favorecido, categoria, descricao, origem)
    values (public.avisos_hoje(), case when v_dif > 0 then 'ENTRADA' else 'SAIDA' end, abs(v_dif), 'Contagem do caixa', 'Ajuste de contagem', left(trim(p_obs), 200), 'CONTAGEM')
    returning id into v_aj;
  end if;
  insert into public.caixa_contagens (contado, saldo, notas, obs, ajuste_id, criado_por)
  values (round(p_contado, 2), v_saldo, coalesce(p_notas, '{}'), left(nullif(trim(p_obs), ''), 200), v_aj, coalesce(v_usuario, 'sistema')) returning * into r;
  return r;
end;
$$;

-- ---- pedidos de reembolso: qualquer usuário pede; ADMIN e ADMINISTRATIVO decidem; quem tem o caixa paga ----
create table if not exists public.caixa_pedidos (
  id            bigint generated always as identity primary key,
  usuario       text not null,                       -- quem pediu (do servidor)
  nome          text not null check (length(trim(nome)) between 2 and 80), -- quem recebe o dinheiro
  valor         numeric(12,2) not null check (valor > 0 and valor <= 100000),
  data_gasto    date not null,
  descricao     text not null check (length(trim(descricao)) between 3 and 300),
  obra          text,
  veiculo       text,
  categoria     text,
  foto          text check (foto is null or (foto like 'data:%' and length(foto) <= 1500000)), -- foto ou PDF da nota, já compactada no aparelho
  status        text not null default 'PENDENTE' check (status in ('PENDENTE', 'APROVADO', 'RECUSADO', 'PAGO')),
  decidido_por  text,
  decidido_em   timestamptz,
  motivo        text,
  lancamento_id bigint references public.caixa_lancamentos (id),
  criado_em     timestamptz not null default now()
);
alter table public.caixa_pedidos add column if not exists tem_foto boolean generated always as (foto is not null) stored;
create index if not exists caixa_pedidos_status on public.caixa_pedidos (status, criado_em desc);
create or replace function public.caixa_eu() returns text language sql stable security definer set search_path = public as $$
  select usuario from public.perfis where user_id = auth.uid() and ativo and perfil <> 'VISITANTE';
$$;
create or replace function public.caixa_pedido_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.usuario := public.caixa_eu();
  if new.usuario is null then raise exception 'Entre com seu usuário para pedir reembolso.'; end if;
  new.status := 'PENDENTE'; new.decidido_por := null; new.decidido_em := null; new.motivo := null; new.lancamento_id := null; new.criado_em := now();
  return new;
end;
$$;
drop trigger if exists caixa_pedido_novo on public.caixa_pedidos;
create trigger caixa_pedido_novo before insert on public.caixa_pedidos for each row execute function public.caixa_pedido_novo();

-- ---- avisos do caixa no sino (grupos e tipos novos) ----
create or replace function public.caixa_brl(v numeric) returns text language sql immutable as $$ select 'R$ ' || replace(to_char(v, 'FM999999990.00'), '.', ',') $$;
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.avisos'::regclass and contype = 'c' and (pg_get_constraintdef(oid) like '%grupo%' or pg_get_constraintdef(oid) like '%tipo%') loop
    execute format('alter table public.avisos drop constraint %I', c);
  end loop;
end $$;
alter table public.avisos add constraint avisos_grupo_check check (grupo in ('PESSOAS', 'FROTA', 'CAIXA', 'APROVA', 'USUARIO'));
alter table public.avisos add constraint avisos_tipo_check check (tipo in ('CONTRATACAO', 'DESLIGADO', 'PRESO', 'VEICULO_NOVO', 'VEICULO_VENDIDO', 'DEFEITO', 'MANUTENCAO',
  'CONTAGEM', 'A_PAGAR', 'PEDIDO_NOVO', 'PEDIDO_APROVADO', 'PEDIDO_RECUSADO', 'PEDIDO_PAGO'));
-- CAIXA = quem tem o caixa; APROVA = ADMIN e ADMINISTRATIVO; USUARIO = só a pessoa do campo alvo
create or replace function public.avisos_pode(p_grupo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.ativo and (
    (p_grupo in ('PESSOAS', 'FROTA') and p.perfil in ('ADMIN', 'ENGENHARIA', 'COORDENADOR'))
    or (p_grupo = 'PESSOAS' and p.perfil = 'APONTADOR')
    or (p_grupo = 'FROTA' and public.caixa_pode())
    or (p_grupo = 'CAIXA' and public.caixa_pode())
    or (p_grupo = 'APROVA' and p.perfil in ('ADMIN', 'ADMINISTRATIVO'))));
$$;
drop policy if exists avisos_ler on public.avisos;
create policy avisos_ler on public.avisos for select to authenticated
  using (public.avisos_pode(grupo) or (grupo = 'USUARIO' and split_part(alvo, '#', 1) = (select public.caixa_eu())));

create or replace function public.caixa_avisar(p_grupo text, p_tipo text, p_alvo text, p_data date, p_nome text, p_detalhe text) returns void
language sql security definer set search_path = public as $$
  insert into public.avisos (grupo, tipo, alvo, data_ref, nome, detalhe, criado_por)
  values (p_grupo, p_tipo, p_alvo, p_data, p_nome, coalesce(p_detalhe, ''), (select usuario from public.perfis where user_id = auth.uid()))
  on conflict (tipo, alvo, data_ref) do nothing;
$$;
-- chamado ao buscar avisos: cria (uma vez) o lembrete da contagem semanal e os pagamentos do dia
create or replace function public.caixa_lembretes() returns void
language plpgsql security definer set search_path = public as $$
declare v_hoje date := public.avisos_hoje(); v_ult timestamptz; a record;
begin
  if not public.caixa_pode() then return; end if;
  select max(criado_em) into v_ult from public.caixa_contagens;
  if v_ult is null or v_ult < now() - interval '7 days' then
    perform public.caixa_avisar('CAIXA', 'CONTAGEM', 'CAIXA', date_trunc('week', v_hoje)::date, 'Contar o dinheiro do caixa',
      case when v_ult is null then 'Nenhuma contagem registrada ainda.' else 'Última contagem em ' || to_char(v_ult at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.' end);
  end if;
  for a in select * from public.caixa_agenda where ativo and proxima <= v_hoje loop
    perform public.caixa_avisar('CAIXA', 'A_PAGAR', 'AG' || a.id, a.proxima, a.favorecido,
      public.caixa_brl(a.valor) || ' · ' || a.categoria || coalesce(' · ' || nullif(a.descricao, ''), ''));
  end loop;
end;
$$;

create or replace function public.caixa_pedido_aviso() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.caixa_avisar('APROVA', 'PEDIDO_NOVO', 'PD' || new.id, public.avisos_hoje(), new.nome,
    public.caixa_brl(new.valor) || ' · ' || left(new.descricao, 120) || ' · pedido por ' || new.usuario);
  return new;
end;
$$;
drop trigger if exists caixa_pedido_aviso on public.caixa_pedidos;
create trigger caixa_pedido_aviso after insert on public.caixa_pedidos for each row execute function public.caixa_pedido_aviso();

create or replace function public.caixa_decidir_pedido(p_id bigint, p_aprovar boolean, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.caixa_pedidos; v_usuario text;
begin
  if not public.adm_pode() then raise exception 'Só ADMIN ou ADMINISTRATIVO decidem pedidos de reembolso.'; end if;
  if not p_aprovar and length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da recusa.'; end if;
  select usuario into v_usuario from public.perfis where user_id = auth.uid();
  update public.caixa_pedidos set status = case when p_aprovar then 'APROVADO' else 'RECUSADO' end, decidido_por = v_usuario, decidido_em = now(), motivo = left(nullif(trim(p_motivo), ''), 200)
   where id = p_id and status = 'PENDENTE' returning * into p;
  if not found then raise exception 'Este pedido já foi decidido. Atualize a tela.'; end if;
  perform public.caixa_avisar('USUARIO', case when p_aprovar then 'PEDIDO_APROVADO' else 'PEDIDO_RECUSADO' end, p.usuario || '#' || p.id, public.avisos_hoje(), 'Reembolso de ' || p.nome,
    public.caixa_brl(p.valor) || ' · ' || left(p.descricao, 100) || coalesce(' · motivo: ' || p.motivo, ''));
end;
$$;

create or replace function public.caixa_pagar_pedido(p_id bigint, p_data date, p_centro text) returns bigint
language plpgsql security definer set search_path = public as $$
declare p public.caixa_pedidos; v_lanc bigint;
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  select * into p from public.caixa_pedidos where id = p_id for update;
  if not found or p.status <> 'APROVADO' then raise exception 'Só um pedido aprovado e ainda não pago pode ser pago.'; end if;
  insert into public.caixa_lancamentos (data, tipo, valor, favorecido, funcionario, obra, categoria, centro_custo, veiculo, descricao, pedido_id)
  values (coalesce(p_data, public.avisos_hoje()), 'SAIDA', p.valor, p.nome, exists (select 1 from public.pessoas where nome = p.nome), p.obra, coalesce(nullif(p.categoria, ''), 'Reembolso'),
          nullif(trim(p_centro), ''), p.veiculo, 'Reembolso (pedido nº ' || p.id || '): ' || p.descricao, p.id)
  returning id into v_lanc;
  update public.caixa_pedidos set status = 'PAGO', lancamento_id = v_lanc where id = p_id;
  perform public.caixa_avisar('USUARIO', 'PEDIDO_PAGO', p.usuario || '#' || p.id, public.avisos_hoje(), 'Reembolso de ' || p.nome,
    public.caixa_brl(p.valor) || ' · pago pelo caixa');
  return v_lanc;
end;
$$;

-- ---- categorias de entrada usadas na planilha ----
insert into public.caixa_categorias (tipo, nome)
select x.tipo, x.nome from (values ('ENTRADA', 'Saque do banco'), ('ENTRADA', 'Transferência interna'), ('SAIDA', 'Complemento de salário'), ('SAIDA', 'Reembolso'), ('SAIDA', 'Passagem / Uber')) x(tipo, nome)
where not exists (select 1 from public.caixa_categorias c where c.tipo = x.tipo and lower(c.nome) = lower(x.nome));

-- ---- acesso ----
alter table public.caixa_centros enable row level security;
alter table public.caixa_agenda enable row level security;
alter table public.caixa_contagens enable row level security;
alter table public.caixa_pedidos enable row level security;
drop policy if exists caixa_centros_todos on public.caixa_centros;
create policy caixa_centros_todos on public.caixa_centros for all to authenticated using ((select public.caixa_pode())) with check ((select public.caixa_pode()));
drop policy if exists caixa_agenda_todos on public.caixa_agenda;
create policy caixa_agenda_todos on public.caixa_agenda for all to authenticated using ((select public.caixa_pode())) with check ((select public.caixa_pode()));
drop policy if exists caixa_contagens_ler on public.caixa_contagens;
create policy caixa_contagens_ler on public.caixa_contagens for select to authenticated using ((select public.caixa_pode()));
drop policy if exists caixa_pedidos_ler on public.caixa_pedidos;
create policy caixa_pedidos_ler on public.caixa_pedidos for select to authenticated
  using (usuario = (select public.caixa_eu()) or (select public.adm_pode()) or (select public.caixa_pode()));
drop policy if exists caixa_pedidos_pedir on public.caixa_pedidos;
create policy caixa_pedidos_pedir on public.caixa_pedidos for insert to authenticated with check ((select public.caixa_eu()) is not null);
drop policy if exists caixa_pedidos_desistir on public.caixa_pedidos;
create policy caixa_pedidos_desistir on public.caixa_pedidos for delete to authenticated using (usuario = (select public.caixa_eu()) and status = 'PENDENTE');

revoke all on public.caixa_centros, public.caixa_agenda, public.caixa_contagens, public.caixa_pedidos from anon, authenticated;
grant select, insert, update, delete on public.caixa_centros to authenticated;
grant select, delete on public.caixa_agenda to authenticated;
grant insert (proxima, repete, tipo, valor, favorecido, funcionario, obra, categoria, centro_custo, veiculo, descricao),
      update (proxima, repete, tipo, valor, favorecido, funcionario, obra, categoria, centro_custo, veiculo, descricao, ativo) on public.caixa_agenda to authenticated;
grant select on public.caixa_contagens to authenticated;
grant select, delete on public.caixa_pedidos to authenticated;
grant insert (nome, valor, data_gasto, descricao, obra, veiculo, categoria, foto) on public.caixa_pedidos to authenticated;
grant insert (centro_custo, veiculo, devolver) on public.caixa_lancamentos to authenticated;

revoke all on function public.caixa_saldo_ate(date), public.caixa_acertar(bigint, numeric, date, text), public.caixa_pagar_agenda(jsonb), public.caixa_contar(numeric, jsonb, text, boolean),
  public.caixa_eu(), public.caixa_pedido_novo(), public.caixa_avisar(text, text, text, date, text, text), public.caixa_lembretes(), public.caixa_pedido_aviso(),
  public.caixa_decidir_pedido(bigint, boolean, text), public.caixa_pagar_pedido(bigint, date, text), public.caixa_autor(), public.caixa_brl(numeric) from public, anon, authenticated;
grant execute on function public.caixa_saldo_ate(date), public.caixa_acertar(bigint, numeric, date, text), public.caixa_pagar_agenda(jsonb), public.caixa_contar(numeric, jsonb, text, boolean),
  public.caixa_eu(), public.caixa_lembretes(), public.caixa_decidir_pedido(bigint, boolean, text), public.caixa_pagar_pedido(bigint, date, text), public.avisos_pode(text) to authenticated;

commit;
