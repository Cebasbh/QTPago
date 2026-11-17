-- QTPago · Release 1 (RF1–RF13) · Esquema inicial
--
-- Principio de diseño (acta, riesgo 1): el aislamiento por propietario vive en el
-- modelo de datos, no en cada consulta:
--   1. Toda tabla de negocio tiene owner_id (default auth.uid()).
--   2. RLS: cada usuario solo ve y escribe filas con owner_id = auth.uid().
--   3. Las FK son compuestas (owner_id, x_id), así es imposible enlazar un
--      movimiento con la categoría/tarjeta de OTRO usuario aunque se conozca su id.
-- Fechas de negocio: tipo date en zona America/Lima (acta, riesgo 4).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Utilidades de fecha (zona horaria única: America/Lima)
-- ---------------------------------------------------------------------------
create or replace function public.hoy_lima()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Lima')::date
$$;

-- Día `dia` del periodo 'YYYY-MM', recortado al último día del mes (31 → 28/29/30).
create or replace function public.fecha_en_periodo(p_periodo text, p_dia int)
returns date language sql immutable set search_path = '' as $$
  select make_date(
    split_part(p_periodo, '-', 1)::int,
    split_part(p_periodo, '-', 2)::int,
    least(
      p_dia,
      extract(day from (make_date(split_part(p_periodo, '-', 1)::int,
                                  split_part(p_periodo, '-', 2)::int, 1)
                        + interval '1 month - 1 day'))::int
    )
  )
$$;

-- ---------------------------------------------------------------------------
-- Catálogo global de monedas (RF3.4) · solo lectura para usuarios
-- ---------------------------------------------------------------------------
create table public.monedas (
  codigo  text primary key check (codigo ~ '^[A-Z]{3}$'),
  nombre  text not null,
  simbolo text not null
);
insert into public.monedas (codigo, nombre, simbolo) values
  ('PEN', 'Sol peruano', 'S/'),
  ('USD', 'Dólar estadounidense', 'US$'),
  ('EUR', 'Euro', '€');

alter table public.monedas enable row level security;
create policy monedas_lectura on public.monedas for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Perfil del usuario (RF1, RF2) · 1:1 con auth.users
-- ---------------------------------------------------------------------------
create table public.perfiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nombres       text not null default '',
  apellidos     text not null default '',
  moneda_codigo text not null default 'PEN' references public.monedas (codigo),
  rol           text not null default 'principal' check (rol in ('principal', 'miembro')),
  creado_en     timestamptz not null default now()
);
alter table public.perfiles enable row level security;
create policy perfiles_select on public.perfiles for select to authenticated
  using (id = (select auth.uid()));
create policy perfiles_update on public.perfiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Categorías (RF3.1)
-- ---------------------------------------------------------------------------
create table public.categorias (
  id        uuid primary key default gen_random_uuid(),
  owner_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre    text not null check (length(btrim(nombre)) between 1 and 40),
  tipo      text not null check (tipo in ('gasto', 'ingreso')),
  color     text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  activo    boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (owner_id, id)
);
create unique index categorias_nombre_unico on public.categorias (owner_id, tipo, lower(btrim(nombre)));

-- ---------------------------------------------------------------------------
-- Tarjetas de crédito (RF3.2)
-- ---------------------------------------------------------------------------
create table public.tarjetas (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  alias            text not null check (length(btrim(alias)) between 1 and 40),
  entidad_bancaria text not null check (length(btrim(entidad_bancaria)) between 1 and 60),
  ultimos_digitos  text check (ultimos_digitos ~ '^[0-9]{4}$'),
  linea_credito    numeric(12,2) check (linea_credito >= 0),
  tea_pct          numeric(7,3) not null default 0 check (tea_pct >= 0 and tea_pct < 1000),
  dia_corte        smallint not null check (dia_corte between 1 and 31),
  dia_pago         smallint not null check (dia_pago between 1 and 31),
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  unique (owner_id, id)
);

-- ---------------------------------------------------------------------------
-- Métodos de pago (RF3.3). Cada tarjeta tiene su método "credito" asociado.
-- ---------------------------------------------------------------------------
create table public.metodos_pago (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre     text not null check (length(btrim(nombre)) between 1 and 60),
  tipo       text not null check (tipo in ('efectivo', 'debito', 'credito', 'billetera', 'transferencia')),
  tarjeta_id uuid,
  activo     boolean not null default true,
  creado_en  timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, tarjeta_id) references public.tarjetas (owner_id, id) on delete cascade,
  check ((tipo = 'credito') = (tarjeta_id is not null))
);
create unique index metodos_pago_tarjeta_unica on public.metodos_pago (tarjeta_id) where tarjeta_id is not null;

-- Al crear/renombrar/desactivar una tarjeta se mantiene su método de pago.
create or replace function public.sincronizar_metodo_tarjeta()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.metodos_pago (owner_id, nombre, tipo, tarjeta_id, activo)
    values (new.owner_id, 'Tarjeta ' || new.alias, 'credito', new.id, new.activo);
  else
    update public.metodos_pago
       set nombre = 'Tarjeta ' || new.alias, activo = new.activo
     where tarjeta_id = new.id;
  end if;
  return new;
end $$;
create trigger tarjetas_metodo after insert or update of alias, activo on public.tarjetas
  for each row execute function public.sincronizar_metodo_tarjeta();

-- ---------------------------------------------------------------------------
-- Gastos fijos recurrentes (RF11)
-- ---------------------------------------------------------------------------
create table public.gastos_fijos (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  descripcion      text not null check (length(btrim(descripcion)) between 1 and 80),
  monto            numeric(12,2) not null check (monto > 0),
  categoria_id     uuid not null,
  metodo_pago_id   uuid,
  dia_vencimiento  smallint not null check (dia_vencimiento between 1 and 31),
  cobro_automatico boolean not null default false,
  activo           boolean not null default true,
  fecha_inicio     date not null default public.hoy_lima(),
  creado_en        timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, categoria_id)   references public.categorias (owner_id, id),
  foreign key (owner_id, metodo_pago_id) references public.metodos_pago (owner_id, id)
);

-- ---------------------------------------------------------------------------
-- Movimientos: gastos e ingresos (RF4, RF5, RF6)
--   estado: pendiente | pagado | auto (registrado automáticamente, gasto fijo)
--   "vencido" NO se guarda: es pendiente con fecha_vencimiento < hoy (Lima).
-- ---------------------------------------------------------------------------
create table public.movimientos (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo              text not null check (tipo in ('gasto', 'ingreso')),
  descripcion       text not null default '' check (length(descripcion) <= 120),
  monto             numeric(12,2) not null check (monto > 0),
  fecha             date not null,
  categoria_id      uuid not null,
  metodo_pago_id    uuid,
  moneda_codigo     text not null references public.monedas (codigo),
  estado            text not null default 'pagado' check (estado in ('pendiente', 'pagado', 'auto')),
  fecha_vencimiento date,
  fecha_pago        date,
  gasto_fijo_id     uuid,
  periodo           text check (periodo ~ '^[0-9]{4}-[0-9]{2}$'),
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, categoria_id)   references public.categorias (owner_id, id),
  foreign key (owner_id, metodo_pago_id) references public.metodos_pago (owner_id, id),
  foreign key (owner_id, gasto_fijo_id)  references public.gastos_fijos (owner_id, id)
    on delete set null (gasto_fijo_id),
  check (estado <> 'pendiente' or fecha_vencimiento is not null),
  check (gasto_fijo_id is null or periodo is not null)
);
create index movimientos_owner_fecha on public.movimientos (owner_id, fecha desc);
create index movimientos_owner_venc on public.movimientos (owner_id, fecha_vencimiento) where estado = 'pendiente';
-- Idempotencia de la generación mensual (acta, riesgo 3): un gasto fijo, un periodo, un movimiento.
create unique index movimientos_gasto_fijo_periodo on public.movimientos (gasto_fijo_id, periodo)
  where gasto_fijo_id is not null;

create or replace function public.tocar_actualizado_en()
returns trigger language plpgsql set search_path = '' as $$
begin new.actualizado_en := now(); return new; end $$;
create trigger movimientos_actualizado before update on public.movimientos
  for each row execute function public.tocar_actualizado_en();

-- ---------------------------------------------------------------------------
-- Compras en cuotas (RF7, RF8, RF9) y cronograma de cuotas
-- ---------------------------------------------------------------------------
create table public.compras_cuotas (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  movimiento_id uuid not null unique,
  tarjeta_id    uuid not null,
  descripcion   text not null default '',
  monto_total   numeric(12,2) not null check (monto_total > 0),
  numero_cuotas smallint not null check (numero_cuotas between 1 and 60),
  tea_pct       numeric(7,3) not null check (tea_pct >= 0 and tea_pct < 1000),
  cuota_mensual numeric(12,2) not null check (cuota_mensual > 0),
  cuota_banco   numeric(12,2) check (cuota_banco > 0),
  fecha_compra  date not null,
  estado        text not null default 'activa' check (estado in ('activa', 'pagada', 'prepagada')),
  creado_en     timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, movimiento_id) references public.movimientos (owner_id, id) on delete cascade,
  foreign key (owner_id, tarjeta_id)    references public.tarjetas (owner_id, id)
);
create index compras_tarjeta on public.compras_cuotas (owner_id, tarjeta_id);

create table public.cuotas (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  compra_id         uuid not null,
  numero            smallint not null check (numero >= 1),
  fecha_vencimiento date not null,
  capital           numeric(12,2) not null check (capital >= 0),
  interes           numeric(12,2) not null check (interes >= 0),
  monto             numeric(12,2) not null check (monto >= 0),
  saldo_final       numeric(12,2) not null check (saldo_final >= 0),
  estado            text not null default 'pendiente' check (estado in ('pendiente', 'pagada')),
  fecha_pago        date,
  unique (compra_id, numero),
  foreign key (owner_id, compra_id) references public.compras_cuotas (owner_id, id) on delete cascade
);
create index cuotas_owner_venc on public.cuotas (owner_id, fecha_vencimiento);

-- Prepagos (RF10)
create table public.prepagos (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  compra_id        uuid not null,
  fecha            date not null,
  monto            numeric(12,2) not null check (monto > 0),
  interes_ahorrado numeric(12,2) not null check (interes_ahorrado >= 0),
  cuotas_antes     smallint not null,
  cuotas_despues   smallint not null,
  creado_en        timestamptz not null default now(),
  foreign key (owner_id, compra_id) references public.compras_cuotas (owner_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- RLS por propietario en todas las tablas de negocio
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['categorias','tarjetas','metodos_pago','gastos_fijos',
                           'movimientos','compras_cuotas','cuotas','prepagos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for all to authenticated
                     using (owner_id = (select auth.uid()))
                     with check (owner_id = (select auth.uid()))$p$, t || '_propietario', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Alta de usuario: perfil + categorías y métodos de pago por defecto (RF1, RF3)
-- ---------------------------------------------------------------------------
create or replace function public.al_crear_usuario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles (id, nombres, apellidos)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'nombres', ''),
          coalesce(new.raw_user_meta_data ->> 'apellidos', ''));

  insert into public.categorias (owner_id, nombre, tipo, color) values
    (new.id, 'Alimentación',    'gasto',   '#f97316'),
    (new.id, 'Transporte',      'gasto',   '#0ea5e9'),
    (new.id, 'Vivienda',        'gasto',   '#8b5cf6'),
    (new.id, 'Servicios',       'gasto',   '#14b8a6'),
    (new.id, 'Salud',           'gasto',   '#ef4444'),
    (new.id, 'Entretenimiento', 'gasto',   '#ec4899'),
    (new.id, 'Educación',       'gasto',   '#6366f1'),
    (new.id, 'Otros gastos',    'gasto',   '#64748b'),
    (new.id, 'Sueldo',          'ingreso', '#16a34a'),
    (new.id, 'Otros ingresos',  'ingreso', '#65a30d');

  insert into public.metodos_pago (owner_id, nombre, tipo) values
    (new.id, 'Efectivo',          'efectivo'),
    (new.id, 'Tarjeta de débito', 'debito'),
    (new.id, 'Yape / Plin',       'billetera');
  return new;
end $$;
create trigger auth_usuario_creado after insert on auth.users
  for each row execute function public.al_crear_usuario();

-- ---------------------------------------------------------------------------
-- RF12 · Generación mensual de gastos fijos (idempotente) + cobro automático
--   Llamada por un usuario autenticado → solo procesa SUS gastos fijos.
--   Llamada por pg_cron (sin auth.uid()) → procesa a todos.
-- ---------------------------------------------------------------------------
create or replace function public.generar_gastos_fijos(p_periodo text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_owner   uuid := auth.uid();
  v_hoy     date := public.hoy_lima();
  v_periodo text := coalesce(p_periodo, to_char(v_hoy, 'YYYY-MM'));
  v_creados integer;
begin
  if v_periodo !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'Periodo inválido: %', v_periodo;
  end if;

  insert into public.movimientos
    (owner_id, tipo, descripcion, monto, fecha, categoria_id, metodo_pago_id,
     moneda_codigo, estado, fecha_vencimiento, gasto_fijo_id, periodo)
  select g.owner_id, 'gasto', g.descripcion, g.monto, f.fecha, g.categoria_id, g.metodo_pago_id,
         p.moneda_codigo, 'pendiente', f.fecha, g.id, v_periodo
    from public.gastos_fijos g
    join public.perfiles p on p.id = g.owner_id
    cross join lateral (select public.fecha_en_periodo(v_periodo, g.dia_vencimiento) as fecha) f
   where g.activo
     and (v_owner is null or g.owner_id = v_owner)
     and to_char(g.fecha_inicio, 'YYYY-MM') <= v_periodo
  on conflict (gasto_fijo_id, periodo) where gasto_fijo_id is not null do nothing;
  get diagnostics v_creados = row_count;

  update public.movimientos m
     set estado = 'auto', fecha_pago = m.fecha_vencimiento
    from public.gastos_fijos g
   where m.gasto_fijo_id = g.id
     and g.cobro_automatico
     and m.estado = 'pendiente'
     and m.fecha_vencimiento <= v_hoy
     and (v_owner is null or m.owner_id = v_owner);

  return v_creados;
end $$;
revoke all on function public.generar_gastos_fijos(text) from public, anon;
grant execute on function public.generar_gastos_fijos(text) to authenticated;

-- ---------------------------------------------------------------------------
-- RF7/RF8 · Registrar compra en cuotas de forma atómica.
--   El cronograma lo calcula el motor financiero (src/lib/finanzas.ts, con tests)
--   y llega como JSON. security invoker → RLS aplica a todo.
-- ---------------------------------------------------------------------------
create or replace function public.registrar_compra_cuotas(p_mov jsonb, p_compra jsonb, p_cuotas jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_mov uuid; v_compra uuid;
begin
  insert into public.movimientos (tipo, descripcion, monto, fecha, categoria_id, metodo_pago_id, moneda_codigo, estado)
  values ('gasto', coalesce(p_mov ->> 'descripcion', ''), (p_mov ->> 'monto')::numeric, (p_mov ->> 'fecha')::date,
          (p_mov ->> 'categoria_id')::uuid, (p_mov ->> 'metodo_pago_id')::uuid, p_mov ->> 'moneda_codigo', 'pagado')
  returning id into v_mov;

  insert into public.compras_cuotas (movimiento_id, tarjeta_id, descripcion, monto_total, numero_cuotas,
                                     tea_pct, cuota_mensual, cuota_banco, fecha_compra)
  values (v_mov, (p_compra ->> 'tarjeta_id')::uuid, coalesce(p_mov ->> 'descripcion', ''),
          (p_mov ->> 'monto')::numeric, (p_compra ->> 'numero_cuotas')::smallint,
          (p_compra ->> 'tea_pct')::numeric, (p_compra ->> 'cuota_mensual')::numeric,
          nullif(p_compra ->> 'cuota_banco', '')::numeric, (p_mov ->> 'fecha')::date)
  returning id into v_compra;

  insert into public.cuotas (compra_id, numero, fecha_vencimiento, capital, interes, monto, saldo_final)
  select v_compra, c.numero, c.fecha_vencimiento, c.capital, c.interes, c.monto, c.saldo_final
    from jsonb_to_recordset(p_cuotas) as c(numero smallint, fecha_vencimiento date, capital numeric,
                                           interes numeric, monto numeric, saldo_final numeric);
  return v_mov;
end $$;
revoke all on function public.registrar_compra_cuotas(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.registrar_compra_cuotas(jsonb, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- RF10 · Aplicar prepago: reemplaza las cuotas pendientes por el nuevo cronograma.
-- ---------------------------------------------------------------------------
create or replace function public.aplicar_prepago(
  p_compra_id uuid, p_fecha date, p_monto numeric, p_interes_ahorrado numeric, p_nuevas jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_antes int; v_despues int;
begin
  perform 1 from public.compras_cuotas where id = p_compra_id and estado = 'activa' for update;
  if not found then raise exception 'La compra no existe o no tiene cuotas pendientes'; end if;

  select count(*) into v_antes from public.cuotas where compra_id = p_compra_id and estado = 'pendiente';
  delete from public.cuotas where compra_id = p_compra_id and estado = 'pendiente';

  insert into public.cuotas (compra_id, numero, fecha_vencimiento, capital, interes, monto, saldo_final)
  select p_compra_id, c.numero, c.fecha_vencimiento, c.capital, c.interes, c.monto, c.saldo_final
    from jsonb_to_recordset(p_nuevas) as c(numero smallint, fecha_vencimiento date, capital numeric,
                                           interes numeric, monto numeric, saldo_final numeric);
  v_despues := jsonb_array_length(p_nuevas);

  insert into public.prepagos (compra_id, fecha, monto, interes_ahorrado, cuotas_antes, cuotas_despues)
  values (p_compra_id, p_fecha, p_monto, p_interes_ahorrado, v_antes, v_despues);

  if v_despues = 0 then
    update public.compras_cuotas set estado = 'prepagada' where id = p_compra_id;
  end if;
end $$;
revoke all on function public.aplicar_prepago(uuid, date, numeric, numeric, jsonb) from public, anon;
grant execute on function public.aplicar_prepago(uuid, date, numeric, numeric, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- RF13 · Pagar el estado de cuenta de una tarjeta para una fecha de vencimiento.
-- ---------------------------------------------------------------------------
create or replace function public.pagar_tarjeta(p_tarjeta_id uuid, p_vencimiento date, p_fecha_pago date)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_n integer;
begin
  update public.cuotas c
     set estado = 'pagada', fecha_pago = p_fecha_pago
    from public.compras_cuotas cc
   where c.compra_id = cc.id
     and cc.tarjeta_id = p_tarjeta_id
     and c.fecha_vencimiento = p_vencimiento
     and c.estado = 'pendiente';
  get diagnostics v_n = row_count;

  update public.compras_cuotas cc
     set estado = 'pagada'
   where cc.tarjeta_id = p_tarjeta_id
     and cc.estado = 'activa'
     and not exists (select 1 from public.cuotas c where c.compra_id = cc.id and c.estado = 'pendiente');
  return v_n;
end $$;
revoke all on function public.pagar_tarjeta(uuid, date, date) from public, anon;
grant execute on function public.pagar_tarjeta(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Tarea programada diaria (00:05 hora Lima = 05:05 UTC). Si pg_cron no está
-- disponible, la app igual llama generar_gastos_fijos() al abrir el panel.
-- ---------------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('qtpago-gastos-fijos', '5 5 * * *', 'select public.generar_gastos_fijos()');
exception when others then
  raise notice 'pg_cron no disponible (%); se usará la generación al abrir la app.', sqlerrm;
end $$;
