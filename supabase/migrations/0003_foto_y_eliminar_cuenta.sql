-- Foto de perfil y eliminación de la cuenta. Reversa: supabase/reversas/0003_foto_y_eliminar_cuenta.sql
--
-- 1. perfiles.foto_ruta: dónde está la foto en Storage. Solo puede apuntar a la carpeta del propio usuario y a un
--    nombre como los que pone el servidor (<id>/<milisegundos>.jpg|png|webp). Los perfiles actuales quedan en null.
-- 2. Cubeta privada «avatares»: hasta 2 MB por archivo, solo JPG, PNG y WebP. Cada usuario sube, ve y borra solo los
--    archivos de su carpeta (<su id>/...); nadie ve los de otro, ni sin sesión. No hay política de update: una foto
--    nueva siempre es un archivo nuevo.
-- 3. eliminar_cuenta(): borra de auth.users al usuario de la sesión y, en cascada, su perfil y todos sus datos.
--    Exige que la contraseña se haya escrito hace menos de 5 minutos (claim «amr» del token de Supabase Auth, que
--    conserva el momento del ingreso aunque el token se renueve): con una sesión robada o abierta hace tiempo no
--    basta. Corre como dueña de la función porque la app no tiene acceso a auth.users. No recibe parámetros: solo
--    puede eliminar la cuenta de quien la llama. Los archivos de Storage los borra antes la app (SQL no puede).

alter table public.perfiles
  add column foto_ruta text,
  add constraint perfiles_foto_ruta_propia
    check (foto_ruta ~ ('^' || id::text || '/[0-9]{1,16}\.(jpg|png|webp)$'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy avatares_select on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatares_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatares_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.eliminar_cuenta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  usuario uuid := auth.uid();
  ingreso bigint;
begin
  if usuario is null then
    raise exception 'Se necesita una sesión.' using errcode = '42501';
  end if;
  select max((metodo ->> 'timestamp')::bigint) into ingreso
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as metodo
  where metodo ->> 'method' = 'password';
  if ingreso is null or ingreso < extract(epoch from now()) - 300 then
    raise exception 'Vuelve a escribir tu contraseña para eliminar la cuenta.' using errcode = '42501';
  end if;
  delete from auth.users where id = usuario;
end;
$$;

revoke execute on function public.eliminar_cuenta() from public, anon;
grant execute on function public.eliminar_cuenta() to authenticated;
