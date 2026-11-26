-- RF16 · Un presupuesto por categoría de gasto y mes, en la moneda de la cuenta.
create table public.presupuestos (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  periodo date not null check (extract(day from periodo) = 1),
  categoria_id uuid not null,
  limite numeric(12,2) not null check (limite > 0 and limite <= 9999999999),
  primary key (owner_id, periodo, categoria_id),
  foreign key (owner_id, categoria_id) references public.categorias (owner_id, id)
);

alter table public.presupuestos enable row level security;
revoke all on public.presupuestos from anon, authenticated;
grant select on public.presupuestos to authenticated;
grant insert (periodo, categoria_id, limite), update (limite) on public.presupuestos to authenticated;

create policy presupuestos_propietario on public.presupuestos for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and exists (
      select 1 from public.categorias c
      where c.owner_id = presupuestos.owner_id and c.id = presupuestos.categoria_id and c.tipo = 'gasto'
    )
  );

-- El acumulado se calcula desde los movimientos. Las cuotas y los pagos de tarjeta
-- viven en otras tablas, por lo que la compra se cuenta una sola vez en su fecha.
create function public.consultar_presupuestos(p_periodo date)
returns table (categoria_id uuid, limite numeric, gastado numeric)
language sql stable security invoker set search_path = ''
as $$
  select p.categoria_id, p.limite, coalesce(sum(m.monto), 0)
  from public.presupuestos p
  join public.perfiles u on u.id = p.owner_id
  left join public.movimientos m
    on m.owner_id = p.owner_id
    and m.categoria_id = p.categoria_id
    and m.tipo = 'gasto'
    and m.moneda_codigo = u.moneda_codigo
    and m.fecha >= p.periodo
    and m.fecha < p.periodo + interval '1 month'
  where p.owner_id = (select auth.uid()) and p.periodo = p_periodo
  group by p.categoria_id, p.limite;
$$;

revoke all on function public.consultar_presupuestos(date) from public, anon;
grant execute on function public.consultar_presupuestos(date) to authenticated;
