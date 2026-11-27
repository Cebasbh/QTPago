-- RF14 · Hogar e integrantes (por invitación, con rol de solo consulta) y aislamiento por RLS.

create table public.hogares (
  id        uuid primary key default gen_random_uuid(),
  owner_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre    text not null check (length(btrim(nombre)) between 1 and 60),
  creado_en timestamptz not null default now(),
  unique (owner_id),
  unique (owner_id, id)
);

create table public.integrantes_hogar (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  hogar_id          uuid not null,
  nombre            text not null check (length(btrim(nombre)) between 1 and 60),
  correo            text check (correo is null or correo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  rol               text not null default 'consulta' check (rol in ('administrador', 'consulta')),
  estado            text not null default 'activo' check (estado in ('activo', 'pendiente', 'inactivo')),
  usuario_id        uuid references auth.users (id) on delete set null,
  codigo_invitacion text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  creado_en         timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, hogar_id) references public.hogares (owner_id, id) on delete cascade,
  check (rol <> 'administrador' or estado = 'activo')
);

create unique index integrantes_hogar_nombre_unico
  on public.integrantes_hogar (hogar_id, lower(btrim(nombre)));

create unique index integrantes_hogar_correo_unico
  on public.integrantes_hogar (hogar_id, lower(btrim(correo)))
  where correo is not null;

create index integrantes_hogar_usuario_idx
  on public.integrantes_hogar (usuario_id)
  where usuario_id is not null;

-- Helper sin recursión de RLS: indica si el usuario autenticado es miembro activo (solo consulta) de un hogar.
create or replace function public.es_miembro_hogar(p_hogar_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.integrantes_hogar i
     where i.hogar_id = p_hogar_id
       and i.usuario_id = (select auth.uid())
       and i.estado = 'activo'
  )
$$;
revoke all on function public.es_miembro_hogar(uuid) from public, anon;
grant execute on function public.es_miembro_hogar(uuid) to authenticated;

-- RLS de hogares: el dueño gestiona su hogar; los miembros invitados activos solo pueden leerlo.
alter table public.hogares enable row level security;
create policy hogares_propietario on public.hogares for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy hogares_miembro_lectura on public.hogares for select to authenticated
  using (public.es_miembro_hogar(id));

-- RLS de integrantes: el dueño gestiona; los miembros activos del mismo hogar solo leen.
alter table public.integrantes_hogar enable row level security;
create policy integrantes_hogar_propietario on public.integrantes_hogar for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy integrantes_hogar_miembro_lectura on public.integrantes_hogar for select to authenticated
  using (public.es_miembro_hogar(hogar_id));

-- RPC RF14: crea el hogar del usuario y lo registra automáticamente como primer integrante administrador.
create or replace function public.crear_hogar(p_nombre text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_hogar   uuid;
  v_nombre  text;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para crear un hogar.' using errcode = '42501';
  end if;

  insert into public.hogares (nombre)
  values (btrim(p_nombre))
  returning id into v_hogar;

  select coalesce(nullif(btrim(nombres || ' ' || apellidos), ''), 'Yo')
    into v_nombre
    from public.perfiles
   where id = v_uid;

  insert into public.integrantes_hogar (hogar_id, nombre, rol, estado, usuario_id)
  values (v_hogar, coalesce(v_nombre, 'Yo'), 'administrador', 'activo', v_uid);

  return v_hogar;
end $$;
revoke all on function public.crear_hogar(text) from public, anon;
grant execute on function public.crear_hogar(text) to authenticated;

-- RPC RF14: acepta una invitación por código y vincula al usuario autenticado con rol de solo consulta.
create or replace function public.aceptar_invitacion_hogar(p_codigo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_row   public.integrantes_hogar%rowtype;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para aceptar una invitación.' using errcode = '42501';
  end if;

  select *
    into v_row
    from public.integrantes_hogar
   where codigo_invitacion = lower(btrim(p_codigo))
     and estado = 'pendiente'
     and rol = 'consulta'
   for update;

  if not found then
    raise exception 'La invitación no existe o ya fue utilizada.' using errcode = 'P0002';
  end if;

  if v_row.owner_id = v_uid then
    raise exception 'Ya eres el administrador de este hogar.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.integrantes_hogar
     where hogar_id = v_row.hogar_id and usuario_id = v_uid and id <> v_row.id
  ) then
    raise exception 'Ya formas parte de este hogar.' using errcode = '23505';
  end if;

  update public.integrantes_hogar
     set usuario_id = v_uid,
         estado = 'activo'
   where id = v_row.id;

  return v_row.hogar_id;
end $$;
revoke all on function public.aceptar_invitacion_hogar(text) from public, anon;
grant execute on function public.aceptar_invitacion_hogar(text) to authenticated;
