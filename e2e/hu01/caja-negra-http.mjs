// HU01 · Pruebas de caja negra por HTTP contra el build de producción y el Supabase del .env.
// Los formularios se envían como lo haría un navegador sin JavaScript (mejora progresiva de
// React): pasan por las mismas Server Actions, el mismo proxy y el mismo Supabase que en uso real.
//
// Requisitos: `npm run build` y, en .env.local o .env: NEXT_PUBLIC_SUPABASE_URL,
// NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, QTPAGO_TEST_EMAIL y QTPAGO_TEST_PASSWORD (una cuenta ya
// registrada que cumpla la política). DATABASE_URL es opcional: si está, compara el aislamiento
// con la BD en modo solo lectura y comprueba que no queden sesiones abiertas.
// No crea cuentas ni imprime claves, tokens o cookies. Al terminar no queda ninguna sesión de la
// cuenta de prueba: el cierre de sesión de Supabase es global y cierra también las de otros equipos.
// Uso: npm run test:hu01
import { execSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import pg from "pg";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// Igual que Next: .env.local tiene prioridad sobre .env, y las variables del proceso sobre ambos.
dotenv.config({ path: path.join(raiz, ".env.local"), quiet: true });
dotenv.config({ path: path.join(raiz, ".env"), quiet: true });

const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const CLAVE_PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const CORREO = (process.env.QTPAGO_TEST_EMAIL ?? "").trim().toLowerCase();
const CLAVE = process.env.QTPAGO_TEST_PASSWORD ?? "";
const PUERTO = Number(process.env.HU01_PUERTO ?? 3005);
const BASE = `http://localhost:${PUERTO}`;

if (!URL_SB || !CLAVE_PUB || !CORREO || !CLAVE) {
  console.error("Faltan variables: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, QTPAGO_TEST_EMAIL y QTPAGO_TEST_PASSWORD.");
  process.exit(1);
}
if (!existsSync(path.join(raiz, ".next", "BUILD_ID"))) {
  console.error("No hay build de producción: corre `npm run build` antes.");
  process.exit(1);
}

const REF = new URL(URL_SB).hostname.split(".")[0];
const COOKIE_SB = `sb-${REF}-auth-token`;
const CLAVE_ERRONEA = "Clave-Incorrecta-QA-2026";
const CLAVE_OTRA = "Otra-Clave-QA-Registro-2026";
const CORREO_INEXISTENTE = `qtpago.qa.noexiste.${Date.now()}@example.com`;
const MENSAJE_CREDENCIALES = "alert: Correo o contraseña incorrectos.";
const MENSAJE_REGISTRO = "alert: No se pudo crear la cuenta con esos datos. Si ya te registraste, inicia sesión.";
// La primera contraseña de la lista que genera scripts/generar-claves-comunes.mjs.
const CLAVE_COMUN = JSON.parse(readFileSync(path.join(raiz, "src", "lib", "claves-comunes.ts"), "utf8").match(/^ {2}(".*"),$/m)[1]);
const TABLAS = [
  ["perfiles", "id"], ["monedas", null], ["categorias", "owner_id"], ["metodos_pago", "owner_id"], ["tarjetas", "owner_id"],
  ["movimientos", "owner_id"], ["compras_cuotas", "owner_id"], ["cuotas", "owner_id"], ["gastos_fijos", "owner_id"], ["prepagos", "owner_id"],
];

let fallos = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) fallos++;
};
const info = (msg) => console.log(`INFO  ${msg}`);
const ahora = () => Math.floor(Date.now() / 1000);
const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// ---------- Tarro de cookies (hace de navegador) ----------
class Tarro {
  constructor(m) {
    this.m = new Map(m ?? []);
  }
  copia() {
    return new Tarro(this.m);
  }
  cabecera() {
    return [...this.m].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  sesiones() {
    return [...this.m.keys()].filter(esCookieSesion);
  }
  absorber(res) {
    const cambios = [];
    for (const sc of res.headers.getSetCookie()) {
      const [par, ...attrs] = sc.split(";").map((s) => s.trim());
      const i = par.indexOf("=");
      const nombre = par.slice(0, i);
      const valor = par.slice(i + 1);
      const a = Object.fromEntries(attrs.map((x) => {
        const j = x.indexOf("=");
        return j < 0 ? [x.toLowerCase(), true] : [x.slice(0, j).toLowerCase(), x.slice(j + 1)];
      }));
      const borrada = a["max-age"] === "0" || (a.expires && new Date(a.expires) < new Date()) || valor === "";
      if (borrada) this.m.delete(nombre);
      else this.m.set(nombre, valor);
      cambios.push({ nombre, borrada: Boolean(borrada), httponly: Boolean(a.httponly), secure: Boolean(a.secure), samesite: String(a.samesite ?? "").toLowerCase() });
    }
    return cambios;
  }
}
const esCookieSesion = (nombre) => nombre === COOKIE_SB || /^\d+$/.test(nombre.slice(COOKIE_SB.length + 1)) && nombre.startsWith(`${COOKIE_SB}.`);

// La sesión de @supabase/ssr es "base64-" seguido del JSON en base64url, quizá en trozos .0, .1…
function leerSesion(tarro) {
  const nombres = tarro.sesiones().sort((a, b) => Number(a.split(".").pop()) - Number(b.split(".").pop()));
  if (!nombres.length) return null;
  const valor = tarro.m.has(COOKIE_SB) ? tarro.m.get(COOKIE_SB) : nombres.map((k) => tarro.m.get(k)).join("");
  const crudo = decodeURIComponent(valor);
  return JSON.parse(crudo.startsWith("base64-") ? Buffer.from(crudo.slice(7), "base64url").toString("utf8") : crudo);
}
function escribirSesion(tarro, sesion) {
  for (const k of tarro.sesiones()) tarro.m.delete(k);
  tarro.m.set(COOKIE_SB, "base64-" + Buffer.from(JSON.stringify(sesion), "utf8").toString("base64url"));
}
// Marca la generación diaria de gastos fijos (RF12, otra historia) como hecha para que no escriba en la BD.
function marcarGastosFijos(tarro) {
  const s = leerSesion(tarro);
  if (s?.user?.id) tarro.m.set("qtp_gf", encodeURIComponent(`${s.user.id}:${hoyLima()}`));
}

// ---------- HTTP y formularios ----------
async function pedir(ruta, tarro, init = {}) {
  const headers = { ...(init.headers ?? {}) };
  if (tarro?.m.size) headers.cookie = tarro.cabecera();
  const res = await fetch(BASE + ruta, { redirect: "manual", ...init, headers });
  const cookies = tarro ? tarro.absorber(res) : [];
  const html = await res.text();
  return { status: res.status, location: res.headers.get("location"), cookies, html: res.status === 200 ? html : "" };
}
const entidades = (s) => (s ?? "").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function formularios(html) {
  return [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map((m) => ({
    ocultos: [...m[1].matchAll(/<input\b[^>]*>/g)].map((x) => x[0]).filter((t) => /type="hidden"/.test(t)).map((t) => ({
      nombre: entidades((t.match(/name="([^"]*)"/) || [])[1]),
      valor: entidades((t.match(/value="([^"]*)"/) || [])[1] ?? ""),
    })),
    texto: m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  }));
}
const avisos = (html) => [...new Set([...html.matchAll(/<p\b[^>]*role="(alert|status)"[^>]*>([\s\S]*?)<\/p>/g)]
  .map((m) => `${m[1]}: ${entidades(m[2].replace(/<[^>]+>/g, "")).trim()}`))];
/** GET de la página, copia los campos ocultos de la Server Action y envía el formulario. */
async function enviar(ruta, campos, tarro, elegir = (f) => f.ocultos.some((o) => o.nombre?.startsWith("$ACTION")), ultimo = false) {
  const pagina = await pedir(ruta, tarro);
  const candidatos = pagina.status === 200 ? formularios(pagina.html).filter(elegir) : [];
  const f = ultimo ? candidatos.at(-1) : candidatos[0];
  if (!f) return { status: 0, location: null, cookies: [], html: "", avisos: [] };
  const fd = new FormData();
  for (const o of f.ocultos) fd.append(o.nombre, o.valor);
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const r = await pedir(ruta, tarro, { method: "POST", body: fd, headers: { origin: BASE } });
  return { ...r, avisos: avisos(r.html) };
}
const formCerrarSesion = (f) => f.texto.includes("Cerrar sesión") && f.ocultos.some((o) => o.nombre.startsWith("$ACTION_ID_"));
const apiCon = (token) => createClient(URL_SB, CLAVE_PUB, {
  auth: { persistSession: false, autoRefreshToken: false },
  ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
});
async function bdLectura(fn) {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
  await c.connect();
  try {
    await c.query("set session characteristics as transaction read only");
    return await fn(async (s, p) => (await c.query(s, p)).rows);
  } finally {
    await c.end();
  }
}

// ---------- Servidor de producción ----------
async function responde() {
  try {
    return (await fetch(`${BASE}/login`)).ok;
  } catch {
    return false;
  }
}
if (await responde()) {
  console.error(`El puerto ${PUERTO} ya está ocupado; libéralo o usa HU01_PUERTO.`);
  process.exit(1);
}
const servidor = spawn(process.execPath, [path.join(raiz, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PUERTO)], { cwd: raiz, stdio: "ignore" });
let detenido = false;
function detener() {
  if (detenido) return;
  detenido = true;
  try {
    if (process.platform === "win32") execSync(`taskkill /PID ${servidor.pid} /T /F`, { stdio: "ignore" });
    else servidor.kill();
  } catch {
    // ya había terminado
  }
}
process.on("exit", detener);

async function pruebas() {
  for (let i = 0; !(await responde()); i++) {
    if (i > 60) throw new Error("El servidor no arrancó.");
    await new Promise((r) => setTimeout(r, 500));
  }

  // Inicio de sesión: credenciales inválidas (CA-01.9, CA-01.10, CA-01.23)
  const a = await enviar("/login", { correo: CORREO_INEXISTENTE, clave: CLAVE_ERRONEA }, new Tarro());
  ok(a.status === 200 && a.avisos.includes(MENSAJE_CREDENCIALES), "CP-01.21 correo no registrado: mensaje genérico");
  ok(a.html.includes(`value="${CORREO_INEXISTENTE}"`) && !a.html.includes(CLAVE_ERRONEA), "CP-01.21 conserva el correo y no devuelve la contraseña");
  const b = await enviar("/login", { correo: CORREO, clave: CLAVE_ERRONEA }, new Tarro());
  ok(b.avisos.length === 1 && JSON.stringify(b.avisos) === JSON.stringify(a.avisos), "CP-01.22 contraseña incorrecta: el mismo texto que CP-01.21");
  const invertida = [...CLAVE].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join("");
  if (invertida === CLAVE) info("CP-01.27 omitido: la contraseña de prueba no tiene letras.");
  else {
    const m = await enviar("/login", { correo: CORREO, clave: invertida }, new Tarro());
    ok(m.avisos.includes(MENSAJE_CREDENCIALES) && !m.cookies.some((c) => esCookieSesion(c.nombre) && !c.borrada), "CP-01.27 la contraseña distingue mayúsculas");
  }

  // Inicio de sesión válido y cookie de sesión (CA-01.8, CA-01.28)
  const A = new Tarro();
  const l = await enviar("/login", { correo: CORREO, clave: CLAVE }, A);
  if (l.status !== 303) {
    ok(false, `CP-01.25 no se pudo iniciar sesión con QTPAGO_TEST_EMAIL (${l.avisos.join(" ") || l.status}). ¿Existe la cuenta y cumple la política?`);
    return;
  }
  ok(l.location === "/", "CP-01.25 credenciales válidas: 303 a /");
  const cookie = l.cookies.find((c) => esCookieSesion(c.nombre) && !c.borrada);
  ok(cookie?.httponly === true && cookie?.samesite === "lax", "CP-01.41 cookie de sesión HttpOnly y SameSite=Lax");
  ok(cookie?.secure === true, "CP-01.41 cookie de sesión Secure en el build de producción");
  marcarGastosFijos(A);

  // Sesión (CA-01.14, CA-01.15)
  const g = await pedir("/", A);
  ok(g.status === 200 && g.html.includes(CORREO), "CP-01.25 la pantalla principal muestra la cuenta");
  for (const r of ["/login", "/registro"]) {
    const x = await pedir(r, A);
    ok(x.status === 307 && x.location === "/", `CP-01.30 con sesión, ${r} lleva a /`);
  }
  const estados = [];
  for (const r of ["/", "/", "/", "/ajustes", "/movimientos"]) estados.push((await pedir(r, A)).status);
  ok(estados.every((s) => s === 200), `CP-01.31 la sesión se mantiene al recargar y navegar (${estados.join(", ")})`);

  // Aislamiento por propietario con la API de datos (CA-01.25)
  const sA = leerSesion(A);
  const { count: perfilesPropios } = await apiCon(sA.access_token).from("perfiles").select("*", { count: "exact", head: true });
  const { count: perfilesAnonimo } = await apiCon(null).from("perfiles").select("*", { count: "exact", head: true });
  ok(perfilesPropios === 1, "CP-01.45 con su token, el usuario solo ve su perfil");
  ok(perfilesAnonimo === 0, "CP-01.45 sin sesión no se ve ningún perfil");
  if (process.env.DATABASE_URL) {
    const filas = await bdLectura(async (q) => {
      const salida = [];
      for (const [t, col] of TABLAS) {
        const { count } = await apiCon(sA.access_token).from(t).select("*", { count: "exact", head: true });
        const r = (await q(`select count(*)::int total, count(*) filter (where ${col ?? "true"} ${col ? "= $1" : ""})::int propias from public.${t}`, col ? [sA.user.id] : []))[0];
        salida.push({ tabla: t, api: count, propias: r.propias, total: r.total });
      }
      return salida;
    });
    ok(filas.every((f) => f.api === f.propias), `CP-01.44 la API solo devuelve filas propias en ${filas.length} tablas`);
    info(filas.map((f) => `${f.tabla} ${f.api}/${f.total}`).join(", "));
  } else {
    info("Sin DATABASE_URL: se omite la comparación con la BD.");
  }

  // Normalización del correo y renovación del token (CA-01.18, CA-01.26)
  const B = new Tarro();
  const v = await enviar("/login", { correo: `  ${CORREO.toUpperCase()}  `, clave: CLAVE }, B);
  ok(v.status === 303 && v.location === "/", "CP-01.26 correo en mayúsculas y con espacios");
  marcarGastosFijos(B);
  const sB = leerSesion(B);
  escribirSesion(B, { ...sB, expires_at: ahora() - 60 });
  const rB = await pedir("/", B);
  const sB2 = leerSesion(B);
  ok(rB.status === 200 && sB2?.refresh_token !== sB.refresh_token && sB2?.expires_at > ahora(), "CP-01.32 con el token vencido, la sesión se renueva sola");

  // Registro con un correo existente (CA-01.3, CA-01.23)
  const d = await enviar("/registro", { nombres: "Otra", apellidos: "Persona", correo: CORREO, clave: CLAVE_OTRA, clave2: CLAVE_OTRA }, new Tarro());
  ok(d.avisos.includes(MENSAJE_REGISTRO), "CP-01.05 correo ya registrado: mensaje neutro");
  ok(!d.cookies.some((c) => esCookieSesion(c.nombre) && !c.borrada), "CP-01.05 no abre sesión");
  const C = new Tarro();
  const o = await enviar("/login", { correo: CORREO, clave: CLAVE }, C);
  const o2 = await enviar("/login", { correo: CORREO, clave: CLAVE_OTRA }, new Tarro());
  ok(o.status === 303 && o2.avisos.includes(MENSAJE_CREDENCIALES), "CP-01.05 la cuenta existente conserva su contraseña");
  marcarGastosFijos(C);

  // Política de contraseñas en la app (CA-01.19). Con el correo existente: si fallara la validación,
  // Supabase respondería que la cuenta existe y no crearía ninguna.
  for (const [id, clave, esperado] of [
    ["CP-01.06 14 caracteres", "Prueba-corta14", "La contraseña debe tener al menos 15 caracteres."],
    ["CP-01.08 73 bytes", "Qa-" + "x".repeat(70), "La contraseña admite como máximo 72 caracteres (las letras con tilde y la ñ cuentan doble)."],
    ["CP-01.48 contraseña común", CLAVE_COMUN, "Esa contraseña aparece en listas de contraseñas filtradas. Elige otra."],
  ]) {
    const r = await enviar("/registro", { nombres: "Prueba", apellidos: "", correo: CORREO, clave, clave2: clave }, new Tarro());
    ok(r.avisos.includes(`alert: ${esperado}`), `${id}: ${esperado}`);
  }
  const rp = await fetch(`${URL_SB}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: CLAVE_PUB, "content-type": "application/json" },
    body: JSON.stringify({ email: CORREO, password: "a" }),
  });
  const cuerpo = await rp.json().catch(() => ({}));
  const minimo = Number(/at least (\d+)/.exec(cuerpo.msg ?? cuerpo.message ?? "")?.[1]);
  ok(minimo >= 15, `CA-01.19 Supabase exige al menos 15 caracteres también por la API (hoy: ${minimo || "desconocido"}; se cambia en Authentication > Providers > Email)`);

  // Enlaces de confirmación alterados (CA-01.7)
  const t1 = await pedir(`/auth/confirm?token_hash=${randomBytes(28).toString("hex")}&type=email`, new Tarro());
  const t2 = await pedir(`/auth/confirm?code=${randomUUID()}`, new Tarro());
  ok([t1, t2].every((t) => t.status === 307 && t.location?.endsWith("/login?error=confirmacion")), "CP-01.17 enlaces de confirmación alterados");

  // Cierre de sesión (CA-01.16, CA-01.17). Riesgo aceptado (PA-6): el token ya emitido vale hasta vencer.
  const copiaC = C.copia();
  const c2 = await enviar("/ajustes", {}, C, formCerrarSesion, true);
  ok(c2.status === 303 && c2.location === "/login" && C.sesiones().length === 0, "CP-01.33 cerrar sesión desde Ajustes");
  const tras = [];
  for (const r of ["/", "/ajustes", "/movimientos"]) tras.push(await pedir(r, C));
  ok(tras.every((t) => t.status === 307 && t.location === "/login"), "CP-01.36 después de cerrar, las rutas protegidas llevan a /login");
  info(`Riesgo aceptado (PA-6): una cookie copiada antes del cierre responde ${(await pedir("/", copiaC)).status} hasta que vence su token.`);
  const sB3 = leerSesion(B);
  escribirSesion(B, { ...sB3, expires_at: ahora() - 60 });
  const b2 = await pedir("/", B);
  ok(b2.status === 307 && b2.location === "/login", "CP-01.37 el cierre es global: la otra sesión termina al renovarse");

  const D = new Tarro();
  await enviar("/login", { correo: CORREO, clave: CLAVE }, D);
  marcarGastosFijos(D);
  const c1 = await enviar("/", {}, D, formCerrarSesion);
  const trasD = [];
  for (const r of ["/", "/pagos"]) trasD.push(await pedir(r, D));
  ok(c1.status === 303 && c1.location === "/login" && trasD.every((t) => t.status === 307), "CP-01.34 cerrar sesión desde la barra lateral");

  if (process.env.DATABASE_URL) {
    const n = await bdLectura(async (q) => (await q(
      "select count(*)::int n from auth.sessions s join auth.users u on u.id = s.user_id where lower(u.email) = $1", [CORREO],
    ))[0].n);
    ok(n === 0, "Al terminar no quedan sesiones abiertas de la cuenta de prueba");
  }
}

try {
  await pruebas();
} catch (e) {
  ok(false, `Error inesperado: ${String(e?.message ?? e).split("\n")[0]}`);
} finally {
  detener();
}
console.log(fallos ? `\n${fallos} prueba(s) fallaron` : "\nTodas las pruebas de caja negra de la HU01 pasaron");
process.exit(fallos ? 1 : 0);
