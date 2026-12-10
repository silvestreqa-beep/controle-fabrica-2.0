-- Caixa físico (Administração › Caixa) — Controle Fábrica 2.0.
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar > Run. Só cria objetos novos; não mexe em dados existentes.
-- Lançamento não é editado nem apagado: erro se corrige cancelando (com motivo) e lançando de novo, para manter o rastro.
-- O comprovante fica no Google Drive ou no computador de quem salvou; aqui só o código ou o nome do arquivo.

-- quem usa o caixa além do ADMIN
create table if not exists public.caixa_acessos (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);

create or replace function public.caixa_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and perfil = 'ADMIN' and ativo);
$$;

create or replace function public.caixa_pode() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.ativo and p.perfil <> 'VISITANTE'
    and (p.perfil = 'ADMIN' or exists (select 1 from public.caixa_acessos a where a.user_id = p.user_id)));
$$;

-- tipos de pagamento cadastrados antes; o lançamento guarda o nome, então remover um tipo não muda o que já foi lançado
do $$ begin
  if to_regclass('public.caixa_categorias') is null then
    create table public.caixa_categorias (
      id        bigint generated always as identity primary key,
      tipo      text not null check (tipo in ('ENTRADA', 'SAIDA')),
      nome      text not null check (nome = trim(nome) and length(nome) between 1 and 40),
      criado_em timestamptz not null default now()
    );
    insert into public.caixa_categorias (tipo, nome) values
      ('SAIDA', 'Adiantamento'), ('SAIDA', 'Vale'), ('SAIDA', 'Diária'), ('SAIDA', 'Alimentação'), ('SAIDA', 'Combustível'), ('SAIDA', 'Material'),
      ('SAIDA', 'Frete / transporte'), ('SAIDA', 'Manutenção'), ('SAIDA', 'Outros'),
      ('ENTRADA', 'Saque / reforço'), ('ENTRADA', 'Devolução / troco'), ('ENTRADA', 'Outros');
  end if;
end $$;
create unique index if not exists caixa_categorias_nome on public.caixa_categorias (tipo, lower(nome));

create table if not exists public.caixa_lancamentos (
  id                bigint generated always as identity primary key,
  data              date not null,
  tipo              text not null check (tipo in ('ENTRADA', 'SAIDA')),
  valor             numeric(12,2) not null check (valor > 0),
  favorecido        text not null check (length(trim(favorecido)) between 1 and 80), -- saída: para quem; entrada: de quem
  funcionario       boolean not null default false, -- favorecido está no cadastro de Pessoas
  obra              text,
  categoria         text not null,
  descricao         text,
  comprovante_id    text, -- arquivo no Google Drive (gravado só pela função caixa-drive)
  comprovante_tipo  text,
  comprovante_kb    integer,
  comprovante_local     text, -- nome do arquivo salvo no computador (gravado só por caixa_comprovante_local)
  comprovante_local_por text, -- no computador de quem
  criado_por        text not null,
  criado_em         timestamptz not null default now(),
  cancelado_em      timestamptz,
  cancelado_por     text,
  cancelado_motivo  text
);
create index if not exists caixa_lancamentos_data on public.caixa_lancamentos (data);

-- autor e hora vêm do servidor, nunca do navegador
create or replace function public.caixa_autor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select usuario into new.criado_por from public.perfis where user_id = auth.uid();
  new.criado_em := now();
  return new;
end;
$$;
drop trigger if exists caixa_autor on public.caixa_lancamentos;
create trigger caixa_autor before insert on public.caixa_lancamentos for each row execute function public.caixa_autor();

create or replace function public.caixa_cancelar(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_usuario text;
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
  select usuario into v_usuario from public.perfis where user_id = auth.uid();
  update public.caixa_lancamentos set cancelado_em = now(), cancelado_por = v_usuario, cancelado_motivo = left(trim(p_motivo), 200)
   where id = p_id and cancelado_em is null and (criado_por = v_usuario or public.caixa_admin());
  if not found then raise exception 'Só quem lançou ou o ADMIN pode cancelar, e uma única vez.'; end if;
end;
$$;

-- comprovante guardado no computador da pessoa: o banco anota o nome do arquivo e com quem está
create or replace function public.caixa_comprovante_local(p_id bigint, p_arquivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.caixa_pode() then raise exception 'Sem permissão no caixa.'; end if;
  if length(trim(coalesce(p_arquivo, ''))) not between 1 and 120 then raise exception 'Nome de arquivo inválido.'; end if;
  update public.caixa_lancamentos set comprovante_local = trim(p_arquivo), comprovante_local_por = (select usuario from public.perfis where user_id = auth.uid())
   where id = p_id and cancelado_em is null and comprovante_id is null;
  if not found then raise exception 'Este lançamento está cancelado ou já tem comprovante no Google Drive.'; end if;
end;
$$;

-- saldo somado no banco: a lista da tela tem limite de linhas, o saldo não pode ter
create or replace function public.caixa_saldo() returns numeric
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(case when tipo = 'ENTRADA' then valor else -valor end), 0) from public.caixa_lancamentos where cancelado_em is null;
$$;

-- conexão com o Google Drive: só a função caixa-drive (service role) lê; nenhum usuário enxerga a chave
create table if not exists public.caixa_drive (
  id            boolean primary key default true check (id),
  refresh_token text,
  email         text,
  pasta_id      text,
  conectado_em  timestamptz,
  estado        text, -- código de uso único da autorização em andamento
  estado_em     timestamptz
);

alter table public.caixa_acessos enable row level security;
alter table public.caixa_lancamentos enable row level security;
alter table public.caixa_categorias enable row level security;
alter table public.caixa_drive enable row level security;

drop policy if exists caixa_acessos_admin on public.caixa_acessos;
create policy caixa_acessos_admin on public.caixa_acessos for all to authenticated
  using ((select public.caixa_admin())) with check ((select public.caixa_admin()));
drop policy if exists caixa_categorias_todos on public.caixa_categorias;
create policy caixa_categorias_todos on public.caixa_categorias for all to authenticated using ((select public.caixa_pode())) with check ((select public.caixa_pode()));
drop policy if exists caixa_ler on public.caixa_lancamentos;
create policy caixa_ler on public.caixa_lancamentos for select to authenticated using ((select public.caixa_pode()));
drop policy if exists caixa_lancar on public.caixa_lancamentos;
create policy caixa_lancar on public.caixa_lancamentos for insert to authenticated with check ((select public.caixa_pode()));

revoke all on public.caixa_acessos, public.caixa_lancamentos, public.caixa_drive, public.caixa_categorias from anon, authenticated;
grant select, insert, delete on public.caixa_acessos to authenticated;
grant select, delete on public.caixa_categorias to authenticated;
grant insert (tipo, nome) on public.caixa_categorias to authenticated;
grant select on public.caixa_lancamentos to authenticated;
grant insert (data, tipo, valor, favorecido, funcionario, obra, categoria, descricao) on public.caixa_lancamentos to authenticated;
grant select, insert, update on public.caixa_drive to service_role;
grant select, update on public.caixa_lancamentos to service_role;

revoke all on function public.caixa_admin(), public.caixa_pode(), public.caixa_saldo(), public.caixa_cancelar(bigint, text), public.caixa_comprovante_local(bigint, text), public.caixa_autor() from public, anon;
grant execute on function public.caixa_admin(), public.caixa_pode(), public.caixa_saldo(), public.caixa_cancelar(bigint, text), public.caixa_comprovante_local(bigint, text) to authenticated;