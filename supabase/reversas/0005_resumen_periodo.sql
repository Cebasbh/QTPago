-- Reversa de supabase/migrations/0005_resumen_periodo.sql: quita la función que suma el resumen de un periodo y la
-- saca del registro de migraciones, para que db:migrate pueda aplicarla de nuevo.
-- Se corre a mano en el editor SQL de Supabase, después de revertir el código que la usa: sin la función, el inicio
-- da error.
drop function if exists public.resumen_periodo(date, date, date);
delete from public._migraciones where nombre = '0005_resumen_periodo.sql';
