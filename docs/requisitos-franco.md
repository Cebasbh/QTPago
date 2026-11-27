# Franco · RF9, RF10 y RF19

Fuente: `Catalogo de requisitos y Product Backlog.xlsx`, hojas «Catalogo Requisitos»
y «Product Backlog», filas 10, 11 y 20. El estado «Por hacer» del Excel no describe
el estado actual del código; se contrastó con `main`.

| Requisito | Situación encontrada y entrega |
| --- | --- |
| RF9, Sprint 1: interés informado por el banco, deuda total y cuotas futuras por tarjeta | Ya existían la TEA por tarjeta y compra, la cuota informada por el banco, la deuda separada en capital e intereses y el cronograma. Se corrige la lectura paginada de cuotas para evitar deudas truncadas al superar mil registros. |
| RF10, Sprint 1: prepagos y ahorro de intereses | Ya existían la simulación, el registro de prepagos parciales y totales, el nuevo cronograma y el historial de ahorro. Se añade cobertura de la acción de servidor y se propaga un error de lectura de la compra en lugar de tratarlo como ausencia de cuotas. |
| RF19, Sprint 2: recordatorios y resumen periódico | Se añade `/recordatorios`, accesible desde el menú. Muestra todos los pagos vencidos y los próximos siete días, incluido hoy, tanto gastos pendientes como estados de cuenta de tarjetas. Reutiliza el resumen mensual existente y abre por defecto el último mes terminado. |

Los recordatorios se generan dentro de la aplicación con los datos vigentes de la
sesión, en hora de Lima. Al abrir la pantalla se recalculan; después de un pago o
prepago se invalida la vista mediante las acciones existentes. Los avisos incluyen
pagos del siguiente mes cuando caen dentro de los siete días. No se incluyen pagos
ya realizados y las cuotas se agrupan por tarjeta y vencimiento, incluso si la
tarjeta está desactivada pero todavía tiene deuda.

El resumen conserva las reglas de RF18: una compra se cuenta una sola vez por su
monto total; no se duplican las cuotas. Los montos de otra moneda se avisan y no se
suman sin conversión. Cada recordatorio conserva su moneda. Esta entrega no agrega
correo electrónico, notificaciones push ni migraciones de base de datos.

## Verificación

- `npx vitest run`: regresiones y pruebas de RF9, RF10 y RF19, límites de siete
  días, fin de mes/año, día de Lima, meses inválidos, errores de lectura, paginación,
  agrupación de tarjetas, importes y navegación.
- `npm run test:db`: RLS, aislamiento, registro de compras, pagos, prepagos y
  resúmenes en PostgreSQL embebido.
- `npm run lint`, `npx tsc --noEmit` y compilación de producción.
- `src/lib/recordatorios-fuzz.test.ts`: 5.000 ventanas de fechas y 2.000 prepagos
  aleatorios con semillas fijas y verificaciones independientes de conservación.
- Con la app iniciada en el puerto 3029 y las variables locales de la cuenta de
  desarrollo: `node e2e/franco/caja-negra-http.mjs`. Comprueba los formularios reales,
  los cambios en Supabase y que las otras ocho pantallas siguen respondiendo. Crea
  únicamente filas propias de prueba y las elimina al terminar. El modo
  `--vista-previa` permite mirar esos avisos durante un máximo de un minuto.

En Windows, si Turbopack falla al iniciar sus procesos auxiliares, la compilación
puede verificarse con `npm run build -- --webpack`, sin cambiar la configuración
del proyecto.

No se modifican funcionalidades de otros requisitos. El único cambio del menú es
la entrada a la pantalla de RF19 y su correspondiente expectativa de navegación.
