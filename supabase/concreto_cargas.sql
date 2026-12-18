-- CONCRETO caminhão por caminhão (Financeiro, etapa 2). Rodar DEPOIS do financeiro.sql. Pode rodar de novo: não apaga nada.
-- Cada linha é uma parte de uma nota: a mesma nota (caminhão) pode ter ido para mais de uma aplicação.
-- Quem lança: ADMIN, COORDENADOR, ENCARREGADO e FINANCEIRO (conferência). Quem só vê: ADMINISTRATIVO.
-- Preço não fica aqui: o Financeiro calcula pela tabela do fornecedor. Caminhão que já entrou num boletim só muda pelo Financeiro.
begin;

create or replace function public.cc_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'COORDENADOR', 'ENCARREGADO', 'FINANCEIRO'));
$$;
create or replace function public.cc_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and ativo and perfil in ('ADMIN', 'COORDENADOR', 'ENCARREGADO', 'FINANCEIRO', 'ADMINISTRATIVO'));
$$;
revoke all on function public.cc_pode(), public.cc_ver() from public, anon, authenticated;
grant execute on function public.cc_pode(), public.cc_ver() to authenticated;

create table if not exists public.concreto_cargas (
  id             bigint generated always as identity primary key,
  data           date not null,
  fornecedor_id  bigint not null references public.fin_fornecedores (id),
  nota           text not null check (length(trim(nota)) between 1 and 30),
  produto        text not null check (length(trim(produto)) between 3 and 120),
  codigo         text check (length(codigo) <= 20),
  volume         numeric(8,3) not null check (volume > 0 and volume <= 30),
  aplicacao      text not null check (length(trim(aplicacao)) between 2 and 80),     -- obra ou uso interno (ex.: SOBRA DE BLOCOS)
  frete          text not null default 'NOSSO' check (frete in ('NOSSO', 'FORNECEDOR')),  -- nosso = nosso motorista, caminhão e diesel
  veiculo_id     text,                                                                 -- caminhão da Frota (frota_veiculos.id): obrigatório quando o frete é nosso
  placa          text check (length(placa) <= 20),                                     -- placa no dia do lançamento, para o histórico
  motorista      text check (length(motorista) <= 80),
  obs            text check (length(obs) <= 300),
  boletim_id     bigint,                                                               -- preenchido quando entra num boletim do Financeiro
  atualizado_por text,
  atualizado_em  timestamptz not null default now(),
  constraint cc_nosso_tem_caminhao check (frete <> 'NOSSO' or veiculo_id is not null or data < date '2026-12-18')
);
-- centro de custo de cada aplicação (obra ou obra — etapa, igual à Logística)
alter table public.concreto_cargas add column if not exists centro_custo text check (length(centro_custo) <= 120);
-- caminhões de antes do sistema (importados da planilha, até 17/12/2026) podem ficar sem o caminhão da Frota
alter table public.concreto_cargas drop constraint if exists cc_nosso_tem_caminhao;
alter table public.concreto_cargas add constraint cc_nosso_tem_caminhao check (frete <> 'NOSSO' or veiculo_id is not null or data < date '2026-12-18');
create index if not exists concreto_cargas_data on public.concreto_cargas (data);
create index if not exists concreto_cargas_nota on public.concreto_cargas (fornecedor_id, nota);

create or replace function public.cc_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' and old.boletim_id is not null and not public.fin_pode() then
    raise exception 'Este caminhão já está num boletim do Financeiro. Peça ao Financeiro para corrigir.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if not public.fin_pode() then  -- só o Financeiro põe ou tira um caminhão de um boletim
    new.boletim_id := case when tg_op = 'INSERT' then null else old.boletim_id end;
  end if;
  new.atualizado_por := coalesce((select usuario from public.perfis where user_id = auth.uid()), 'sistema');
  new.atualizado_em := now();
  return new;
end;
$$;
revoke all on function public.cc_autor() from public, anon, authenticated;
drop trigger if exists cc_autor on public.concreto_cargas;
create trigger cc_autor before insert or update or delete on public.concreto_cargas for each row execute function public.cc_autor();

alter table public.concreto_cargas enable row level security;
drop policy if exists cc_ler on public.concreto_cargas;
create policy cc_ler on public.concreto_cargas for select to authenticated using ((select public.cc_ver()));
drop policy if exists cc_gravar on public.concreto_cargas;
create policy cc_gravar on public.concreto_cargas for all to authenticated using ((select public.cc_pode())) with check ((select public.cc_pode()));
revoke all on public.concreto_cargas from public, anon, authenticated;
grant select, insert, update, delete on public.concreto_cargas to authenticated;

-- fornecedores de concreto e seus produtos, SEM preço, para quem lança caminhões
create or replace function public.cc_catalogo()
returns table (fornecedor_id bigint, fornecedor text, produto text, codigo text)
language sql stable security definer set search_path = public as $$
  select distinct on (f.id, p.produto) f.id, f.nome, p.produto, p.codigo
    from public.fin_fornecedores f join public.fin_precos p on p.fornecedor_id = f.id
   where f.ativo and f.categoria = 'CONCRETO' and public.cc_ver()
   order by f.id, p.produto, p.vigencia desc;
$$;
revoke all on function public.cc_catalogo() from public, anon, authenticated;
grant execute on function public.cc_catalogo() to authenticated;

-- caminhões e motoristas da Frota para o frete nosso (só o necessário, sem valores); betoneiras primeiro
create or replace function public.cc_frota()
returns table (tipo text, id text, placa text, nome text, ordem int)
language sql stable security definer set search_path = public as $$
  select 'V'::text, v.id::text, coalesce(v.placa, ''), trim(coalesce(v.codigo, '') || ' ' || coalesce(v.descricao, '')),
         case when v.categoria ilike '%betoneira%' or v.descricao ilike '%betoneira%' then 0 else 1 end
    from public.frota_veiculos v
   where public.cc_ver() and v.ativo is not false and coalesce((v.dados ->> '_vendido')::boolean, false) = false
  union all
  select 'M'::text, m.id::text, '', m.nome, 0 from public.frota_motoristas m where public.cc_ver() and m.ativo is not false
  order by 1, 5, 4;
$$;
revoke all on function public.cc_frota() from public, anon, authenticated;
grant execute on function public.cc_frota() to authenticated;

commit;
