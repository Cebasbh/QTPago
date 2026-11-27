import "server-only";
import { obtenerCategorias, obtenerMetodos, obtenerPerfil, obtenerTarjetas } from "./datos";
import { agruparPorVencimiento, obtenerCuotas } from "./deuda";
import { rangoPeriodo, sumarDias, type FechaISO, type Periodo } from "./fechas";
import type { ItemPago } from "./pagos";
import { agruparRecordatorios, DIAS_RECORDATORIO } from "./recordatorios";
import { armarResumen, leerSumas } from "./resumen-mensual";
import { requerirUsuario } from "./supabase/server";

/** La consulta no se corta al fin de mes: el 30/12 también recuerda pagos de enero. */
export async function obtenerRecordatorios(hoy: FechaISO) {
  const { supabase } = await requerirUsuario();
  const hasta = sumarDias(hoy, DIAS_RECORDATORIO);
  const [cuotas, tarjetas, perfil] = await Promise.all([
    obtenerCuotas({ estado: "pendiente", hasta }), obtenerTarjetas(), obtenerPerfil(),
  ]);
  const pagos: ItemPago[] = [];
  // Páginas explícitas para no perder avisos al superar el límite de filas de Supabase.
  const tamano = 500;
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await supabase.from("movimientos")
      .select("id, descripcion, monto, moneda_codigo, fecha_vencimiento, gasto_fijo_id")
      .eq("tipo", "gasto").eq("estado", "pendiente").lte("fecha_vencimiento", hasta)
      .order("fecha_vencimiento").order("id").range(desde, desde + tamano - 1);
    if (error) throw error;
    for (const m of data ?? []) pagos.push({
      clave: `m-${m.id}`, id: m.id, origen: "movimiento", titulo: m.descripcion || "Pago",
      detalle: m.gasto_fijo_id ? "Gasto fijo" : "Pago registrado", monto: Number(m.monto),
      moneda: m.moneda_codigo, vencimiento: m.fecha_vencimiento, fechaPago: null, urgencia: "pendiente",
    });
    if ((data?.length ?? 0) < tamano) break;
  }
  const nombres = new Map(tarjetas.map((t) => [t.id, t.alias]));
  for (const g of agruparPorVencimiento(cuotas)) pagos.push({
    clave: `t-${g.tarjeta_id}-${g.fecha_vencimiento}`, id: g.tarjeta_id, origen: "tarjeta",
    titulo: `Tarjeta ${nombres.get(g.tarjeta_id) ?? ""}`.trim(),
    detalle: `${g.cuotas.length} cuota${g.cuotas.length === 1 ? "" : "s"} del estado de cuenta`,
    monto: g.monto, moneda: perfil.moneda_codigo, vencimiento: g.fecha_vencimiento,
    fechaPago: null, urgencia: "pendiente",
  });
  return agruparRecordatorios(pagos, hoy);
}

/** Reutiliza las reglas del resumen existente: una compra cuenta una vez, sin duplicar sus cuotas. */
export async function obtenerResumenRecordatorios(periodo: Periodo, hoy: FechaISO) {
  const { supabase } = await requerirUsuario();
  const { desde, hasta } = rangoPeriodo(periodo);
  const [resultado, categorias, metodos, perfil] = await Promise.all([
    supabase.rpc("resumen_periodo", { p_desde: desde, p_hasta: hasta, p_hoy: hoy }),
    obtenerCategorias(), obtenerMetodos(), obtenerPerfil(),
  ]);
  if (resultado.error) throw resultado.error;
  return { resumen: armarResumen(leerSumas(resultado.data), categorias, metodos), moneda: perfil.moneda_codigo };
}
