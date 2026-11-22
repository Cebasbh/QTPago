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
`);
await db.exec(sql);
await db.exec(`grant all on all tables in schema public to authenticated; grant select on all tables in schema public to anon;`);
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

// Cron (sin usuario): procesa a todos
ok((await q(`select generar_gastos_fijos('2027-03') n`))[0].n === 2, "llamada de sistema (cron) genera para todos");
ok((await q(`select hoy_lima() is not null ok`))[0].ok, "hoy_lima() funciona");
const anonErr = await falla(async () => { await db.exec("set role anon"); try { await q("select generar_gastos_fijos()"); } finally { await db.exec("reset role"); } });
ok(anonErr === "42501", `anon no puede ejecutar generar_gastos_fijos (code ${anonErr})`);

console.log(fallos ? `\n${fallos} prueba(s) fallaron` : "\nTodas las pruebas de BD pasaron");
process.exit(fallos ? 1 : 0);
