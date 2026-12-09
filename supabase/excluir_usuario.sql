-- Exclusão definitiva de usuário pelo ADMIN (Controle Fábrica 2.0).
-- Rodar UMA vez no Supabase: SQL Editor > New query > colar > Run.
-- Apaga o login (auth.users) e o perfil; apontamentos e demais registros ficam, pois guardam o nome do usuário como texto.
-- Para afastar alguém sem apagar, use "Desativar" na tela de Usuários.

create or replace function public.excluir_usuario(p_usuario text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_eu   uuid := auth.uid();
  v_alvo uuid;
begin
  if v_eu is null then
    raise exception 'SESSAO_EXPIRADA';
  end if;
  if not exists (select 1 from public.perfis where user_id = v_eu and perfil = 'ADMIN' and ativo) then
    raise exception 'Só o administrador pode excluir usuários.';
  end if;

  select user_id into v_alvo from public.perfis where lower(usuario) = lower(trim(p_usuario));
  if v_alvo is null then
    raise exception 'Usuário não encontrado.';
  end if;
  if v_alvo = v_eu then
    raise exception 'Você não pode excluir o seu próprio usuário.';
  end if;

  delete from public.perfis where user_id = v_alvo;
  delete from auth.users where id = v_alvo;
end;
$$;

revoke all on function public.excluir_usuario(text) from public, anon;
grant execute on function public.excluir_usuario(text) to authenticated;
