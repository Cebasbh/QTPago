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
  grant usage on schema auth to authenticated, anon;
  grant usage on schema public to authenticated, anon;
  -- Como en Supabase: cada tabla nueva de public nace con todos los privilegios para anon y authenticated
  -- (privilegios por defecto); los limitan RLS y los REVOKE de las migraciones.
  alter default privileges in schema public grant all on tables to anon, authenticated;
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

console.log(fallos ? `\n${fallos} prueba(s) fallaron` : "\nTodas las pruebas de BD pasaron");
process.exit(fallos ? 1 : 0);
