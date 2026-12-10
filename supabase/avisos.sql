-- Avisos de pessoas e de frota — Controle Fábrica 2.0.
-- Rodar UMA vez no Supabase, DEPOIS de caixa.sql (usa a lista caixa_acessos): SQL Editor > New query > colar > Run.
-- Só cria objetos novos. O aviso nasce no banco, a partir do que é salvo em qualquer tela; se ele falhar, o salvamento continua.
-- Quem recebe: PESSOAS = ADMIN, ENGENHARIA, COORDENADOR, APONTADOR
--              FROTA   = ADMIN, ENGENHARIA, COORDENADOR e os administrativos (liberados em Administração › Caixa › Quem acessa)

create table if not exists public.avisos (
  id         bigint generated always as identity primary key,
  grupo      text not null check (grupo in ('PESSOAS', 'FROTA')),
  tipo       text not null check (tipo in ('CONTRATACAO', 'DESLIGADO', 'PRESO', 'VEICULO_NOVO', 'VEICULO_VENDIDO', 'DEFEITO', 'MANUTENCAO')),
  alvo       text not null, -- nome da pessoa ou id do veículo
  data_ref   date not null,
  nome       text not null,
  detalhe    text not null default '',
  criado_por text,
  criado_em  timestamptz not null default now(),
  unique (tipo, alvo, data_ref) -- salvar de novo o mesmo dia não repete o aviso
);
create index if not exists avisos_criado on public.avisos (criado_em desc);

create table if not exists public.avisos_lidos (
  aviso_id bigint not null references public.avisos(id) on delete cascade,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lido_em  timestamptz not null default now(),
  primary key (aviso_id, user_id)
);

create or replace function public.avisos_pode(p_grupo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.ativo and (
    p.perfil in ('ADMIN', 'ENGENHARIA', 'COORDENADOR')
    or (p_grupo = 'PESSOAS' and p.perfil = 'APONTADOR')
    or (p_grupo = 'FROTA' and p.perfil <> 'VISITANTE' and exists (select 1 from public.caixa_acessos a where a.user_id = p.user_id))));
$$;

-- avisos dos últimos 30 dias do usuário, com a marca de lido; os não lidos primeiro
create or replace function public.meus_avisos()
returns table (id bigint, grupo text, tipo text, nome text, detalhe text, data_ref date, criado_por text, criado_em timestamptz, lido boolean)
language sql stable security invoker set search_path = public as $$
  select a.id, a.grupo, a.tipo, a.nome, a.detalhe, a.data_ref, a.criado_por, a.criado_em, l.aviso_id is not null
    from public.avisos a left join public.avisos_lidos l on l.aviso_id = a.id and l.user_id = auth.uid()
   where a.criado_em > now() - interval '30 days'
   order by (l.aviso_id is not null), a.id desc limit 100;
$$;

create or replace function public.avisos_gravar(p_grupo text, p_tipo text, p_alvo text, p_data date, p_nome text, p_detalhe text) returns void
language sql security definer set search_path = public as $$
  insert into public.avisos (grupo, tipo, alvo, data_ref, nome, detalhe, criado_por)
  values (p_grupo, p_tipo, p_alvo, p_data, p_nome, coalesce(p_detalhe, ''), (select usuario from public.perfis where user_id = auth.uid()))
  on conflict (tipo, alvo, data_ref) do nothing;
$$;
create or replace function public.avisos_hoje() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- ---- pessoas: contratação (cadastro novo ou volta ao quadro) e desligamento ----
create or replace function public.avisos_pessoa() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_detalhe text; v_hoje date := public.avisos_hoje();
begin
  v_detalhe := concat_ws(' · ', nullif(new.funcao, ''), nullif(new.empresa, ''), nullif(new.tc, ''));
  if tg_op = 'INSERT' then
    if new.ativo is distinct from false then perform public.avisos_gravar('PESSOAS', 'CONTRATACAO', new.nome, v_hoje, new.nome, v_detalhe); end if;
  elsif new.ativo is false then
    perform public.avisos_gravar('PESSOAS', 'DESLIGADO', new.nome, coalesce(new.desligado_em, v_hoje), new.nome, v_detalhe);
  else -- reativado: se o desligamento era recente, foi engano e o aviso sai; senão, a pessoa voltou ao quadro
    delete from public.avisos where tipo = 'DESLIGADO' and alvo = new.nome and criado_em > now() - interval '7 days';
    if not found then perform public.avisos_gravar('PESSOAS', 'CONTRATACAO', new.nome, v_hoje, new.nome, concat_ws(' · ', 'Voltou ao quadro', nullif(v_detalhe, ''))); end if;
  end if;
  return null;
exception when others then raise warning 'avisos_pessoa: %', sqlerrm; return null;
end;
$$;
drop trigger if exists avisos_pessoa_nova on public.pessoas;
create trigger avisos_pessoa_nova after insert on public.pessoas for each row execute function public.avisos_pessoa();
drop trigger if exists avisos_pessoa_ativo on public.pessoas;
create trigger avisos_pessoa_ativo after update on public.pessoas for each row
  when (coalesce(old.ativo, true) is distinct from coalesce(new.ativo, true)) execute function public.avisos_pessoa();

-- ---- apontamento: PRESO (avisa quando passa a estar, não a cada dia) ----
create or replace function public.avisos_apontamento() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_antes boolean;
begin
  if tg_op = 'DELETE' then
    delete from public.avisos where tipo = 'PRESO' and alvo = old.nome and data_ref = old.data; return null;
  end if;
  if 'PRESO' not in (coalesce(new.manha, ''), coalesce(new.tarde, '')) then -- corrigido: o aviso sai
    delete from public.avisos where tipo = 'PRESO' and alvo = new.nome and data_ref = new.data; return null;
  end if;
  if new.data < public.avisos_hoje() - 15 then return null; end if; -- preenchimento de dias antigos não é novidade
  select 'PRESO' in (coalesce(a.manha, ''), coalesce(a.tarde, '')) into v_antes
    from public.apontamentos a where a.nome = new.nome and a.data < new.data and (coalesce(a.manha, '') <> '' or coalesce(a.tarde, '') <> '') order by a.data desc limit 1;
  if not coalesce(v_antes, false) then
    perform public.avisos_gravar('PESSOAS', 'PRESO', new.nome, new.data, new.nome, concat_ws(' · ', nullif(new.funcao, ''), nullif(new.empresa, '')));
  end if;
  return null;
exception when others then raise warning 'avisos_apontamento: %', sqlerrm; return null;
end;
$$;
drop trigger if exists avisos_apontamento on public.apontamentos;
drop trigger if exists avisos_apontamento_novo on public.apontamentos;
create trigger avisos_apontamento_novo after insert on public.apontamentos for each row
  when ('PRESO' in (coalesce(new.manha, ''), coalesce(new.tarde, ''))) execute function public.avisos_apontamento();
drop trigger if exists avisos_apontamento_muda on public.apontamentos;
create trigger avisos_apontamento_muda after update on public.apontamentos for each row
  when ('PRESO' in (coalesce(old.manha, ''), coalesce(old.tarde, ''), coalesce(new.manha, ''), coalesce(new.tarde, ''))) execute function public.avisos_apontamento();
drop trigger if exists avisos_apontamento_apaga on public.apontamentos;
create trigger avisos_apontamento_apaga after delete on public.apontamentos for each row
  when ('PRESO' in (coalesce(old.manha, ''), coalesce(old.tarde, ''))) execute function public.avisos_apontamento();

-- ---- veículos e equipamentos: novo e vendido ----
create or replace function public.avisos_veiculo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_vendido boolean; v_antes boolean := false; v_nome text; v_hoje date := public.avisos_hoje();
begin
  v_vendido := coalesce(to_jsonb(new) -> 'dados' ->> '_vendido', '') = 'true';
  v_nome := coalesce(nullif(concat_ws(' · ', nullif(new.codigo, ''), nullif(new.placa, '')), ''), new.descricao, new.id);
  if tg_op = 'INSERT' then
    if new.ativo is distinct from false and not v_vendido then perform public.avisos_gravar('FROTA', 'VEICULO_NOVO', new.id, v_hoje, v_nome, concat_ws(' · ', nullif(new.descricao, ''), nullif(new.empresa, ''))); end if;
    return null;
  end if;
  v_antes := coalesce(to_jsonb(old) -> 'dados' ->> '_vendido', '') = 'true';
  if v_vendido and not v_antes then
    perform public.avisos_gravar('FROTA', 'VEICULO_VENDIDO', new.id, v_hoje, v_nome, concat_ws(' · ', nullif(new.descricao, ''), nullif(new.empresa, '')));
  elsif v_antes and not v_vendido then -- venda desfeita
    delete from public.avisos where tipo = 'VEICULO_VENDIDO' and alvo = new.id and criado_em > now() - interval '7 days';
  end if;
  return null;
exception when others then raise warning 'avisos_veiculo: %', sqlerrm; return null;
end;
$$;
drop trigger if exists avisos_veiculo on public.frota_veiculos;
create trigger avisos_veiculo after insert or update on public.frota_veiculos for each row execute function public.avisos_veiculo();

-- ---- apontamento da frota: defeito e oficina/manutenção (avisa na mudança, não a cada dia) ----
create or replace function public.avisos_situacao_frota(p_detalhes text, p_motivo text, p_obras text, out defeito text, out oficina text)
language plpgsql immutable as $$
begin
  oficina := nullif(trim(coalesce(p_motivo, '')), '');
  if oficina is null and exists (select 1 from unnest(string_to_array(upper(coalesce(p_obras, '')), ';')) o where trim(o) = 'MANUTENÇÃO') then oficina := 'centro de custo MANUTENÇÃO'; end if;
  begin defeito := nullif(trim(p_detalhes::jsonb ->> 'defeito'), ''); exception when others then defeito := null; end; -- detalhes antigos podem não ser JSON
end;
$$;
create or replace function public.avisos_frota() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; a record; v_nome text;
begin
  select * into s from public.avisos_situacao_frota(new.detalhes::text, new.indisp_motivo, new.obras);
  -- salvar a frota apaga e regrava o dia inteiro; por isso a correção é conferida aqui, e não na exclusão
  delete from public.avisos where alvo = new.veiculo and data_ref = new.data and ((tipo = 'DEFEITO' and s.defeito is null) or (tipo = 'MANUTENCAO' and s.oficina is null));
  if (s.defeito is null and s.oficina is null) or new.data < public.avisos_hoje() - 15 then return null; end if;
  select x.defeito, x.oficina into a from (select f.detalhes::text d, f.indisp_motivo m, f.obras o from public.frota_apontamentos f where f.veiculo = new.veiculo and f.data < new.data order by f.data desc limit 1) f,
    lateral public.avisos_situacao_frota(f.d, f.m, f.o) x;
  select coalesce(nullif(concat_ws(' · ', nullif(v.codigo, ''), nullif(v.placa, '')), ''), v.descricao, v.id) into v_nome from public.frota_veiculos v where v.id = new.veiculo;
  v_nome := coalesce(v_nome, new.veiculo);
  if s.defeito is not null and a.defeito is null then perform public.avisos_gravar('FROTA', 'DEFEITO', new.veiculo, new.data, v_nome, left(s.defeito, 200)); end if;
  if s.oficina is not null and a.oficina is null then perform public.avisos_gravar('FROTA', 'MANUTENCAO', new.veiculo, new.data, v_nome, left(s.oficina, 200)); end if;
  return null;
exception when others then raise warning 'avisos_frota: %', sqlerrm; return null;
end;
$$;
drop trigger if exists avisos_frota on public.frota_apontamentos;
create trigger avisos_frota after insert or update on public.frota_apontamentos for each row execute function public.avisos_frota();

-- ---- acesso: cada um lê só os avisos do seu grupo e marca só as próprias leituras ----
alter table public.avisos enable row level security;
alter table public.avisos_lidos enable row level security;
drop policy if exists avisos_ler on public.avisos;
create policy avisos_ler on public.avisos for select to authenticated using (public.avisos_pode(grupo));
drop policy if exists avisos_lidos_ver on public.avisos_lidos;
create policy avisos_lidos_ver on public.avisos_lidos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists avisos_lidos_marcar on public.avisos_lidos;
create policy avisos_lidos_marcar on public.avisos_lidos for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.avisos a where a.id = aviso_id));

revoke all on public.avisos, public.avisos_lidos from anon, authenticated;
grant select on public.avisos, public.avisos_lidos to authenticated;
grant insert (aviso_id) on public.avisos_lidos to authenticated;
revoke all on function public.avisos_pode(text), public.meus_avisos(), public.avisos_gravar(text, text, text, date, text, text), public.avisos_hoje(), public.avisos_pessoa(), public.avisos_apontamento(),
  public.avisos_veiculo(), public.avisos_frota(), public.avisos_situacao_frota(text, text, text) from public, anon, authenticated;
grant execute on function public.avisos_pode(text), public.meus_avisos() to authenticated;
