-- RF15 · Gastos compartidos del hogar con división por monto o porcentaje y validación exacta de suma total.

create table public.gastos_compartidos (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  hogar_id       uuid not null,
  movimiento_id  uuid,
  descripcion    text not null check (length(btrim(descripcion)) between 1 and 120),
  monto_total    numeric(12,2) not null check (monto_total > 0),
  fecha          date not null default public.hoy_lima(),
  moneda_codigo  text not null references public.monedas (codigo),
  modo_division  text not null check (modo_division in ('monto', 'porcentaje')),
  creado_en      timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, hogar_id) references public.hogares (owner_id, id) on delete cascade,
  foreign key (owner_id, movimiento_id) references public.movimientos (owner_id, id) on delete set null (movimiento_id)
);

create index gastos_compartidos_hogar_fecha
  on public.gastos_compartidos (hogar_id, fecha desc, creado_en desc);

create table public.gastos_compartidos_divisiones (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  gasto_compartido_id uuid not null,
  integrante_id       uuid not null,
  monto               numeric(12,2) not null check (monto >= 0),
  porcentaje          numeric(6,2) not null check (porcentaje >= 0 and porcentaje <= 100),
  unique (gasto_compartido_id, integrante_id),
  foreign key (owner_id, gasto_compartido_id) references public.gastos_compartidos (owner_id, id) on delete cascade,
  foreign key (owner_id, integrante_id) references public.integrantes_hogar (owner_id, id) on delete cascade
);

create index gastos_compartidos_divisiones_gasto
  on public.gastos_compartidos_divisiones (gasto_compartido_id);

-- RLS: propietario gestiona; miembros invitados activos del hogar tienen acceso de solo consulta.
alter table public.gastos_compartidos enable row level security;
create policy gastos_compartidos_propietario on public.gastos_compartidos for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy gastos_compartidos_miembro_lectura on public.gastos_compartidos for select to authenticated
  using (public.es_miembro_hogar(hogar_id));

alter table public.gastos_compartidos_divisiones enable row level security;
create policy gastos_compartidos_div_propietario on public.gastos_compartidos_divisiones for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy gastos_compartidos_div_miembro_lectura on public.gastos_compartidos_divisiones for select to authenticated
  using (
    exists (
      select 1
        from public.gastos_compartidos g
       where g.id = gastos_compartidos_divisiones.gasto_compartido_id
         and public.es_miembro_hogar(g.hogar_id)
    )
  );

-- RPC atómico RF15: crea o edita un gasto compartido validando que la suma de divisiones coincida con el monto total.
create or replace function public.guardar_gasto_compartido(
  p_gasto_id uuid,
  p_hogar_id uuid,
  p_movimiento_id uuid,
  p_descripcion text,
  p_monto_total numeric,
  p_fecha date,
  p_moneda_codigo text,
  p_modo_division text,
  p_divisiones jsonb
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id              uuid;
  v_total           numeric(12,2) := round(p_monto_total, 2);
  v_suma_montos     numeric(12,2);
  v_suma_pct        numeric(8,2);
  v_cantidad        integer;
  v_ajenos          integer;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión.' using errcode = '42501';
  end if;

  if v_total is null or v_total <= 0 then
    raise exception 'El monto total debe ser mayor a cero.' using errcode = '22023';
  end if;

  if p_modo_division not in ('monto', 'porcentaje') then
    raise exception 'Modo de división inválido.' using errcode = '22023';
  end if;

  if p_divisiones is null or jsonb_typeof(p_divisiones) <> 'array' or jsonb_array_length(p_divisiones) = 0 then
    raise exception 'Debes asignar al menos un integrante.' using errcode = '22023';
  end if;

  select count(*),
         coalesce(sum(round(d.monto, 2)), 0),
         coalesce(sum(round(d.porcentaje, 2)), 0)
    into v_cantidad, v_suma_montos, v_suma_pct
    from jsonb_to_recordset(p_divisiones) as d(integrante_id uuid, monto numeric, porcentaje numeric);

  if v_cantidad = 0 or v_suma_montos <> v_total then
    raise exception 'La suma de las divisiones (%) no coincide con el monto total (%).', v_suma_montos, v_total
      using errcode = '22023';
  end if;

  if p_modo_division = 'porcentaje' and v_suma_pct <> 100.00 then
    raise exception 'La suma de los porcentajes (%) debe ser 100%%.', v_suma_pct
      using errcode = '22023';
  end if;

  select count(*)
    into v_ajenos
    from jsonb_to_recordset(p_divisiones) as d(integrante_id uuid, monto numeric, porcentaje numeric)
    left join public.integrantes_hogar i
      on i.id = d.integrante_id and i.hogar_id = p_hogar_id
   where i.id is null;

  if v_ajenos > 0 then
    raise exception 'Todos los integrantes deben pertenecer al hogar seleccionado.' using errcode = '22023';
  end if;

  if p_gasto_id is null then
    insert into public.gastos_compartidos
      (hogar_id, movimiento_id, descripcion, monto_total, fecha, moneda_codigo, modo_division)
    values
      (p_hogar_id, p_movimiento_id, btrim(p_descripcion), v_total, p_fecha, p_moneda_codigo, p_modo_division)
    returning id into v_id;
  else
    update public.gastos_compartidos
       set movimiento_id = p_movimiento_id,
           descripcion = btrim(p_descripcion),
           monto_total = v_total,
           fecha = p_fecha,
           moneda_codigo = p_moneda_codigo,
           modo_division = p_modo_division
     where id = p_gasto_id
       and hogar_id = p_hogar_id
    returning id into v_id;

    if v_id is null then
      raise exception 'El gasto compartido no existe o no tienes permiso para editarlo.' using errcode = '42501';
    end if;

    delete from public.gastos_compartidos_divisiones where gasto_compartido_id = v_id;
  end if;

  insert into public.gastos_compartidos_divisiones (gasto_compartido_id, integrante_id, monto, porcentaje)
  select v_id, d.integrante_id, round(d.monto, 2), round(d.porcentaje, 2)
    from jsonb_to_recordset(p_divisiones) as d(integrante_id uuid, monto numeric, porcentaje numeric);

  return v_id;
end $$;

revoke all on function public.guardar_gasto_compartido(uuid, uuid, uuid, text, numeric, date, text, text, jsonb) from public, anon;
grant execute on function public.guardar_gasto_compartido(uuid, uuid, uuid, text, numeric, date, text, text, jsonb) to authenticated;
