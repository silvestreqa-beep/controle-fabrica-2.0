-- Comercial › CICLO DA PROPOSTA: elaborando → enviada → aceita → conferência → virou obra, com revisões, arquivo do contrato e aviso de obra nova aos setores.
-- Rodar no Supabase (SQL Editor) DEPOIS de perfil_comercial.sql e calendario.sql e ANTES de publicar o programa novo.
-- Só cria ou amplia: não apaga nem altera propostas. Pode rodar de novo. Propostas de antes ficam como "elaborando"; as já aprovadas continuam aprovadas e sem trava.
begin;

-- 1) campos novos
alter table public.com_propostas add column if not exists etapa text not null default 'ELABORANDO' check (etapa in ('ELABORANDO', 'ENVIADA', 'ACEITA'));
alter table public.com_propostas add column if not exists etapa_em timestamptz;
alter table public.com_propostas add column if not exists enviada_em date;
alter table public.com_propostas add column if not exists retorno_em date;
alter table public.com_propostas add column if not exists aceita_em date;
alter table public.com_propostas add column if not exists pedido_cliente text check (length(pedido_cliente) <= 1000);  -- o que o cliente pediu para mudar nesta revisão
alter table public.com_propostas add column if not exists motivo_perda text check (length(motivo_perda) <= 500);
alter table public.com_propostas add column if not exists kickoff_em date;
alter table public.com_propostas add column if not exists kickoff_hora time;
alter table public.com_propostas add column if not exists liberada_em timestamptz;
alter table public.com_revisoes add column if not exists dados jsonb;       -- a proposta inteira, como foi enviada
alter table public.com_documentos add column if not exists rev text;         -- revisão que o documento comprova
alter table public.com_documentos add column if not exists arquivo_nome text check (length(arquivo_nome) <= 200);

-- arquivo do documento (PDF ou imagem, até 4 MB), à parte para a lista continuar leve
create table if not exists public.com_arquivos (
  id_documento text primary key,
  dados text not null check (length(dados) <= 5700000 and left(dados, 40) ~ '^data:(application/pdf|image/(jpeg|png|webp));base64,'),
  criado_em timestamptz not null default now()
);
-- setor que confirmou estar ciente da obra nova
create table if not exists public.com_cientes (
  id_proposta text not null, setor text not null, usuario text, em timestamptz not null default now(), primary key (id_proposta, setor)
);
alter table public.com_arquivos enable row level security;
alter table public.com_cientes enable row level security;
revoke all on public.com_arquivos, public.com_cientes from public, anon, authenticated; -- com_cientes: só pelas funções abaixo
grant select, insert on public.com_arquivos to authenticated;

create or replace function public.com_edita() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'COMERCIAL'));
$$;
drop policy if exists com_arquivos_ler on public.com_arquivos; -- vê o arquivo quem vê o documento
create policy com_arquivos_ler on public.com_arquivos for select to authenticated using (exists (select 1 from public.com_documentos d where d.id = id_documento));
drop policy if exists com_arquivos_criar on public.com_arquivos;
create policy com_arquivos_criar on public.com_arquivos for insert to authenticated with check ((select public.com_edita()) and exists (select 1 from public.com_documentos d where d.id = id_documento));

-- 2) travas (valem mesmo fora da tela). auth.uid() nulo = manutenção pelo painel
create or replace function public.com_ciclo_travas() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  livres text[] := array['etapa', 'etapa_em', 'enviada_em', 'retorno_em', 'aceita_em', 'pedido_cliente', 'motivo_perda', 'kickoff_em', 'kickoff_hora', 'liberada_em', 'status', 'obra_abrev', 'obs', 'atualizado_em', 'rev'];
  v_travada boolean;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if exists (select 1 from com_propostas where id = new.id) then return new; end if; -- gravação de proposta que já existe: quem confere é o UPDATE
    if new.status = 'APROVADA' or new.etapa <> 'ELABORANDO' then raise exception 'Proposta nova começa em elaboração.'; end if;
    return new;
  end if;
  v_travada := old.etapa in ('ENVIADA', 'ACEITA');
  if v_travada and (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'Esta revisão já foi enviada ao cliente e não pode mudar. Use "Pediu alteração" para criar a próxima.';
  end if;
  if v_travada and new.etapa <> 'ELABORANDO' and new.rev is distinct from old.rev then raise exception 'A revisão enviada não troca de número.'; end if;
  if v_travada and new.etapa = 'ELABORANDO' and new.rev is not distinct from old.rev
     and (old.etapa_em is null or (old.etapa_em at time zone 'America/Sao_Paulo')::date <> avisos_hoje()) then
    raise exception 'Só dá para voltar atrás no mesmo dia do envio. Use "Pediu alteração" para criar a próxima revisão.';
  end if;
  if new.etapa is distinct from old.etapa then new.etapa_em := now(); end if;
  if new.status = 'APROVADA' and old.status is distinct from 'APROVADA' then
    if new.etapa <> 'ACEITA' then raise exception 'Registre o aceite do cliente antes de liberar a obra.'; end if;
    if new.kickoff_em is null then raise exception 'Marque a data do kick-off antes de liberar a obra.'; end if;
    if coalesce(trim(new.obra_abrev), '') = '' then raise exception 'Informe a abreviação da obra.'; end if;
    if not exists (select 1 from com_documentos d join com_arquivos a on a.id_documento = d.id where d.id_proposta = new.id and d.rev = new.rev
        and d.tipo in ('PROPOSTA', 'CONTRATO', 'PEDIDO / OC') and abs(d.valor::numeric - new.valor_total::numeric) <= 0.01) then
      raise exception 'Falta o documento desta revisão, com arquivo e com o mesmo valor da proposta.';
    end if;
    new.liberada_em := now();
    delete from com_cientes where id_proposta = new.id; -- obra liberada de novo: os setores confirmam de novo
  end if;
  return new;
end;
$$;
drop trigger if exists com_ciclo_travas on public.com_propostas;
create trigger com_ciclo_travas before insert or update on public.com_propostas for each row execute function public.com_ciclo_travas();

-- o documento que liberou a obra não é apagado; nos outros, o arquivo sai junto
create or replace function public.com_documento_apagar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.arquivo_nome is not null and exists (select 1 from com_propostas where id = old.id_proposta and status = 'APROVADA' and liberada_em is not null) then
    raise exception 'Este documento comprova uma obra liberada e não pode ser excluído.';
  end if;
  delete from com_arquivos where id_documento = old.id;
  return old;
end;
$$;
drop trigger if exists com_documento_apagar on public.com_documentos;
create trigger com_documento_apagar before delete on public.com_documentos for each row execute function public.com_documento_apagar();

-- 3) movimentos do ciclo, cada um de uma vez só (tudo ou nada). Roda com as permissões de quem chama
create or replace function public.com_proposta_mover(p_id text, p_acao text, p jsonb default '{}') returns void
language plpgsql set search_path = public as $$
declare v com_propostas; v_rev text; v_texto text := nullif(trim(coalesce(p->>'texto', '')), ''); v_data date := nullif(p->>'data', '')::date; v_ret date := nullif(p->>'retorno', '')::date;
  v_tipo text := 'OUTRO'; v_desc text; v_hoje date := avisos_hoje();
begin
  if not com_edita() then raise exception 'Só o Comercial e o Administrador movem propostas.' using errcode = '42501'; end if;
  select * into v from com_propostas where id = p_id for update;
  if not found then raise exception 'Proposta não encontrada. Atualize a tela.'; end if;

  if p_acao = 'ENVIAR' and v.status = 'EM ABERTO' and v.etapa = 'ELABORANDO' then
    if coalesce(v.valor_total::numeric, 0) <= 0 then raise exception 'Preencha o preço antes de enviar.'; end if;
    if v_data is null or v_data > v_hoje then raise exception 'Informe o dia do envio (até hoje).'; end if;
    if v_ret is null or v_ret < v_data then raise exception 'Informe quando cobrar o retorno (depois do envio).'; end if;
    update com_propostas set etapa = 'ENVIADA', enviada_em = v_data, retorno_em = v_ret where id = p_id;
    v_tipo := 'ENVIO'; v_desc := 'REV ' || v.rev || ' enviada ao cliente';
  elsif p_acao = 'RETORNO' and v.status = 'EM ABERTO' and v.etapa = 'ENVIADA' then
    if v_ret is null or v_ret < v_hoje then raise exception 'Informe a nova data de retorno.'; end if;
    update com_propostas set retorno_em = v_ret where id = p_id;
    v_tipo := 'COBRANÇA'; v_desc := coalesce(v_texto, 'Cliente ainda não respondeu');
  elsif p_acao = 'ACEITAR' and v.status = 'EM ABERTO' and v.etapa = 'ENVIADA' then
    if v_data is null or v_data > v_hoje or v_data < v.enviada_em then raise exception 'Informe o dia do aceite (entre o envio e hoje).'; end if;
    update com_propostas set etapa = 'ACEITA', aceita_em = v_data, retorno_em = null where id = p_id;
    v_ret := null; v_desc := 'Cliente aceitou a REV ' || v.rev;
  elsif p_acao = 'VOLTAR' and v.status = 'EM ABERTO' and v.etapa in ('ENVIADA', 'ACEITA') then
    if v.etapa = 'ACEITA' then update com_propostas set etapa = 'ENVIADA', aceita_em = null where id = p_id;
    else update com_propostas set etapa = 'ELABORANDO', enviada_em = null, retorno_em = null where id = p_id; end if;
    v_ret := null; v_desc := 'Etapa desfeita: marcada por engano';
  elsif (p_acao = 'ALTERAR' and v.status = 'EM ABERTO' and v.etapa in ('ENVIADA', 'ACEITA')) or (p_acao = 'REABRIR' and v.status in ('PERDIDA', 'CANCELADA')) then
    if v_texto is null then raise exception 'Escreva o que o cliente pediu.'; end if;
    v_rev := v.rev;
    if v.etapa <> 'ELABORANDO' then -- já tinha sido enviada: guarda como foi e abre a próxima revisão
      v_rev := case when v.rev ~ '^\d{1,3}$' then lpad((v.rev::int + 1)::text, greatest(2, length(v.rev)), '0') else '01' end;
      insert into com_revisoes select * from jsonb_populate_record(null::com_revisoes, jsonb_build_object('id', 'cr_' || replace(gen_random_uuid()::text, '-', ''), 'id_proposta', p_id, 'rev', v.rev,
        'data', v.data_emissao, 'volume_m3', v.volume_m3, 'valor_m3', v.valor_m3, 'valor_total', v.valor_total, 'motivo', v_texto, 'secoes', v.secoes, 'dados', to_jsonb(v)));
    end if;
    update com_propostas set status = 'EM ABERTO', etapa = 'ELABORANDO', rev = v_rev, pedido_cliente = v_texto, enviada_em = null, retorno_em = null, aceita_em = null, motivo_perda = null,
      kickoff_em = null, kickoff_hora = null, liberada_em = null where id = p_id;
    v_ret := null; v_tipo := 'AJUSTE'; v_desc := case p_acao when 'REABRIR' then 'Reaberta: ' else 'Cliente pediu alteração: ' end || v_texto;
  elsif p_acao = 'PERDER' and v.status in ('EM ABERTO', 'APROVADA') then
    if v_texto is null then raise exception 'Informe o motivo.'; end if;
    update com_propostas set status = case when v.status = 'APROVADA' then 'CANCELADA' else 'PERDIDA' end, motivo_perda = v_texto, retorno_em = null where id = p_id;
    v_ret := null; v_desc := case when v.status = 'APROVADA' then 'Contrato cancelado: ' else 'Cliente recusou: ' end || v_texto;
  elsif p_acao = 'KICKOFF' and ((v.status = 'EM ABERTO' and v.etapa = 'ACEITA') or v.status = 'APROVADA') then
    if v_data is null or v_data < v_hoje then raise exception 'Informe a data do kick-off (de hoje em diante).'; end if;
    update com_propostas set kickoff_em = v_data, kickoff_hora = nullif(p->>'hora', '')::time where id = p_id;
    v_ret := null; v_tipo := 'REUNIÃO'; v_desc := 'Kick-off marcado para ' || to_char(v_data, 'DD/MM/YYYY');
  else
    raise exception 'A proposta já mudou de etapa. Atualize a tela.';
  end if;
  insert into com_eventos select * from jsonb_populate_record(null::com_eventos, jsonb_build_object('id', 'ce_' || replace(gen_random_uuid()::text, '-', ''), 'id_proposta', p_id, 'data', v_hoje,
    'tipo', v_tipo, 'descricao', v_desc, 'proximo_prazo', v_ret, 'responsavel', (select usuario from perfis where user_id = auth.uid())));
end;
$$;

-- documento com arquivo: vale para a revisão atual da proposta
create or replace function public.com_documento_salvar(p jsonb, p_dados text) returns text
language plpgsql set search_path = public as $$
declare v_id text := 'cd_' || replace(gen_random_uuid()::text, '-', ''); v_rev text;
begin
  if not com_edita() then raise exception 'Só o Comercial e o Administrador anexam documentos.' using errcode = '42501'; end if;
  select rev into v_rev from com_propostas where id = p->>'id_proposta';
  if not found then raise exception 'Proposta não encontrada. Atualize a tela.'; end if;
  insert into com_documentos select * from jsonb_populate_record(null::com_documentos, (p - array['id', 'rev']) || jsonb_build_object('id', v_id, 'rev', v_rev));
  insert into com_arquivos (id_documento, dados) values (v_id, p_dados);
  return v_id;
end;
$$;

-- 4) obra nova: o que todo setor vê na tela inicial (sem preço) e a confirmação de cada um
create or replace function public.obras_novas()
returns table (id text, obra text, nome text, ref text, cliente text, servicos jsonb, kickoff_em date, kickoff_hora text, aditivo boolean, liberada_em timestamptz, setores text[], cientes text[])
language sql stable security definer set search_path = public as $$
  select p.id::text, p.obra_abrev::text, p.obra::text, (p.ref || ' REV ' || p.rev)::text, p.cliente::text, to_jsonb(p.escopo_base), p.kickoff_em, to_char(p.kickoff_hora, 'HH24:MI'),
         exists (select 1 from com_propostas o where o.id <> p.id and o.status = 'APROVADA' and upper(o.obra_abrev) = upper(p.obra_abrev) and coalesce(o.liberada_em, '-infinity') < p.liberada_em),
         p.liberada_em,
         array(select distinct k.setor from com_kickoff k where k.id_proposta = p.id and k.setor is not null and k.setor <> 'COMERCIAL' order by 1),
         array(select c.setor from com_cientes c where c.id_proposta = p.id order by 1)
    from com_propostas p
   where p.status = 'APROVADA' and p.liberada_em > now() - interval '30 days'
     and exists (select 1 from perfis u where u.user_id = auth.uid() and u.ativo and u.perfil not in ('VISITANTE', 'APONTADOR'))
   order by p.liberada_em desc;
$$;
create or replace function public.obra_ciente(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v_setor text; v_usuario text;
begin
  select kickoff_setor_de(perfil), usuario into v_setor, v_usuario from perfis where user_id = auth.uid() and ativo;
  if v_setor is null then raise exception 'Seu perfil não representa um setor.' using errcode = '42501'; end if;
  if not exists (select 1 from com_propostas where id = p_id and status = 'APROVADA' and liberada_em is not null) then raise exception 'Obra não encontrada. Atualize a tela.'; end if;
  insert into com_cientes (id_proposta, setor, usuario) values (p_id, v_setor, v_usuario) on conflict do nothing;
end;
$$;

-- aviso do sino: igual ao de comercial_obras.sql, com a data do kick-off
create or replace function public.avisos_proposta() returns trigger
language plpgsql security definer set search_path = public as $$
declare n jsonb := to_jsonb(new); v_val text;
begin
  if coalesce(n->>'status', '') <> 'APROVADA' or coalesce(to_jsonb(old)->>'status', '') = 'APROVADA' then return null; end if;
  if (n->>'valor_total') ~ '^[0-9]+(\.[0-9]+)?$' then v_val := public.caixa_brl((n->>'valor_total')::numeric); end if;
  perform public.avisos_gravar('OBRAS', 'PROPOSTA_APROVADA', n->>'id', public.avisos_hoje(), coalesce(nullif(trim(n->>'obra_abrev'), ''), n->>'obra', n->>'ref'),
    concat_ws(' · ', 'Proposta ' || (n->>'ref') || ' REV ' || coalesce(n->>'rev', '00'), nullif(n->>'cliente', ''), v_val,
      coalesce('Kick-off em ' || to_char(new.kickoff_em, 'DD/MM/YYYY') || coalesce(' às ' || to_char(new.kickoff_hora, 'HH24:MI'), ''), 'Kick-off aberto') || ': veja as tarefas do seu setor na tela inicial'));
  return null;
exception when others then raise warning 'avisos_proposta: %', sqlerrm; return null;
end;
$$;

-- calendário: igual ao de calendario.sql, com a reunião de kick-off
create or replace function public.cal_comercial()
returns table (data date, tipo text, titulo text, obra text)
language sql stable security definer set search_path = public as $$
  with p as (select id, coalesce(nullif(trim(obra_abrev), ''), obra) as obra, previsao_inicio::text as inicio, kickoff_em, kickoff_hora from public.com_propostas where status = 'APROVADA' and public.cal_ver()),
  -- as datas podem estar gravadas como texto: só entra o que for AAAA-MM-DD (o resto fica de fora, sem quebrar o calendário)
  t(data, tipo, titulo, obra) as (
    select d.data::text, 'CONTRATO', 'Assinatura do contrato', p.obra from public.com_documentos d join p on p.id = d.id_proposta where d.tipo = 'CONTRATO'
    union all select p.inicio, 'INICIO', 'Início da obra', p.obra from p
    union all select p.kickoff_em::text, 'KICKOFF', 'Reunião de kick-off' || coalesce(' às ' || to_char(p.kickoff_hora, 'HH24:MI'), ''), p.obra from p
    union all select k.prazo::text, 'KICKOFF', 'Kick-off: ' || k.item, p.obra from public.com_kickoff k join p on p.id = k.id_proposta where coalesce(k.status, '') <> 'FEITO')
  select left(data, 10)::date, tipo, titulo, obra from t where data ~ '^\d{4}-\d{2}-\d{2}'
  order by 1;
$$;

revoke all on function public.com_edita(), public.com_ciclo_travas(), public.com_documento_apagar(), public.com_proposta_mover(text, text, jsonb), public.com_documento_salvar(jsonb, text),
  public.obras_novas(), public.obra_ciente(text) from public, anon, authenticated;
grant execute on function public.com_edita(), public.com_proposta_mover(text, text, jsonb), public.com_documento_salvar(jsonb, text), public.obras_novas(), public.obra_ciente(text) to authenticated;

commit;
