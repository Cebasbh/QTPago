-- Reversa de supabase/migrations/0002_metodos_pago_nombre_unico.sql: vuelve a permitir nombres de métodos de pago
-- repetidos en una cuenta y la quita del registro de migraciones, para que db:migrate pueda aplicarla de nuevo.
-- Se corre a mano en el editor SQL de Supabase, después de revertir el código que la necesita.
drop index if exists public.metodos_pago_nombre_unico;
delete from public._migraciones where nombre = '0002_metodos_pago_nombre_unico.sql';
