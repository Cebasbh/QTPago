// HU02 · Pruebas de caja negra por HTTP contra el build de producción y el Supabase del .env.
// Envía el formulario de «Mi cuenta» como un navegador sin JavaScript (mejora progresiva de React):
// pasa por la misma Server Action, el mismo proxy y el mismo Supabase que en uso real.
//
// Requisitos: `npm run build` y, en .env.local o .env: NEXT_PUBLIC_SUPABASE_URL,
// NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, QTPAGO_TEST_EMAIL y QTPAGO_TEST_PASSWORD (una cuenta ya
// registrada). DATABASE_URL es opcional: si está, prueba que un usuario no puede modificar el perfil de
// otro, compara con la BD en modo solo lectura y comprueba que no queden sesiones abiertas.
// Cambia los nombres de la cuenta de prueba y al final restaura los originales. Las pruebas de permisos
// sobre la API de datos no modifican nada: cada intento lleva además una moneda inexistente, así que si
// la BD dejara pasar el cambio, la clave foránea anularía la sentencia completa.
// Para el cambio de moneda crea en la cuenta de prueba dos movimientos del mes y una tarjeta (más el
// movimiento que registra el formulario) y los borra al terminar, también si una prueba falla.
// No imprime claves, tokens, cookies ni los datos originales de la cuenta. El cierre de
// sesión de Supabase es global: al terminar no queda ninguna sesión de la cuenta de prueba, tampoco en
// otros dispositivos.
// La foto de perfil, el cambio de contraseña y la eliminación de la cuenta se prueban aparte, con una cuenta
// desechable (qa.qtpago+desechable-<ms>@example.com, contraseñas aleatorias que no se imprimen): la cuenta de prueba
// nunca se elimina ni cambia de contraseña. Esa parte necesita la migración 0003 aplicada y elimina su cuenta al final.
// Uso: npm run test:hu02
import { execSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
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
const PUERTO = Number(process.env.HU02_PUERTO ?? 3006);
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
const MONEDA_INEXISTENTE = "ZZZ";
// Datos válidos de la prueba: tildes, ñ, guion y el apóstrofo tipográfico (’) que pone el teclado del iPhone.
const NOMBRES = "María José";
const APELLIDOS = "Núñez-O’Brien";
// Mensajes de la pantalla (CA-02.17 y CA-02.18), tal como los anuncia el lector de pantalla.
const M = {
  guardado: "status: Datos actualizados.",
  sinCambios: "status: No hay cambios que guardar.",
  nombreObligatorio: "alert: El nombre es obligatorio.",
  nombreLargo: "alert: El nombre admite como máximo 60 caracteres.",
  apellidoLargo: "alert: El apellido admite como máximo 60 caracteres.",
  nombreCaracteres: "alert: El nombre solo puede tener letras, espacios, apóstrofos, guiones y puntos.",
  nombreInvisibles: "alert: El nombre tiene caracteres invisibles. Bórralo y escríbelo de nuevo.",
  nombreSinLetras: "alert: El nombre debe tener al menos una letra.",
  sinGuardar: "status: No se guardó ningún cambio.",
  monedaInvalida: "alert: Elige una moneda de la lista.",
};

let fallos = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) fallos++;
};
const info = (msg) => console.log(`INFO  ${msg}`);
const ahora = () => Math.floor(Date.now() / 1000);
const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// ---------- Tarro de cookies (hace de navegador; igual que en e2e/hu01) ----------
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
    }
  }
}
const esCookieSesion = (nombre) => nombre === COOKIE_SB || (nombre.startsWith(`${COOKIE_SB}.`) && /^\d+$/.test(nombre.slice(COOKIE_SB.length + 1)));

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
  tarro?.absorber(res);
  const html = await res.text();
  return { status: res.status, location: res.headers.get("location"), html: res.status === 200 ? html : "" };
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
/** Envía un formulario ya obtenido (sus campos ocultos de Server Action) con los campos dados. */
async function enviarForm(ruta, f, campos, tarro) {
  const fd = new FormData();
  for (const o of f.ocultos) fd.append(o.nombre, o.valor);
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const r = await pedir(ruta, tarro, { method: "POST", body: fd, headers: { origin: BASE } });
  return { ...r, avisos: avisos(r.html) };
}
/** GET de la página, copia los campos ocultos de la Server Action y envía el formulario. */
async function enviar(ruta, campos, tarro, elegir = (f) => f.ocultos.some((o) => o.nombre?.startsWith("$ACTION")), ultimo = false) {
  const pagina = await pedir(ruta, tarro);
  const candidatos = pagina.status === 200 ? formularios(pagina.html).filter(elegir) : [];
  const f = ultimo ? candidatos.at(-1) : candidatos[0];
  if (!f) return { status: 0, location: null, html: "", avisos: [] };
  return enviarForm(ruta, f, campos, tarro);
}
const formCerrarSesion = (f) => f.texto.includes("Cerrar sesión") && f.ocultos.some((o) => o.nombre.startsWith("$ACTION_ID_"));
// El formulario de Mi cuenta es el que tiene el botón «Guardar cambios»; la barra lateral trae antes el de cerrar sesión.
const formPerfil = (f) => f.texto.includes("Guardar cambios") && f.ocultos.some((o) => o.nombre.startsWith("$ACTION"));
const guardar = (tarro, datos) => enviar("/ajustes/cuenta", datos, tarro, formPerfil);

/** Valor con el que se pinta un campo de texto del formulario. */
function campo(html, id) {
  const etiqueta = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`))?.[0];
  return etiqueta ? entidades(etiqueta.match(/\bvalue="([^"]*)"/)?.[1] ?? "") : null;
}
function monedaElegida(html) {
  const opciones = html.match(/<select\b[^>]*\bid="moneda_codigo"[^>]*>([\s\S]*?)<\/select>/)?.[1] ?? "";
  const elegida = [...opciones.matchAll(/<option\b[^>]*>/g)].map((m) => m[0]).find((o) => /\bselected\b/.test(o));
  return elegida?.match(/\bvalue="([^"]*)"/)?.[1] ?? null;
}
const correoMostrado = (html) => entidades(html.match(/<dt\b[^>]*>Correo<\/dt>\s*<dd\b[^>]*>([^<]*)<\/dd>/)?.[1] ?? "") || null;
// El aviso del cambio de moneda es otro formulario, con «Sí, cambiar a …» y «Cancelar».
const formConfirmacion = (f) => f.texto.includes("Sí, cambiar a") && f.ocultos.some((o) => o.nombre.startsWith("$ACTION"));
// Montos con el mismo formato que el servidor (Intl es-PE): S/ 100.00, USD 100.00, EUR 100.00.
const formatoMonto = (codigo) => new Intl.NumberFormat("es-PE", { style: "currency", currency: codigo, minimumFractionDigits: 2 });
const dineroComoApp = (monto, codigo) => formatoMonto(codigo).format(monto);
const prefijo = (codigo) => formatoMonto(codigo).formatToParts(0).find((p) => p.type === "currency").value;
/** Cuántos montos de esa moneda aparecen en el HTML (el prefijo seguido de un número). */
const montos = (html, codigo) =>
  (html.match(new RegExp(`${prefijo(codigo).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?:\\s|&nbsp;)?\\d`, "g")) ?? []).length;

// ---------- API de datos y BD ----------
const apiCon = (token) => createClient(URL_SB, CLAVE_PUB, {
  auth: { persistSession: false, autoRefreshToken: false },
  ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
});
async function perfilApi(token) {
  const { data, error } = await apiCon(token).from("perfiles").select("nombres, apellidos, moneda_codigo").single();
  if (error) throw new Error(`No se pudo leer el perfil por la API (${error.code ?? error.message})`);
  return data;
}
/** Intenta un cambio por la API de datos sin poder modificar nada: la moneda inexistente hace fallar la
 * clave foránea si la BD dejara pasar el cambio. Devuelve el código de error de Postgres y las filas tocadas. */
async function sondear(token, id, cambios) {
  const { data, error } = await apiCon(token).from("perfiles").update({ ...cambios, moneda_codigo: MONEDA_INEXISTENTE }).eq("id", id).select("id");
  return { codigo: error?.code ?? null, filas: data?.length ?? 0 };
}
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
  console.error(`El puerto ${PUERTO} ya está ocupado; libéralo o usa HU02_PUERTO.`);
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

// Estado de la cuenta de prueba, para restaurarla aunque una prueba falle a mitad de camino.
const cuenta = { token: null, id: null, original: null, restaurada: true, movimientos: [], tarjeta: null };
async function restaurar() {
  if (!cuenta.token) return;
  await borrarDatosMoneda();
  if (cuenta.restaurada) return;
  const { nombres, apellidos, moneda_codigo } = cuenta.original;
  const { error } = await apiCon(cuenta.token).from("perfiles").update({ nombres, apellidos, moneda_codigo }).eq("id", cuenta.id);
  if (error) throw new Error(`No se pudieron restaurar los datos de la cuenta de prueba (${error.code ?? error.message})`);
  cuenta.restaurada = true;
}
/** Deja el perfil en un estado conocido sin pasar por la app (por si una prueba anterior guardó algo). */
async function fijar(datos) {
  const { error } = await apiCon(cuenta.token).from("perfiles").update(datos).eq("id", cuenta.id);
  if (error) throw new Error(`No se pudo preparar el perfil (${error.code ?? error.message})`);
}

// ---------- Datos de prueba del cambio de moneda (solo de la cuenta de prueba; se borran al final) ----------
async function movimientosApi(ids) {
  if (!ids.length) return [];
  const { data, error } = await apiCon(cuenta.token).from("movimientos").select("id, monto, moneda_codigo").in("id", ids);
  if (error) throw new Error(`No se pudieron leer los movimientos de prueba (${error.code ?? error.message})`);
  return data;
}
async function crearDatosMoneda(moneda) {
  const api = apiCon(cuenta.token);
  const { data: categorias } = await api.from("categorias").select("id, tipo").eq("activo", true);
  const { data: metodos } = await api.from("metodos_pago").select("id").eq("activo", true).neq("tipo", "credito");
  const gasto = categorias?.find((c) => c.tipo === "gasto");
  const ingreso = categorias?.find((c) => c.tipo === "ingreso");
  if (!gasto || !ingreso || !metodos?.length) throw new Error("La cuenta de prueba no tiene categorías o métodos de pago activos.");
  const hoy = hoyLima();
  const { data: movs, error: e1 } = await api.from("movimientos").insert([
    { tipo: "gasto", monto: 100, fecha: hoy, categoria_id: gasto.id, metodo_pago_id: metodos[0].id, moneda_codigo: moneda, estado: "pagado", fecha_pago: hoy, descripcion: "HU02 prueba de moneda (gasto)" },
    { tipo: "ingreso", monto: 250.5, fecha: hoy, categoria_id: ingreso.id, moneda_codigo: moneda, estado: "pagado", fecha_pago: hoy, descripcion: "HU02 prueba de moneda (ingreso)" },
  ]).select("id, monto");
  if (e1) throw new Error(`No se pudieron crear los movimientos de prueba (${e1.code ?? e1.message})`);
  cuenta.movimientos.push(...movs.map((m) => m.id));
  const { data: tarjeta, error: e2 } = await api.from("tarjetas")
    .insert({ alias: "Prueba HU02", entidad_bancaria: "Banco de prueba", tea_pct: 50, dia_corte: 10, dia_pago: 5, linea_credito: 5000 })
    .select("id").single();
  if (e2) throw new Error(`No se pudo crear la tarjeta de prueba (${e2.code ?? e2.message})`);
  cuenta.tarjeta = tarjeta.id;
  return { categoriaGasto: gasto.id, metodo: metodos[0].id, montos: new Map(movs.map((m) => [m.id, Number(m.monto)])) };
}
async function borrarDatosMoneda() {
  const api = apiCon(cuenta.token);
  if (cuenta.movimientos.length) {
    const { error } = await api.from("movimientos").delete().in("id", cuenta.movimientos);
    if (error) throw new Error(`No se pudieron borrar los movimientos de prueba (${error.code ?? error.message})`);
    cuenta.movimientos = [];
  }
  if (cuenta.tarjeta) {
    // Borra también su método de pago (clave foránea con on delete cascade).
    const { error } = await api.from("tarjetas").delete().eq("id", cuenta.tarjeta);
    if (error) throw new Error(`No se pudo borrar la tarjeta de prueba (${error.code ?? error.message})`);
    cuenta.tarjeta = null;
  }
}

async function pruebas() {
  for (let i = 0; !(await responde()); i++) {
    if (i > 60) throw new Error("El servidor no arrancó.");
    await new Promise((r) => setTimeout(r, 500));
  }

  // Acceso sin sesión (CA-02.11)
  const s1 = await pedir("/ajustes/cuenta", new Tarro());
  ok(s1.status === 307 && s1.location === "/login", "CP-02.27 sin sesión, Mi cuenta lleva a /login");
  const intruso = new FormData();
  for (const [k, v] of Object.entries({ nombres: "Intruso", apellidos: "Sin Sesión", moneda_codigo: "PEN" })) intruso.append(k, v);
  const s2 = await pedir("/ajustes/cuenta", new Tarro(), { method: "POST", body: intruso, headers: { origin: BASE } });
  ok(s2.status === 307 && s2.location === "/login", "CP-02.28 sin sesión, enviar el formulario lleva a /login");

  // Sesión de la cuenta de prueba
  const A = new Tarro();
  const l = await enviar("/login", { correo: CORREO, clave: CLAVE }, A);
  if (l.status !== 303) {
    ok(false, `No se pudo iniciar sesión con QTPAGO_TEST_EMAIL (${l.avisos.join(" ") || l.status}). ¿Existe la cuenta?`);
    return;
  }
  marcarGastosFijos(A);
  const sesion = leerSesion(A);
  cuenta.token = sesion.access_token;
  cuenta.id = sesion.user.id;
  cuenta.original = await perfilApi(cuenta.token);
  const moneda = cuenta.original.moneda_codigo;
  ok(cuenta.original.nombres !== "Intruso", "CP-02.28 el envío sin sesión no cambió el perfil");

  // Consulta (CA-02.1, CA-02.2)
  const c = await pedir("/ajustes/cuenta", A);
  ok(c.status === 200 && campo(c.html, "nombres") === cuenta.original.nombres && campo(c.html, "apellidos") === cuenta.original.apellidos
    && monedaElegida(c.html) === moneda, "CP-02.01 Mi cuenta muestra los datos guardados");
  ok(correoMostrado(c.html) === CORREO, "CP-02.02 Mi cuenta muestra el correo de la cuenta");
  ok(!/<input\b[^>]*\bname="correo"/.test(c.html), "CP-02.02 el correo no es un campo editable");

  // Edición válida y persistencia (CA-02.3, CA-02.4, CA-02.24)
  cuenta.restaurada = false;
  const e1 = await guardar(A, { nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: moneda });
  ok(e1.status === 200 && e1.avisos.includes(M.guardado), "CP-02.03 guardar datos válidos confirma «Datos actualizados.»");
  ok(campo(e1.html, "nombres") === NOMBRES && campo(e1.html, "apellidos") === APELLIDOS, "CP-02.03 el formulario muestra lo guardado");
  const p1 = await perfilApi(cuenta.token);
  ok(p1.nombres === NOMBRES && p1.apellidos === APELLIDOS, "CP-02.04 tildes, ñ, guion y apóstrofo tipográfico se guardan tal cual");
  const r1 = await pedir("/ajustes/cuenta", A);
  ok(campo(r1.html, "nombres") === NOMBRES && campo(r1.html, "apellidos") === APELLIDOS, "CP-02.05 al recargar se ven los datos nuevos");
  const B = new Tarro();
  await enviar("/login", { correo: CORREO, clave: CLAVE }, B);
  marcarGastosFijos(B);
  const r2 = await pedir("/ajustes/cuenta", B);
  ok(campo(r2.html, "nombres") === NOMBRES && campo(r2.html, "apellidos") === APELLIDOS, "CP-02.06 al iniciar sesión de nuevo se ven los datos nuevos");
  const inicio = await pedir("/", A);
  const ajustes = await pedir("/ajustes", A);
  ok(/Hola, (?:<!-- -->)?María José/.test(inicio.html) && inicio.html.includes(`${NOMBRES} ${APELLIDOS}`)
    && ajustes.html.includes(`${NOMBRES} ${APELLIDOS} · ${CORREO}`), "CP-02.07 el nombre nuevo aparece en Resumen, en la barra lateral y en Ajustes");

  // Sin cambios (CA-02.9, PA-11)
  const e2 = await guardar(A, { nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: moneda });
  ok(e2.avisos.includes(M.sinCambios), "CP-02.24 guardar sin cambios avisa «No hay cambios que guardar.»");

  // Ediciones inválidas: no se guardan y el formulario conserva lo escrito (CA-02.5 a CA-02.8, CA-02.22)
  for (const [id, datos, esperado] of [
    ["CP-02.08 nombres vacío", { nombres: "" }, M.nombreObligatorio],
    ["CP-02.09 nombres con solo espacios", { nombres: "     " }, M.nombreObligatorio],
    ["CP-02.15 nombres de 61 caracteres", { nombres: "a".repeat(61) }, M.nombreLargo],
    ["CP-02.19 apellidos de 61 caracteres", { apellidos: "b".repeat(61) }, M.apellidoLargo],
    ["CP-02.20 nombres con dígitos", { nombres: "Ana123" }, M.nombreCaracteres],
    ["CP-02.21 nombres con símbolos", { nombres: "@#$%" }, M.nombreCaracteres],
    ["CP-02.22 nombres con HTML", { nombres: "<b>Ana</b>" }, M.nombreCaracteres],
    ["CP-02.23 nombres con solo caracteres invisibles", { nombres: "\u200B\u200B" }, M.nombreObligatorio],
    ["CP-02.37 nombres con un carácter invisible entre letras", { nombres: "Ana\u200BMaría" }, M.nombreInvisibles],
    ["CP-02.38 nombres sin letras", { nombres: "'-." }, M.nombreSinLetras],
  ]) {
    await fijar({ nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: moneda });
    const enviado = { nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: moneda, ...datos };
    const r = await guardar(A, enviado);
    const p = await perfilApi(cuenta.token);
    ok(r.avisos.includes(esperado) && p.nombres === NOMBRES && p.apellidos === APELLIDOS, `${id}: «${esperado.slice(7)}» y no se guarda`);
    ok(campo(r.html, "nombres") === enviado.nombres && campo(r.html, "apellidos") === enviado.apellidos, `${id}: el formulario conserva lo escrito (CP-02.26, sin JavaScript)`);
    if (datos.nombres === "<b>Ana</b>") ok(!r.html.includes("<b>Ana</b>"), "CP-02.22 el texto con HTML no se interpreta como HTML");
  }

  // Normalización y valores límite que sí se guardan (CA-02.7, CA-02.15, CA-02.16)
  for (const [id, datos, guardado] of [
    ["CP-02.10 espacios alrededor", { nombres: "  Ana  ", apellidos: "Quispe" }, { nombres: "Ana", apellidos: "Quispe" }],
    ["CP-02.11 nombres de 1 carácter", { nombres: "A", apellidos: "Quispe" }, { nombres: "A", apellidos: "Quispe" }],
    ["CP-02.12 nombres de 59 caracteres", { nombres: "a".repeat(59), apellidos: "Quispe" }, { nombres: "a".repeat(59), apellidos: "Quispe" }],
    ["CP-02.13 nombres de 60 caracteres", { nombres: "a".repeat(60), apellidos: "Quispe" }, { nombres: "a".repeat(60), apellidos: "Quispe" }],
    ["CP-02.16 apellidos vacío (opcional)", { nombres: "Ana", apellidos: "" }, { nombres: "Ana", apellidos: "" }],
    ["CP-02.17 apellidos con solo espacios", { nombres: "Beatriz", apellidos: "   " }, { nombres: "Beatriz", apellidos: "" }],
    ["CP-02.18 apellidos de 60 caracteres", { nombres: "Beatriz", apellidos: "b".repeat(60) }, { nombres: "Beatriz", apellidos: "b".repeat(60) }],
  ]) {
    const r = await guardar(A, { moneda_codigo: moneda, ...datos });
    const p = await perfilApi(cuenta.token);
    ok(r.avisos.includes(M.guardado) && p.nombres === guardado.nombres && p.apellidos === guardado.apellidos,
      `${id}: se guarda (${guardado.nombres.length} y ${guardado.apellidos.length} caracteres)`);
  }

  // Una sola moneda por cuenta (CA-02.26 a CA-02.33): con dos movimientos del mes y una tarjeta de prueba
  await fijar({ nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: moneda });
  const { data: catalogo } = await apiCon(cuenta.token).from("monedas").select("codigo, simbolo");
  const simbolo = (codigo) => catalogo?.find((m) => m.codigo === codigo)?.simbolo ?? codigo;
  const otra = ["USD", "EUR", "PEN"].find((c) => c !== moneda);
  const tercera = ["USD", "EUR", "PEN"].find((c) => c !== moneda && c !== otra);
  const prueba = await crearDatosMoneda(moneda);
  const nadaCambio = async () => {
    const p = await perfilApi(cuenta.token);
    const ms = await movimientosApi(cuenta.movimientos);
    return p.moneda_codigo === moneda && p.nombres === NOMBRES && ms.length === 2 && ms.every((m) => m.moneda_codigo === moneda);
  };
  const aviso = `status: Vas a cambiar tu moneda de ${simbolo(moneda)} a ${simbolo(otra)}. Todos tus registros se mostrarán en ${simbolo(otra)} con el mismo número: ${dineroComoApp(100, moneda)} pasará a verse como ${dineroComoApp(100, otra)}. No se convierte ningún monto.`;
  const sinRespuesta = { status: 0, html: "", avisos: [] };

  const pedido = await guardar(A, { nombres: "Lucía", apellidos: APELLIDOS, moneda_codigo: otra });
  const confirmacion = formularios(pedido.html).find(formConfirmacion);
  ok(pedido.status === 200 && pedido.avisos.includes(aviso) && (await nadaCambio()),
    "CP-02.39 cambiar la moneda muestra el aviso y todavía no cambia nada");
  ok(!!confirmacion && confirmacion.texto.includes(`Sí, cambiar a ${simbolo(otra)}`) && confirmacion.texto.includes("Cancelar"),
    "CP-02.39 el aviso trae «Sí, cambiar a …» y «Cancelar»");
  ok(campo(pedido.html, "nombres") === "Lucía" && monedaElegida(pedido.html) === otra, "CP-02.44 mientras pide confirmación, el formulario conserva lo escrito");
  const otraConfirmada = confirmacion ? await enviarForm("/ajustes/cuenta", confirmacion, { confirmar_moneda: tercera }, A) : sinRespuesta;
  ok(otraConfirmada.avisos.includes(aviso) && (await nadaCambio()), "CP-02.42 una petición que confirma otra moneda no cambia nada y vuelve a pedir confirmación");
  const cancelado = confirmacion ? await enviarForm("/ajustes/cuenta", confirmacion, { cancelar: "1" }, A) : sinRespuesta;
  ok(cancelado.avisos.includes(M.sinGuardar) && (await nadaCambio()) && campo(cancelado.html, "nombres") === NOMBRES && monedaElegida(cancelado.html) === moneda,
    "CP-02.41 «Cancelar» no guarda nada y el formulario vuelve a lo guardado");
  const inexistente = await guardar(A, { nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: MONEDA_INEXISTENTE });
  ok(inexistente.avisos.includes(M.monedaInvalida) && (await nadaCambio()), "CP-02.43 una moneda fuera del catálogo se rechaza y no se guarda");

  const pedido2 = await guardar(A, { nombres: "Lucía", apellidos: APELLIDOS, moneda_codigo: otra });
  const confirmacion2 = formularios(pedido2.html).find(formConfirmacion);
  const confirmado = confirmacion2 ? await enviarForm("/ajustes/cuenta", confirmacion2, { confirmar_moneda: otra }, A) : sinRespuesta;
  const enOtra = await perfilApi(cuenta.token);
  const movsEnOtra = await movimientosApi(cuenta.movimientos);
  ok(confirmado.avisos.includes(M.guardado) && enOtra.moneda_codigo === otra && enOtra.nombres === "Lucía",
    "CP-02.40 y CP-02.44 al confirmar se guardan la moneda nueva y los nombres");
  ok(movsEnOtra.length === 2 && movsEnOtra.every((m) => m.moneda_codigo === otra && Number(m.monto) === prueba.montos.get(m.id)),
    "CP-02.40 los movimientos pasan a la moneda nueva con el mismo monto");
  for (const ruta of ["/", "/movimientos", "/pagos", "/tarjetas", `/tarjetas/${cuenta.tarjeta}`, "/gastos-fijos", "/hogar"]) {
    const pg = await pedir(ruta, A);
    const n = montos(pg.html, otra);
    ok(pg.status === 200 && n > 0 && montos(pg.html, moneda) === 0, `CP-02.46 ${ruta} muestra ${n} montos en ${prefijo(otra)} y ninguno en ${prefijo(moneda)}`);
  }
  const nuevo = await pedir("/movimientos/nuevo", A);
  ok(nuevo.status === 200 && !/<select\b[^>]*\bid="moneda_codigo"/.test(nuevo.html) && nuevo.html.includes(`Monto (${simbolo(otra)})`),
    "CP-02.47 el formulario de movimientos no ofrece otra moneda y muestra la de la cuenta");
  const marca = `HU02 moneda forzada ${Date.now()}`;
  const registrado = await enviar("/movimientos/nuevo", {
    monto: "12.34", fecha: hoyLima(), categoria_id: prueba.categoriaGasto, metodo_pago_id: prueba.metodo, estado: "pagado", descripcion: marca, moneda_codigo: tercera,
  }, A, (f) => f.texto.includes("Guardar gasto") && f.ocultos.some((o) => o.nombre.startsWith("$ACTION")));
  const { data: forzado } = await apiCon(cuenta.token).from("movimientos").select("id, moneda_codigo").eq("descripcion", marca);
  for (const m of forzado ?? []) cuenta.movimientos.push(m.id);
  ok(registrado.status === 303 && forzado?.length === 1 && forzado[0].moneda_codigo === otra,
    "CP-02.47 el servidor guarda la moneda de la cuenta aunque la petición traiga otra");

  const vuelta = await guardar(A, { nombres: NOMBRES, apellidos: APELLIDOS, moneda_codigo: moneda });
  const confirmacionVuelta = formularios(vuelta.html).find(formConfirmacion);
  const devuelto = confirmacionVuelta ? await enviarForm("/ajustes/cuenta", confirmacionVuelta, { confirmar_moneda: moneda }, A) : sinRespuesta;
  const deVuelta = await perfilApi(cuenta.token);
  const movsDeVuelta = await movimientosApi(cuenta.movimientos);
  ok(devuelto.avisos.includes(M.guardado) && deVuelta.moneda_codigo === moneda && deVuelta.nombres === NOMBRES && movsDeVuelta.length === 3
    && movsDeVuelta.every((m) => m.moneda_codigo === moneda && Number(m.monto) === (prueba.montos.get(m.id) ?? 12.34)),
    "CP-02.40 al volver a la moneda anterior, la cuenta y sus movimientos vuelven a ella con los mismos montos");
  const idsPrueba = [...cuenta.movimientos];
  const tarjetaPrueba = cuenta.tarjeta;
  await borrarDatosMoneda();
  const { count: quedanMovs } = await apiCon(cuenta.token).from("movimientos").select("*", { count: "exact", head: true }).in("id", idsPrueba);
  const { count: quedanTarjetas } = await apiCon(cuenta.token).from("tarjetas").select("*", { count: "exact", head: true }).eq("id", tarjetaPrueba);
  ok(quedanMovs === 0 && quedanTarjetas === 0, "Los movimientos y la tarjeta de prueba se borraron");

  // Aislamiento y permisos en la API de datos (CA-02.13 y CA-02.14). CP-02.33 y CP-02.34 (permisos por columna
  // y máximo de 60 caracteres en la BD) no se prueban: la migración que los cubría se retiró sin aplicarse
  // (riesgos aceptados R-02.3 y R-02.4).
  const { count: propios } = await apiCon(cuenta.token).from("perfiles").select("*", { count: "exact", head: true });
  const { count: anonimos } = await apiCon(null).from("perfiles").select("*", { count: "exact", head: true });
  ok(propios === 1 && anonimos === 0, "CP-02.30 con su token el usuario solo ve su perfil; sin sesión no se ve ninguno");
  const anon = await sondear(null, cuenta.id, { nombres: "Anónimo" });
  ok(anon.filas === 0 && anon.codigo !== "23503", `CP-02.32 sin sesión no se puede modificar un perfil (${anon.codigo ?? "0 filas"})`);
  if (process.env.DATABASE_URL) {
    const { otro, total } = await bdLectura(async (q) => ({
      otro: (await q("select id from public.perfiles where id <> $1 limit 1", [cuenta.id]))[0]?.id ?? null,
      total: (await q("select count(*)::int n from public.perfiles"))[0].n,
    }));
    info(`La API devuelve ${propios} perfil de ${total} que hay en la BD.`);
    if (otro) {
      const r = await sondear(cuenta.token, otro, { nombres: "Intruso" });
      ok(r.filas === 0 && r.codigo !== "23503", `CP-02.31 el usuario no puede modificar el perfil de otro (${r.codigo ?? "0 filas"})`);
    } else info("CP-02.31 omitido: no hay otro perfil en la BD.");
  } else info("Sin DATABASE_URL: se omiten CP-02.31 y la comparación con la BD.");

  // Restaurar la cuenta de prueba antes de cerrar la sesión
  await restaurar();
  const fin = await perfilApi(cuenta.token);
  ok(fin.nombres === cuenta.original.nombres && fin.apellidos === cuenta.original.apellidos && fin.moneda_codigo === moneda,
    "La cuenta de prueba quedó con sus datos originales");

  // Sesión vencida con el formulario abierto (CA-02.12): el envío no guarda y lleva a /login
  const abierta = A.copia();
  const formAbierto = formularios((await pedir("/ajustes/cuenta", abierta)).html).find(formPerfil);
  const cierre = await enviar("/ajustes", {}, A, formCerrarSesion, true);
  ok(cierre.status === 303 && cierre.location === "/login", "Cierre de sesión al terminar");
  escribirSesion(abierta, { ...leerSesion(abierta), expires_at: ahora() - 60 });
  const tarde = formAbierto
    ? await enviarForm("/ajustes/cuenta", formAbierto, { nombres: "Tarde", apellidos: "Sin Sesión", moneda_codigo: moneda }, abierta)
    : { status: 0 };
  const trasCierre = await perfilApi(cuenta.token);
  ok(tarde.status === 307 && tarde.location === "/login" && trasCierre.nombres === cuenta.original.nombres,
    "CP-02.29 con la sesión cerrada, guardar lleva a /login y no cambia nada");

  if (process.env.DATABASE_URL) {
    const n = await bdLectura(async (q) => (await q(
      "select count(*)::int n from auth.sessions s join auth.users u on u.id = s.user_id where lower(u.email) = $1", [CORREO],
    ))[0].n);
    ok(n === 0, "Al terminar no quedan sesiones abiertas de la cuenta de prueba");
  }
}

// ---------- Foto de perfil, contraseña y eliminación de la cuenta (con una cuenta desechable) ----------
// Si algo falla antes de eliminarla con la app, se elimina por la API como ese mismo usuario (borra sus fotos y llama
// a eliminar_cuenta con una sesión recién abierta); nunca con permisos de administrador.
const OTRO_USUARIO = "00000000-0000-4000-8000-000000000000";
// PNG de 1 × 1 px y un archivo que empieza como JPEG: el servidor reconoce el tipo por los primeros bytes.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1), Buffer.from([0xff, 0xd9])]);
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
const MC = {
  fotoGuardada: "status: Foto actualizada.",
  fotoTipo: "alert: La foto debe ser JPG, PNG o WebP.",
  fotoPeso: "alert: La foto debe pesar como máximo 2 MB.",
  fotoQuitada: "status: Quitamos tu foto.",
  claveActualMal: "alert: La contraseña actual no es correcta.",
  claveCorta: "alert: La contraseña debe tener al menos 15 caracteres.",
  claveDistinta: "alert: Las contraseñas no coinciden.",
  claveIgual: "alert: La nueva contraseña debe ser distinta de la actual.",
  claveCambiada: "status: Contraseña actualizada. Cerramos tu sesión en los demás dispositivos.",
  correoMal: "alert: Escribe tu correo tal como aparece arriba para confirmar.",
  claveMal: "alert: La contraseña no es correcta.",
};
const desechable = {
  correo: `qa.qtpago+desechable-${Date.now()}@example.com`,
  clave: randomBytes(18).toString("base64url"),
  claveAnterior: null,
  id: null,
  eliminada: false,
};
const conBoton = (texto) => (f) => f.texto.includes(texto) && f.ocultos.some((o) => o.nombre.startsWith("$ACTION"));
const archivo = (bytes, nombre, tipo) => new File([bytes], nombre, { type: tipo });
const fotoDelAvatar = (html) => entidades(html.match(/<img\b[^>]*src="(\/ajustes\/cuenta\/foto\?v=[^"]+)"/)?.[1] ?? "") || null;
/** Hoy en Lima en palabras («16 de noviembre de 2026»), calculado aparte de la app. */
function fechaDeHoy() {
  const [y, m, d] = hoyLima().split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${y}`;
}
/** Como pedir(), pero devuelve el cuerpo en bytes y las cabeceras (para la foto). */
async function pedirBytes(ruta, tarro, cabeceras = {}) {
  const headers = { ...cabeceras };
  if (tarro?.m.size) headers.cookie = tarro.cabecera();
  const res = await fetch(BASE + ruta, { redirect: "manual", headers });
  tarro?.absorber(res);
  return { status: res.status, location: res.headers.get("location"), headers: res.headers, cuerpo: Buffer.from(await res.arrayBuffer()) };
}
async function eliminarDesechablePorApi() {
  for (const clave of [desechable.clave, desechable.claveAnterior].filter(Boolean)) {
    const api = apiCon();
    const { data, error } = await api.auth.signInWithPassword({ email: desechable.correo, password: clave });
    if (error) continue;
    const cubeta = api.storage.from("avatares");
    const { data: archivos } = await cubeta.list(data.user.id);
    if (archivos?.length) await cubeta.remove(archivos.map((a) => `${data.user.id}/${a.name}`));
    return !(await api.rpc("eliminar_cuenta")).error;
  }
  return false;
}

async function pruebasCuentaDesechable() {
  for (let i = 0; !(await responde()); i++) {
    if (i > 60) throw new Error("El servidor no arrancó.");
    await new Promise((r) => setTimeout(r, 500));
  }
  // 0003 aplicada: sin sesión, eliminar_cuenta existe pero no se puede ejecutar (si no existiera, PGRST202).
  const anon = await apiCon().rpc("eliminar_cuenta");
  if (anon.error?.code !== "42501") {
    ok(false, `La migración 0003 no parece aplicada (eliminar_cuenta sin sesión respondió ${anon.error?.code ?? "sin error"}); no se crea la cuenta desechable.`);
    return;
  }
  ok(true, "sin sesión no se puede llamar a eliminar_cuenta (42501)");

  const { data: alta, error: eAlta } = await apiCon().auth.signUp({
    email: desechable.correo, password: desechable.clave, options: { data: { nombres: "Prueba", apellidos: "Desechable" } },
  });
  if (eAlta || !alta.user) {
    ok(false, `No se pudo crear la cuenta desechable (${eAlta?.code ?? eAlta?.message ?? "sin usuario"})`);
    return;
  }
  desechable.id = alta.user.id;
  const D = new Tarro();
  const l = await enviar("/login", { correo: desechable.correo, clave: desechable.clave }, D);
  if (l.status !== 303) {
    ok(false, `No se pudo iniciar sesión con la cuenta desechable (${l.avisos.join(" ") || l.status})`);
    return;
  }
  marcarGastosFijos(D);
  // Candado: la contraseña y la eliminación solo se prueban con la cuenta desechable, nunca con la cuenta de prueba.
  const sesionD = leerSesion(D)?.user?.email?.toLowerCase();
  if (sesionD !== desechable.correo.toLowerCase() || sesionD === CORREO) {
    ok(false, "La sesión no es de la cuenta desechable: no se prueban la contraseña ni la eliminación.");
    return;
  }
  const token = () => leerSesion(D).access_token;
  const enMiCuenta = (boton, campos) => enviar("/ajustes/cuenta", campos, D, conBoton(boton));

  // «Miembro desde»
  const c = await pedir("/ajustes/cuenta", D);
  const desde = entidades(c.html.match(/<dt\b[^>]*>Miembro desde<\/dt>\s*<dd\b[^>]*>([^<]*)<\/dd>/)?.[1] ?? "");
  ok(c.status === 200 && desde === fechaDeHoy(), `Mi cuenta muestra «Miembro desde ${desde}» (alta de hoy en Lima)`);
  ok(fotoDelAvatar(c.html) === null && c.html.includes(">PD<"), "sin foto, Mi cuenta muestra las iniciales");
  ok(!c.html.includes("Quitar foto"), "sin foto no se ofrece «Quitar foto»");

  // Foto de perfil
  const disfrazada = await enMiCuenta("Subir foto", { foto: archivo(Buffer.from("<svg onload=alert(1)>"), "foto.jpg", "image/jpeg") });
  ok(disfrazada.avisos.includes(MC.fotoTipo), `un SVG con nombre .jpg se rechaza (${disfrazada.avisos.join(" | ")})`);
  const grande = Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(2 * 1024 * 1024 + 1 - 8)]);
  const pesada = await enMiCuenta("Subir foto", { foto: archivo(grande, "grande.png", "image/png") });
  ok(pesada.avisos.includes(MC.fotoPeso), `una foto de 2 MB + 1 byte se rechaza (${pesada.avisos.join(" | ")})`);
  const s1 = await enMiCuenta("Subir foto", { foto: archivo(PNG, "yo.png", "image/png") });
  ok(s1.avisos.includes(MC.fotoGuardada), `sube una foto PNG (${s1.avisos.join(" | ")})`);
  const src1 = fotoDelAvatar((await pedir("/ajustes/cuenta", D)).html);
  const f1 = src1 ? await pedirBytes(src1, D) : { status: 0, headers: new Headers(), cuerpo: Buffer.alloc(0) };
  ok(f1.status === 200 && f1.headers.get("content-type") === "image/png" && f1.cuerpo.equals(PNG),
    "Mi cuenta muestra la foto y la ruta privada entrega exactamente la imagen subida");
  ok(f1.headers.get("cache-control") === "private, no-cache" && f1.headers.get("x-content-type-options") === "nosniff" && !!f1.headers.get("etag"),
    "la foto se entrega sin caché compartida, con ETag y sin que el navegador adivine el tipo");
  const f304 = src1 ? await pedirBytes(src1, D, { "if-none-match": f1.headers.get("etag") }) : { status: 0 };
  ok(f304.status === 304, "si el navegador ya tiene la foto, la respuesta es 304 sin volver a enviarla");
  const sinSesion = src1 ? await pedirBytes(src1, new Tarro()) : { status: 0, location: null };
  ok(sinSesion.status === 307 && sinSesion.location?.startsWith("/login"), "sin sesión, la foto no se entrega (lleva a /login)");
  const ruta1 = decodeURIComponent(src1?.split("v=")[1] ?? "");
  ok(new RegExp(`^${desechable.id}/\\d+\\.png$`).test(ruta1), "la foto se guarda en la carpeta del usuario con un nombre que pone el servidor");

  // Reglas de la BD y de Storage, directo por la API (sin pasar por la app)
  ok(!!(await apiCon().storage.from("avatares").download(ruta1)).error, "sin sesión, la API de Storage no entrega la foto");
  const ajena = await apiCon(token()).storage.from("avatares").upload(`${OTRO_USUARIO}/1.png`, PNG, { contentType: "image/png" });
  ok(!!ajena.error, "un usuario no puede subir archivos a la carpeta de otro");
  const rutaAjena = await apiCon(token()).from("perfiles").update({ foto_ruta: `${OTRO_USUARIO}/1.png` }).eq("id", desechable.id);
  ok(rutaAjena.error?.code === "23514", `el perfil no acepta una foto de otra carpeta (${rutaAjena.error?.code ?? "aceptada"})`);

  const s2 = await enMiCuenta("Subir foto", { foto: archivo(JPEG, "otra.jpg", "image/jpeg") });
  const { data: lista2 } = await apiCon(token()).storage.from("avatares").list(desechable.id);
  ok(s2.avisos.includes(MC.fotoGuardada) && lista2?.length === 1 && lista2[0].name.endsWith(".jpg"),
    `al cambiar la foto se borra la anterior (quedan ${lista2?.length ?? "?"} archivos)`);
  const quitada = await enMiCuenta("Quitar foto", {});
  const { data: lista3 } = await apiCon(token()).storage.from("avatares").list(desechable.id);
  ok(quitada.avisos.includes(MC.fotoQuitada) && lista3?.length === 0 && fotoDelAvatar((await pedir("/ajustes/cuenta", D)).html) === null,
    "«Quitar foto» la saca del perfil y borra el archivo");
  ok((await pedirBytes("/ajustes/cuenta/foto?v=x", D)).status === 404, "sin foto, la ruta responde 404");
  await enMiCuenta("Subir foto", { foto: archivo(PNG, "yo.png", "image/png") });

  // Cambio de contraseña
  const nueva = randomBytes(18).toString("base64url");
  const cambiar = (actual, n = nueva, repetida = n) => enMiCuenta("Cambiar contraseña", { clave_actual: actual, clave_nueva: n, clave_nueva2: repetida });
  const r1 = await cambiar("no es la contraseña actual");
  const r2 = await cambiar(desechable.clave, "catorce letras");
  const r3 = await cambiar(desechable.clave, nueva, `${nueva}!`);
  const r4 = await cambiar(desechable.clave, desechable.clave);
  ok(r1.avisos.includes(MC.claveActualMal) && r2.avisos.includes(MC.claveCorta) && r3.avisos.includes(MC.claveDistinta) && r4.avisos.includes(MC.claveIgual),
    "con la contraseña actual incorrecta, la nueva corta, la repetición distinta o igual a la actual no se cambia");
  const otroEquipo = apiCon();
  const { data: otra } = await otroEquipo.auth.signInWithPassword({ email: desechable.correo, password: desechable.clave });
  const r5 = await cambiar(desechable.clave);
  ok(r5.avisos.includes(MC.claveCambiada), `con la contraseña actual correcta se cambia (${r5.avisos.join(" | ")})`);
  if (r5.avisos.includes(MC.claveCambiada)) {
    desechable.claveAnterior = desechable.clave;
    desechable.clave = nueva;
  }
  const refresco = await otroEquipo.auth.refreshSession({ refresh_token: otra?.session?.refresh_token ?? "" });
  ok(!!refresco.error, `la sesión abierta en otro dispositivo queda cerrada (${refresco.error?.code ?? "sigue activa"})`);
  ok((await pedir("/ajustes/cuenta", D)).status === 200, "la sesión del navegador que cambió la contraseña sigue abierta");
  const conVieja = await apiCon().auth.signInWithPassword({ email: desechable.correo, password: desechable.claveAnterior ?? "" });
  const nuevaApi = apiCon();
  const conNueva = await nuevaApi.auth.signInWithPassword({ email: desechable.correo, password: nueva });
  ok(conVieja.error?.code === "invalid_credentials" && !conNueva.error, "se entra con la nueva contraseña y no con la anterior");
  await nuevaApi.auth.signOut({ scope: "local" });

  // Eliminar cuenta
  const borrar = (correo, clave) => enMiCuenta("Eliminar mi cuenta", { confirmar_correo: correo, confirmar_clave: clave });
  const b1 = await borrar("otra@example.com", desechable.clave);
  const b2 = await borrar(desechable.correo, "no es la contraseña");
  ok(b1.avisos.includes(MC.correoMal) && b2.avisos.includes(MC.claveMal) && (await pedir("/ajustes/cuenta", D)).status === 200,
    "con otro correo o con la contraseña incorrecta la cuenta no se elimina");
  const b3 = await borrar(desechable.correo.toUpperCase(), desechable.clave);
  desechable.eliminada = b3.status === 303 && b3.location === "/login";
  ok(desechable.eliminada && D.sesiones().length === 0, `con el correo y la contraseña se elimina la cuenta, se cierra la sesión y lleva a /login (${b3.status} ${b3.location})`);
  const despues = await apiCon().auth.signInWithPassword({ email: desechable.correo, password: desechable.clave });
  ok(despues.error?.code === "invalid_credentials", "la cuenta eliminada ya no puede iniciar sesión");
  ok((await pedir("/ajustes/cuenta", D)).status === 307, "tras eliminarla, Mi cuenta lleva a /login");
}

/** Si la prueba no llegó a eliminar la cuenta desechable, la elimina; con DATABASE_URL comprueba que no quede nada. */
async function cerrarCuentaDesechable() {
  if (!desechable.id) return;
  if (!desechable.eliminada) ok(await eliminarDesechablePorApi().catch(() => false), "La cuenta desechable se eliminó por la API al terminar");
  if (!process.env.DATABASE_URL) {
    info("Sin DATABASE_URL: no se comprueba en la BD que no quede nada de la cuenta eliminada.");
    return;
  }
  const quedan = await bdLectura(async (q) => (await q(
    `select (select count(*) from auth.users where id = $1)::int usuario, (select count(*) from public.perfiles where id = $1)::int perfil,
            (select count(*) from public.categorias where owner_id = $1)::int categorias, (select count(*) from public.metodos_pago where owner_id = $1)::int metodos,
            (select count(*) from auth.sessions where user_id = $1)::int sesiones,
            (select count(*) from storage.objects where bucket_id = 'avatares' and name like $2)::int fotos,
            (select count(*) from auth.users where email like 'qa.qtpago+desechable-%')::int desechables`,
    [desechable.id, `${desechable.id}/%`],
  ))[0]);
  ok(Object.values(quedan).every((n) => n === 0), `en la BD no queda nada de la cuenta eliminada ni cuentas desechables ${JSON.stringify(quedan)}`);
}

try {
  await pruebas();
} catch (e) {
  ok(false, `Error inesperado: ${String(e?.message ?? e).split("\n")[0]}`);
} finally {
  try {
    await restaurar();
  } catch (e) {
    ok(false, String(e.message));
  }
}
// Foto, contraseña y eliminación: con su propia cuenta, así que corren aunque falle lo anterior.
try {
  await pruebasCuentaDesechable();
} catch (e) {
  ok(false, `Error inesperado con la cuenta desechable: ${String(e?.message ?? e).split("\n")[0]}`);
} finally {
  try {
    await cerrarCuentaDesechable();
  } catch (e) {
    ok(false, `No se pudo cerrar la cuenta desechable: ${String(e?.message ?? e).split("\n")[0]}`);
  }
  detener();
}
console.log(fallos ? `\n${fallos} prueba(s) fallaron` : "\nTodas las pruebas de caja negra de la HU02 pasaron");
process.exit(fallos ? 1 : 0);
