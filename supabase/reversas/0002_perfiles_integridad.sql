-- Reversa de supabase/migrations/0002_perfiles_integridad.sql (HU02).
-- Deja perfiles como con 0001: UPDATE de tabla para anon y authenticated (los privilegios por defecto de
-- Supabase) y sin el límite de 60 caracteres. Borra el registro de la migración para que
-- `npm run db:migrate` pueda volver a aplicarla.
-- Se ejecuta a mano en Supabase > SQL Editor. La prueba `npm run test:db` la aplica en PGlite.
begin;

alter table public.perfiles
  drop constraint if exists perfiles_nombres_largo,
  drop constraint if exists perfiles_apellidos_largo;

revoke update (nombres, apellidos, moneda_codigo) on table public.perfiles from authenticated;
grant update on table public.perfiles to anon, authenticated;

do $$
begin
  if to_regclass('public._migraciones') is not null then
    delete from public._migraciones where nombre = '0002_perfiles_integridad.sql';
  end if;
end $$;

commit;
