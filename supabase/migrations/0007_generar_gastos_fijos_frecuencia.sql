-- RF12 · Generación mensual de gastos fijos respetando la frecuencia configurada (mensual, bimestral, trimestral, semestral, anual).

create or replace function public.frecuencia_meses(p_frecuencia text)
returns integer language sql immutable set search_path = '' as $$
  select case p_frecuencia
    when 'mensual'    then 1
    when 'bimestral'  then 2
    when 'trimestral' then 3
    when 'semestral'  then 6
    when 'anual'      then 12
    else 1
  end
$$;

create or replace function public.corresponde_periodo(
  p_fecha_inicio date,
  p_periodo text,
  p_frecuencia text
)
returns boolean language sql immutable set search_path = '' as $$
  with d as (
    select
      ((split_part(p_periodo, '-', 1)::int - extract(year from p_fecha_inicio)::int) * 12)
      + (split_part(p_periodo, '-', 2)::int - extract(month from p_fecha_inicio)::int) as diff_meses,
      public.frecuencia_meses(p_frecuencia) as paso
  )
  select diff_meses >= 0 and mod(diff_meses, paso) = 0 from d
$$;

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
     and public.corresponde_periodo(g.fecha_inicio, v_periodo, g.frecuencia)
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
