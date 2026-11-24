# QTPago

PWA mobile-first para registrar gastos e ingresos, controlar tarjetas de crédito en cuotas con interés real, gastos fijos recurrentes y el panel de pagos del mes.
Proyecto del curso Proyecto de Software, Grupo 2.

**Estado:** Release 1 (RF1–RF13).

## Stack

- Next.js 16 (App Router, Server Actions) + TypeScript + Tailwind CSS 4
- Supabase: Postgres, Auth y Row Level Security
- Vitest para el motor financiero, las fechas y la autenticación; PGlite para las pruebas de base de datos

## Puesta en marcha

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia `.env.example` a `.env.local` (o a `.env`; si existen los dos, manda `.env.local`) y completa:
   - `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: en Supabase › Connect › Framework › Next.js.
   - `DATABASE_URL`: en Supabase › Connect › Direct › **Session pooler** (incluye la contraseña de la BD). Solo la usa el script de migraciones. La conexión directa (`db.<proyecto>.supabase.co`) solo funciona por IPv6.
   - `QTPAGO_TEST_EMAIL` y `QTPAGO_TEST_PASSWORD`: una cuenta de prueba ya registrada que cumpla la política de contraseñas. Solo la usa `npm run test:hu01`.
3. Aplica el esquema:

   ```bash
   npm run db:migrate
   ```

4. Levanta la app en http://localhost:3000:

   ```bash
   npm run dev
   ```

5. En Supabase › **Authentication › Sign In / Providers › Email**:
   - **Minimum password length:** 15, igual que la app (ver [Autenticación](#autenticación-hu01)). Así la política también rige si alguien llama a la API de Auth sin pasar por la app.
   - **Password requirements:** sin requisitos de caracteres.
   - **Confirm email:** desactivado. Es la configuración del equipo (decisión PA-1 de la HU01).

> Si algún día activan la confirmación de correo, en **Authentication › URL Configuration** pongan `http://localhost:3000` como Site URL y agreguen `http://localhost:3000/auth/confirm` a las Redirect URLs.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm test` | Pruebas del motor financiero, de la capa de fechas y de la autenticación (Vitest) |
| `npm run test:db` | Aplica las migraciones en un Postgres embebido y prueba RLS, aislamiento entre usuarios, RPCs e idempotencia |
| `npm run test:hu01` | Pruebas de caja negra de la HU01 por HTTP contra el build de producción y el Supabase configurado (requiere `npm run build` y la cuenta de prueba) |
| `npm run test:hu02` | Pruebas de caja negra de la HU02 por HTTP contra el build de producción y el Supabase configurado (requiere `npm run build` y la cuenta de prueba) |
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

## Autenticación (HU01)

Marco: NIST SP 800-63B-4 (§3.1.1.2, contraseñas) y OWASP ASVS 5.0 (V6.2) para las credenciales, y la guía de gestión de sesiones de OWASP para las cookies. La política se valida en el servidor (`src/lib/credenciales.ts`); el formulario solo adelanta el mínimo y los campos obligatorios.

| Regla | Valor | Fuente |
| --- | --- | --- |
| Longitud mínima de la contraseña | 15 caracteres; cada punto de código Unicode cuenta como uno | NIST: 15 cuando la contraseña es el único factor |
| Longitud máxima | 72 bytes en UTF-8, con mensaje propio | Límite de bcrypt en Supabase Auth (ver riesgos aceptados) |
| Composición | Sin reglas: se aceptan espacios, tildes, ñ y emojis | NIST; ASVS 6.2.5 |
| Contraseñas comunes | Se rechazan las 3000 más usadas que cumplen la política, sin distinguir mayúsculas | NIST (lista de bloqueo); ASVS 6.2.4 |
| Tratamiento | No se recorta ni se cambian mayúsculas. Los campos de contraseña no tienen `maxLength` para que el navegador no recorte lo pegado | NIST; ASVS 6.2.8 |
| Correo | Formato básico, sin espacios y en minúsculas; máximo 254 caracteres y 64 antes de la @ | RFC 5321 |

- **Mensajes.** Los errores de Supabase se traducen por su `error.code` (`src/lib/mensajes-auth.ts`); nunca se muestra el texto del proveedor. El inicio de sesión da el mismo mensaje para un correo sin cuenta y para una contraseña incorrecta. El registro con un correo ya registrado muestra un mensaje neutro que no confirma la cuenta (decisión PA-4).
- **Cookies de sesión.** `HttpOnly`, `Secure` en producción y `SameSite=Lax` (`src/lib/supabase/cookies.ts`), en el proxy y en el cliente de servidor. Ningún componente cliente usa Supabase, así que el JavaScript del navegador no necesita leerlas. Por `Secure`, el build de producción (`npm start`) solo guarda la sesión en HTTPS o en `localhost`: para probar desde un teléfono por la red local usen `npm run dev`.
- **Cierre de sesión.** Revoca las sesiones del usuario en todos sus dispositivos (alcance global de Supabase). Si Supabase no responde, borra al menos las cookies del dispositivo.
- **Pantalla de error (`src/app/error.tsx`).** Si una pantalla falla, por ejemplo porque no existe el perfil del usuario o Supabase no responde, se muestra un mensaje con «Reintentar» y «Cerrar sesión» en lugar del error genérico de Next.js. Sin esa salida el usuario quedaba atrapado: con sesión, `/login` redirige a `/`. Va en la raíz de `app/` porque un `error.tsx` no atrapa el layout de su mismo segmento, y el perfil se carga en `(app)/layout.tsx`. Cubre las pantallas de todas las historias.
- **Avisos de error.** Cuando el login o el registro fallan, el foco pasa al aviso: el lector de pantalla lo lee y en móvil queda a la vista.
- **Área táctil (PA-7).** Los botones de iniciar sesión, crear cuenta y cerrar sesión, y el ícono de Ajustes en móvil, miden al menos 44 × 44 px (WCAG 2.5.5 y guía de Apple). El resto de la app sigue con botones de 40 px; para cambiarlo en todas las pantallas basta con `claseBoton` en `src/components/ui.tsx`.
- **Lista de contraseñas comunes.** `src/lib/claves-comunes.ts` es generado y no se edita a mano. Se regenera con `node scripts/generar-claves-comunes.mjs`, que descarga la lista de SecLists (licencia MIT). Si cambian `MIN_CLAVE` o `MAX_CLAVE_BYTES`, hay que cambiarlos también en el script.

### Riesgos aceptados

| Riesgo | Por qué se acepta | Mitigación |
| --- | --- | --- |
| Después de cerrar sesión, un token de acceso ya emitido sigue valiendo hasta vencer (máximo 1 h): la app lo verifica en local con `getClaims()` (firma ES256) y la API de datos solo revisa la firma y el vencimiento | Decisión del equipo (PA-6). Las alternativas eran bajar la vigencia del token o validar cada petición con `getUser()`, que agrega una llamada a Supabase por página | Cookie `HttpOnly`. Las sesiones de otros dispositivos terminan cuando necesitan renovarse |
| Una contraseña de 64 caracteres (lo que NIST recomienda aceptar) puede no caber en 72 bytes si usa muchas tildes, ñ o emojis, que ocupan de 2 a 4 bytes | Lo impone bcrypt en Supabase Auth | Mensaje propio que explica el límite |
| El registro todavía permite deducir si un correo existe: con la confirmación desactivada, un correo libre entra directo a la app | Decisión del equipo (PA-1) | Mensaje neutro y límite de intentos de Supabase |

### Pruebas

| Nivel | Archivos | Comando |
| --- | --- | --- |
| Componente, con Supabase simulado | `src/app/(auth)/acciones.test.ts`, `src/app/error.test.ts`, `src/lib/credenciales.test.ts`, `src/lib/mensajes-auth.test.ts`, `src/proxy.test.ts`, `src/lib/supabase/server.test.ts` | `npm test` |
| Base de datos (RLS de `perfiles`) | `supabase/tests/bd.test.mjs` | `npm run test:db` |
| Caja negra contra Supabase | `e2e/hu01/caja-negra-http.mjs` | `npm run build` y luego `npm run test:hu01` |

`test:hu01` levanta `next start` en el puerto 3005 (se cambia con `HU01_PUERTO`) y envía los formularios como un navegador sin JavaScript: pasa por las mismas Server Actions, el mismo proxy y el mismo Supabase. No crea cuentas ni imprime contraseñas, tokens o cookies. Como el cierre de sesión es global, al terminar no queda ninguna sesión abierta de la cuenta de prueba, tampoco en otros equipos. Si hay `DATABASE_URL`, compara además el aislamiento con la BD en modo solo lectura. Los nombres de las pruebas citan los casos del plan (CP-01.x). El botón Atrás después de cerrar sesión y el uso en teléfonos reales se prueban a mano.

## Estructura

```
src/
  app/(auth)/            login, registro, cierre de sesión
  app/(app)/             resumen, movimientos, pagos, tarjetas, gastos-fijos, ajustes
  app/auth/confirm       confirmación de correo
  app/error.tsx          pantalla de error con reintentar y cerrar sesión (con tests)
  lib/credenciales.ts    política de correo y contraseña (con tests)
  lib/mensajes-auth.ts   mensajes de Supabase Auth en español (con tests)
  lib/claves-comunes.ts  contraseñas comunes que se rechazan (generado)
  lib/supabase/          cliente de servidor y atributos de las cookies de sesión
  lib/finanzas.ts        motor financiero (con tests)
  lib/fechas.ts          capa de fechas America/Lima (con tests)
  lib/pagos.ts           armado del panel de pagos
  proxy.ts               refresco de sesión y protección de rutas (con tests)
supabase/
  migrations/            esquema SQL versionado
  tests/                 pruebas de BD (RLS y aislamiento)
e2e/hu01/                pruebas de caja negra de la HU01 por HTTP
scripts/                 migraciones y generador de la lista de contraseñas comunes
```

## Pendiente: Release 2 (RF14–RF19)

Hogar y miembros (por invitación, con rol de solo consulta), gastos compartidos, presupuestos con alertas, dashboard y recordatorios.
