import "server-only";
import { requerirUsuario } from "./supabase/server";
import { resumirDeuda, type ResumenDeuda } from "./finanzas";
import type { FechaISO } from "./fechas";

export interface CuotaConTarjeta {
  id: string;
  compra_id: string;
  numero: number;
  fecha_vencimiento: FechaISO;
  capital: number;
  interes: number;
  monto: number;
  estado: "pendiente" | "pagada";
  fecha_pago: FechaISO | null;
  tarjeta_id: string;
  descripcion: string;
  numero_cuotas: number;
}

/** Cuotas (opcionalmente filtradas) con los datos de su compra y tarjeta. */
export async function obtenerCuotas(filtro: {
  estado?: "pendiente" | "pagada";
  tarjetaId?: string;
  desde?: FechaISO;
  hasta?: FechaISO;
  incluirVencidasAntesDe?: FechaISO;
  pagoDesde?: FechaISO;
  pagoHasta?: FechaISO;
}): Promise<CuotaConTarjeta[]> {
  const { supabase } = await requerirUsuario();
  let q = supabase
    .from("cuotas")
    .select("id, compra_id, numero, fecha_vencimiento, capital, interes, monto, estado, fecha_pago, compras_cuotas!inner(tarjeta_id, descripcion, numero_cuotas)")
    .order("fecha_vencimiento")
    .order("numero")
    .order("id");
  if (filtro.estado) q = q.eq("estado", filtro.estado);
  if (filtro.tarjetaId) q = q.eq("compras_cuotas.tarjeta_id", filtro.tarjetaId);
  if (filtro.desde) {
    q = filtro.incluirVencidasAntesDe
      ? q.or(`fecha_vencimiento.gte.${filtro.desde},fecha_vencimiento.lt.${filtro.incluirVencidasAntesDe}`)
      : q.gte("fecha_vencimiento", filtro.desde);
  }
  if (filtro.hasta) q = q.lte("fecha_vencimiento", filtro.hasta);
  if (filtro.pagoDesde) q = q.gte("fecha_pago", filtro.pagoDesde);
  if (filtro.pagoHasta) q = q.lte("fecha_pago", filtro.pagoHasta);
  const filas = [];
  const tamano = 500;
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await q.range(desde, desde + tamano - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if ((data?.length ?? 0) < tamano) break;
  }
  return filas.map((c) => {
    const cc = c.compras_cuotas as unknown as { tarjeta_id: string; descripcion: string; numero_cuotas: number };
    return {
      id: c.id,
      compra_id: c.compra_id,
      numero: c.numero,
      fecha_vencimiento: c.fecha_vencimiento,
      capital: Number(c.capital),
      interes: Number(c.interes),
      monto: Number(c.monto),
      estado: c.estado,
      fecha_pago: c.fecha_pago,
      tarjeta_id: cc.tarjeta_id,
      descripcion: cc.descripcion,
      numero_cuotas: cc.numero_cuotas,
    };
  });
}

export interface PagoTarjeta {
  tarjeta_id: string;
  fecha_vencimiento: FechaISO;
  monto: number;
  cuotas: CuotaConTarjeta[];
}

/** Agrupa cuotas por tarjeta + fecha de vencimiento (= un estado de cuenta a pagar). */
export function agruparPorVencimiento(cuotas: CuotaConTarjeta[]): PagoTarjeta[] {
  const mapa = new Map<string, PagoTarjeta>();
  for (const c of cuotas) {
    const k = `${c.tarjeta_id}|${c.fecha_vencimiento}`;
    const g = mapa.get(k) ?? { tarjeta_id: c.tarjeta_id, fecha_vencimiento: c.fecha_vencimiento, monto: 0, cuotas: [] };
    g.monto = Math.round((g.monto + c.monto) * 100) / 100;
    g.cuotas.push(c);
    mapa.set(k, g);
  }
  return [...mapa.values()].sort((a, b) => a.fecha_vencimiento.localeCompare(b.fecha_vencimiento));
}

export function deudaPorTarjeta(pendientes: CuotaConTarjeta[]): Map<string, ResumenDeuda> {
  const grupos = new Map<string, CuotaConTarjeta[]>();
  for (const c of pendientes) grupos.set(c.tarjeta_id, [...(grupos.get(c.tarjeta_id) ?? []), c]);
  return new Map([...grupos.entries()].map(([k, v]) => [k, resumirDeuda(v)]));
}
