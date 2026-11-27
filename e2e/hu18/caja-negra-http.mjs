// Resumen mensual · pruebas de caja negra por HTTP contra el build de producción y el Supabase del .env.
// Recorre la pantalla de inicio como un navegador sin JavaScript: pasa por el mismo proxy, las mismas Server Actions y
// el mismo Supabase que en uso real. Primero compila la app (`next build`), así prueba siempre el código actual.
//
// Usa una cuenta temporal propia (qa.qtpago+resumen-<ms>@example.com, con una clave al azar que no se imprime): la crea
// al empezar y la elimina con todos sus datos al terminar, también si una prueba falla. Si una corrida anterior se
// cortó, la siguiente elimina antes la cuenta que quedó. Así no toca la cuenta de prueba que comparte el equipo.
// 1. Siembra el conjunto fijo del plan de pruebas: los gastos fijos «Alquiler» y «Netflix» (los gastos de octubre y
//    noviembre de 2026 los crea la propia generación mensual de la app) y diez movimientos de octubre a diciembre de
//    2026, con días en el borde del mes. Compara cada resumen con los totales esperados. Con el mismo conjunto revisa
//    los saldos (anterior, al cierre y actual), las vistas de año, rango de fechas y todo el historial con su tabla mes
//    a mes o año a año, las pestañas, el calendario de meses, el botón Hoy y los periodos inválidos.
// 2. Registra, edita y elimina un movimiento con los formularios de la app y revisa que el resumen y los saldos cambien.
// 3. Un gasto de setiembre con una categoría y un método de prueba que después se desactivan sigue saliendo con su
//    nombre.
// 4. Con una segunda cuenta temporal comprueba que una cuenta no ve ni suma los gastos de otra.
// 5. Rendimiento: siembra 3 000 gastos entre julio de 2024 y junio de 2025 (300 en junio de 2025 y 1 200 en marzo de
//    2025, más de las 1 000 filas que entrega una consulta de Supabase) y mide 10 cargas del mes con 300, del año 2025,
//    del rango del 01/07/2024 al 30/06/2025 y de todo el historial.
// No imprime claves, tokens ni cookies.
//
// Requisitos, en .env.local o .env: NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. DATABASE_URL es
// opcional: si está, compara los totales con la BD y cuenta las sesiones, en modo solo lectura.
// Uso: npm run test:hu18
//      npm test                              la corre después de Vitest y de la BD; sin las variables de Supabase (por
//                                            ejemplo, en una PC sin .env) la omite sin fallar (--si-hay-supabase)
//      npm run test:hu18 -- --sin-compilar   usa el build que ya existe
//      npm run test:hu18 -- --conservar      siembra el conjunto en la cuenta del .env (QTPAGO_TEST_EMAIL y
//                                            QTPAGO_TEST_PASSWORD), revisa los meses y lo deja para mirar la pantalla
//      npm run test:hu18 -- --limpiar        borra lo sembrado en esa cuenta
// Con --conservar, esa cuenta no debe tener movimientos propios entre julio de 2024 y enero de 2027 ni gastos fijos
// activos: si los tiene, la prueba se detiene sin tocar nada.
import { execSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServerClient } from "@supabase/ssr";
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
const PUERTO = Number(process.env.RESUMEN_PUERTO ?? 3018);
const BASE = `http://localhost:${PUERTO}`;
const CONSERVAR = process.argv.includes("--conservar");
const SOLO_LIMPIAR = process.argv.includes("--limpiar");
const SI_HAY_SUPABASE = process.argv.includes("--si-hay-supabase");
const HAY_BUILD = existsSync(path.join(raiz, ".next", "BUILD_ID"));
// --limpiar no necesita compilar si ya hay un build.
const COMPILAR = !(HAY_BUILD && (SOLO_LIMPIAR || process.argv.includes("--sin-compilar")));
// Cuentas temporales que aún no se eliminaron (fuera del repo): si la corrida se corta, la siguiente las elimina.
const REGISTRO_TEMPORALES = path.join(os.tmpdir(), "qtpago-resumen-cuentas-temporales.json");

if (!URL_SB || !CLAVE_PUB) {
  if (SI_HAY_SUPABASE) {
    console.log("OMITIDA  prueba de sistema del resumen mensual: faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (.env).");
    process.exit(0);
  }
  console.error("Faltan variables: NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  process.exit(1);
}
if ((CONSERVAR || SOLO_LIMPIAR) && (!CORREO || !CLAVE)) {
  console.error("--conservar y --limpiar usan la cuenta del .env: faltan QTPAGO_TEST_EMAIL y QTPAGO_TEST_PASSWORD.");
  process.exit(1);
}

const COOKIE_SB = `sb-${new URL(URL_SB).hostname.split(".")[0]}-auth-token`;
// Marcas de lo sembrado: se borra solo lo de la prueba, también si una corrida anterior quedó a medias.
const MARCA = "QA resumen";
const MARCA_CARGA = "QA carga";
// La prueba usa estos meses: la cuenta no debe tener movimientos propios en ellos.
const DESDE_PRUEBA = "2024-07-01";
const HASTA_PRUEBA = "2027-01-31";

let pasan = 0;
let fallan = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (cond) pasan++;
  else fallan++;
  return cond;
};
const info = (msg) => console.log(`INFO  ${msg}`);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- Fechas (calendario de Lima, como la app) ----------
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const nombreMes = (periodo) => {
  const [y, m] = periodo.split("-").map(Number);
  return `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} ${y}`;
};
const diasDelMes = (periodo) => {
  const [y, m] = periodo.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

// ---------- Datos de la prueba (los mismos del plan de pruebas) ----------
// Gastos fijos: sus gastos de octubre y noviembre los crea la generación mensual de la app.
const FIJOS = [
  { nombre: "Alquiler", monto: 900, categoria: "Vivienda", metodo: "Tarjeta de débito", dia: 1, automatico: false },
  { nombre: "Netflix", monto: 44.9, categoria: "Entretenimiento", metodo: null, dia: 15, automatico: true },
];
// Movimientos: clave, fecha, tipo, categoría, método, estado y monto.
const MOVIMIENTOS = [
  ["M03", "2026-10-05", "gasto", "Alimentación", "Efectivo", "pagado", 120.5],
  ["M04", "2026-10-20", "gasto", "Transporte", "Yape / Plin", "pagado", 35],
  ["M05", "2026-10-31", "gasto", "Salud", "Tarjeta de débito", "pagado", 80],
  ["M06", "2026-10-30", "ingreso", "Sueldo", null, "pagado", 3500],
  ["M07", "2026-11-10", "ingreso", "Otros ingresos", "Efectivo", "pagado", 250],
  ["M10", "2026-11-01", "gasto", "Alimentación", "Efectivo", "pagado", 45.1],
  ["M11", "2026-11-12", "gasto", "Alimentación", "Tarjeta de débito", "pagado", 210.2],
  ["M12", "2026-11-18", "gasto", "Transporte", "Yape / Plin", "pagado", 60],
  ["M13", "2026-11-30", "gasto", "Educación", "Yape / Plin", "pendiente", 140],
  ["M14", "2026-12-01", "gasto", "Alimentación", "Efectivo", "pagado", 99.99],
];
// Esperados, calculados aparte en céntimos: [nombre, monto, porcentaje] en el orden de la pantalla.
const ESPERADO = {
  "2026-10": {
    totales: { gastos: 1180.4, ingresos: 3500, balance: 2319.6 },
    categoria: [["Vivienda", 900, 76], ["Alimentación", 120.5, 10], ["Salud", 80, 7], ["Entretenimiento", 44.9, 4], ["Transporte", 35, 3]],
    metodo: [["Tarjeta de débito", 980, 83], ["Efectivo", 120.5, 10], ["Sin método de pago", 44.9, 4], ["Yape / Plin", 35, 3]],
    tipo: [["Gastos fijos", 944.9, 80], ["Gastos variables", 235.5, 20]],
  },
  "2026-11": {
    totales: { gastos: 1400.2, ingresos: 250, balance: -1150.2 },
    categoria: [["Vivienda", 900, 64], ["Alimentación", 255.3, 18], ["Educación", 140, 10], ["Transporte", 60, 5], ["Entretenimiento", 44.9, 3]],
    metodo: [["Tarjeta de débito", 1110.2, 80], ["Yape / Plin", 200, 14], ["Efectivo", 45.1, 3], ["Sin método de pago", 44.9, 3]],
    tipo: [["Gastos fijos", 944.9, 67], ["Gastos variables", 455.3, 33]],
  },
  "2026-12": {
    totales: { gastos: 99.99, ingresos: 0, balance: -99.99 },
    categoria: [["Alimentación", 99.99, 100]],
    metodo: [["Efectivo", 99.99, 100]],
    tipo: [["Gastos fijos", 0, 0], ["Gastos variables", 99.99, 100]],
  },
  "2026-09": { totales: { gastos: 0, ingresos: 0, balance: 0 }, categoria: [], metodo: [], tipo: [] },
  "2027-01": { totales: { gastos: 0, ingresos: 0, balance: 0 }, categoria: [], metodo: [], tipo: [] },
};
// Después de registrar Salud 19.80 en efectivo el 20/11, pasar M11 al 31/10 y eliminar M13.
const ESPERADO_TRAS_CAMBIOS = {
  "2026-10": {
    totales: { gastos: 1390.6, ingresos: 3500, balance: 2109.4 },
    categoria: [["Vivienda", 900, 65], ["Alimentación", 330.7, 24], ["Salud", 80, 6], ["Entretenimiento", 44.9, 3], ["Transporte", 35, 2]],
    metodo: [["Tarjeta de débito", 1190.2, 86], ["Efectivo", 120.5, 9], ["Sin método de pago", 44.9, 3], ["Yape / Plin", 35, 2]],
    tipo: [["Gastos fijos", 944.9, 68], ["Gastos variables", 445.7, 32]],
  },
  "2026-11": {
    totales: { gastos: 1069.8, ingresos: 250, balance: -819.8 },
    categoria: [["Vivienda", 900, 84], ["Transporte", 60, 6], ["Alimentación", 45.1, 4], ["Entretenimiento", 44.9, 4], ["Salud", 19.8, 2]],
    metodo: [["Tarjeta de débito", 900, 84], ["Efectivo", 64.9, 6], ["Yape / Plin", 60, 6], ["Sin método de pago", 44.9, 4]],
    tipo: [["Gastos fijos", 944.9, 88], ["Gastos variables", 124.9, 12]],
  },
};
// Saldo anterior y saldo al cierre de cada mes (anterior + ingresos − gastos), calculados aparte en céntimos. Se les
// suma lo que la cuenta ya tenía antes de los meses de la prueba, que en una cuenta temporal es 0.
const SALDOS = {
  "2026-09": [0, 0],
  "2026-10": [0, 2319.6],
  "2026-11": [2319.6, 1169.4],
  "2026-12": [1169.4, 1069.41],
  "2027-01": [1069.41, 1069.41],
};
const SALDOS_TRAS_CAMBIOS = { "2026-10": [0, 2109.4], "2026-11": [2109.4, 1289.6], "2026-12": [1289.6, 1189.61] };
// Año, rangos de fechas y todo el historial con el conjunto de prueba, calculados aparte en céntimos. Filas de la tabla:
// [enlace, nombre, ingresos, gastos, saldo al cierre]; un monto en 0 se muestra como «—». Las vistas que suman todo lo
// de la cuenta (soloSinPrevios) se revisan solo si la cuenta no tenía movimientos propios.
const MOV_2026 = { "2026-10": [3500, 1180.4, 2319.6], "2026-11": [250, 1400.2, 1169.4], "2026-12": [0, 99.99, 1069.41] };
const VISTAS = [
  {
    nombre: "el año 2026",
    ruta: "/?p=2026",
    balance: "Balance del año",
    totales: { gastos: 2680.59, ingresos: 3750, balance: 1069.41 },
    saldos: [0, 1069.41],
    categoria: [["Vivienda", 1800, 67], ["Alimentación", 475.79, 18], ["Educación", 140, 5], ["Transporte", 95, 4], ["Entretenimiento", 89.8, 3], ["Salud", 80, 3]],
    metodo: [["Tarjeta de débito", 2090.2, 78], ["Efectivo", 265.59, 10], ["Yape / Plin", 235, 9], ["Sin método de pago", 89.8, 3]],
    tipo: [["Gastos fijos", 1889.8, 70], ["Gastos variables", 790.79, 30]],
    tabla: "Mes a mes",
    filas: MESES.map((m, i) => {
      const p = `2026-${String(i + 1).padStart(2, "0")}`;
      return [`/?p=${p}`, `${m[0].toUpperCase()}${m.slice(1)}`, ...(MOV_2026[p] ?? [0, 0, 0])];
    }),
  },
  {
    nombre: "el rango del 15/10/2026 al 18/11/2026",
    ruta: "/?desde=2026-10-15&hasta=2026-11-18",
    balance: "Balance del periodo",
    totales: { gastos: 1420.1, ingresos: 3750, balance: 2329.9 },
    saldos: [-1020.5, 1309.4],
    categoria: [["Vivienda", 900, 63], ["Alimentación", 255.3, 18], ["Transporte", 95, 7], ["Entretenimiento", 89.8, 6], ["Salud", 80, 6]],
    metodo: [["Tarjeta de débito", 1190.2, 84], ["Yape / Plin", 95, 7], ["Sin método de pago", 89.8, 6], ["Efectivo", 45.1, 3]],
    tipo: [["Gastos fijos", 989.8, 70], ["Gastos variables", 430.3, 30]],
    tabla: "Mes a mes",
    filas: [["/?p=2026-10", "Octubre 2026 del 15 al 31", 3500, 159.9, 2319.6], ["/?p=2026-11", "Noviembre 2026 del 1 al 18", 250, 1260.2, 1309.4]],
  },
  {
    nombre: "el rango del 16/10/2026 al 17/11/2026, un día menos por cada lado",
    ruta: "/?desde=2026-10-16&hasta=2026-11-17",
    balance: "Balance del periodo",
    totales: { gastos: 1315.2, ingresos: 3750, balance: 2434.8 },
    saldos: [-1065.4, 1369.4],
    tabla: "Mes a mes",
    filas: [["/?p=2026-10", "Octubre 2026 del 16 al 31", 3500, 115, 2319.6], ["/?p=2026-11", "Noviembre 2026 del 1 al 17", 250, 1200.2, 1369.4]],
  },
  {
    nombre: "el rango de un solo día, el 31/10/2026",
    ruta: "/?desde=2026-10-31&hasta=2026-10-31",
    balance: "Balance del periodo",
    totales: { gastos: 80, ingresos: 0, balance: -80 },
    saldos: [2399.6, 2319.6],
    categoria: [["Salud", 80, 100]],
    tabla: null,
  },
  {
    nombre: "todo el historial",
    ruta: "/?p=todo",
    balance: "Balance del periodo",
    totales: { gastos: 2680.59, ingresos: 3750, balance: 1069.41 },
    saldos: [0, 1069.41],
    tabla: "Año a año",
    filas: [["/?p=2026", "2026", 3750, 2680.59, 1069.41]],
    texto: "Del 01/10/2026 al 01/12/2026",
    soloSinPrevios: true,
  },
  {
    nombre: "el rango del 01/01/1000 al 31/12/9999",
    ruta: "/?desde=1000-01-01&hasta=9999-12-31",
    balance: "Balance del periodo",
    totales: { gastos: 2680.59, ingresos: 3750, balance: 1069.41 },
    saldos: [0, 1069.41],
    tabla: "Año a año",
    filas: [["/?p=2026", "2026", 3750, 2680.59, 1069.41]],
    soloSinPrevios: true,
  },
];
// Carga para el rendimiento: mes y cantidad de gastos (3 000 en total).
const CARGA = [
  ["2024-07", 150], ["2024-08", 150], ["2024-09", 150], ["2024-10", 150], ["2024-11", 150], ["2024-12", 150],
  ["2025-01", 150], ["2025-02", 150], ["2025-03", 1200], ["2025-04", 150], ["2025-05", 150], ["2025-06", 300],
];
const RESUMENES = [
  ["categoria", "Gastos por categoría"],
  ["metodo", "Gastos por método de pago"],
  ["tipo", "Gastos fijos y variables"],
];

// ---------- Cookies, sesión y HTTP ----------
class Tarro {
  constructor() {
    this.m = new Map();
  }
  cabecera() {
    return [...this.m].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  absorber(res) {
    for (const sc of res.headers.getSetCookie()) {
      const [par, ...attrs] = sc.split(";").map((s) => s.trim());
      const i = par.indexOf("=");
      const nombre = par.slice(0, i);
      const valor = par.slice(i + 1);
      if (valor === "" || attrs.some((a) => /^max-age=0$/i.test(a))) this.m.delete(nombre);
      else this.m.set(nombre, valor);
    }
  }
}
/** Cliente de Supabase que guarda la sesión en el tarro, en las mismas cookies que lee la app. */
const clienteCon = (tarro) =>
  createServerClient(URL_SB, CLAVE_PUB, {
    cookies: {
      getAll: () => [...tarro.m].filter(([n]) => n.startsWith(COOKIE_SB)).map(([name, value]) => ({ name, value })),
      setAll: (lista) => lista.forEach(({ name, value }) => (value ? tarro.m.set(name, value) : tarro.m.delete(name))),
    },
  });
// La generación diaria de gastos fijos que dispara el proxy (otra historia) queda marcada como hecha: así no escribe.
const marcarGastosFijos = (sesion) => sesion.tarro.m.set("qtp_gf", encodeURIComponent(`${sesion.id}:${hoyLima()}`));
async function iniciarSesion(correo, clave) {
  const tarro = new Tarro();
  const api = clienteCon(tarro);
  const { data, error } = await api.auth.signInWithPassword({ email: correo, password: clave });
  if (error) throw new Error(`No se pudo iniciar sesión con ${correo} (${error.code ?? error.message}). ¿Existe la cuenta?`);
  const sesion = { tarro, api, id: data.user.id };
  marcarGastosFijos(sesion);
  return sesion;
}

// ---------- Cuentas temporales ----------
const leerRegistro = () => {
  try {
    return JSON.parse(readFileSync(REGISTRO_TEMPORALES, "utf8"));
  } catch {
    return [];
  }
};
const guardarRegistro = (lista) => (lista.length ? writeFileSync(REGISTRO_TEMPORALES, JSON.stringify(lista)) : rmSync(REGISTRO_TEMPORALES, { force: true }));
const quitarDelRegistro = (correo) => guardarRegistro(leerRegistro().filter((c) => c.correo !== correo));
/** Crea una cuenta temporal y cierra la sesión que abre el registro. Se anota antes de crearla, por si la corrida se corta. */
async function crearCuentaTemporal(tema) {
  const cuenta = { correo: `qa.qtpago+${tema}-${Date.now()}@example.com`, clave: randomBytes(18).toString("base64url") };
  guardarRegistro([...leerRegistro(), cuenta]);
  const api = clienteCon(new Tarro());
  const { data, error } = await api.auth.signUp({ email: cuenta.correo, password: cuenta.clave, options: { data: { nombres: "Prueba", apellidos: "Resumen" } } });
  if (error || !data.session) {
    quitarDelRegistro(cuenta.correo);
    throw new Error(`No se pudo crear la cuenta temporal (${error?.code ?? "sin sesión"})`);
  }
  await api.auth.signOut({ scope: "local" });
  return { ...cuenta, id: data.user.id };
}
/** Elimina una cuenta temporal con todos sus datos. Eliminar la cuenta pide haber escrito la contraseña hace poco. */
async function eliminarCuentaTemporal({ correo, clave }) {
  const api = clienteCon(new Tarro());
  const { error: e1 } = await api.auth.signInWithPassword({ email: correo, password: clave });
  // Si ya no existe, no queda nada que eliminar.
  if (e1?.code === "invalid_credentials") {
    quitarDelRegistro(correo);
    return { bien: true, codigo: "ya no existía" };
  }
  const { error: e2 } = e1 ? { error: e1 } : await api.rpc("eliminar_cuenta");
  if (!e1 && !e2) quitarDelRegistro(correo);
  return { bien: !e1 && !e2, codigo: e1?.code ?? e2?.code ?? "sin error" };
}
const cuentaEnBd = async (id) =>
  (await bdLectura((q) => q("select (select count(*) from auth.users where id = $1)::int usuarios, (select count(*) from movimientos where owner_id = $1)::int movimientos", [id])))[0];

const limpio = (html) => html.replace(/<!-- -->/g, "").replace(/&nbsp;|\u00a0/g, " ");
const entidades = (s) => (s ?? "").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
async function pedir(ruta, tarro, init = {}) {
  const headers = { ...(init.headers ?? {}) };
  if (tarro?.m.size) headers.cookie = tarro.cabecera();
  const res = await fetch(BASE + ruta, { redirect: "manual", ...init, headers });
  tarro?.absorber(res);
  const html = await res.text();
  return { status: res.status, location: res.headers.get("location"), html: res.status === 200 ? limpio(html) : "" };
}
function formularios(html) {
  return [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map((m) => ({
    ocultos: [...m[1].matchAll(/<input\b[^>]*>/g)]
      .map((x) => x[0])
      .filter((t) => /type="hidden"/.test(t))
      .map((t) => ({ nombre: entidades(t.match(/name="([^"]*)"/)?.[1]), valor: entidades(t.match(/value="([^"]*)"/)?.[1] ?? "") })),
    texto: m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  }));
}
/** GET de la página, copia los campos ocultos de la Server Action del formulario elegido y lo envía con los campos dados. */
async function enviar(ruta, campos, tarro, elegir) {
  const pagina = await pedir(ruta, tarro);
  const f = pagina.status === 200 ? formularios(pagina.html).find(elegir) : null;
  if (!f) return { status: 0, location: null };
  const fd = new FormData();
  for (const o of f.ocultos) fd.append(o.nombre, o.valor);
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return pedir(ruta, tarro, { method: "POST", body: fd, headers: { origin: BASE } });
}
// El formulario del movimiento usa useActionState; el de eliminar es de un Server Component.
const formMovimiento = (f) => f.ocultos.some((o) => o.nombre.startsWith("$ACTION_KEY") || o.nombre.startsWith("$ACTION_REF"));
const formEliminar = (f) => f.texto.includes("Eliminar") && f.ocultos.some((o) => o.nombre.startsWith("$ACTION_ID_"));

// ---------- Lectura de la pantalla ----------
let formato = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", minimumFractionDigits: 2 });
const dinero = (n) => formato.format(n).replace(/\u00a0/g, " ");
const centimos = (texto) => Math.round(Number(texto.replace(/[^\d.-]/g, "")) * 100);
/** La tarjeta (section) cuyo título es `titulo`. */
function tarjeta(html, titulo) {
  const i = html.indexOf(`>${titulo}</h2>`);
  return i < 0 ? "" : html.slice(html.lastIndexOf("<section", i), html.indexOf("</section>", i));
}
/** Renglones de un resumen como [nombre, monto, porcentaje]. */
const grupos = (html, titulo) =>
  [...tarjeta(html, titulo).matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((li) => [...li[1].matchAll(/<span\b[^>]*>([^<]+)<\/span>/g)].map((m) => entidades(m[1]).trim()));
const valor = (html, etiqueta) => entidades(html.match(new RegExp(`>${etiqueta}</p><p\\b[^>]*>([^<]*)</p>`))?.[1] ?? "").trim() || null;
const mesMostrado = (html) => entidades(html.match(/aria-label="Mes anterior"[^>]*>[\s\S]*?<\/a>\s*<span\b[^>]*>([^<]+)<\/span>/)?.[1] ?? "") || null;
const flecha = (html, etiqueta) => entidades(html.match(new RegExp(`<a\\b[^>]*aria-label="${etiqueta}"[^>]*>`))?.[0].match(/href="([^"]*)"/)?.[1] ?? "") || null;
const visible = (html) => html.replace(/<script\b[\s\S]*?<\/script>/g, "");
/** El título del periodo, debajo del balance: «Noviembre 2026», «Año 2026», «15/10/2026 – 18/11/2026»… */
const tituloPeriodo = (html) => entidades(html.match(/>Balance del (?:mes|año|periodo)<\/p><p\b[^>]*>[^<]*<\/p><p\b[^>]*>([^<]*)<\/p>/)?.[1] ?? "").trim() || null;
/** Filas de la tabla mes a mes o año a año: [enlace, nombre y detalle, ingresos, gastos, saldo al cierre]. */
const filasTabla = (html, titulo) =>
  [...tarjeta(html, titulo).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .slice(1)
    .map((tr) => [
      entidades(tr[1].match(/href="([^"]*)"/)?.[1] ?? ""),
      ...[...tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => entidades(c[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())),
    ]);
/** Una fila esperada como se ve en pantalla; `base` es lo que la cuenta tenía antes de la prueba. */
const filaEsperada = ([enlace, nombre, ingresos, gastos, cierre], base) => [enlace, nombre, ingresos ? dinero(ingresos) : "—", gastos ? dinero(gastos) : "—", dinero(cierre + base)];
/** Enlace del botón Hoy, o null si la pantalla no lo muestra. */
const enlaceHoy = (html) => {
  const a = visible(html).match(/<a\b[^>]*>Hoy<\/a>/)?.[0];
  return a ? entidades(a.match(/href="([^"]*)"/)?.[1] ?? "") : null;
};
/** Pestañas del periodo como [nombre, enlace, si es la elegida]. */
const pestanas = (html) =>
  [...(visible(html).match(/<nav\b[^>]*aria-label="Periodo del resumen"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "").matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((m) => [
    m[2],
    entidades(m[1].match(/href="([^"]*)"/)?.[1] ?? ""),
    /aria-current="page"/.test(m[1]),
  ]);
/** Un campo del formulario del rango: su tipo y su valor (cada atributo por separado: React no fija su orden). */
const campoFecha = (html, nombre) => {
  const t = html.match(new RegExp(`<input\\b[^>]*name="${nombre}"[^>]*>`))?.[0];
  return t ? { tipo: t.match(/type="([^"]*)"/)?.[1] ?? null, valor: t.match(/value="([^"]*)"/)?.[1] ?? null } : null;
};
/** Descripciones de los últimos movimientos, en el orden de la pantalla, y el enlace «Ver todos». */
const ultimos = (html) =>
  [...tarjeta(html, "Últimos movimientos").matchAll(/<a\b[^>]*href="\/movimientos\/[0-9a-f-]{36}"[^>]*>([\s\S]*?)<\/a>/g)].map((a) =>
    entidades(a[1].match(/<p\b[^>]*>([^<]*)<\/p>/)?.[1] ?? "").trim(),
  );
const verTodos = (html) => entidades(tarjeta(html, "Últimos movimientos").match(/<a\b[^>]*href="([^"]*)"[^>]*>Ver todos<\/a>/)?.[1] ?? "") || null;
const claveDe = (descripcion) => descripcion.replace(`${MARCA} · `, "");

/** Abre el resumen de un mes y lo compara con lo esperado: totales, los tres resúmenes, sumas y porcentajes. */
async function revisarMes(sesion, periodo, esperado, contexto) {
  const mes = nombreMes(periodo).toLowerCase();
  const r = await pedir(`/?p=${periodo}`, sesion.tarro);
  if (!ok(r.status === 200, `${contexto}: el resumen de ${mes} responde 200 (${r.status})`)) return "";
  const html = r.html;
  const totales = { gastos: valor(html, "Gastos"), ingresos: valor(html, "Ingresos"), balance: valor(html, "Balance del mes") };
  const esperados = Object.fromEntries(Object.entries(esperado.totales).map(([k, v]) => [k, dinero(v)]));
  ok(igual(totales, esperados), `${contexto}: en ${mes}, gastos ${totales.gastos}, ingresos ${totales.ingresos} y balance ${totales.balance}`);
  for (const [clave, titulo] of RESUMENES) {
    const vistos = grupos(html, titulo);
    const texto = vistos.map((g) => g.join(" ")).join(" · ") || "sin gastos";
    ok(igual(vistos, esperado[clave].map(([n, m, p]) => [n, dinero(m), `${p}%`])), `${contexto}: ${titulo.toLowerCase()} de ${mes}: ${texto}`);
    if (!vistos.length) continue;
    const suma = vistos.reduce((s, g) => s + centimos(g[1]), 0);
    const porcentajes = vistos.reduce((s, g) => s + Number(g[2].replace("%", "")), 0);
    ok(suma === centimos(totales.gastos ?? "") && porcentajes === 100, `${contexto}: ${titulo.toLowerCase()} de ${mes} suma ${dinero(suma / 100)} (el gasto del mes) y ${porcentajes} %`);
  }
  if (!esperado.categoria.length) {
    ok((visible(html).match(/Sin gastos registrados este mes\./g) ?? []).length === 3, `${contexto}: ${mes} sin movimientos muestra el aviso de vacío en los tres resúmenes`);
    ok(!/NaN|Infinity|undefined/.test(visible(html)), `${contexto}: ${mes} no muestra valores inválidos`);
  }
  return html;
}

// ---------- API de datos y BD ----------
async function catalogo(api, tabla) {
  const { data, error } = await api.from(tabla).select("id, nombre");
  if (error) throw new Error(`No se pudo leer ${tabla} (${error.code ?? error.message})`);
  return Object.fromEntries(data.map((f) => [f.nombre, f.id]));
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
/** Sesiones vivas de una cuenta, por su correo: se cuentan antes de iniciar la sesión propia y después de cerrarla. */
const sesionesEnBd = async (correo) =>
  process.env.DATABASE_URL
    ? (await bdLectura((q) => q("select count(*)::int n from auth.sessions s join auth.users u on u.id = s.user_id where u.email = $1", [correo])))[0].n
    : null;
const contar = async (api, tabla, marca) => (await api.from(tabla).select("id", { count: "exact", head: true }).like("descripcion", `${marca}%`)).count ?? -1;
const contarCatalogo = async (api, tabla) => (await api.from(tabla).select("id", { count: "exact", head: true }).like("nombre", `${MARCA}%`)).count ?? -1;
async function sembrado(api) {
  return (
    (await contar(api, "movimientos", MARCA)) +
    (await contar(api, "movimientos", MARCA_CARGA)) +
    (await contar(api, "gastos_fijos", MARCA)) +
    (await contarCatalogo(api, "categorias")) +
    (await contarCatalogo(api, "metodos_pago"))
  );
}
/** Borra lo sembrado por esta prueba (por su marca): primero los movimientos, que usan lo demás. */
async function limpiar(api) {
  for (const marca of [MARCA, MARCA_CARGA]) {
    const { error } = await api.from("movimientos").delete().like("descripcion", `${marca}%`);
    if (error) throw new Error(`No se pudieron borrar los movimientos de prueba (${error.code ?? error.message})`);
  }
  const { error } = await api.from("gastos_fijos").delete().like("descripcion", `${MARCA}%`);
  if (error) throw new Error(`No se pudieron borrar los gastos fijos de prueba (${error.code ?? error.message})`);
  for (const tabla of ["categorias", "metodos_pago"]) {
    const { error: e } = await api.from(tabla).delete().like("nombre", `${MARCA}%`);
    if (e) throw new Error(`No se pudo borrar lo sembrado en ${tabla} (${e.code ?? e.message})`);
  }
  return sembrado(api);
}

/** Siembra el conjunto de la prueba y devuelve el id de cada movimiento por su clave. */
async function sembrar(s, cat, met) {
  const { error: e1 } = await s.api.from("gastos_fijos").insert(
    FIJOS.map((g) => ({
      descripcion: `${MARCA} · ${g.nombre}`,
      monto: g.monto,
      categoria_id: cat[g.categoria],
      metodo_pago_id: g.metodo ? met[g.metodo] : null,
      dia_vencimiento: g.dia,
      cobro_automatico: g.automatico,
      fecha_inicio: "2026-10-01",
    })),
  );
  if (e1) throw new Error(`No se pudieron crear los gastos fijos (${e1.code ?? e1.message})`);
  for (const periodo of ["2026-10", "2026-11"]) {
    const { data, error } = await s.api.rpc("generar_gastos_fijos", { p_periodo: periodo });
    ok(!error && data === 2, `la generación mensual de la app crea los 2 gastos fijos de ${nombreMes(periodo).toLowerCase()} (${error?.code ?? data})`);
  }
  // Desactivados, ni el proxy ni la tarea diaria crean más gastos con ellos.
  const { error: e2 } = await s.api.from("gastos_fijos").update({ activo: false }).like("descripcion", `${MARCA}%`);
  if (e2) throw new Error(`No se pudieron desactivar los gastos fijos (${e2.code ?? e2.message})`);
  // El alquiler de octubre ya se pagó; el de noviembre sigue pendiente (vencido). Netflix se cobró solo.
  await s.api.from("movimientos").update({ estado: "pagado", fecha_pago: "2026-10-01" }).eq("descripcion", `${MARCA} · Alquiler`).eq("periodo", "2026-10");
  const filas = MOVIMIENTOS.map(([clave, fecha, tipo, c, m, estado, monto]) => ({
    tipo,
    descripcion: `${MARCA} · ${clave}`,
    monto,
    fecha,
    categoria_id: cat[c],
    metodo_pago_id: m ? met[m] : null,
    moneda_codigo: s.moneda,
    estado,
    fecha_vencimiento: estado === "pendiente" ? fecha : null,
    fecha_pago: estado === "pendiente" ? null : fecha,
  }));
  const { data, error } = await s.api.from("movimientos").insert(filas).select("id, descripcion");
  if (error) throw new Error(`No se pudieron crear los movimientos (${error.code ?? error.message})`);
  return Object.fromEntries(data.map((f) => [f.descripcion.split(" · ")[1], f.id]));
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
  console.error(`El puerto ${PUERTO} ya está ocupado; libéralo o usa RESUMEN_PUERTO.`);
  process.exit(1);
}
if (COMPILAR) {
  info("compilando la app (next build)…");
  const t0 = performance.now();
  const r = spawnSync(process.execPath, [path.join(raiz, "node_modules", "next", "dist", "bin", "next"), "build"], { cwd: raiz, encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) {
    console.error(`${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-30).join("\n"));
    console.error("No se pudo compilar la app.");
    process.exit(1);
  }
  info(`app compilada en ${Math.round((performance.now() - t0) / 1000)} s`);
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

// ---------- Pruebas ----------
async function pruebasSinSesion() {
  for (const ruta of ["/", "/?p=2026-10"]) {
    const r = await pedir(ruta, null);
    ok(r.status === 307 && new URL(r.location ?? "", BASE).pathname === "/login", `sin sesión, ${ruta} lleva al inicio de sesión (${r.status} → ${r.location})`);
  }
}

async function pruebasDelPeriodo(s) {
  const actual = hoyLima().slice(0, 7);
  const inicio = await pedir("/", s.tarro);
  const delActual = await pedir(`/?p=${actual}`, s.tarro);
  ok(
    mesMostrado(inicio.html) === nombreMes(actual) && valor(inicio.html, "Gastos") === valor(delActual.html, "Gastos"),
    `sin mes en la dirección abre el mes en curso en Lima: ${mesMostrado(inicio.html)}`,
  );
  const noviembre = await pedir("/?p=2026-11", s.tarro);
  const diciembre = await pedir("/?p=2026-12", s.tarro);
  const enero = await pedir("/?p=2027-01", s.tarro);
  const vistos = [flecha(noviembre.html, "Mes anterior"), flecha(noviembre.html, "Mes siguiente"), flecha(diciembre.html, "Mes siguiente"), flecha(enero.html, "Mes anterior")];
  ok(igual(vistos, ["/?p=2026-10", "/?p=2026-12", "/?p=2027-01", "/?p=2026-12"]), `las flechas van al mes vecino, también entre diciembre y enero: ${vistos.join(", ")}`);
  for (const p of ["2026-13", "abc", "2026-1", "0000-01", "0001-01", "0999-12"]) {
    const r = await pedir(`/?p=${p}`, s.tarro);
    ok(r.status === 200 && mesMostrado(r.html) === nombreMes(actual), `el mes inválido ${p} abre el mes en curso sin error (${r.status}, ${mesMostrado(r.html)})`);
  }
  for (const [p, nombre] of [["1000-01", "Enero 1000"], ["9999-12", "Diciembre 9999"]]) {
    const r = await pedir(`/?p=${p}`, s.tarro);
    ok(r.status === 200 && mesMostrado(r.html) === nombre, `el mes ${p}, en el borde del rango válido, se muestra (${r.status}, ${mesMostrado(r.html)})`);
  }
}

async function pruebasDeLimites(s) {
  const nombresEn = async (p) => grupos((await pedir(`/?p=${p}`, s.tarro)).html, "Gastos por categoría").map((g) => g[0]);
  const [octubre, noviembre, diciembre] = [await nombresEn("2026-10"), await nombresEn("2026-11"), await nombresEn("2026-12")];
  ok(octubre.includes("Salud") && !noviembre.includes("Salud"), "el gasto del 31 de octubre cuenta en octubre y no en noviembre");
  ok(noviembre.includes("Educación") && !diciembre.includes("Educación"), "el gasto del 30 de noviembre cuenta en noviembre y no en diciembre");
  ok(igual(diciembre, ["Alimentación"]), "el gasto del 1 de diciembre es lo único de diciembre");
}

async function compararConBd(s) {
  if (!process.env.DATABASE_URL) return info("Sin DATABASE_URL: no se compara con la BD.");
  const filas = await bdLectura((q) =>
    q(
      `select to_char(fecha, 'YYYY-MM') mes, sum(monto)::text gastos, coalesce(sum(monto) filter (where periodo is not null), 0)::text fijos
         from movimientos where owner_id = $1 and tipo = 'gasto' and fecha between '2026-09-01' and '2027-01-31' group by 1 order by 1`,
      [s.id],
    ),
  );
  const vistos = filas.map((f) => `${f.mes} ${f.gastos} ${f.fijos}`);
  ok(igual(vistos, ["2026-10 1180.40 944.90", "2026-11 1400.20 944.90", "2026-12 99.99 0"]), `la BD suma lo mismo que el resumen: ${vistos.join(" · ")}`);
}

/** Todos los movimientos de la cuenta que pide la consulta, de 1 000 en 1 000 (lo más que entrega una lectura). */
async function leerTodos(consulta) {
  const filas = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await consulta().order("id").range(i, i + 999);
    if (error) throw new Error(`No se pudieron leer los movimientos (${error.code ?? error.message})`);
    filas.push(...data);
    if (data.length < 1000) return filas;
  }
}
const saldoDe = (filas, moneda) =>
  filas.filter((m) => m.moneda_codigo === moneda).reduce((t, m) => t + (m.tipo === "ingreso" ? 1 : -1) * Math.round(Number(m.monto) * 100), 0) / 100;
/** Saldo de todo lo registrado hasta hoy en la moneda de la cuenta, sumado aparte con la API de datos. */
const saldoActualEsperado = async (s) => saldoDe(await leerTodos(() => s.api.from("movimientos").select("tipo, monto, moneda_codigo").lte("fecha", hoyLima())), s.moneda);
/** Lo que la cuenta ya tenía antes de la prueba (nada, en una cuenta temporal): cuántos movimientos y su saldo. */
async function movimientosPrevios(s) {
  const filas = await leerTodos(() => s.api.from("movimientos").select("tipo, monto, moneda_codigo, fecha"));
  return { movimientosPrevios: filas.length, saldoPrevio: saldoDe(filas.filter((m) => m.fecha < DESDE_PRUEBA), s.moneda) };
}

/** Saldo anterior y saldo al cierre de cada mes, y el saldo actual, que no depende del mes. */
async function pruebasDeSaldos(s) {
  const actual = await saldoActualEsperado(s);
  const vistos = [];
  for (const [periodo, [anterior, cierre]] of Object.entries(SALDOS)) {
    const html = (await pedir(`/?p=${periodo}`, s.tarro)).html;
    const v = { anterior: valor(html, "Saldo anterior"), cierre: valor(html, "Saldo al cierre"), actual: valor(html, "Saldo actual") };
    vistos.push(v);
    ok(
      v.anterior === dinero(anterior + s.saldoPrevio) && v.cierre === dinero(cierre + s.saldoPrevio),
      `en ${nombreMes(periodo).toLowerCase()}, saldo anterior ${v.anterior} y saldo al cierre ${v.cierre} (anterior + ingresos − gastos)`,
    );
  }
  ok(vistos.slice(1).every((v, i) => v.anterior === vistos[i].cierre), `el saldo al cierre de cada mes es el saldo anterior del siguiente: ${vistos.map((v) => v.cierre).join(" → ")}`);
  const actuales = [...new Set(vistos.map((v) => v.actual))];
  ok(
    actuales.length === 1 && actuales[0] === dinero(actual),
    `el saldo actual es el mismo en los cinco meses y suma lo registrado hasta hoy (${hoyLima()}): ${actuales.join(", ")}; sumado aparte, ${dinero(actual)}`,
  );
  const noviembre = visible((await pedir("/?p=2026-11", s.tarro)).html);
  ok(noviembre.includes("al 31/10/2026") && noviembre.includes("al 30/11/2026"), "noviembre dice a qué día corresponde cada saldo: el anterior, al 31/10/2026, y el de cierre, al 30/11/2026");
}

/** Año, rangos de fechas y todo el historial: totales, saldos, los tres resúmenes, la tabla y los últimos movimientos. */
async function pruebasDeVistas(s) {
  for (const v of VISTAS) {
    if (v.soloSinPrevios && s.movimientosPrevios) {
      info(`la cuenta tenía ${s.movimientosPrevios} movimientos propios: no se revisa ${v.nombre}`);
      continue;
    }
    const r = await pedir(v.ruta, s.tarro);
    if (!ok(r.status === 200, `${v.nombre} responde 200 (${r.status})`)) continue;
    const html = r.html;
    const totales = { gastos: valor(html, "Gastos"), ingresos: valor(html, "Ingresos"), balance: valor(html, v.balance) };
    const esperados = Object.fromEntries(Object.entries(v.totales).map(([k, n]) => [k, dinero(n)]));
    ok(igual(totales, esperados), `${v.nombre}: gastos ${totales.gastos}, ingresos ${totales.ingresos} y ${v.balance.toLowerCase()} ${totales.balance}`);
    const saldos = [valor(html, "Saldo anterior"), valor(html, "Saldo al cierre")];
    ok(igual(saldos, v.saldos.map((n) => dinero(n + s.saldoPrevio))), `${v.nombre}: saldo anterior ${saldos[0]} y saldo al cierre ${saldos[1]}`);
    for (const [clave, titulo] of RESUMENES) {
      if (!v[clave]) continue;
      const vistos = grupos(html, titulo);
      ok(igual(vistos, v[clave].map(([n, m, p]) => [n, dinero(m), `${p}%`])), `${v.nombre}: ${titulo.toLowerCase()}: ${vistos.map((g) => g.join(" ")).join(" · ")}`);
    }
    if (v.tabla) {
      const filas = filasTabla(html, v.tabla);
      const conDatos = filas.filter((f) => f[2] !== "—" || f[3] !== "—").map((f) => f.slice(1).join(" "));
      ok(
        igual(filas, v.filas.map((f) => filaEsperada(f, s.saldoPrevio))),
        `${v.nombre}: tabla ${v.tabla.toLowerCase()} de ${filas.length} filas, cada una enlazada a su ${v.tabla === "Mes a mes" ? "mes" : "año"}; con movimientos: ${conDatos.join(" · ")}`,
      );
    } else {
      ok(!/>(Mes a mes|Año a año)<\/h2>/.test(html), `${v.nombre}: un periodo dentro de un solo mes no lleva tabla`);
    }
    if (v.texto) ok(visible(html).includes(v.texto), `${v.nombre}: dice «${v.texto}», del primer movimiento al último`);
    ok(!/NaN|Infinity|undefined/.test(visible(html)), `${v.nombre} no muestra valores inválidos`);
  }
  // Los últimos movimientos son los 6 más recientes del periodo; «Ver todos» abre su mes en Movimientos.
  const noviembre = (await pedir("/?p=2026-11", s.tarro)).html;
  const deNoviembre = ultimos(noviembre).map(claveDe);
  ok(
    igual(deNoviembre, ["M13", "M12", "Netflix", "M11", "M07", "M10"]) && verTodos(noviembre) === "/movimientos?p=2026-11",
    `noviembre muestra sus 6 movimientos más recientes y «Ver todos» abre noviembre: ${deNoviembre.join(", ")} → ${verTodos(noviembre)}`,
  );
  if (s.movimientosPrevios) return;
  const todo = (await pedir("/?p=todo", s.tarro)).html;
  const deTodo = ultimos(todo).map(claveDe);
  ok(
    igual(deTodo, ["M14", "M13", "M12", "Netflix", "M11", "M07"]) && verTodos(todo) === "/movimientos?p=2026-12",
    `todo el historial muestra los 6 movimientos más recientes y «Ver todos» abre el mes del último: ${deTodo.join(", ")} → ${verTodos(todo)}`,
  );
}

/** Pestañas, calendario de meses, flechas del año, campos del rango, botón Hoy y periodos inválidos. */
async function pruebasDeNavegacion(s) {
  const hoy = hoyLima();
  const mesActual = hoy.slice(0, 7);
  const anio = Number(hoy.slice(0, 4));
  const otroMes = mesActual === "2026-10" ? "2026-09" : "2026-10";
  const html = async (ruta) => (await pedir(ruta, s.tarro)).html;
  const inicio = await html("/");
  const otro = await html(`/?p=${otroMes}`);
  const anioActual = await html(`/?p=${anio}`);
  const anioPasado = await html(`/?p=${anio - 1}`);
  const todo = await html("/?p=todo");
  const deHoy = await html(`/?desde=${hoy}&hasta=${hoy}`);
  const pasado = await html("/?desde=2024-07-01&hasta=2024-07-31");
  const sinHoy = [inicio, anioActual, todo, deHoy].map(enlaceHoy);
  ok(sinHoy.every((e) => e === null), `el botón Hoy no aparece en el mes actual, el año actual, todo el historial ni un rango que incluye hoy (${sinHoy.join(", ")})`);
  const conHoy = [enlaceHoy(otro), enlaceHoy(pasado), enlaceHoy(anioPasado)];
  ok(igual(conHoy, ["/", "/", `/?p=${anio}`]), `fuera del periodo actual, Hoy vuelve al mes actual y, en un año pasado, al año actual: ${conHoy.join(", ")}`);
  const ultimoDia = `${otroMes}-${String(diasDelMes(otroMes)).padStart(2, "0")}`;
  const vistas = pestanas(otro);
  ok(
    igual(vistas, [["Mes", `/?p=${otroMes}`, true], ["Año", `/?p=${otroMes.slice(0, 4)}`, false], ["Rango", `/?desde=${otroMes}-01&hasta=${ultimoDia}`, false], ["Todo", "/?p=todo", false]]),
    `desde ${nombreMes(otroMes).toLowerCase()}, las pestañas Mes, Año, Rango y Todo conservan el periodo: ${vistas.map(([n, h]) => `${n} ${h}`).join(" · ")}`,
  );
  const calendario = /aria-label="Elegir mes en el calendario"/;
  ok(calendario.test(otro) && !calendario.test(anioActual) && !calendario.test(todo), "el calendario de meses está en la vista de mes, y no en la de año ni en la de todo el historial");
  const de2026 = await html("/?p=2026");
  const flechas = [flecha(de2026, "Año anterior"), flecha(de2026, "Año siguiente")];
  ok(igual(flechas, ["/?p=2025", "/?p=2027"]), `las flechas del año van al año vecino: ${flechas.join(", ")}`);
  const rango = await html("/?desde=2026-10-15&hasta=2026-11-18");
  const [desde, hasta] = [campoFecha(rango, "desde"), campoFecha(rango, "hasta")];
  ok(
    desde?.tipo === "date" && desde.valor === "2026-10-15" && hasta?.tipo === "date" && hasta.valor === "2026-11-18" && /<form\b[^>]*method="get"/.test(rango),
    `el rango se elige con dos campos de fecha (el calendario del navegador) que traen el periodo: ${desde?.valor} y ${hasta?.valor}`,
  );
  for (const ruta of ["/?desde=2026-11-18&hasta=2026-10-15", "/?desde=2026-02-30&hasta=2026-03-01", "/?desde=0999-12-31&hasta=2026-01-01", "/?p=0999", "/?p=10000", "/?p=todos"]) {
    const r = await pedir(ruta, s.tarro);
    ok(r.status === 200 && mesMostrado(r.html) === nombreMes(mesActual), `el periodo inválido ${ruta} abre el mes actual sin error (${r.status}, ${mesMostrado(r.html)})`);
  }
  for (const [ruta, titulo] of [["/?p=1000", "Año 1000"], ["/?p=9999", "Año 9999"]]) {
    const r = await pedir(ruta, s.tarro);
    ok(
      r.status === 200 && tituloPeriodo(r.html) === titulo && !/NaN|Infinity|undefined/.test(visible(r.html)),
      `el año ${titulo.slice(4)}, en el borde del rango válido, se muestra (${r.status}, ${tituloPeriodo(r.html)})`,
    );
  }
}

async function pruebasDeCambios(s, ids, cat, met) {
  const registro = await enviar(
    "/movimientos/nuevo",
    { monto: "19.80", fecha: "2026-11-20", categoria_id: cat.Salud, metodo_pago_id: met.Efectivo, estado: "pagado", descripcion: `${MARCA} · M15` },
    s.tarro,
    formMovimiento,
  );
  ok(registro.status === 303, `registrar Salud 19.80 por el formulario responde 303 (${registro.status} → ${registro.location})`);
  ok(valor((await pedir("/?p=2026-11", s.tarro)).html, "Gastos") === dinero(1420), "después de registrarlo, el gasto de noviembre sube a S/ 1,420.00");
  const edicion = await enviar(
    `/movimientos/${ids.M11}`,
    { monto: "210.20", fecha: "2026-10-31", categoria_id: cat.Alimentación, metodo_pago_id: met["Tarjeta de débito"], estado: "pagado", descripcion: `${MARCA} · M11` },
    s.tarro,
    formMovimiento,
  );
  ok(edicion.status === 303, `pasar el almuerzo de 210.20 al 31 de octubre por el formulario responde 303 (${edicion.status})`);
  const [oct, nov] = [valor((await pedir("/?p=2026-10", s.tarro)).html, "Gastos"), valor((await pedir("/?p=2026-11", s.tarro)).html, "Gastos")];
  ok(oct === dinero(1390.6) && nov === dinero(1209.8), `después de editarlo cambian los dos meses: octubre ${oct} y noviembre ${nov}`);
  const eliminacion = await enviar(`/movimientos/${ids.M13}`, {}, s.tarro, formEliminar);
  ok(eliminacion.status === 303, `eliminar el gasto de Educación por el formulario responde 303 (${eliminacion.status})`);
  for (const [periodo, esperado] of Object.entries(ESPERADO_TRAS_CAMBIOS)) await revisarMes(s, periodo, esperado, "Tras los cambios");
}

/** Después de registrar, editar y eliminar, los saldos de los meses y el saldo actual cambian con lo registrado. */
async function pruebasDeSaldosTrasCambios(s) {
  const actual = await saldoActualEsperado(s);
  for (const [periodo, [anterior, cierre]] of Object.entries(SALDOS_TRAS_CAMBIOS)) {
    const html = (await pedir(`/?p=${periodo}`, s.tarro)).html;
    const vistos = [valor(html, "Saldo anterior"), valor(html, "Saldo al cierre"), valor(html, "Saldo actual")];
    ok(
      igual(vistos, [dinero(anterior + s.saldoPrevio), dinero(cierre + s.saldoPrevio), dinero(actual)]),
      `Tras los cambios: en ${nombreMes(periodo).toLowerCase()}, saldo anterior ${vistos[0]}, saldo al cierre ${vistos[1]} y saldo actual ${vistos[2]}`,
    );
  }
}

/** Una categoría y un método desactivados después de usarse siguen saliendo con su nombre en los meses que los usaron. */
async function pruebaDesactivados(s) {
  const { data: c, error: e1 } = await s.api.from("categorias").insert({ nombre: `${MARCA} · Farmacia`, tipo: "gasto", color: "#0ea5e9" }).select("id").single();
  if (e1) throw new Error(`No se pudo crear la categoría de prueba (${e1.code ?? e1.message})`);
  const { data: m, error: e2 } = await s.api.from("metodos_pago").insert({ nombre: `${MARCA} · Transferencia`, tipo: "transferencia" }).select("id").single();
  if (e2) throw new Error(`No se pudo crear el método de prueba (${e2.code ?? e2.message})`);
  const { error: e3 } = await s.api.from("movimientos").insert({
    tipo: "gasto",
    descripcion: `${MARCA} · M16`,
    monto: 12.34,
    fecha: "2026-09-10",
    categoria_id: c.id,
    metodo_pago_id: m.id,
    moneda_codigo: s.moneda,
    estado: "pagado",
    fecha_pago: "2026-09-10",
  });
  if (e3) throw new Error(`No se pudo crear el gasto de setiembre (${e3.code ?? e3.message})`);
  for (const [tabla, id] of [["categorias", c.id], ["metodos_pago", m.id]]) {
    const { error } = await s.api.from(tabla).update({ activo: false }).eq("id", id);
    if (error) throw new Error(`No se pudo desactivar lo sembrado en ${tabla} (${error.code ?? error.message})`);
  }
  await revisarMes(
    s,
    "2026-09",
    {
      totales: { gastos: 12.34, ingresos: 0, balance: -12.34 },
      categoria: [[`${MARCA} · Farmacia`, 12.34, 100]],
      metodo: [[`${MARCA} · Transferencia`, 12.34, 100]],
      tipo: [["Gastos fijos", 0, 0], ["Gastos variables", 12.34, 100]],
    },
    "Con la categoría y el método ya desactivados",
  );
}

async function pruebaAislamiento(s) {
  const cuenta = await crearCuentaTemporal("aislamiento");
  try {
    const otra = await iniciarSesion(cuenta.correo, cuenta.clave);
    const cat = await catalogo(otra.api, "categorias");
    const { data: perfil } = await otra.api.from("perfiles").select("moneda_codigo").single();
    const { error: e } = await otra.api.from("movimientos").insert({
      tipo: "gasto",
      descripcion: `${MARCA} · otra cuenta`,
      monto: 5000,
      fecha: "2026-11-15",
      categoria_id: cat.Vivienda,
      moneda_codigo: perfil?.moneda_codigo ?? s.moneda,
      estado: "pagado",
      fecha_pago: "2026-11-15",
    });
    if (e) throw new Error(`No se pudo crear el gasto de la otra cuenta (${e.code ?? e.message})`);
    const propia = valor((await pedir("/?p=2026-11", s.tarro)).html, "Gastos");
    ok(propia === dinero(ESPERADO_TRAS_CAMBIOS["2026-11"].totales.gastos), `los S/ 5,000.00 de otra cuenta no entran en el resumen de la cuenta de prueba (${propia})`);
    const ajena = (await pedir("/?p=2026-11", otra.tarro)).html;
    const suyos = grupos(ajena, "Gastos por categoría").map((g) => g.join(" "));
    ok(valor(ajena, "Gastos") === dinero(5000) && igual(suyos, [`Vivienda ${dinero(5000)} 100%`]), `la otra cuenta solo ve su propio gasto: ${suyos.join(" · ")}`);
    const { data: leidos } = await s.api.from("movimientos").select("id").eq("owner_id", otra.id);
    ok(leidos?.length === 0, `con su sesión, la cuenta de prueba no lee por la API ningún movimiento de la otra (${leidos?.length})`);
    await otra.api.auth.signOut({ scope: "local" });
  } finally {
    const r = await eliminarCuentaTemporal(cuenta);
    ok(r.bien, `la otra cuenta temporal se elimina con sus datos (${r.codigo})`);
    if (process.env.DATABASE_URL) {
      const f = await cuentaEnBd(cuenta.id);
      ok(f.usuarios === 0 && f.movimientos === 0, `en la BD no queda nada de la otra cuenta (${f.usuarios} cuentas, ${f.movimientos} movimientos)`);
    }
  }
}

async function pruebasDeRendimiento(s, cat, met) {
  const categorias = ["Alimentación", "Transporte", "Vivienda", "Servicios", "Salud", "Entretenimiento", "Educación", "Otros gastos"].map((n) => cat[n]);
  const metodos = [met.Efectivo, met["Tarjeta de débito"], met["Yape / Plin"], null];
  const filas = [];
  const esperado = {};
  let i = 0;
  for (const [mes, n] of CARGA) {
    esperado[mes] = { gastos: 0, fijos: 0 };
    for (let k = 0; k < n; k++, i++) {
      const monto = 100 + ((i * 7919) % 49900); // céntimos: de 1.00 a 499.99
      const fijo = i % 10 === 0; // gastos que dejó un gasto fijo ya eliminado
      const fecha = `${mes}-${String(1 + (k % diasDelMes(mes))).padStart(2, "0")}`;
      filas.push({
        tipo: "gasto",
        descripcion: `${MARCA_CARGA} · ${i}`,
        monto: monto / 100,
        fecha,
        categoria_id: categorias[i % categorias.length],
        metodo_pago_id: metodos[i % metodos.length],
        moneda_codigo: s.moneda,
        estado: "pagado",
        fecha_pago: fecha,
        periodo: fijo ? mes : null,
      });
      esperado[mes].gastos += monto;
      if (fijo) esperado[mes].fijos += monto;
    }
  }
  for (let j = 0; j < filas.length; j += 1000) {
    const { error } = await s.api.from("movimientos").insert(filas.slice(j, j + 1000));
    if (error) throw new Error(`No se pudo sembrar la carga (${error.code ?? error.message})`);
  }
  info(`carga sembrada: ${filas.length} gastos entre julio de 2024 y junio de 2025`);
  for (const mes of ["2025-06", "2025-03"]) {
    const html = (await pedir(`/?p=${mes}`, s.tarro)).html;
    const fijos = grupos(html, "Gastos fijos y variables")[0]?.[1];
    const n = CARGA.find(([m]) => m === mes)[1];
    ok(
      valor(html, "Gastos") === dinero(esperado[mes].gastos / 100) && fijos === dinero(esperado[mes].fijos / 100),
      `con ${n} gastos en ${nombreMes(mes).toLowerCase()} el resumen los suma todos: ${valor(html, "Gastos")}, fijos ${fijos}`,
    );
  }
  const medir = async (ruta) => {
    const t0 = performance.now();
    const r = await pedir(ruta, s.tarro);
    return { ms: Math.round(performance.now() - t0), status: r.status };
  };
  await medir("/?p=2025-06"); // la primera carga calienta el servidor
  const cargas = [];
  for (let k = 0; k < 10; k++) cargas.push(await medir("/?p=2025-06"));
  const tiempos = cargas.map((c) => c.ms).sort((a, b) => a - b);
  const mediana = Math.round((tiempos[4] + tiempos[5]) / 2);
  const peor = tiempos.at(-1);
  ok(
    cargas.every((c) => c.status === 200) && mediana <= 1000 && peor <= 2000,
    `10 cargas del mes con 300 gastos (3 000 en la cuenta): mediana ${mediana} ms y la peor ${peor} ms; umbral 1 000 y 2 000 ms [${tiempos.join(", ")}]`,
  );
  const cambios = [];
  for (const p of ["2025-05", "2025-07", "2025-05", "2025-07", "2025-06"]) cambios.push(await medir(`/?p=${p}`));
  const peorCambio = Math.max(...cambios.map((c) => c.ms));
  ok(cambios.every((c) => c.status === 200) && peorCambio <= 1000, `cambiar de mes tarda como máximo ${peorCambio} ms; umbral 1 000 ms [${cambios.map((c) => c.ms).join(", ")}]`);
  const grande = [];
  for (let k = 0; k < 3; k++) grande.push((await medir("/?p=2025-03")).ms);
  info(`el mes con 1 200 gastos tarda ${grande.join(", ")} ms`);
  return esperado;
}

/**
 * Con la carga sembrada, el año 2025, el rango de julio de 2024 a junio de 2025 y todo el historial suman todos sus
 * gastos (más de las 1 000 filas que entrega una lectura) y cargan con la mediana y la peor de 10 cargas bajo el umbral.
 * `esperado` son los gastos de cada mes de la carga, en céntimos.
 */
async function pruebasDeRendimientoDeVistas(s, esperado) {
  const medir = async (ruta) => {
    const t0 = performance.now();
    const r = await pedir(ruta, s.tarro);
    return { ms: Math.round(performance.now() - t0), status: r.status };
  };
  const centimosDe = (filtro) => Object.entries(esperado).filter(([m]) => filtro(m)).reduce((t, [, e]) => t + e.gastos, 0);
  const cuantosDe = (filtro) => CARGA.filter(([m]) => filtro(m)).reduce((t, [, n]) => t + n, 0);
  const de2025 = (m) => m.startsWith("2025-");
  const todos = () => true;
  // Lo que queda del conjunto de prueba tras los cambios: octubre, noviembre, diciembre y el gasto de 12.34 de setiembre
  // (13 gastos).
  const delConjunto = Math.round(
    (ESPERADO_TRAS_CAMBIOS["2026-10"].totales.gastos + ESPERADO_TRAS_CAMBIOS["2026-11"].totales.gastos + ESPERADO["2026-12"].totales.gastos + 12.34) * 100,
  );
  const vistas = [
    ["/?p=2025", "el año 2025", centimosDe(de2025), cuantosDe(de2025)],
    ["/?desde=2024-07-01&hasta=2025-06-30", "el rango del 01/07/2024 al 30/06/2025", centimosDe(todos), cuantosDe(todos)],
    ["/?p=todo", "todo el historial", centimosDe(todos) + delConjunto, cuantosDe(todos) + 13],
  ];
  for (const [ruta, nombre, centimos, n] of vistas) {
    const html = (await pedir(ruta, s.tarro)).html;
    ok(valor(html, "Gastos") === dinero(centimos / 100), `${nombre} suma sus ${n} gastos: ${valor(html, "Gastos")}`);
    await medir(ruta); // la primera carga calienta el servidor
    const cargas = [];
    for (let k = 0; k < 10; k++) cargas.push(await medir(ruta));
    const tiempos = cargas.map((c) => c.ms).sort((a, b) => a - b);
    const mediana = Math.round((tiempos[4] + tiempos[5]) / 2);
    const peor = tiempos.at(-1);
    ok(
      cargas.every((c) => c.status === 200) && mediana <= 1000 && peor <= 2000,
      `${nombre}, 10 cargas: mediana ${mediana} ms y la peor ${peor} ms; umbral 1 000 y 2 000 ms [${tiempos.join(", ")}]`,
    );
  }
  const junio = (await pedir("/?p=2025-06", s.tarro)).html;
  ok(ultimos(junio).length === 6, `con 300 gastos en junio de 2025, el inicio lista solo sus 6 movimientos más recientes (${ultimos(junio).length})`);
}

// ---------- Corrida ----------
let principal = null;
let sesionesAntes = null;
let cuenta = null;
let temporal = null;
// Con Ctrl+C se eliminan las cuentas temporales antes de salir.
process.on("SIGINT", async () => {
  console.log("\nINFO  interrumpida: se eliminan las cuentas temporales…");
  detener();
  for (const c of leerRegistro()) await eliminarCuentaTemporal(c).catch(() => {});
  process.exit(130);
});
try {
  for (let i = 0; i < 120 && !(await responde()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await responde())) throw new Error("El servidor de producción no respondió en 60 s.");
  await pruebasSinSesion();
  for (const c of leerRegistro()) {
    const r = await eliminarCuentaTemporal(c);
    info(`cuenta temporal de una corrida anterior que se cortó: ${r.bien ? "eliminada" : `no se pudo eliminar (${r.codigo})`}`);
  }
  if (CONSERVAR || SOLO_LIMPIAR) {
    cuenta = { correo: CORREO, clave: CLAVE };
  } else {
    cuenta = temporal = await crearCuentaTemporal("resumen");
    info(`cuenta temporal: ${temporal.correo} (se elimina al terminar)`);
  }
  sesionesAntes = await sesionesEnBd(cuenta.correo);
  principal = await iniciarSesion(cuenta.correo, cuenta.clave);
  const { data: perfil, error: ep } = await principal.api.from("perfiles").select("moneda_codigo").single();
  if (ep) throw new Error(`No se pudo leer la moneda de la cuenta (${ep.code ?? ep.message})`);
  principal.moneda = perfil.moneda_codigo;
  formato = new Intl.NumberFormat("es-PE", { style: "currency", currency: principal.moneda, minimumFractionDigits: 2 });
  info(`cuenta de prueba en ${principal.moneda}`);
  const restos = await limpiar(principal.api);
  if (SOLO_LIMPIAR) {
    ok(restos === 0, `no queda nada sembrado en la cuenta de prueba (${restos})`);
  } else {
    const { count: propios } = await principal.api
      .from("movimientos")
      .select("id", { count: "exact", head: true })
      .gte("fecha", DESDE_PRUEBA)
      .lte("fecha", HASTA_PRUEBA);
    const { count: activos } = await principal.api.from("gastos_fijos").select("id", { count: "exact", head: true }).eq("activo", true);
    if (ok(propios === 0 && activos === 0, `la cuenta de prueba no tiene movimientos entre julio de 2024 y enero de 2027 ni gastos fijos activos (${propios} y ${activos})`)) {
      const cat = await catalogo(principal.api, "categorias");
      const met = await catalogo(principal.api, "metodos_pago");
      const faltan = [...new Set([...FIJOS.map((g) => g.categoria), ...MOVIMIENTOS.map((m) => m[3]), "Servicios", "Otros gastos"])].filter((n) => !cat[n]);
      const faltanMetodos = ["Efectivo", "Tarjeta de débito", "Yape / Plin"].filter((n) => !met[n]);
      if (faltan.length || faltanMetodos.length) throw new Error(`A la cuenta de prueba le faltan categorías o métodos por defecto: ${[...faltan, ...faltanMetodos].join(", ")}`);
      Object.assign(principal, await movimientosPrevios(principal));
      info(`la cuenta tenía ${principal.movimientosPrevios} movimientos propios antes de la prueba (saldo ${dinero(principal.saldoPrevio)})`);
      const ids = await sembrar(principal, cat, met);
      for (const periodo of ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]) await revisarMes(principal, periodo, ESPERADO[periodo], "Conjunto de prueba");
      await pruebasDeLimites(principal);
      await pruebasDelPeriodo(principal);
      await compararConBd(principal);
      await pruebasDeSaldos(principal);
      await pruebasDeVistas(principal);
      await pruebasDeNavegacion(principal);
      if (CONSERVAR) {
        info("--conservar: el conjunto de prueba queda en la cuenta; bórralo con `npm run test:hu18 -- --limpiar`.");
      } else {
        await pruebasDeCambios(principal, ids, cat, met);
        await pruebasDeSaldosTrasCambios(principal);
        await pruebaDesactivados(principal);
        await pruebaAislamiento(principal);
        const carga = await pruebasDeRendimiento(principal, cat, met);
        await pruebasDeRendimientoDeVistas(principal, carga);
      }
    }
  }
} catch (e) {
  ok(false, `la prueba se interrumpió: ${e.message}`);
} finally {
  if (principal) {
    if (!CONSERVAR) {
      try {
        const quedan = await limpiar(principal.api);
        ok(quedan === 0, `se borró todo lo sembrado (quedan ${quedan})`);
      } catch (e) {
        ok(false, e.message);
      }
    }
    const { error } = await principal.api.auth.signOut({ scope: "local" });
    if (error) info(`No se pudo cerrar la sesión (${error.code ?? error.message})`);
  }
  detener();
  if (principal && sesionesAntes !== null) {
    const despues = await sesionesEnBd(cuenta.correo);
    ok(despues === sesionesAntes, `la cuenta de prueba queda con las mismas sesiones que al empezar (${sesionesAntes} → ${despues})`);
  }
  if (temporal) {
    const r = await eliminarCuentaTemporal(temporal);
    ok(r.bien, `la cuenta temporal de prueba se elimina con sus datos (${r.codigo})`);
    if (process.env.DATABASE_URL) {
      const f = await cuentaEnBd(temporal.id);
      ok(f.usuarios === 0 && f.movimientos === 0, `en la BD no queda nada de la cuenta temporal (${f.usuarios} cuentas, ${f.movimientos} movimientos)`);
    }
  }
  console.log(`\n${pasan} PASS, ${fallan} FAIL`);
  process.exitCode = fallan ? 1 : 0;
}
