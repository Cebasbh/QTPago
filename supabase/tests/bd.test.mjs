// Pruebas de base de datos (EDT 5.3: seguridad y aislamiento de datos).
// Aplica TODAS las migraciones en un Postgres embebido (PGlite) con un esquema `auth`
// simulado al estilo Supabase y verifica RLS, FKs compuestas, RPCs e idempotencia.
// Uso: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const sql = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(dir, f), "utf8"))
  .join("\n")
  .replace(/create extension if not exists pgcrypto;/g, "");
const db = new PGlite();
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fallos++; };
const q = async (s, p) => (await db.query(s, p)).rows;
async function como(uid, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
async function falla(fn) { try { await fn(); return null; } catch (e) { return e.code ?? e.message; } }

await db.exec(`
  create role authenticated; create role anon;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  -- Igual que en Supabase: los claims del token (amr, sub…) en formato JSON.
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb $$;
  grant usage on schema auth to authenticated, anon;
  grant usage on schema public to authenticated, anon;
  -- Como en Supabase: cada tabla nueva de public nace con todos los privilegios para anon y authenticated
  -- (privilegios por defecto); los limitan RLS y los REVOKE de las migraciones.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  -- Storage al estilo Supabase: cubetas, archivos con RLS activado y sin políticas (las agregan las migraciones),
  -- y storage.foldername copiada del proyecto real.
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
    name text not null, owner uuid default auth.uid(), unique (bucket_id, name));
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
    declare _parts text[];
    begin
      select string_to_array(name, '/') into _parts;
      return _parts[1 : array_length(_parts, 1) - 1];
    end $$;
  grant usage on schema storage to authenticated, anon;
  grant all on storage.objects to authenticated, anon;
  grant select on storage.buckets to authenticated, anon;
`);
await db.exec(sql);
console.log("Migración aplicada OK");

await db.query(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"nombres":"Ana"}'), ($2, '{}')`, [U1, U2]);
ok((await q("select nombres from perfiles where id=$1", [U1]))[0]?.nombres === "Ana", "trigger crea perfil con nombres");
ok((await q("select count(*)::int n from categorias where owner_id=$1", [U1]))[0].n === 10, "categorías por defecto");

// RLS: cada uno ve solo lo suyo
const catU2 = (await q("select id from categorias where owner_id=$1 and tipo='gasto' limit 1", [U2]))[0].id;
await como(U1, async () => {
  ok((await q("select count(*)::int n from categorias"))[0].n === 10, "U1 solo ve sus 10 categorías");
  ok((await q("select count(*)::int n from perfiles"))[0].n === 1, "U1 solo ve su perfil");
  const err = await falla(() => q(`insert into movimientos (tipo, monto, fecha, categoria_id, moneda_codigo) values ('gasto', 10, '2026-11-10', $1, 'PEN')`, [catU2]));
  ok(err === "23503", `FK compuesta impide usar la categoría de otro usuario (code ${err})`);
  const err2 = await falla(() => q(`insert into categorias (owner_id, nombre, tipo) values ($1, 'Hack', 'gasto')`, [U2]));
  ok(err2 === "42501", `RLS impide insertar con owner_id ajeno (code ${err2})`);
});

// Tarjeta → método crédito automático
const { tarjeta, metodo, cat } = await como(U1, async () => {
  const t = (await q(`insert into tarjetas (alias, entidad_bancaria, tea_pct, dia_corte, dia_pago) values ('Visa', 'BCP', 45, 20, 5) returning id`))[0].id;
  const m = (await q(`select id, nombre from metodos_pago where tarjeta_id=$1`, [t]))[0];
  ok(m?.nombre === "Tarjeta Visa", "se crea el método de pago de la tarjeta");
  const c = (await q(`select id from categorias where tipo='gasto' limit 1`))[0].id;
  return { tarjeta: t, metodo: m.id, cat: c };
});

// Compra en cuotas atómica
const cuotas = [1, 2, 3].map((n, i) => ({ numero: n, fecha_vencimiento: `2026-${12 + i > 12 ? "0" + (i) : 12}-05`.replace("2026-01", "2027-01").replace("2026-02", "2027-02"), capital: 400, interes: 0, monto: 400, saldo_final: 1200 - 400 * n }));
cuotas[1].fecha_vencimiento = "2027-01-05"; cuotas[2].fecha_vencimiento = "2027-02-05";
const compraId = await como(U1, async () => {
  const movId = (await q(`select registrar_compra_cuotas($1::jsonb, $2::jsonb, $3::jsonb) id`, [
    JSON.stringify({ monto: 1200, fecha: "2026-11-10", categoria_id: cat, metodo_pago_id: metodo, moneda_codigo: "PEN", descripcion: "TV" }),
    JSON.stringify({ tarjeta_id: tarjeta, numero_cuotas: 3, tea_pct: 0, cuota_mensual: 400, cuota_banco: "" }),
    JSON.stringify(cuotas),
  ]))[0].id;
  const c = (await q(`select id from compras_cuotas where movimiento_id=$1`, [movId]))[0].id;
  ok((await q(`select count(*)::int n from cuotas where compra_id=$1`, [c]))[0].n === 3, "registrar_compra_cuotas crea 3 cuotas");
  return c;
});

// Pagar tarjeta y prepago
await como(U1, async () => {
  ok((await q(`select pagar_tarjeta($1, '2026-12-05', '2026-12-01') n`, [tarjeta]))[0].n === 1, "pagar_tarjeta marca la cuota del vencimiento");
  await q(`select aplicar_prepago($1, '2026-12-10', 800, 0, '[]'::jsonb)`, [compraId]);
  const c = (await q(`select estado from compras_cuotas where id=$1`, [compraId]))[0];
  ok(c.estado === "prepagada", "prepago total deja la compra como prepagada");
  ok((await q(`select count(*)::int n from prepagos`))[0].n === 1, "se registra el prepago");
});

// Gastos fijos: idempotencia, fin de mes y cobro automático
await como(U1, async () => {
  await q(`insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento, fecha_inicio) values ('Alquiler', 900, $1, 31, '2027-01-01')`, [cat]);
  await q(`insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento, cobro_automatico, fecha_inicio) values ('Netflix', 45, $1, 3, true, '2026-01-01')`, [cat]);
  const a = (await q(`select generar_gastos_fijos('2027-02') n`))[0].n;
  const b = (await q(`select generar_gastos_fijos('2027-02') n`))[0].n;
  ok(a === 2 && b === 0, `generación idempotente (1ª=${a}, 2ª=${b})`);
  const alq = (await q(`select fecha_vencimiento::text f, estado from movimientos where periodo='2027-02' and descripcion='Alquiler'`))[0];
  ok(alq.f === "2027-02-28", `día 31 se recorta a fin de febrero (${alq.f})`);
  ok((await q(`select generar_gastos_fijos('2026-12') n`))[0].n === 1, "no genera antes de fecha_inicio (solo Netflix en 2026-12)");
  const fut = (await q(`select estado from movimientos where periodo='2026-12' and descripcion='Netflix'`))[0];
  ok(fut.estado === "pendiente", `cobro automático futuro sigue pendiente (${fut.estado})`);
  await q(`select generar_gastos_fijos('2026-10')`);
  const nf = (await q(`select estado, fecha_pago::text fp from movimientos where periodo='2026-10' and descripcion='Netflix'`))[0];
  ok(nf.estado === "auto" && nf.fp === "2026-10-03", `cobro automático vencido → 'auto' (${nf.estado})`);
});

// Resumen mensual: cuenta como gasto fijo lo que creó la generación mensual (lo reconoce por su periodo). Eliminar
// un gasto fijo no debe borrar ni cambiar lo que ya generó, y una compra en cuotas debe ser un solo movimiento por su
// total. Si alguno de estos casos falla, los meses ya cerrados del resumen cambiarían: avisar al resto del equipo.
await como(U1, async () => {
  const generados = (await q(`select count(*)::int n, count(*) filter (where periodo is null)::int sin_periodo from movimientos where gasto_fijo_id is not null`))[0];
  ok(generados.n > 0 && generados.sin_periodo === 0, `los gastos que genera un gasto fijo llevan su periodo (${generados.n} generados)`);
  const gf = (await q(`insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento, activo, fecha_inicio)
    values ('Gimnasio', 120, $1, 5, false, '2026-09-01') returning id`, [cat]))[0].id;
  const mov = (await q(`insert into movimientos (tipo, descripcion, monto, fecha, categoria_id, moneda_codigo, estado, fecha_pago, gasto_fijo_id, periodo)
    values ('gasto', 'Gimnasio', 120, '2026-09-05', $1, 'PEN', 'pagado', '2026-09-05', $2, '2026-09') returning id`, [cat, gf]))[0].id;
  await q(`delete from gastos_fijos where id = $1`, [gf]);
  const queda = (await q(`select gasto_fijo_id, periodo, monto::text from movimientos where id = $1`, [mov]))[0];
  ok(queda?.gasto_fijo_id === null && queda.periodo === "2026-09" && queda.monto === "120.00",
    "al eliminar un gasto fijo, el gasto que ya generó se conserva con su periodo y su monto");
  await q(`delete from movimientos where id = $1`, [mov]);
  const compra = (await q(`select count(m.id)::int n, max(m.monto)::text monto, max(c.monto_total)::text total, max(c.numero_cuotas)::int cuotas
    from compras_cuotas c join movimientos m on m.id = c.movimiento_id where c.id = $1`, [compraId]))[0];
  ok(compra.n === 1 && compra.monto === "1200.00" && compra.total === "1200.00" && compra.cuotas === 3,
    "una compra en 3 cuotas es un solo movimiento por su total");
});

// Aislamiento: U2 no ve ni modifica datos de U1; su RPC no toca a U1
await como(U2, async () => {
  ok((await q(`select count(*)::int n from movimientos`))[0].n === 0, "U2 no ve movimientos de U1");
  ok((await q(`select count(*)::int n from tarjetas`))[0].n === 0, "U2 no ve tarjetas de U1");
  const r = await db.query(`update movimientos set monto = 1`);
  ok(r.affectedRows === 0, "U2 no puede modificar movimientos de U1");
  ok((await q(`select generar_gastos_fijos('2027-03') n`))[0].n === 0, "RPC de U2 no genera gastos de U1");
});

// HU01 · Perfiles: nadie lee, cambia, crea ni borra perfiles ajenos; anon no ve ninguno
await db.exec("set role anon");
try {
  ok((await q("select count(*)::int n from perfiles"))[0].n === 0, "anon no ve perfiles");
} finally {
  await db.exec("reset role");
}
await como(U2, async () => {
  ok((await db.query("update perfiles set nombres = 'Intruso' where id = $1", [U1])).affectedRows === 0, "U2 no puede modificar el perfil de U1");
  ok((await db.query("delete from perfiles where id = $1", [U1])).affectedRows === 0, "U2 no puede borrar el perfil de U1");
  const err = await falla(() => q("insert into perfiles (id, nombres) values ($1, 'Intruso')", ["33333333-3333-3333-3333-333333333333"]));
  ok(err === "42501", `RLS impide crear perfiles a mano (code ${err})`);
});
ok((await q("select nombres from perfiles where id = $1", [U1]))[0].nombres === "Ana", "el perfil de U1 sigue intacto");

// HU02 · Perfiles: el dueño cambia sus nombres, apellidos y moneda, y RLS no le deja cambiar su id ni a anon
// modificar perfiles. Que no pueda cambiar su rol ni su fecha de alta y el máximo de 60 caracteres en la BD no
// están cubiertos: la migración que lo hacía se retiró sin aplicarse (riesgos aceptados R-02.3 y R-02.4).
await como(U1, async () => {
  const r = await db.query("update perfiles set nombres = 'Ana María', apellidos = 'Quispe', moneda_codigo = 'USD' where id = $1", [U1]);
  ok(r.affectedRows === 1, "CP-02.03 el dueño cambia sus nombres, apellidos y moneda");
  const err = await falla(() => db.query("update perfiles set id = $2 where id = $1", [U1, U2]));
  ok(err === "42501", `CP-02.33 RLS no deja al dueño cambiar su id (code ${err})`);
  await db.query("update perfiles set nombres = 'Ana', apellidos = '', moneda_codigo = 'PEN' where id = $1", [U1]);
});
await db.exec("set role anon");
try {
  const r = await db.query("update perfiles set nombres = 'Anónimo'");
  ok(r.affectedRows === 0, "CP-02.32 anon no puede modificar perfiles (RLS: 0 filas)");
} finally {
  await db.exec("reset role");
}

// Cron (sin usuario): procesa a todos
ok((await q(`select generar_gastos_fijos('2027-03') n`))[0].n === 2, "llamada de sistema (cron) genera para todos");
ok((await q(`select hoy_lima() is not null ok`))[0].ok, "hoy_lima() funciona");
const anonErr = await falla(async () => { await db.exec("set role anon"); try { await q("select generar_gastos_fijos()"); } finally { await db.exec("reset role"); } });
ok(anonErr === "42501", `anon no puede ejecutar generar_gastos_fijos (code ${anonErr})`);

// HU02 · Una sola moneda por cuenta: cambiarla pasa los movimientos del dueño a la nueva moneda con el mismo monto,
// y RLS impide tocar los de otro usuario aunque la sentencia no filtre por dueño (CA-02.27, CA-02.32).
await como(U2, async () => {
  await db.query(`insert into movimientos (tipo, monto, fecha, categoria_id, moneda_codigo)
    values ('ingreso', 75, '2026-11-10', (select id from categorias where tipo = 'ingreso' limit 1), 'PEN')`);
});
const antesU1 = (await q("select count(*)::int n, sum(monto)::text s from movimientos where owner_id = $1", [U1]))[0];
await como(U1, async () => {
  const r = await db.query("update movimientos set moneda_codigo = 'USD' where owner_id = $1 and moneda_codigo <> 'USD'", [U1]);
  ok(antesU1.n > 0 && r.affectedRows === antesU1.n, `CP-02.40 el dueño pasa sus ${r.affectedRows} movimientos a la nueva moneda`);
  const sinFiltro = await db.query("update movimientos set moneda_codigo = 'USD' where moneda_codigo <> 'USD'");
  ok(sinFiltro.affectedRows === 0, "CP-02.48 sin filtrar por dueño, RLS tampoco deja cambiar movimientos de otro usuario");
});
const despuesU1 = (await q("select count(*) filter (where moneda_codigo = 'USD')::int n, sum(monto)::text s from movimientos where owner_id = $1", [U1]))[0];
ok(despuesU1.n === antesU1.n && despuesU1.s === antesU1.s, `CP-02.40 los montos de U1 no cambian (suma ${despuesU1.s})`);
const movimientosU2 = await q("select moneda_codigo from movimientos where owner_id = $1", [U2]);
ok(movimientosU2.length === 1 && movimientosU2[0].moneda_codigo === "PEN", "CP-02.48 el movimiento de U2 sigue en PEN");
await db.query("update movimientos set moneda_codigo = 'PEN' where owner_id = $1", [U1]);
await db.query("delete from movimientos where owner_id = $1", [U2]);

// Configuración financiera: nombres únicos en cada cuenta, cambios que no rompen los movimientos y aislamiento.
await como(U1, async () => {
  const repetida = await falla(() => q("insert into categorias (nombre, tipo) values (' TRANSPORTE ', 'gasto')"));
  const otroTipo = await falla(() => q("insert into categorias (nombre, tipo) values ('Transporte', 'ingreso')"));
  ok(repetida === "23505" && otroTipo === null, `una categoría no repite nombre en su tipo, sin importar mayúsculas ni espacios, pero sí puede repetirlo en el otro (${repetida})`);
  await q("delete from categorias where nombre = 'Transporte' and tipo = 'ingreso'");
  const metodoRepetido = await falla(() => q("insert into metodos_pago (nombre, tipo) values ('efectivo ', 'efectivo')"));
  const yape = (await q("select id from metodos_pago where nombre = 'Yape / Plin'"))[0].id;
  const renombrado = await falla(() => q("update metodos_pago set nombre = 'EFECTIVO' where id = $1", [yape]));
  ok(metodoRepetido === "23505" && renombrado === "23505", `un método de pago no repite nombre en la cuenta, ni al crearlo ni al renombrarlo (${metodoRepetido}, ${renombrado})`);
  const tarjetaRepetida = await falla(() => q("insert into tarjetas (alias, entidad_bancaria, dia_corte, dia_pago) values ('visa', 'BBVA', 1, 1)"));
  ok(tarjetaRepetida === "23505", `dos tarjetas de la misma cuenta no pueden llamarse igual, porque su método de pago lleva su nombre (${tarjetaRepetida})`);
});
await como(U2, async () => {
  const deOtraCuenta = await falla(() => q("insert into metodos_pago (nombre, tipo) values ('Tarjeta Visa', 'debito')"));
  ok(deOtraCuenta === null, "otra cuenta sí puede usar un nombre de método que ya existe en la primera");
  await q("delete from metodos_pago where nombre = 'Tarjeta Visa'");
});
await como(U1, async () => {
  const efectivo = (await q("select id from metodos_pago where nombre = 'Efectivo'"))[0].id;
  const salud = (await q("select id from categorias where nombre = 'Salud'"))[0].id;
  const mov = (await q(`insert into movimientos (tipo, monto, fecha, categoria_id, metodo_pago_id, moneda_codigo)
    values ('gasto', 50, '2026-11-20', $1, $2, 'PEN') returning id`, [salud, efectivo]))[0].id;
  await q("update categorias set nombre = 'Médico', color = '#0ea5e9', activo = false where id = $1", [salud]);
  await q("update metodos_pago set nombre = 'Caja chica', activo = false where id = $1", [efectivo]);
  const visto = (await q(`select m.monto::text monto, c.nombre categoria, p.nombre metodo from movimientos m
    join categorias c on c.id = m.categoria_id join metodos_pago p on p.id = m.metodo_pago_id where m.id = $1`, [mov]))[0];
  const borrar = await falla(() => q("delete from categorias where id = $1", [salud]));
  ok(visto?.monto === "50.00" && visto.categoria === "Médico" && visto.metodo === "Caja chica" && borrar === "23503",
    `renombrar y desactivar una categoría y un método no cambia el movimiento que los usa, y una categoría con movimientos no se borra (${borrar})`);
  await q("delete from movimientos where id = $1", [mov]);
  await q("update categorias set nombre = 'Salud', color = '#ef4444', activo = true where id = $1", [salud]);
  await q("update metodos_pago set nombre = 'Efectivo', activo = true where id = $1", [efectivo]);
});
const deU1 = (await q("select (select id from categorias where owner_id = $1 limit 1) cat, (select id from metodos_pago where owner_id = $1 and tipo = 'efectivo' order by creado_en limit 1) met", [U1]))[0];
await como(U2, async () => {
  const filas = [
    await db.query("update categorias set nombre = 'Intruso' where id = $1", [deU1.cat]),
    await db.query("update metodos_pago set activo = false where id = $1", [deU1.met]),
    await db.query("update tarjetas set dia_pago = 1 where id = $1", [tarjeta]),
    await db.query("delete from tarjetas where id = $1", [tarjeta]),
  ].map((r) => r.affectedRows);
  const crear = await falla(() => q("insert into tarjetas (owner_id, alias, entidad_bancaria, dia_corte, dia_pago) values ($1, 'X', 'Y', 1, 1)", [U1]));
  ok(filas.every((n) => n === 0) && crear === "42501", `otra cuenta no cambia, desactiva ni borra categorías, métodos ni tarjetas ajenas, ni crea una tarjeta a nombre de otra (${filas.join(", ")}, ${crear})`);
});

// Foto de perfil: la ruta solo apunta a la carpeta propia y con el nombre que pone el servidor.
await como(U1, async () => {
  const propia = await falla(() => q("update perfiles set foto_ruta = $1 where id = $2", [`${U1}/1732400000000.png`, U1]));
  const rechazos = [];
  for (const ruta of [`${U2}/1732400000000.png`, `${U1}/../${U2}/1.png`, `${U1}/1732400000000.svg`, `${U1}/foto.png`, `${U1}/sub/1.png`]) {
    rechazos.push(await falla(() => q("update perfiles set foto_ruta = $1 where id = $2", [ruta, U1])));
  }
  ok(propia === null && rechazos.every((c) => c === "23514"), `la foto solo puede estar en la carpeta propia con nombre <milisegundos>.jpg|png|webp (${rechazos.join(", ")})`);
  const ajena = await db.query("update perfiles set foto_ruta = null where id = $1", [U2]);
  ok(ajena.affectedRows === 0, "nadie cambia la foto del perfil de otro");
  await q("update perfiles set foto_ruta = null where id = $1", [U1]);
});

// Cubeta privada «avatares»: cada usuario sube, ve y borra solo su carpeta; sin sesión no se ve nada.
const cubeta = (await q("select public, file_size_limit::int limite, allowed_mime_types tipos from storage.buckets where id = 'avatares'"))[0];
ok(cubeta?.public === false && cubeta.limite === 2097152 && cubeta.tipos.join() === "image/jpeg,image/png,image/webp",
  "la cubeta avatares es privada, de 2 MB y solo JPG, PNG y WebP");
await db.exec("insert into storage.buckets (id, name) values ('otra', 'otra')");
await como(U1, async () => {
  const propia = await falla(() => q("insert into storage.objects (bucket_id, name) values ('avatares', $1)", [`${U1}/1.png`]));
  const ajena = await falla(() => q("insert into storage.objects (bucket_id, name) values ('avatares', $1)", [`${U2}/1.png`]));
  const otraCubeta = await falla(() => q("insert into storage.objects (bucket_id, name) values ('otra', $1)", [`${U1}/1.png`]));
  const raiz = await falla(() => q("insert into storage.objects (bucket_id, name) values ('avatares', '1.png')"));
  ok(propia === null && ajena === "42501" && otraCubeta === "42501" && raiz === "42501",
    `cada usuario sube solo a su carpeta de avatares, no a la de otro, ni a otra cubeta, ni fuera de una carpeta (${ajena}, ${otraCubeta}, ${raiz})`);
});
await como(U2, async () => {
  const visibles = (await q("select count(*)::int n from storage.objects"))[0].n;
  const borrados = (await db.query("delete from storage.objects where name = $1", [`${U1}/1.png`])).affectedRows;
  ok(visibles === 0 && borrados === 0, "otro usuario no ve ni borra la foto ajena");
});
await db.exec("set role anon");
try {
  ok((await q("select count(*)::int n from storage.objects"))[0].n === 0, "sin sesión no se ve ninguna foto");
} finally {
  await db.exec("reset role");
}
await como(U1, async () => {
  const visibles = (await q("select name from storage.objects")).map((f) => f.name);
  const borrados = (await db.query("delete from storage.objects where name = $1", [`${U1}/1.png`])).affectedRows;
  ok(visibles.length === 1 && visibles[0] === `${U1}/1.png` && borrados === 1, "el dueño ve y borra su foto");
});

// eliminar_cuenta(): solo con la contraseña escrita hace menos de 5 minutos, borra la cuenta de la sesión con
// todos sus datos y nada de otras cuentas.
const U3 = "33333333-3333-3333-3333-333333333333";
await db.query(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"nombres":"Para borrar"}')`, [U3]);
await como(U3, async () => {
  const cat = (await q("select id from categorias where tipo = 'gasto' limit 1"))[0].id;
  await q("insert into movimientos (tipo, monto, fecha, categoria_id, moneda_codigo) values ('gasto', 30, '2026-11-20', $1, 'PEN')", [cat]);
  await q("insert into tarjetas (alias, entidad_bancaria, dia_corte, dia_pago) values ('Borrable', 'BCP', 10, 5)");
  await q("insert into presupuestos (periodo, categoria_id, limite) values ('2026-11-01', $1, 100)", [cat]);
});
const TABLAS_DEL_DUENO = ["categorias", "metodos_pago", "tarjetas", "movimientos", "gastos_fijos", "compras_cuotas", "cuotas", "prepagos", "presupuestos"];
const filasDe = async (uid) => {
  const n = { usuario: (await q("select count(*)::int n from auth.users where id = $1", [uid]))[0].n, perfil: (await q("select count(*)::int n from perfiles where id = $1", [uid]))[0].n };
  for (const t of TABLAS_DEL_DUENO) n[t] = (await q(`select count(*)::int n from ${t} where owner_id = $1`, [uid]))[0].n;
  return n;
};
async function comoConIngreso(uid, segundosDesdeLaContrasena, fn) {
  const claims = { sub: uid, ...(segundosDesdeLaContrasena === null ? {} : { amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) - segundosDesdeLaContrasena }] }) };
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
  try { return await como(uid, fn); } finally { await db.query("select set_config('request.jwt.claims', '', false)"); }
}
const antesU3 = await filasDe(U3);
const otrasAntes = JSON.stringify([await filasDe(U1), await filasDe(U2)]);
const anonBorra = await falla(async () => { await db.exec("set role anon"); try { await q("select eliminar_cuenta()"); } finally { await db.exec("reset role"); } });
const sinAmr = await falla(() => comoConIngreso(U3, null, () => q("select eliminar_cuenta()")));
const vieja = await falla(() => comoConIngreso(U3, 600, () => q("select eliminar_cuenta()")));
const otroMetodo = await falla(async () => {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: U3, amr: [{ method: "otp", timestamp: Math.floor(Date.now() / 1000) }] })]);
  try { return await como(U3, () => q("select eliminar_cuenta()")); } finally { await db.query("select set_config('request.jwt.claims', '', false)"); }
});
ok(anonBorra === "42501" && sinAmr === "42501" && vieja === "42501" && otroMetodo === "42501" && (await filasDe(U3)).usuario === 1,
  `sin sesión, sin contraseña reciente (hace 10 min) o con otro método de ingreso no se elimina la cuenta (${anonBorra}, ${sinAmr}, ${vieja}, ${otroMetodo})`);
const reciente = await falla(() => comoConIngreso(U3, 30, () => q("select eliminar_cuenta()")));
const despuesU3 = await filasDe(U3);
ok(reciente === null && antesU3.movimientos === 1 && antesU3.tarjetas === 1 && antesU3.presupuestos === 1 && antesU3.categorias > 0 && Object.values(despuesU3).every((n) => n === 0),
  `con la contraseña escrita hace 30 s se elimina la cuenta con su perfil y todos sus datos (antes ${JSON.stringify(antesU3)})`);
ok(JSON.stringify([await filasDe(U1), await filasDe(U2)]) === otrasAntes, "eliminar una cuenta no toca los datos de las demás");

// RF16: una cuenta puede ajustar su límite y consultar su gasto del mes.
const mesPresupuesto = "2026-11-01";
const U4 = "44444444-4444-4444-4444-444444444444";
await q("insert into auth.users (id) values ($1)", [U4]);
const categoriaPresupuesto = await como(U4, async () => {
  const categoria = (await q("select id from categorias where tipo='gasto' limit 1"))[0].id;
  const ingreso = (await q("select id from categorias where tipo='ingreso' limit 1"))[0].id;
  const t = (await q("insert into tarjetas (alias, entidad_bancaria, dia_corte, dia_pago) values ('Visa', 'BCP', 20, 5) returning id"))[0].id;
  const m = (await q("select id from metodos_pago where tarjeta_id=$1", [t]))[0].id;
  await q("insert into presupuestos (periodo, categoria_id, limite) values ($1, $2, 1000), ('2026-12-01', $2, 1900)", [mesPresupuesto, categoria]);
  await q(`select registrar_compra_cuotas($1::jsonb, $2::jsonb, $3::jsonb)`, [
    JSON.stringify({ monto: 1200, fecha: "2026-11-10", categoria_id: categoria, metodo_pago_id: m, moneda_codigo: "PEN" }),
    JSON.stringify({ tarjeta_id: t, numero_cuotas: 3, tea_pct: 0, cuota_mensual: 400, cuota_banco: "" }),
    JSON.stringify(cuotas),
  ]);
  await q(`insert into movimientos (tipo, monto, fecha, categoria_id, moneda_codigo) values
    ('gasto', 100, '2026-11-30', $1, 'PEN'),
    ('gasto', 50, '2026-12-01', $1, 'PEN'),
    ('gasto', 100, '2026-11-30', $1, 'USD'),
    ('ingreso', 200, '2026-11-30', $2, 'PEN')`, [categoria, ingreso]);
  const avance = (await q("select * from consultar_presupuestos($1)", [mesPresupuesto]))[0];
  const diciembre = (await q("select * from consultar_presupuestos('2026-12-01')"))[0];
  ok(Number(avance?.gastado) === 1300 && Number(diciembre?.gastado) === 50, "los presupuestos suman cada compra una vez y filtran por mes, categoría y moneda");
  await q("update presupuestos set limite=1400 where periodo=$1 and categoria_id=$2", [mesPresupuesto, categoria]);
  ok(Number((await q("select * from consultar_presupuestos($1)", [mesPresupuesto]))[0]?.limite) === 1400, "se puede editar el límite mensual");
  ok(await falla(() => q("insert into presupuestos (periodo, categoria_id, limite) values ($1, $2, 1)", [mesPresupuesto, categoria])) === "23505", "la categoría no admite dos presupuestos para el mismo mes");
  ok(await falla(() => q("insert into presupuestos (periodo, categoria_id, limite) values ($1, $2, 1)", [mesPresupuesto, ingreso])) === "42501", "solo las categorías de gasto admiten un presupuesto");
  ok(await falla(() => q("update presupuestos set limite='NaN' where periodo=$1", [mesPresupuesto])) === "23514", "el límite debe ser un monto válido");
  return categoria;
});
await como(U2, async () => {
  ok((await q("select * from consultar_presupuestos($1)", [mesPresupuesto])).length === 0, "otra cuenta no ve presupuestos ajenos");
  ok((await q("update presupuestos set limite=1 where categoria_id=$1 returning categoria_id", [categoriaPresupuesto])).length === 0, "otra cuenta no puede editar presupuestos ajenos");
});

// Resumen de cualquier periodo (resumen_periodo): saldo anterior, saldo de hoy, ingresos, gastos, gastos fijos y
// las sumas por categoría, por método de pago y por mes, con el conjunto fijo del plan de pruebas del resumen (14
// movimientos de octubre a diciembre de 2026). Cada movimiento cuenta por su fecha, en cualquier estado y solo en la
// moneda de la cuenta; un gasto es fijo si tiene periodo, aunque ya no tenga su gasto fijo.
const U5 = "55555555-5555-5555-5555-555555555555";
const U6 = "66666666-6666-6666-6666-666666666666";
await q("insert into auth.users (id) values ($1), ($2)", [U5, U6]);
const resumenDe = (uid, desde, hasta, hoy = "2026-11-26") => como(uid, async () => (await q("select resumen_periodo($1, $2, $3) r", [desde, hasta, hoy]))[0].r);
const cts = (n) => Math.round(Number(n) * 100);
const cuadra = (r, [anterior, ingresos, gastos, fijos]) =>
  cts(r.saldo_anterior) === cts(anterior) && cts(r.ingresos) === cts(ingresos) && cts(r.gastos) === cts(gastos) && cts(r.gastos_fijos) === cts(fijos);
const sumas = (r) => `anterior ${r.saldo_anterior}, ingresos ${r.ingresos}, gastos ${r.gastos}, fijos ${r.gastos_fijos}`;
const nombrePorId = await como(U5, async () => {
  const id = async (tabla, nombre) => (await q(`select id from ${tabla} where nombre = $1`, [nombre]))[0].id;
  const conjunto = [
    ["2026-10-01", "gasto", "Vivienda", "Tarjeta de débito", "pagado", 900, "2026-10"],
    ["2026-10-15", "gasto", "Entretenimiento", null, "auto", 44.9, "2026-10"],
    ["2026-10-05", "gasto", "Alimentación", "Efectivo", "pagado", 120.5, null],
    ["2026-10-20", "gasto", "Transporte", "Yape / Plin", "pagado", 35, null],
    ["2026-10-31", "gasto", "Salud", "Tarjeta de débito", "pagado", 80, null],
    ["2026-10-30", "ingreso", "Sueldo", null, "pagado", 3500, null],
    ["2026-11-01", "gasto", "Vivienda", "Tarjeta de débito", "pendiente", 900, "2026-11"],
    ["2026-11-15", "gasto", "Entretenimiento", null, "auto", 44.9, "2026-11"],
    ["2026-11-10", "ingreso", "Otros ingresos", "Efectivo", "pagado", 250, null],
    ["2026-11-01", "gasto", "Alimentación", "Efectivo", "pagado", 45.1, null],
    ["2026-11-12", "gasto", "Alimentación", "Tarjeta de débito", "pagado", 210.2, null],
    ["2026-11-18", "gasto", "Transporte", "Yape / Plin", "pagado", 60, null],
    ["2026-11-30", "gasto", "Educación", "Yape / Plin", "pendiente", 140, null],
    ["2026-12-01", "gasto", "Alimentación", "Efectivo", "pagado", 99.99, null],
  ];
  for (const [fecha, tipo, categoria, metodo, estado, monto, periodo] of conjunto) {
    await q(
      `insert into movimientos (tipo, descripcion, monto, fecha, categoria_id, metodo_pago_id, moneda_codigo, estado, fecha_vencimiento, periodo)
       values ($1, 'resumen', $2, $3, $4, $5, 'PEN', $6, $7, $8)`,
      [tipo, monto, fecha, await id("categorias", categoria), metodo ? await id("metodos_pago", metodo) : null, estado, estado === "pendiente" ? fecha : null, periodo],
    );
  }
  await q(`insert into movimientos (tipo, descripcion, monto, fecha, categoria_id, moneda_codigo, estado) values ('gasto', 'en dólares', 77, '2026-11-05', $1, 'USD', 'pagado')`, [await id("categorias", "Salud")]);
  return Object.fromEntries([...(await q("select id, nombre from categorias")), ...(await q("select id, nombre from metodos_pago"))].map((f) => [f.id, f.nombre]));
});
const nombrados = (lista) => lista.map((g) => [nombrePorId[g.id] ?? "sin método", cts(g.total) / 100]).sort((a, b) => b[1] - a[1]);

const nov = await resumenDe(U5, "2026-11-01", "2026-11-30");
ok(cuadra(nov, [2319.6, 250, 1400.2, 944.9]) && cts(nov.saldo_hoy) === 130940 && nov.en_otra_moneda === 1,
  `resumen de noviembre: ${sumas(nov)}, saldo de hoy ${nov.saldo_hoy} y 1 movimiento en otra moneda aparte`);
ok(JSON.stringify(nombrados(nov.por_categoria)) === JSON.stringify([["Vivienda", 900], ["Alimentación", 255.3], ["Educación", 140], ["Transporte", 60], ["Entretenimiento", 44.9]]) &&
  JSON.stringify(nombrados(nov.por_metodo)) === JSON.stringify([["Tarjeta de débito", 1110.2], ["Yape / Plin", 200], ["Efectivo", 45.1], ["sin método", 44.9]]),
  "el resumen de noviembre suma los gastos por categoría y por método, y los que no tienen método van aparte");
const oct = await resumenDe(U5, "2026-10-01", "2026-10-31");
const dic = await resumenDe(U5, "2026-12-01", "2026-12-31");
const cierre = (r) => cts(r.saldo_anterior) + cts(r.ingresos) - cts(r.gastos);
ok(cuadra(oct, [0, 3500, 1180.4, 944.9]) && cuadra(dic, [1169.4, 0, 99.99, 0]) && cierre(oct) === cts(nov.saldo_anterior) && cierre(nov) === cts(dic.saldo_anterior),
  `el saldo al cierre de un mes es el saldo anterior del siguiente (octubre ${sumas(oct)}; diciembre ${sumas(dic)})`);
const anio = await resumenDe(U5, "2026-01-01", "2026-12-31");
ok(cuadra(anio, [0, 3750, 2680.59, 1889.8]) &&
  JSON.stringify(anio.por_mes.map((m) => [m.mes, cts(m.ingresos), cts(m.gastos)])) === JSON.stringify([["2026-10", 350000, 118040], ["2026-11", 25000, 140020], ["2026-12", 0, 9999]]),
  `el resumen del año suma sus meses y los entrega mes a mes (${sumas(anio)})`);
const rango = await resumenDe(U5, "2026-10-15", "2026-11-18");
const masCorto = await resumenDe(U5, "2026-10-16", "2026-11-17");
ok(cuadra(rango, [-1020.5, 3750, 1420.1, 989.8]) && cuadra(masCorto, [-1065.4, 3750, 1315.2, 944.9]),
  `un rango incluye sus dos días: del 15/10 al 18/11, ${sumas(rango)}; del 16/10 al 17/11, ${sumas(masCorto)}`);
const todo = await resumenDe(U5, null, null);
ok(cuadra(todo, [0, 3750, 2680.59, 1889.8]) && todo.primera_fecha === "2026-10-01" && todo.ultima_fecha === "2026-12-01",
  `sin límites suma todo el historial, del ${todo.primera_fecha} al ${todo.ultima_fecha} (${sumas(todo)})`);
const hoyes = [];
for (const hoy of ["2026-11-26", "2026-11-30", "2026-12-01"]) hoyes.push(cts((await resumenDe(U5, "2026-10-01", "2026-10-31", hoy)).saldo_hoy));
ok(JSON.stringify(hoyes) === JSON.stringify([130940, 116940, 106941]) && [oct, anio, todo].every((r) => cts(r.saldo_hoy) === 130940),
  `el saldo de hoy cuenta los movimientos con fecha hasta hoy y no depende del periodo (${hoyes.map((c) => c / 100).join(", ")})`);
const vacio = await resumenDe(U6, "2026-11-01", "2026-11-30");
ok(cuadra(vacio, [0, 0, 0, 0]) && cts(vacio.saldo_hoy) === 0 && vacio.por_categoria.length === 0 && vacio.por_mes.length === 0 && vacio.primera_fecha === null,
  "una cuenta sin movimientos tiene todo en cero y no ve los movimientos de otra");
const conCuotas = await resumenDe(U4, "2026-11-01", "2026-11-30");
ok(cts(conCuotas.gastos) === 130000 && cts(conCuotas.ingresos) === 20000 && conCuotas.en_otra_moneda === 1 && cts((await resumenDe(U4, "2026-12-01", "2026-12-31")).gastos) === 5000,
  `una compra en 3 cuotas cuenta una vez, por su total, en el mes de la compra (noviembre: gastos ${conCuotas.gastos})`);
const anonResumen = await falla(async () => { await db.exec("set role anon"); try { await q("select resumen_periodo(null, null, '2026-11-26')"); } finally { await db.exec("reset role"); } });
const definicion = (await q("select prosecdef, provolatile from pg_proc where proname = 'resumen_periodo'"))[0];
ok(anonResumen === "42501" && definicion.prosecdef === false && definicion.provolatile === "s",
  `sin sesión no se puede pedir el resumen (${anonResumen}) y la función respeta los permisos de quien la llama`);

// RF11 · Gastos fijos: frecuencia configurable, categoría de tipo gasto y desactivación.
await como(U6, async () => {
  const catGasto = (await q("select id from categorias where tipo = 'gasto' limit 1"))[0].id;
  const catIngreso = (await q("select id from categorias where tipo = 'ingreso' limit 1"))[0].id;
  const creado = (await q(
    `insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento) values ('Agua', 65, $1, 10) returning id, frecuencia, activo`,
    [catGasto],
  ))[0];
  ok(creado.frecuencia === "mensual" && creado.activo === true, "RF11: un gasto fijo nace activo y con frecuencia mensual por defecto");
  await q(`update gastos_fijos set monto = 180, frecuencia = 'trimestral' where id = $1`, [creado.id]);
  const editado = (await q(`select monto::text, frecuencia from gastos_fijos where id = $1`, [creado.id]))[0];
  ok(editado.monto === "180.00" && editado.frecuencia === "trimestral", "RF11: se puede editar el monto y la frecuencia de un gasto fijo");
  const errFreq = await falla(() => q(`update gastos_fijos set frecuencia = 'semanal' where id = $1`, [creado.id]));
  ok(errFreq === "23514", `RF11: la BD rechaza frecuencias no válidas (${errFreq})`);
  const errCat = await falla(() => q(`insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento) values ('Sueldo', 100, $1, 5)`, [catIngreso]));
  ok(errCat === "42501", `RF11: solo categorías de gasto se admiten en gastos fijos (${errCat})`);
  await q(`update gastos_fijos set activo = false where id = $1`, [creado.id]);
  const desact = (await q(`select activo from gastos_fijos where id = $1`, [creado.id]))[0];
  ok(desact.activo === false, "RF11: se puede desactivar un gasto fijo");
  await q(`delete from gastos_fijos where id = $1`, [creado.id]);
});

// RF12 · Generación mensual respetando la frecuencia configurada, sin duplicados y conservando el estado pagado.
await como(U6, async () => {
  const catGasto = (await q("select id from categorias where tipo = 'gasto' limit 1"))[0].id;
  const gBim = (await q(
    `insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento, frecuencia, fecha_inicio)
     values ('Mantenimiento', 200, $1, 10, 'bimestral', '2027-01-05') returning id`,
    [catGasto],
  ))[0].id;
  const gTri = (await q(
    `insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento, frecuencia, fecha_inicio)
     values ('Arbitrios', 150, $1, 15, 'trimestral', '2027-01-05') returning id`,
    [catGasto],
  ))[0].id;
  const gAnu = (await q(
    `insert into gastos_fijos (descripcion, monto, categoria_id, dia_vencimiento, frecuencia, fecha_inicio)
     values ('SOAT', 120, $1, 20, 'anual', '2027-01-05') returning id`,
    [catGasto],
  ))[0].id;

  const ene = (await q(`select generar_gastos_fijos('2027-01') n`))[0].n;
  const eneDup = (await q(`select generar_gastos_fijos('2027-01') n`))[0].n;
  const feb = (await q(`select generar_gastos_fijos('2027-02') n`))[0].n;
  const mar = (await q(`select generar_gastos_fijos('2027-03') n`))[0].n;
  const abr = (await q(`select generar_gastos_fijos('2027-04') n`))[0].n;
  const eneSig = (await q(`select generar_gastos_fijos('2028-01') n`))[0].n;

  ok(ene === 3 && eneDup === 0, `RF12: genera los 3 gastos en su mes de inicio sin duplicados (1ª=${ene}, 2ª=${eneDup})`);
  ok(feb === 0 && mar === 1 && abr === 1 && eneSig === 3,
    `RF12: respeta bimestral/trimestral/anual por mes (feb=${feb}, mar=${mar}, abr=${abr}, ene28=${eneSig})`);

  const movBim = (await q(`select id, estado from movimientos where gasto_fijo_id = $1 and periodo = '2027-01'`, [gBim]))[0];
  ok(movBim?.estado === "pendiente", "RF12: el gasto generado nace como pendiente");
  await q(`update movimientos set estado = 'pagado', fecha_pago = '2027-01-09' where id = $1`, [movBim.id]);
  await q(`select generar_gastos_fijos('2027-01')`);
  const trasReejecucion = (await q(`select estado, fecha_pago::text fp from movimientos where id = $1`, [movBim.id]))[0];
  ok(trasReejecucion.estado === "pagado" && trasReejecucion.fp === "2027-01-09",
    "RF12: marcar como pagado persiste y re-ejecutar la generación no revierte ni duplica el cargo");

  await q(`delete from movimientos where gasto_fijo_id in ($1, $2, $3)`, [gBim, gTri, gAnu]);
  await q(`delete from gastos_fijos where id in ($1, $2, $3)`, [gBim, gTri, gAnu]);
});

// RF14 · Hogar e integrantes: creación, invitación por código, rol de solo consulta y aislamiento RLS.
const { hogarU5, codigoInvU5 } = await como(U5, async () => {
  const hid = (await q(`select crear_hogar('Casa U5') id`))[0].id;
  const yo = (await q(`select nombre, rol, estado, usuario_id from integrantes_hogar where hogar_id = $1`, [hid]))[0];
  ok(yo?.rol === "administrador" && yo.estado === "activo" && yo.usuario_id === U5,
    "RF14: crear_hogar registra al dueño como administrador activo");

  const inv = (await q(
    `insert into integrantes_hogar (hogar_id, nombre, correo, rol, estado)
     values ($1, 'Invitado U6', 'u6@ejemplo.com', 'consulta', 'pendiente') returning id, codigo_invitacion`,
    [hid],
  ))[0];
  const dupNombre = await falla(() =>
    q(`insert into integrantes_hogar (hogar_id, nombre, rol, estado) values ($1, ' invitado u6 ', 'consulta', 'activo')`, [hid]),
  );
  ok(Boolean(inv?.codigo_invitacion) && dupNombre === "23505",
    `RF14: invitación genera código único y bloquea nombres repetidos (${dupNombre})`);

  return { hogarU5: hid, codigoInvU5: inv.codigo_invitacion };
});

// U6 acepta la invitación: puede leer el hogar e integrantes, pero NO puede modificar (solo consulta).
await como(U6, async () => {
  const unido = (await q(`select aceptar_invitacion_hogar($1) id`, [codigoInvU5]))[0].id;
  const hogaresVistos = await q(`select id, nombre from hogares where id = $1`, [hogarU5]);
  const intsVistos = await q(`select nombre, rol, estado from integrantes_hogar where hogar_id = $1`, [hogarU5]);
  const editarHogar = (await db.query(`update hogares set nombre = 'Hack' where id = $1`, [hogarU5])).affectedRows;
  const insertarInt = await falla(() =>
    q(`insert into integrantes_hogar (owner_id, hogar_id, nombre) values ($1, $2, 'Intruso')`, [U5, hogarU5]),
  );
  const editarInt = (await db.query(`update integrantes_hogar set nombre = 'Hack' where hogar_id = $1`, [hogarU5])).affectedRows;
  ok(
    unido === hogarU5 && hogaresVistos.length === 1 && intsVistos.length === 2 &&
    editarHogar === 0 && insertarInt === "42501" && editarInt === 0,
    `RF14: el miembro invitado lee el hogar pero no puede modificarlo (solo consulta; insert=${insertarInt})`,
  );
});

// U4 (externo) no ve el hogar de U5 ni sus integrantes; anon no puede aceptar invitaciones.
await como(U4, async () => {
  const hAjeno = await q(`select id from hogares where id = $1`, [hogarU5]);
  const iAjeno = await q(`select id from integrantes_hogar where hogar_id = $1`, [hogarU5]);
  ok(hAjeno.length === 0 && iAjeno.length === 0, "RF14: un usuario externo no ve hogares ni integrantes ajenos");
});
const anonInv = await falla(async () => {
  await db.exec("set role anon");
  try { await q(`select aceptar_invitacion_hogar($1)`, [codigoInvU5]); } finally { await db.exec("reset role"); }
});
ok(anonInv === "42501", `RF14: anon no puede ejecutar aceptar_invitacion_hogar (${anonInv})`);

// RF15 · Gastos compartidos: división por monto o porcentaje, validación de suma exacta y solo consulta para invitados.
const gastoCompU5 = await como(U5, async () => {
  const ints = await q(`select id, rol from integrantes_hogar where hogar_id = $1 order by rol`, [hogarU5]);
  const [adminInt, invInt] = ints;

  // Rechaza suma que no coincide con monto_total
  const errSuma = await falla(() =>
    q(
      `select guardar_gasto_compartido(null, $1, null, 'Alquiler', 900, '2026-11-20', 'PEN', 'monto', $2::jsonb)`,
      [hogarU5, JSON.stringify([{ integrante_id: adminInt.id, monto: 500, porcentaje: 55.56 }, { integrante_id: invInt.id, monto: 300, porcentaje: 44.44 }])],
    ),
  );
  ok(errSuma === "22023", `RF15: la BD rechaza divisiones cuya suma no coincide con el monto total (${errSuma})`);

  // Rechaza modo porcentaje cuya suma no sea 100%
  const errPct = await falla(() =>
    q(
      `select guardar_gasto_compartido(null, $1, null, 'Internet', 100, '2026-11-20', 'PEN', 'porcentaje', $2::jsonb)`,
      [hogarU5, JSON.stringify([{ integrante_id: adminInt.id, monto: 60, porcentaje: 60 }, { integrante_id: invInt.id, monto: 40, porcentaje: 35 }])],
    ),
  );
  ok(errPct === "22023", `RF15: la BD rechaza división por porcentaje distinta de 100% (${errPct})`);

  // Guarda correctamente por porcentaje (60% / 40% de 900 = 540 / 360)
  const gid = (await q(
    `select guardar_gasto_compartido(null, $1, null, 'Alquiler', 900, '2026-11-20', 'PEN', 'porcentaje', $2::jsonb) id`,
    [hogarU5, JSON.stringify([{ integrante_id: adminInt.id, monto: 540, porcentaje: 60 }, { integrante_id: invInt.id, monto: 360, porcentaje: 40 }])],
  ))[0].id;

  // Edita a modo monto (450 / 450 = 900)
  await q(
    `select guardar_gasto_compartido($1, $2, null, 'Alquiler Nov', 900, '2026-11-21', 'PEN', 'monto', $3::jsonb)`,
    [gid, hogarU5, JSON.stringify([{ integrante_id: adminInt.id, monto: 450, porcentaje: 50 }, { integrante_id: invInt.id, monto: 450, porcentaje: 50 }])],
  );
  const divs = await q(`select monto::text, porcentaje::text from gastos_compartidos_divisiones where gasto_compartido_id = $1`, [gid]);
  ok(divs.length === 2 && divs.every((d) => d.monto === "450.00" && d.porcentaje === "50.00"),
    "RF15: guarda y edita un gasto compartido con sus divisiones exactas");

  return gid;
});

// U6 (miembro invitado de U5) puede consultar los gastos compartidos y divisiones, pero NO modificarlos ni borrarlos.
await como(U6, async () => {
  const gs = await q(`select id, descripcion, monto_total::text from gastos_compartidos where id = $1`, [gastoCompU5]);
  const ds = await q(`select id, monto::text from gastos_compartidos_divisiones where gasto_compartido_id = $1`, [gastoCompU5]);
  const borrar = (await db.query(`delete from gastos_compartidos where id = $1`, [gastoCompU5])).affectedRows;
  const editar = (await db.query(`update gastos_compartidos set monto_total = 1 where id = $1`, [gastoCompU5])).affectedRows;
  ok(gs.length === 1 && ds.length === 2 && borrar === 0 && editar === 0,
    "RF15: el miembro invitado consulta gastos compartidos y sus aportes en solo lectura");
});

// U4 (externo) no ve ningún gasto compartido ni división ajena.
await como(U4, async () => {
  const gs = await q(`select id from gastos_compartidos where id = $1`, [gastoCompU5]);
  const ds = await q(`select id from gastos_compartidos_divisiones where gasto_compartido_id = $1`, [gastoCompU5]);
  ok(gs.length === 0 && ds.length === 0, "RF15: un usuario externo no ve gastos compartidos ni divisiones ajenas");
});

console.log(fallos ? `\n${fallos} prueba(s) fallaron` : "\nTodas las pruebas de BD pasaron");
process.exit(fallos ? 1 : 0);
