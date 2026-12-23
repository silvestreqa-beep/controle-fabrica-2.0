-- Comercial › CICLO DA PROPOSTA: elaborando → enviada → aceita → conferência → virou obra, com revisões, arquivo do contrato, aditivos, itens de preço e aviso de obra nova aos setores.
-- Rodar no Supabase (SQL Editor) DEPOIS de perfil_comercial.sql, calendario.sql e medicoes.sql e ANTES de publicar o programa novo.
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
alter table public.com_propostas add column if not exists aditivo_de text check (length(trim(aditivo_de)) between 1 and 40);  -- abreviação da obra que já existe; vazio = obra nova
alter table public.com_propostas add column if not exists itens jsonb check (itens is null or (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 60));  -- [{d: descrição, q: quantidade, u: unidade, p: preço}]
alter table public.com_propostas add column if not exists desconto numeric(14,2) check (desconto >= 0);
alter table public.com_propostas add column if not exists rdo_dias date[] check (cardinality(rdo_dias) between 1 and 400);  -- dias de RDO cobrados nesta proposta de horas paradas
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

-- itens de preço: quantidade e preço = soma; preço sem quantidade = cobrado conforme o uso (não soma); sem preço = incluso. Mesma conta de cmItensTotal (comercial-regras.js)
create or replace function public.com_itens_total(p_itens jsonb, p_desconto numeric) returns numeric
language sql immutable set search_path = public as $$
  select sum(round((i->>'q')::numeric * (i->>'p')::numeric, 2)) - coalesce(p_desconto, 0) from jsonb_array_elements(p_itens) i where (i->>'q')::numeric > 0 and (i->>'p')::numeric > 0;
$$;
create or replace function public.com_itens_abertos(p_itens jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('u', i->>'u', 'p', (i->>'p')::numeric)), '[]') from jsonb_array_elements(case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]' end) i
   where coalesce((i->>'q')::numeric, 0) = 0 and (i->>'p')::numeric > 0;
$$;

-- dias de RDO que já estão em proposta (aberta ou aprovada) ou em pleito não recusado: não se cobra a mesma hora duas vezes
create or replace function public.rdo_cobrados(p_obra text) returns table (dia date, onde text, id_proposta text)
language sql stable security definer set search_path = public as $$
  select unnest(rdo_dias), 'proposta ' || coalesce(ref, ''), id from com_propostas where status in ('EM ABERTO', 'APROVADA') and upper(trim(aditivo_de)) = upper(trim(p_obra)) and (com_edita() or med_ver())
  union all
  select unnest(rdo_datas), 'pleito "' || titulo || '"', null from obra_pleitos where status <> 'RECUSADO' and upper(trim(obra)) = upper(trim(p_obra)) and (com_edita() or med_ver());
$$;
-- horas paradas para o Comercial, que não lê o RDO: só quem parou e por quê, sem CPF, assinatura nem o resto do relatório
create or replace function public.rdo_horas_paradas(p_obra text) returns table (data date, assinado boolean, dados jsonb, cobrado text, preso boolean)
language sql stable security definer set search_path = public as $$
  select left(r.data::text, 10)::date, coalesce(r.dados->'assinaturaCliente'->>'img', '') <> '',
         jsonb_build_object('pessoas', (select coalesce(jsonb_agg(jsonb_build_object('nome', x->'nome', 'funcao', x->'funcao')), '[]') from jsonb_array_elements(case when jsonb_typeof(r.dados->'pessoas') = 'array' then r.dados->'pessoas' else '[]' end) x),
           'ocorrencias', (select jsonb_agg(jsonb_build_object('id', x->'id', 'tipo', x->'tipo', 'descricao', x->'descricao', 'responsavel', x->'responsavel', 'inicio', x->'inicio', 'fim', x->'fim',
             'impactoHoras', x->'impactoHoras', 'pessoasParadas', x->'pessoasParadas', 'pessoasNomes', x->'pessoasNomes', 'maquinas', x->'maquinas')) from jsonb_array_elements(r.dados->'ocorrencias') x)),
         c.onde, coalesce(c.preso, false)
    from montagem_rdo r left join (select dia, string_agg(onde, ', ') as onde, bool_or(id_proposta is not null) as preso from rdo_cobrados(p_obra) group by dia) c on c.dia = left(r.data::text, 10)::date
   where com_edita() and upper(trim(r.obra)) = upper(trim(p_obra)) and jsonb_typeof(r.dados->'ocorrencias') = 'array' and r.dados->'ocorrencias' <> '[]'
   order by 1;
$$;

-- 2) travas (valem mesmo fora da tela). auth.uid() nulo = manutenção pelo painel
create or replace function public.com_ciclo_travas() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  livres text[] := array['etapa', 'etapa_em', 'enviada_em', 'retorno_em', 'aceita_em', 'pedido_cliente', 'motivo_perda', 'kickoff_em', 'kickoff_hora', 'liberada_em', 'aditivo_de', 'status', 'obra_abrev', 'obs', 'atualizado_em', 'rev'];
  v_travada boolean; v_calc numeric; v_dia record;
begin
  if auth.uid() is null then return new; end if;
  if new.rdo_dias is not null and new.status in ('EM ABERTO', 'APROVADA') then
    if new.aditivo_de is null or (tg_op = 'UPDATE' and upper(trim(new.aditivo_de)) is distinct from upper(trim(old.aditivo_de)) and new.rdo_dias is not distinct from old.rdo_dias) then
      raise exception 'As horas paradas são dos RDOs de uma obra: a proposta precisa ser aditivo dela.';
    end if;
    perform pg_advisory_xact_lock(hashtext('rdo_dias:' || upper(trim(new.aditivo_de))));
    select c.dia, c.onde into v_dia from rdo_cobrados(new.aditivo_de) c where c.id_proposta <> new.id and c.dia = any (new.rdo_dias) order by 1 limit 1;
    if found then raise exception 'As horas do dia % já estão na %.', to_char(v_dia.dia, 'DD/MM/YYYY'), v_dia.onde; end if;
  end if;
  if jsonb_array_length(coalesce(new.itens, '[]')) > 0 then -- com itens, o total é sempre a soma deles
    if exists (select 1 from jsonb_array_elements(new.itens) i where coalesce(trim(i->>'d'), '') = '' or coalesce(jsonb_typeof(i->'q'), 'null') not in ('number', 'null') or coalesce(jsonb_typeof(i->'p'), 'null') not in ('number', 'null')
        or (i->>'q')::numeric < 0 or (i->>'p')::numeric < 0) then raise exception 'Há item de preço sem descrição ou com número inválido.'; end if;
    v_calc := com_itens_total(new.itens, new.desconto);
    if v_calc < 0 or (v_calc is null and new.desconto > 0) then raise exception 'O desconto é maior que a soma dos itens.'; end if;
    if v_calc is distinct from new.valor_total::numeric then new.valor_total := v_calc; end if;
  end if;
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
  if old.status = 'APROVADA' and old.liberada_em is not null and (new.status not in ('APROVADA', 'CANCELADA') or (new.etapa, new.rev, new.liberada_em, new.obra_abrev) is distinct from (old.etapa, old.rev, old.liberada_em, old.obra_abrev)) then raise exception 'A obra já foi liberada: cancele o contrato ou faça um aditivo.'; end if;
  if old.status = 'APROVADA' and old.liberada_em is not null and new.status = 'APROVADA' and new.aditivo_de is distinct from old.aditivo_de then raise exception 'A obra já foi liberada: não dá mais para trocar entre contrato e aditivo.'; end if;
  if new.etapa is distinct from old.etapa then new.etapa_em := case when old.etapa = 'ACEITA' and new.etapa = 'ENVIADA' then null else now() end; end if;
  if new.status = 'APROVADA' and old.status is distinct from 'APROVADA' then
    if new.etapa <> 'ACEITA' then raise exception 'Registre o aceite do cliente antes de liberar a obra.'; end if;
    if new.aditivo_de is not null and (upper(trim(new.aditivo_de)) is distinct from upper(trim(new.obra_abrev)) or not exists (select 1 from obras where upper(trim(abreviacao)) = upper(trim(new.aditivo_de)))) then
      raise exception 'O aditivo precisa de uma obra que já existe no cadastro.';
    end if;
    if new.aditivo_de is null and new.kickoff_em is null then raise exception 'Marque a data do kick-off antes de liberar a obra.'; end if;
    if coalesce(trim(new.obra_abrev), '') = '' then raise exception 'Informe a abreviação da obra.'; end if;
    if not exists (select 1 from com_documentos d join com_arquivos a on a.id_documento = d.id where d.id_proposta = new.id and d.rev = new.rev
        and d.tipo in ('PROPOSTA', 'CONTRATO', 'PEDIDO / OC') 
        and (coalesce(new.valor_total::numeric, 0) = 0 or abs(d.valor::numeric - new.valor_total::numeric) <= 0.01)) then -- preço conforme o uso não tem total para comparar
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
    if coalesce(v.valor_total::numeric, 0) <= 0 and com_itens_abertos(v.itens) = '[]' then raise exception 'Preencha o preço antes de enviar.'; end if;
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
  select p.id::text, p.obra_abrev::text, (case when p.aditivo_de is null then p.obra else coalesce(nullif(trim(p.tipo_servico), ''), p.obra) end)::text, (p.ref || ' REV ' || p.rev)::text, p.cliente::text, to_jsonb(p.escopo_base), p.kickoff_em, to_char(p.kickoff_hora, 'HH24:MI'),
         p.aditivo_de is not null,
         p.liberada_em,
         case when p.aditivo_de is null then array(select distinct k.setor from com_kickoff k where k.id_proposta = p.id and k.setor is not null and k.setor <> 'COMERCIAL' order by 1)
           else array_remove(array['ENGENHARIA', 'FINANCEIRO', 'PLANEJAMENTO', case when to_jsonb(p.escopo_base) ? 'Montagem' then 'MONTAGEM' end, case when to_jsonb(p.escopo_base) ? 'Transporte' then 'LOGISTICA' end,
             case when to_jsonb(p.escopo_base) ?| array['Produção e Concreto', 'Fabricação'] then 'FABRICA' end], null) end, -- aditivo não abre kick-off: confirma quem é afetado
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
    concat_ws(' · ', case when new.aditivo_de is null then 'Proposta ' else 'Aditivo ' end || (n->>'ref') || ' REV ' || coalesce(n->>'rev', '00'), nullif(n->>'cliente', ''), v_val,
      case when new.aditivo_de is not null then 'Obra em andamento: veja na tela inicial' else coalesce('Kick-off em ' || to_char(new.kickoff_em, 'DD/MM/YYYY') || coalesce(' às ' || to_char(new.kickoff_hora, 'HH24:MI'), ''), 'Kick-off aberto') || ': veja as tarefas do seu setor na tela inicial' end));
  return null;
exception when others then raise warning 'avisos_proposta: %', sqlerrm; return null;
end;
$$;

-- calendário: igual ao de calendario.sql, com a reunião de kick-off
create or replace function public.cal_comercial()
returns table (data date, tipo text, titulo text, obra text)
language sql stable security definer set search_path = public as $$
  with p as (select id, coalesce(nullif(trim(obra_abrev), ''), obra) as obra, previsao_inicio::text as inicio, kickoff_em, kickoff_hora, aditivo_de from public.com_propostas where status = 'APROVADA' and public.cal_ver()),
  -- as datas podem estar gravadas como texto: só entra o que for AAAA-MM-DD (o resto fica de fora, sem quebrar o calendário)
  t(data, tipo, titulo, obra) as (
    select d.data::text, 'CONTRATO', 'Assinatura do contrato', p.obra from public.com_documentos d join p on p.id = d.id_proposta where d.tipo = 'CONTRATO'
    union all select p.inicio, 'INICIO', case when p.aditivo_de is null then 'Início da obra' else 'Início do aditivo' end, p.obra from p
    union all select p.kickoff_em::text, 'KICKOFF', 'Reunião de kick-off' || coalesce(' às ' || to_char(p.kickoff_hora, 'HH24:MI'), ''), p.obra from p
    union all select k.prazo::text, 'KICKOFF', 'Kick-off: ' || k.item, p.obra from public.com_kickoff k join p on p.id = k.id_proposta where coalesce(k.status, '') <> 'FEITO')
  select left(data, 10)::date, tipo, titulo, obra from t where data ~ '^\d{4}-\d{2}-\d{2}'
  order by 1;
$$;

-- 5) Medições: contrato original separado dos aditivos (substitui a função de medicoes.sql; as colunas antigas continuam iguais)
drop function if exists public.med_contratos();
create function public.med_contratos()
returns table (obra text, cliente text, valor numeric, volume_m3 numeric, valor_m3 numeric, aditivos jsonb)
language sql stable security definer set search_path = public as $$
  with p as (
    select upper(trim(coalesce(nullif(trim(obra_abrev), ''), obra))) as obra, cliente, aditivo_de is not null as adt, ref, rev, obra as titulo, tipo_servico, aceita_em, itens,
           case when valor_total::text ~ '^-?[0-9]+(\.[0-9]+)?$' then valor_total::text::numeric end as valor,
           case when volume_m3::text ~ '^-?[0-9]+(\.[0-9]+)?$' then volume_m3::text::numeric end as volume,
           case when valor_m3::text ~ '^-?[0-9]+(\.[0-9]+)?$' then valor_m3::text::numeric end as vm3
      from public.com_propostas where status = 'APROVADA' and public.med_ver())
  select obra, string_agg(distinct cliente, ' / '), sum(valor) filter (where not adt), sum(volume), coalesce(max(vm3) filter (where not adt), max(vm3)),
         coalesce(jsonb_agg(jsonb_build_object('ref', ref || ' REV ' || coalesce(rev, '00'), 'titulo', coalesce(nullif(trim(tipo_servico), ''), titulo), 'valor', valor, 'abertos', com_itens_abertos(itens), 'aceita_em', aceita_em) order by aceita_em, ref) filter (where adt), '[]')
    from p where obra <> '' group by obra order by obra;
$$;
revoke all on function public.med_contratos(), public.com_itens_total(jsonb, numeric), public.com_itens_abertos(jsonb) from public, anon, authenticated;
grant execute on function public.med_contratos(), public.com_itens_total(jsonb, numeric), public.com_itens_abertos(jsonb) to authenticated;

revoke all on function public.rdo_cobrados(text), public.rdo_horas_paradas(text) from public, anon, authenticated;
grant execute on function public.rdo_cobrados(text), public.rdo_horas_paradas(text) to authenticated;
revoke all on function public.com_edita(), public.com_ciclo_travas(), public.com_documento_apagar(), public.com_proposta_mover(text, text, jsonb), public.com_documento_salvar(jsonb, text),
  public.obras_novas(), public.obra_ciente(text) from public, anon, authenticated;
grant execute on function public.com_edita(), public.com_proposta_mover(text, text, jsonb), public.com_documento_salvar(jsonb, text), public.obras_novas(), public.obra_ciente(text) to authenticated;

grant execute on function public.avisos_hoje() to authenticated; -- só devolve a data; com_proposta_mover roda com a permissão de quem chama (rodar avisos.sql de novo tira: repetir esta linha)
commit;
