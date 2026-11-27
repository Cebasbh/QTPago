# QTPago

PWA mobile-first para registrar gastos e ingresos, controlar tarjetas de crédito en cuotas con interés real, gastos fijos recurrentes y el panel de pagos del mes.
Proyecto del curso Proyecto de Software, Grupo 2.

**Estado:** Release 1 (RF1–RF13).

## Stack

- Next.js 16 (App Router, Server Actions) + TypeScript + Tailwind CSS 4
- Supabase: Postgres, Auth y Row Level Security
- Vitest para el motor financiero y las fechas; PGlite para las pruebas de base de datos

## Puesta en marcha

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia `.env.example` a `.env.local` y completa:
   - `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: en Supabase › Connect › Framework › Next.js.
   - `DATABASE_URL`: en Supabase › Connect › Direct › **Session pooler** (incluye la contraseña de la BD). Solo la usa el script de migraciones.
3. Aplica el esquema:

   ```bash
   npm run db:migrate
   ```

4. Levanta la app en http://localhost:3000:

   ```bash
   npm run dev
   ```

> Para desarrollar sin confirmar correos, desactiva **Authentication › Sign In / Providers › Email › Confirm email** en Supabase.
> Si lo dejas activo, en **Authentication › URL Configuration** pon `http://localhost:3000` como Site URL y agrega `http://localhost:3000/auth/confirm` a las Redirect URLs.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm test` | Todas las pruebas: Vitest, `test:db` y `test:hu18` (esta última se omite si el `.env` no tiene Supabase) |
| `npm run test:db` | Aplica las migraciones en un Postgres embebido y prueba RLS, aislamiento entre usuarios, RPCs e idempotencia |
| `npm run test:hu18` | Compila la app y prueba el resumen mensual por HTTP contra el Supabase del `.env`, con una cuenta temporal que borra al terminar |
| `npm run db:migrate` | Aplica en Supabase las migraciones pendientes de `supabase/migrations` |
| `npm run lint` | ESLint |

## Decisiones de diseño (ligadas al acta)

| Riesgo del acta | Cómo se mitiga |
| --- | --- |
| Fuga de datos entre usuarios | Cada tabla tiene `owner_id` y RLS `owner_id = auth.uid()`. Las FK son **compuestas** `(owner_id, id)`: no se puede enlazar un registro con la categoría o tarjeta de otro usuario aunque se conozca su id. Lo prueba `test:db`. |
| Errores en cuotas e intereses | `src/lib/finanzas.ts` es puro y está probado. Convierte la TEA a TEM = (1+TEA)^(1/12) − 1 y aplica el **método francés**. Las pruebas verifican un error < 1 % frente al cálculo manual. La cuota del banco se puede registrar para comparar. |
| Gastos fijos duplicados | Índice único `(gasto_fijo_id, periodo)` + `on conflict do nothing`: correr la generación N veces crea un solo cargo. Corre a diario con `pg_cron` y además al abrir la app. |
| Fechas y zona horaria | Una sola capa de fechas (`src/lib/fechas.ts` y `hoy_lima()` en SQL) en America/Lima. Las fechas de negocio son `date`. |

### Reglas de negocio

- **Estados de pago (RF6):** `pendiente`, `pagado` y `auto` (registrado automáticamente). *Vencido* no se guarda: es un pendiente cuya fecha de vencimiento ya pasó (hora Lima).
- **Compra con tarjeta (RF7/RF8):** la compra entra al estado de cuenta del próximo corte, incluido el mismo día de corte, y la primera cuota vence en el siguiente día de pago. Toda compra con crédito genera cuotas; una compra "sin cuotas" tiene 1 cuota.
- **Deuda (RF9):** es la suma de las cuotas pendientes, separada en capital e interés.
- **Prepago (RF10):** se abona a capital antes del próximo vencimiento y se mantiene la cuota, con lo que se reduce el plazo. El interés ahorrado es lo que faltaba pagar menos (el prepago + lo que queda). No se modelan intereses por días dentro del periodo.
- **Panel de pagos (RF13):** reúne los pendientes y vencidos del mes, más los vencidos de meses anteriores. Las cuotas de cada tarjeta se agrupan por fecha de vencimiento, es decir, por estado de cuenta.

## Estructura

```
src/
  app/(auth)/        login, registro, cierre de sesión
  app/(app)/         resumen, movimientos, pagos, tarjetas, gastos-fijos, ajustes
  app/auth/confirm   confirmación de correo
  lib/finanzas.ts    motor financiero (con tests)
  lib/fechas.ts      capa de fechas America/Lima (con tests)
  lib/pagos.ts       armado del panel de pagos
  proxy.ts           refresco de sesión y protección de rutas
supabase/
  migrations/        esquema SQL versionado
  tests/             pruebas de BD (RLS y aislamiento)
```

## Pendiente: Release 2 (RF14–RF19)

Hogar y miembros (por invitación, con rol de solo consulta), gastos compartidos, presupuestos con alertas, dashboard y recordatorios.
