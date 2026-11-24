-- Nombres de métodos de pago únicos en cada cuenta, sin distinguir mayúsculas ni espacios en los extremos,
-- igual que las categorías. El método de cada tarjeta se llama «Tarjeta» más el nombre de la tarjeta, así
-- que también impide dos tarjetas con el mismo nombre en una cuenta. Otras cuentas pueden repetir nombres.
-- Si alguna cuenta ya tuviera nombres repetidos, crear el índice falla y la migración no se aplica.
-- Reversa: supabase/reversas/0002_metodos_pago_nombre_unico.sql
create unique index metodos_pago_nombre_unico on public.metodos_pago (owner_id, lower(btrim(nombre)));
