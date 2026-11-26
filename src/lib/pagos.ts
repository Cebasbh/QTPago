import "server-only";
import { num, obtenerPerfil, obtenerTarjetas } from "./datos";
import { agruparPorVencimiento, obtenerCuotas } from "./deuda";
import { rangoPeriodo, sumarDias, type FechaISO, type Periodo } from "./fechas";
import { requerirUsuario } from "./supabase/server";
import type { Movimiento } from "./tipos";

export type Urgencia = "vencido" | "proximo" | "pendiente" | "pagado";

export interface ItemPago {
  clave: string;
  origen: "movimiento" | "tarjeta";
  /** id del movimiento o de la tarjeta */
  id: string;
  titulo: string;
  detalle: string;
  monto: number;
  moneda: string;
  vencimiento: FechaISO | null;
  fechaPago: FechaISO | null;
  urgencia: Urgencia;
  automatico?: boolean;
  esGastoFijo?: boolean;
}

export const DIAS_PROXIMO = 7;

function urgenciaDe(venc: FechaISO, hoy: FechaISO): Urgencia {
  if (venc < hoy) return "vencido";
  if (venc <= sumarDias(hoy, DIAS_PROXIMO)) return "proximo";
  return "pendiente";
}

/** RF13: compromisos del periodo (y vencidos anteriores) en una sola lista. */
export async function obtenerPanelPagos(periodo: Periodo, hoy: FechaISO) {
  const { supabase } = await requerirUsuario();
  const { desde, hasta } = rangoPeriodo(periodo);
  const [pend, pag, cuotasPend, cuotasPag, tarjetas, perfil] = await Promise.all([
    supabase
      .from("movimientos")
      .select("*")
      .eq("tipo", "gasto")
      .eq("estado", "pendiente")
      .lte("fecha_vencimiento", hasta)
      .or(`fecha_vencimiento.gte.${desde},fecha_vencimiento.lt.${hoy}`)
      .order("fecha_vencimiento"),
    supabase
      .from("movimientos")
      .select("*, compras_cuotas()")
      .eq("tipo", "gasto")
      .in("estado", ["pagado", "auto"])
      .is("compras_cuotas", null)
      .or(`and(fecha_pago.gte.${desde},fecha_pago.lte.${hasta}),and(fecha_pago.is.null,fecha.gte.${desde},fecha.lte.${hasta})`),
    obtenerCuotas({ estado: "pendiente", desde, hasta, incluirVencidasAntesDe: hoy }),
    obtenerCuotas({ estado: "pagada", pagoDesde: desde, pagoHasta: hasta }),
    obtenerTarjetas(),
    obtenerPerfil(),
  ]);
  const monedaTarjetas = perfil.moneda_codigo;
  if (pend.error) throw pend.error;
  if (pag.error) throw pag.error;
  const nombreTarjeta = new Map(tarjetas.map((t) => [t.id, t.alias]));

  const deMovimiento = (m: Movimiento, urgencia: Urgencia): ItemPago => ({
    clave: `m-${m.id}`,
    origen: "movimiento",
    id: m.id,
    titulo: m.descripcion || "Pago",
    detalle: m.gasto_fijo_id ? "Gasto fijo" : "Pago registrado",
    monto: m.monto,
    moneda: m.moneda_codigo,
    vencimiento: m.fecha_vencimiento,
    fechaPago: urgencia === "pagado" ? m.fecha_pago ?? m.fecha : null,
    urgencia,
    automatico: m.estado === "auto",
    esGastoFijo: !!m.gasto_fijo_id,
  });

  const porPagar: ItemPago[] = [
    ...(pend.data ?? []).map((d) => {
      const m = num(d as Movimiento, ["monto"]);
      return deMovimiento(m, urgenciaDe(m.fecha_vencimiento!, hoy));
    }),
    ...agruparPorVencimiento(cuotasPend).map((g) => ({
      clave: `t-${g.tarjeta_id}-${g.fecha_vencimiento}`,
      origen: "tarjeta" as const,
      id: g.tarjeta_id,
      titulo: `Tarjeta ${nombreTarjeta.get(g.tarjeta_id) ?? ""}`.trim(),
      detalle: `${g.cuotas.length} cuota${g.cuotas.length > 1 ? "s" : ""} del estado de cuenta`,
      monto: g.monto,
      moneda: monedaTarjetas,
      vencimiento: g.fecha_vencimiento,
      fechaPago: null,
      urgencia: urgenciaDe(g.fecha_vencimiento, hoy),
    })),
  ].sort((a, b) => (a.vencimiento ?? "").localeCompare(b.vencimiento ?? ""));

  const pagados: ItemPago[] = [
    ...(pag.data ?? []).map((d) => deMovimiento(num(d as Movimiento, ["monto"]), "pagado")),
    ...agruparPorVencimiento(cuotasPag).map((g) => ({
      clave: `tp-${g.tarjeta_id}-${g.fecha_vencimiento}`,
      origen: "tarjeta" as const,
      id: g.tarjeta_id,
      titulo: `Tarjeta ${nombreTarjeta.get(g.tarjeta_id) ?? ""}`.trim(),
      detalle: `${g.cuotas.length} cuota${g.cuotas.length > 1 ? "s" : ""} pagada${g.cuotas.length > 1 ? "s" : ""}`,
      monto: g.monto,
      moneda: monedaTarjetas,
      vencimiento: g.fecha_vencimiento,
      fechaPago: g.cuotas[0].fecha_pago,
      urgencia: "pagado" as const,
    })),
  ].sort((a, b) => (b.fechaPago ?? "").localeCompare(a.fechaPago ?? ""));

  const total = (xs: ItemPago[]) => Math.round(xs.reduce((s, x) => s + x.monto, 0) * 100) / 100;
  return {
    porPagar,
    pagados,
    // Moneda de la cuenta, para mostrar los totales (HU02, CA-02.30).
    moneda: monedaTarjetas,
    totales: {
      porPagar: total(porPagar),
      vencido: total(porPagar.filter((x) => x.urgencia === "vencido")),
      proximo: total(porPagar.filter((x) => x.urgencia === "proximo")),
      pagado: total(pagados),
      nVencidos: porPagar.filter((x) => x.urgencia === "vencido").length,
    },
  };
}
