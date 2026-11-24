-- HU02 · Gestión de cuenta (RF2) · Integridad del perfil en la BD (CA-02.19 y CA-02.20)
--
-- 1. Por la API de datos, el usuario solo puede cambiar nombres, apellidos y moneda de su perfil.
--    Hasta 0001 también podía cambiar su rol y su fecha de alta: RLS decide QUÉ filas se tocan, no
--    QUÉ columnas. Se quita el UPDATE de tabla y se da por columna. anon tampoco lo necesita: no tiene
--    política sobre perfiles, así que no podía cambiar filas, pero tenía el permiso por defecto.
-- 2. Nombres y apellidos: 60 caracteres como máximo, igual que la app (PA-4). La BD no exige que el
--    nombre tenga contenido: al_crear_usuario guarda '' cuando alguien se registra por la API de Auth
--    sin metadatos, y ese alta fallaría. Las demás reglas (letras, invisibles) las aplica la app.
--
-- Reversa: supabase/reversas/0002_perfiles_integridad.sql

revoke update on table public.perfiles from anon, authenticated;
grant update (nombres, apellidos, moneda_codigo) on table public.perfiles to authenticated;

alter table public.perfiles
  add constraint perfiles_nombres_largo check (char_length(nombres) <= 60),
  add constraint perfiles_apellidos_largo check (char_length(apellidos) <= 60);
