-- Reversa de supabase/migrations/0003_foto_y_eliminar_cuenta.sql: quita la foto de perfil y la eliminación de la
-- cuenta, y la saca del registro de migraciones para que db:migrate pueda aplicarla de nuevo.
-- Antes, y después de revertir el código que la usa:
--   1. En el panel de Supabase, Storage > avatares: vaciar la cubeta y eliminarla. Supabase no deja borrar archivos
--      ni cubetas con SQL (disparador storage.protect_delete): se borran con la API de Storage o desde el panel.
--   2. Correr este archivo en el editor SQL. Las fotos que tuvieran los perfiles se pierden con la columna.
drop function if exists public.eliminar_cuenta();
drop policy if exists avatares_select on storage.objects;
drop policy if exists avatares_insert on storage.objects;
drop policy if exists avatares_delete on storage.objects;
alter table public.perfiles drop constraint if exists perfiles_foto_ruta_propia;
alter table public.perfiles drop column if exists foto_ruta;
delete from public._migraciones where nombre = '0003_foto_y_eliminar_cuenta.sql';
