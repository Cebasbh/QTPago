// RF9/RF10/RF19: prueba contra la app ya iniciada y la cuenta de desarrollo del .env.
// Crea filas con identificadores propios y las borra en finally; no modifica datos anteriores.
// Uso: npm run start -- --port 3029
//      node e2e/franco/caja-negra-http.mjs [--vista-previa]
// --vista-previa espera Enter antes de limpiar, para poder revisar la pantalla en un navegador.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });
dotenv.config({ path: ".env", quiet: true });
const base = process.env.QTPAGO_TEST_BASE_URL ?? "http://localhost:3029";
const cookies = new Map();
const api = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: { getAll: () => [...cookies].map(([name, value]) => ({ name, value })), setAll: (lista) => lista.forEach(({ name, value }) => value ? cookies.set(name, value) : cookies.delete(name)) },
});
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const sumarDias = (d, n) => { const f = new Date(`${d}T12:00:00Z`); f.setUTCDate(f.getUTCDate() + n); return f.toISOString().slice(0, 10); };
const sumarMeses = (d, n) => { const f = new Date(`${d}T12:00:00Z`); const dia = f.getUTCDate(); f.setUTCDate(1); f.setUTCMonth(f.getUTCMonth() + n); const fin = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate(); f.setUTCDate(Math.min(dia, fin)); return f.toISOString().slice(0, 10); };
const ultimoMes = sumarMeses(`${hoy.slice(0, 7)}-01`, -1).slice(0, 7);
const tarjeta = randomUUID();
const compraMovimiento = randomUUID();
const movimientos = Array.from({ length: 5 }, () => randomUUID());
const marca = `QA Franco ${Date.now()}`;
let sesion = false;
let tarjetaCreada = false;
let compraCreada = false;

function verificar(condicion, mensaje) { assert.ok(condicion, mensaje); console.log(`PASS ${mensaje}`); }
function revisar(resultado, contexto) { if (resultado.error) throw new Error(`${contexto}: ${resultado.error.code ?? "error"} ${resultado.error.message}`); return resultado.data; }
const dinero = (n) => new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n).replace(/\u00a0/g, " ");
const limpiarHTML = (s) => s.replace(/<script\b[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, "").replace(/\u00a0/g, " ");
async function pedir(ruta, init = {}) {
  const res = await fetch(base + ruta, { redirect: "manual", ...init, headers: { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(init.headers ?? {}) } });
  for (const linea of res.headers.getSetCookie()) { const par = linea.split(";")[0]; const i = par.indexOf("="); if (par.slice(i + 1)) cookies.set(par.slice(0, i), par.slice(i + 1)); else cookies.delete(par.slice(0, i)); }
  return { status: res.status, html: limpiarHTML(await res.text()), location: res.headers.get("location") };
}
const decodificar = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
async function prepagar(compra, monto) {
  const ruta = `/tarjetas/compras/${compra}`;
  const pagina = await pedir(ruta);
  const form = [...pagina.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].find((f) => f[1].includes('name="compra_id"'));
  assert.ok(form, "Formulario de prepago accesible");
  const fd = new FormData();
  for (const [etiqueta] of form[1].matchAll(/<input\b[^>]*type="hidden"[^>]*>/g)) {
    const name = etiqueta.match(/name="([^"]+)"/)?.[1];
    if (name) fd.append(decodificar(name), decodificar(etiqueta.match(/value="([^"]*)"/)?.[1] ?? ""));
  }
  fd.set("monto", String(monto));
  return pedir(ruta, { method: "POST", headers: { origin: base }, body: fd });
}

async function ejecutar() {
try {
  const anonimo = await pedir("/recordatorios");
  verificar(anonimo.status === 307 && anonimo.location?.includes("/login"), "RF19 requiere sesión");
  const entrada = await api.auth.signInWithPassword({ email: process.env.QTPAGO_TEST_EMAIL, password: process.env.QTPAGO_TEST_PASSWORD });
  revisar(entrada, "Inicio de sesión"); sesion = true;
  const limpiar = process.argv.indexOf("--limpiar");
  if (limpiar !== -1) {
    const anteriorMarca = process.argv[limpiar + 1];
    assert.match(anteriorMarca ?? "", /^QA Franco \d{13}$/, "Se requiere la marca exacta de esta prueba");
    revisar(await api.from("movimientos").delete().in("descripcion", ["vencido", "próximo", "fuera de ventana", "gasto mensual", "ingreso mensual", "compra"].map((s) => `${anteriorMarca} ${s}`)), "Limpiar prueba interrumpida");
    revisar(await api.from("tarjetas").delete().eq("alias", anteriorMarca), "Limpiar tarjeta de prueba interrumpida");
    console.log("LIMPIEZA de prueba interrumpida completada.");
    return;
  }
  cookies.set("qtp_gf", encodeURIComponent(`${entrada.data.user.id}:${hoy}`));
  const cat = revisar(await api.from("categorias").select("id, tipo").eq("activo", true), "Categorías");
  const gastoCat = cat.find((c) => c.tipo === "gasto").id;
  const ingresoCat = cat.find((c) => c.tipo === "ingreso").id;
  const perfil = revisar(await api.from("perfiles").select("moneda_codigo").single(), "Perfil");
  assert.equal(perfil.moneda_codigo, "PEN", "Esta prueba está definida para la cuenta de desarrollo en PEN");
  const finMes = sumarDias(sumarMeses(`${ultimoMes}-01`, 1), -1);
  const anterior = revisar(await api.rpc("resumen_periodo", { p_desde: `${ultimoMes}-01`, p_hasta: finMes, p_hoy: hoy }), "Resumen base");
  revisar(await api.from("movimientos").insert([
    { id: movimientos[0], descripcion: `${marca} vencido`, fecha_vencimiento: sumarDias(hoy, -2), fecha: hoy, monto: 111.11, estado: "pendiente", tipo: "gasto", categoria_id: gastoCat, moneda_codigo: "PEN" },
    { id: movimientos[1], descripcion: `${marca} próximo`, fecha_vencimiento: sumarDias(hoy, 2), fecha: hoy, monto: 222.22, estado: "pendiente", tipo: "gasto", categoria_id: gastoCat, moneda_codigo: "PEN" },
    { id: movimientos[2], descripcion: `${marca} fuera de ventana`, fecha_vencimiento: sumarDias(hoy, 8), fecha: hoy, monto: 333.33, estado: "pendiente", tipo: "gasto", categoria_id: gastoCat, moneda_codigo: "PEN" },
    { id: movimientos[3], descripcion: `${marca} gasto mensual`, fecha: `${ultimoMes}-15`, monto: 100.5, estado: "pagado", tipo: "gasto", categoria_id: gastoCat, moneda_codigo: "PEN" },
    { id: movimientos[4], descripcion: `${marca} ingreso mensual`, fecha: `${ultimoMes}-15`, monto: 1000, estado: "pagado", tipo: "ingreso", categoria_id: ingresoCat, moneda_codigo: "PEN" },
  ]), "Movimientos de prueba");
  revisar(await api.from("tarjetas").insert({ id: tarjeta, alias: marca, entidad_bancaria: "Prueba", tea_pct: 12.683, dia_corte: 20, dia_pago: 5 }), "Tarjeta de prueba"); tarjetaCreada = true;
  const metodo = revisar(await api.from("metodos_pago").select("id").eq("tarjeta_id", tarjeta).single(), "Método de tarjeta");
  revisar(await api.from("movimientos").insert({ id: compraMovimiento, descripcion: `${marca} compra`, fecha: hoy, monto: 1000, estado: "pagado", tipo: "gasto", categoria_id: gastoCat, metodo_pago_id: metodo.id, moneda_codigo: "PEN" }), "Movimiento de compra"); compraCreada = true;
  const compra = revisar(await api.from("compras_cuotas").insert({ movimiento_id: compraMovimiento, tarjeta_id: tarjeta, descripcion: `${marca} compra`, monto_total: 1000, numero_cuotas: 3, tea_pct: 12.683, cuota_mensual: 340.02, cuota_banco: 340.02, fecha_compra: hoy }).select("id").single(), "Compra de prueba");
  const primera = sumarDias(hoy, 1);
  revisar(await api.from("cuotas").insert([
    { compra_id: compra.id, numero: 1, fecha_vencimiento: primera, capital: 330.02, interes: 10, monto: 340.02, saldo_final: 669.98 },
    { compra_id: compra.id, numero: 2, fecha_vencimiento: sumarMeses(primera, 1), capital: 333.32, interes: 6.7, monto: 340.02, saldo_final: 336.66 },
    { compra_id: compra.id, numero: 3, fecha_vencimiento: sumarMeses(primera, 2), capital: 336.66, interes: 3.37, monto: 340.03, saldo_final: 0 },
  ]), "Cronograma de prueba");
  let pagina = await pedir(`/tarjetas/${tarjeta}`);
  verificar(pagina.status === 200 && pagina.html.includes(dinero(1020.07)), "RF9 muestra deuda completa con intereses");
  verificar(pagina.html.includes("Cuotas por venir") && pagina.html.includes(dinero(340.03)), "RF9 muestra las cuotas futuras");
  pagina = await pedir(`/tarjetas/compras/${compra.id}`);
  verificar(pagina.html.includes("TEA / TEM") && pagina.html.includes("Cuota del banco"), "RF9 muestra la tasa y la cuota informada por el banco");
  pagina = await pedir("/recordatorios");
  verificar(pagina.status === 200 && pagina.html.includes(`${marca} vencido`) && pagina.html.includes(`${marca} próximo`), "RF19 muestra vencidos y próximos");
  verificar(!pagina.html.includes(`${marca} fuera de ventana`), "RF19 excluye pagos después del séptimo día");
  verificar(pagina.html.includes(`href="/tarjetas/${tarjeta}"`) && pagina.html.includes(dinero(340.02)), "RF19 incluye el estado de cuenta de la tarjeta");
  verificar(pagina.html.includes(dinero(Number(anterior.ingresos) + 1000)) && pagina.html.includes(dinero(Number(anterior.gastos) + 100.5)), "RF19 genera el resumen del último mes terminado");
  for (const ruta of ["/", "/pagos", "/tarjetas", "/movimientos", "/gastos-fijos", "/presupuestos", "/ajustes", "/hogar"]) {
    const pantalla = await pedir(ruta);
    verificar(pantalla.status === 200 && !pantalla.html.includes("Application error"), `Integración: ${ruta} sigue respondiendo sin errores`);
  }
  pagina = await pedir(`/?p=${ultimoMes}`);
  verificar(pagina.html.includes(dinero(Number(anterior.gastos) + 100.5)), "Integración: RF19 coincide con el resumen existente de RF18");
  const parcial = await prepagar(compra.id, 400);
  verificar(parcial.status === 200 && parcial.html.includes("Prepago aplicado"), "RF10 registra prepago parcial por el formulario real");
  let pendientes = revisar(await api.from("cuotas").select("capital, interes").eq("compra_id", compra.id).eq("estado", "pendiente"), "Cuotas tras prepago");
  verificar(pendientes.length === 2 && Math.round(pendientes.reduce((s, c) => s + Number(c.capital), 0) * 100) === 60000, "RF10 reduce capital a 600 y plazo de tres a dos cuotas");
  let historial = revisar(await api.from("prepagos").select("interes_ahorrado").eq("compra_id", compra.id), "Historial de prepago");
  verificar(historial.length === 1 && Number(historial[0].interes_ahorrado) === 11.41, "RF10 guarda ahorro de 11.41 en intereses");
  pagina = await pedir(`/tarjetas/${tarjeta}`);
  verificar(pagina.html.includes(dinero(608.66)), "RF9 actualiza la deuda después de un prepago parcial");
  const total = await prepagar(compra.id, 600);
  // Al no quedar cuotas, la página retira el formulario y su mensaje; el estado se verifica en BD e historial.
  verificar(total.status === 200 && total.html.includes(dinero(20.07)) && !total.html.includes('name="compra_id"'), "RF10 registra prepago total por el formulario real");
  pendientes = revisar(await api.from("cuotas").select("id").eq("compra_id", compra.id).eq("estado", "pendiente"), "Cuotas tras cancelación");
  verificar(pendientes.length === 0, "RF10 cancela todas las cuotas pendientes");
  pagina = await pedir("/recordatorios");
  verificar(!pagina.html.includes(`href="/tarjetas/${tarjeta}"`), "RF19 retira el aviso de la tarjeta cancelada");
  revisar(await api.from("movimientos").update({ estado: "pagado", fecha_pago: hoy }).eq("id", movimientos[1]), "Pagar movimiento propio de prueba");
  pagina = await pedir("/recordatorios");
  verificar(!pagina.html.includes(`${marca} próximo`), "RF19 retira el aviso de un gasto pagado");
  // Restaurar únicamente este dato de prueba para la captura de pantalla.
  revisar(await api.from("movimientos").update({ estado: "pendiente", fecha_pago: null }).eq("id", movimientos[1]), "Restaurar aviso de demostración");
  if (process.argv.includes("--vista-previa")) {
    console.log("VISTA_PREVIA lista en /recordatorios; pulsa Enter para limpiar los datos de esta prueba.");
    await new Promise((resolve) => {
      const limite = setTimeout(resolve, 60000);
      process.stdin.resume();
      process.stdin.once("data", () => { clearTimeout(limite); resolve(); });
    });
    process.stdin.pause();
  }
} finally {
  if (sesion) {
    revisar(await api.from("movimientos").delete().in("id", [...movimientos, ...(compraCreada ? [compraMovimiento] : [])]), "Limpiar movimientos propios de la prueba");
    if (tarjetaCreada) revisar(await api.from("tarjetas").delete().eq("id", tarjeta), "Limpiar tarjeta propia de la prueba");
    await api.auth.signOut({ scope: "local" });
    console.log("LIMPIEZA completada: se conservaron los datos anteriores de la cuenta.");
  }
}
}
await ejecutar();
