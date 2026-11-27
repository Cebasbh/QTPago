import { diferenciaDias, sumarDias, type FechaISO } from "./fechas";
import type { ItemPago } from "./pagos";

export const DIAS_RECORDATORIO = 7;

/** Avisos vigentes: todos los vencidos y los próximos siete días, incluido hoy. */
export function agruparRecordatorios(pagos: ItemPago[], hoy: FechaISO) {
  const hasta = sumarDias(hoy, DIAS_RECORDATORIO);
  const vigentes = pagos
    .filter((p) => p.urgencia !== "pagado" && p.vencimiento && p.vencimiento <= hasta)
    .sort((a, b) => a.vencimiento!.localeCompare(b.vencimiento!) || a.clave.localeCompare(b.clave));
  return {
    vencidos: vigentes.filter((p) => p.vencimiento! < hoy),
    proximos: vigentes.filter((p) => p.vencimiento! >= hoy),
    hasta,
  };
}

export function mensajeVencimiento(vencimiento: FechaISO, hoy: FechaISO): string {
  const dias = diferenciaDias(hoy, vencimiento);
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Vence mañana";
  if (dias > 1) return `Vence en ${dias} días`;
  return `Vencido hace ${-dias} día${dias < -1 ? "s" : ""}`;
}
