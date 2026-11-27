-- Resumen de la pantalla de inicio para cualquier periodo (un mes, un año, un rango de fechas o todo el
-- historial), sumado en la base de datos en una sola consulta: así la pantalla no lee los movimientos fila por fila y
-- tarda lo mismo con un mes que con años de datos.
--
-- Devuelve el saldo anterior al periodo, el saldo de hoy, los ingresos, los gastos y los gastos fijos del periodo, la
-- primera y la última fecha con movimientos, cuántos movimientos del periodo están en otra moneda, y los gastos
-- sumados por categoría, por método de pago y por mes.
-- * Solo suma la moneda de la cuenta: no hay conversión entre monedas.
-- * Cada movimiento cuenta por su fecha, en cualquier estado (pagado, pendiente o con cobro automático), igual que
--   el balance del mes. Una compra en cuotas es un solo movimiento: cuenta una vez, por su total, en su fecha.
-- * Un gasto es fijo si lo creó la generación mensual de gastos fijos. Lo marca su periodo, que se conserva aunque se
--   elimine el gasto fijo (solo se vacía gasto_fijo_id).
-- * p_desde y p_hasta incluyen sus dos días; si los dos son nulos, suma todo el historial. p_hoy es el día de hoy en
--   Lima, que calcula la app.
-- * security invoker: corre con los permisos de quien la llama, así que RLS deja ver solo los movimientos propios.
--   Usa el índice movimientos_owner_fecha.
create function public.resumen_periodo(p_desde date, p_hasta date, p_hoy date)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with m as (
    select mv.tipo, mv.monto, mv.fecha, mv.categoria_id, mv.metodo_pago_id,
           mv.periodo is not null or mv.gasto_fijo_id is not null as fijo,
           mv.moneda_codigo = u.moneda_codigo as en_moneda,
           (p_desde is null or mv.fecha >= p_desde) and (p_hasta is null or mv.fecha <= p_hasta) as dentro
    from public.movimientos mv
    join public.perfiles u on u.id = mv.owner_id
    where mv.owner_id = (select auth.uid())
  ),
  p as (select * from m where en_moneda)
  select jsonb_build_object(
    'saldo_anterior', coalesce((select sum(case tipo when 'ingreso' then monto else -monto end) from p where fecha < p_desde), 0),
    'saldo_hoy',      coalesce((select sum(case tipo when 'ingreso' then monto else -monto end) from p where fecha <= p_hoy), 0),
    'ingresos',       coalesce((select sum(monto) from p where dentro and tipo = 'ingreso'), 0),
    'gastos',         coalesce((select sum(monto) from p where dentro and tipo = 'gasto'), 0),
    'gastos_fijos',   coalesce((select sum(monto) from p where dentro and tipo = 'gasto' and fijo), 0),
    'primera_fecha',  (select min(fecha) from p),
    'ultima_fecha',   (select max(fecha) from p),
    'en_otra_moneda', (select count(*) from m where dentro and not en_moneda),
    'por_categoria',  coalesce((select jsonb_agg(jsonb_build_object('id', categoria_id, 'total', total))
                        from (select categoria_id, sum(monto) total from p where dentro and tipo = 'gasto' group by categoria_id) c), '[]'::jsonb),
    'por_metodo',     coalesce((select jsonb_agg(jsonb_build_object('id', metodo_pago_id, 'total', total))
                        from (select metodo_pago_id, sum(monto) total from p where dentro and tipo = 'gasto' group by metodo_pago_id) x), '[]'::jsonb),
    'por_mes',        coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'ingresos', ingresos, 'gastos', gastos) order by mes)
                        from (select to_char(fecha, 'YYYY-MM') mes,
                                     coalesce(sum(monto) filter (where tipo = 'ingreso'), 0) ingresos,
                                     coalesce(sum(monto) filter (where tipo = 'gasto'), 0) gastos
                              from p where dentro group by to_char(fecha, 'YYYY-MM')) y), '[]'::jsonb)
  );
$$;

revoke all on function public.resumen_periodo(date, date, date) from public, anon;
grant execute on function public.resumen_periodo(date, date, date) to authenticated;
