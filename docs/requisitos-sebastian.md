# Sebastián · RF4, RF5, RF6 y RF17

Fuente: `Catalogo de requisitos y Product Backlog.xlsx`, hojas «Catalogo Requisitos» y «Product Backlog», filas 5, 6, 7
y 18. El estado «Por hacer» del Excel no describe el estado actual del código; se contrastó con `main`.

| Requisito | Situación encontrada y entrega |
| --- | --- |
| RF4, Sprint 1: registrar gastos e ingresos con monto, método de pago, categoría, fecha y moneda | El registro existía. La moneda es la de la cuenta (HU02, CA-02.31: una sola moneda por cuenta, se cambia en Mi cuenta), así que no se pide en cada movimiento. Se pasa el formulario al diseño nuevo: calendario propio para la fecha y el vencimiento (el mismo del resumen, con fecha tecleable), listas desplegables oscuras, secciones y animaciones de entrada. Las fechas deben estar entre 2000 y 2099, y el vencimiento no puede ser anterior a la fecha del gasto. |
| RF5, Sprint 1: editar y eliminar; los totales se actualizan después de cada cambio | Existían, pero eliminar no revisaba errores (redirigía como si hubiera borrado) y la edición de una compra en cuotas ignoraba el error al guardar su descripción. Ahora ambas acciones avisan en pantalla, eliminar detecta si el movimiento ya no existe, y la fecha de pago se conserva desde la base de datos, no desde la petición. Cada cambio vacía la caché de la app, así que los totales del resumen, los pagos y los presupuestos se actualizan. Pantalla de edición rediseñada con una sección «Eliminar» de peligro y confirmación explícita. |
| RF6, Sprint 1: estados pendiente, pagado y vencido, diferenciando los vencidos | «Vencido» no se guarda: es un pendiente cuyo vencimiento pasó, en hora de Lima. Se centralizan las reglas en `src/lib/movimientos.ts` (`datosDePago`): un pendiente exige vencimiento y no tiene fecha de pago; un ingreso siempre está cobrado; el cobro automático solo lo asigna un gasto fijo. Registrar o deshacer un pago ahora avisa si ya cambió en otra pestaña. Pagos se rediseña: cifras de vencido, próximos 7 días y pagado; filas vencidas en rojo con «Venció hace N días»; botón principal en los vencidos. En Movimientos, las filas vencidas llevan una marca roja y un aviso enlaza a Pagos. |
| RF17, Sprint 2: alertar cuando el gasto se acerca o supera el presupuesto | No existía. Una categoría está «cerca» desde el 80 % de su límite (llegar justo al 100 % también) y «superada» cuando lo gastado lo pasa; se compara en céntimos. Las alertas aparecen en Presupuestos (insignia, barra y borde ámbar o rojo por categoría, y un aviso general), en el Resumen (mismo mes que «Por pagar») y en Movimientos del mes. Además, al registrar o editar un gasto, el formulario avisa antes de guardar si con ese monto la categoría llega al 80 % o supera el límite; al editar no se cuenta dos veces el monto anterior. |

Las alertas se calculan con los presupuestos de RF16 (`consultar_presupuestos`), sin migraciones nuevas: una compra en
cuotas cuenta una vez por su total en el mes de la compra y solo se suman los gastos en la moneda de la cuenta. El
umbral es fijo (`UMBRAL_ALERTA` en `src/lib/alertas-presupuesto.ts`). No se agregan correos ni notificaciones push.

## Verificación

- `npx vitest run`: 533 pruebas. Las nuevas:
  - `src/lib/movimientos.test.ts`: rango de fechas, coherencia de estados, «vencido» derivado y textos de vencimiento,
    incluido el cruce de año.
  - `src/app/(app)/movimientos/acciones-rf5-rf6.test.ts`: registrar (campos guardados, validaciones sin escrituras,
    errores de la base de datos), editar (fecha de pago conservada, cambios de estado, cobro automático, compras en
    cuotas y su error), eliminar (mes de vuelta, fila inexistente, error, id inválido) y registrar o deshacer pagos
    (filtros por estado, fecha de Lima, doble clic).
  - `src/lib/alertas-presupuesto.test.ts`: límites 79,99 %, 80 %, 100 % y 100,01 %, céntimos, orden de las alertas y
    aviso antes de guardar.
  - `src/app/(app)/page.test.ts`: aviso del Resumen con enlace a Presupuestos del mismo mes, y mes en curso en las vistas
    de año, rango y todo.
- `npm run test:db`: RLS, aislamiento, compras, pagos, prepagos, presupuestos y resúmenes en PostgreSQL embebido.
- `npm run lint`, `npx tsc --noEmit` y `npm run build`.

No se modifican funcionalidades de otros requisitos. En pantallas compartidas solo se agrega: el aviso de presupuestos en
el Resumen y una etiqueta opcional del calendario de días (`CalendarioDias`) para nombrarlo cuando elige una sola fecha.
