-- Alojamentos: novos tipos CONTAINER (container moradia) e PREMOLDADA (casa pré-moldada). Rodar depois de supabase/alojamentos.sql. Pode rodar mais de uma vez.
begin;
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.aloj_unidades'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%tipo%' loop
    execute format('alter table public.aloj_unidades drop constraint %I', c);
  end loop;
end $$;
alter table public.aloj_unidades add constraint aloj_unidades_tipo_check check (tipo in ('CASA_SUITE', 'PREMOLDADA', 'VAGA', 'KITNET', 'CONTAINER', 'LOCACAO', 'SITIO'));
-- os códigos terminados em C são containers; só muda os que ainda estão sem tipo
update public.aloj_unidades set tipo = 'CONTAINER' where codigo ~ '^[0-9]+C$' and tipo is null;
update public.aloj_unidades set tipo = 'PREMOLDADA' where codigo = 'CASA PRE1' and tipo is null;
commit;
