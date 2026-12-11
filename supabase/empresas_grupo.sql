-- Empresas do grupo (Administração › Cadastro) — Controle Fábrica 2.0.
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar > Run. Só cria objetos novos; não mexe em dados existentes.
-- Nome, logo e situação continuam na tabela empresas (já usada em obras e propostas); aqui ficam os demais dados.
-- Lê: todo usuário ativo, menos o visitante (os relatórios e a sugestão de código da obra usam). Grava: só ADMIN, pela função.

create table if not exists public.empresas_grupo (
  empresa_id     text primary key references public.empresas (id) on delete cascade,
  sigla          text not null unique check (sigla ~ '^[A-Z0-9]{2,6}$'),            -- usada no código da obra: 000-SIGLA-AAAA
  cnpj           text not null unique check (cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$'),      -- o CNPJ novo (2026) aceita letras
  razao_social   text not null,
  ie             text,
  im             text,
  endereco       text,
  cidade_uf      text not null,
  telefone       text,
  email          text,
  resp_legal     text,
  resp_tecnico   text,
  crea           text,
  sindicato      text,
  convencao_ate  date,
  baixada_cada   integer check (baixada_cada between 7 and 365),
  baixada_dias   integer check (baixada_dias between 1 and 60),
  nome_pessoas   text not null,  -- como a empresa está escrita na lista de Pessoas (ex.: "RB" para RB PRÉ-FABRICADOS)
  atualizado_em  timestamptz not null default now(),
  check ((baixada_cada is null) = (baixada_dias is null))
);

alter table public.empresas_grupo enable row level security;
drop policy if exists empresas_grupo_ler on public.empresas_grupo;
create policy empresas_grupo_ler on public.empresas_grupo for select to authenticated
  using (exists (select 1 from public.perfis where user_id = (select auth.uid()) and ativo and perfil <> 'VISITANTE'));
revoke all on public.empresas_grupo from anon, authenticated;
grant select on public.empresas_grupo to authenticated;

-- Grava tudo de uma vez (ou nada): empresa, dados do grupo, lista de Pessoas e, se o nome mudou, quem usava o nome antigo.
create or replace function public.salvar_empresa_grupo(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_id text := nullif(trim(p->>'id'), '');
  v_nome text := nullif(trim(p->>'nome'), '');
  v_sigla text := upper(trim(coalesce(p->>'sigla', '')));
  v_antigo text;
  v_pessoas text;
begin
  if not exists (select 1 from perfis where user_id = auth.uid() and perfil in ('ADMIN', 'ADMINISTRATIVO') and ativo) then
    raise exception 'Só o ADMIN e o ADMINISTRATIVO cadastram empresas do grupo.' using errcode = '42501';
  end if;
  if v_nome is null then raise exception 'Informe o nome curto da empresa.'; end if;
  if exists (select 1 from empresas where lower(trim(nome)) = lower(v_nome) and id is distinct from v_id) then
    raise exception 'Já existe uma empresa ou cliente com o nome %.', v_nome;
  end if;
  if exists (select 1 from empresas_grupo where sigla = v_sigla and empresa_id is distinct from v_id) then
    raise exception 'A sigla % já é de outra empresa do grupo.', v_sigla;
  end if;
  if exists (select 1 from empresas_grupo where cnpj = p->>'cnpj' and empresa_id is distinct from v_id) then
    raise exception 'Este CNPJ já é de outra empresa do grupo.';
  end if;

  if v_id is null then
    v_id := 'e_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    insert into empresas (id, nome, tipo, ativa) values (v_id, v_nome, 'GRUPO', true);
  else
    select nome into v_antigo from empresas where id = v_id and tipo = 'GRUPO' for update;
    if not found then raise exception 'Empresa do grupo não encontrada. Atualize a tela.'; end if;
    select nome_pessoas into v_pessoas from empresas_grupo where empresa_id = v_id;
  end if;
  update empresas set nome = v_nome, ativa = coalesce((p->>'ativa')::boolean, true),
    logo = case when p ? 'logo' then nullif(p->>'logo', '') else logo end where id = v_id;

  if v_pessoas is null then -- já estava em Empreiteiros ou Outros: mantém esse nome, para ninguém perder a empresa
    select trim(empresa) into v_pessoas from listas where trim(empresa) = trim(p->>'nome_pessoas') limit 1;
    if exists (select 1 from empresas_grupo where nome_pessoas = v_pessoas) then raise exception '% já está em outra empresa do grupo.', v_pessoas; end if;
  end if;
  if v_pessoas is null then -- primeira vez: aproveita o nome que já existe na lista de Pessoas (igual ao nome ou à sigla)
    select trim(empresa) into v_pessoas from listas where lower(trim(empresa)) in (lower(v_nome), lower(coalesce(v_antigo, v_nome)), lower(v_sigla))
      order by lower(trim(empresa)) = lower(v_nome) desc, lower(trim(empresa)) = lower(v_sigla) limit 1;
  elsif v_pessoas = v_antigo and v_antigo <> v_nome then
    if lower(v_antigo) <> lower(v_nome) and exists (select 1 from listas where lower(trim(empresa)) = lower(v_nome)) then
      raise exception 'Já existe % na lista de empresas de Pessoas.', v_nome;
    end if;
    update listas set empresa = v_nome where trim(empresa) = v_antigo;
    update pessoas set empresa = v_nome where trim(empresa) = v_antigo;
    v_pessoas := v_nome;
  end if;
  if v_pessoas is null then
    insert into listas (empresa) values (v_nome);
    v_pessoas := v_nome;
  end if;
  if v_antigo <> v_nome then update com_propostas set empresa = v_nome where empresa = v_antigo; end if;

  insert into empresas_grupo as g (empresa_id, sigla, cnpj, razao_social, ie, im, endereco, cidade_uf, telefone, email, resp_legal, resp_tecnico, crea,
    sindicato, convencao_ate, baixada_cada, baixada_dias, nome_pessoas)
  values (v_id, v_sigla, p->>'cnpj', nullif(trim(p->>'razao_social'), ''), nullif(trim(p->>'ie'), ''), nullif(trim(p->>'im'), ''), nullif(trim(p->>'endereco'), ''),
    nullif(trim(p->>'cidade_uf'), ''), nullif(trim(p->>'telefone'), ''), nullif(trim(p->>'email'), ''), nullif(trim(p->>'resp_legal'), ''), nullif(trim(p->>'resp_tecnico'), ''),
    nullif(trim(p->>'crea'), ''), nullif(trim(p->>'sindicato'), ''), nullif(p->>'convencao_ate', '')::date, nullif(p->>'baixada_cada', '')::integer,
    nullif(p->>'baixada_dias', '')::integer, v_pessoas)
  on conflict (empresa_id) do update set sigla = excluded.sigla, cnpj = excluded.cnpj, razao_social = excluded.razao_social, ie = excluded.ie, im = excluded.im,
    endereco = excluded.endereco, cidade_uf = excluded.cidade_uf, telefone = excluded.telefone, email = excluded.email, resp_legal = excluded.resp_legal,
    resp_tecnico = excluded.resp_tecnico, crea = excluded.crea, sindicato = excluded.sindicato, convencao_ate = excluded.convencao_ate,
    baixada_cada = excluded.baixada_cada, baixada_dias = excluded.baixada_dias, nome_pessoas = excluded.nome_pessoas, atualizado_em = now();
  return v_id;
end;
$$;
revoke all on function public.salvar_empresa_grupo(jsonb) from public, anon;
grant execute on function public.salvar_empresa_grupo(jsonb) to authenticated;
