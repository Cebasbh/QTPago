-- RF11 · Frecuencia configurable en gastos fijos recurrentes y validación de categoría de gasto.
alter table public.gastos_fijos
  add column if not exists frecuencia text not null default 'mensual'
  check (frecuencia in ('mensual', 'bimestral', 'trimestral', 'semestral', 'anual'));

drop policy if exists gastos_fijos_propietario on public.gastos_fijos;
create policy gastos_fijos_propietario on public.gastos_fijos for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and exists (
      select 1 from public.categorias c
      where c.owner_id = gastos_fijos.owner_id
        and c.id = gastos_fijos.categoria_id
        and c.tipo = 'gasto'
    )
  );
