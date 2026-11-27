import { periodoDe, sumarPeriodo, type FechaISO, type Periodo } from "./fechas";
import { estadoEfectivo, type FrecuenciaGastoFijo, type GastoFijo, type Movimiento } from "./tipos";

export interface DefinicionFrecuencia {
  valor: FrecuenciaGastoFijo;
  etiqueta: string;
  detalle: string;
  meses: number;
}

export const FRECUENCIAS_GASTO_FIJO: readonly DefinicionFrecuencia[] = [
  { valor: "mensual", etiqueta: "Mensual", detalle: "Cada mes", meses: 1 },
  { valor: "bimestral", etiqueta: "Bimestral", detalle: "Cada 2 meses", meses: 2 },
  { valor: "trimestral", etiqueta: "Trimestral", detalle: "Cada 3 meses", meses: 3 },
  { valor: "semestral", etiqueta: "Semestral", detalle: "Cada 6 meses", meses: 6 },
  { valor: "anual", etiqueta: "Anual", detalle: "Cada 12 meses", meses: 12 },
] as const;

export const VALORES_FRECUENCIA = ["mensual", "bimestral", "trimestral", "semestral", "anual"] as const satisfies readonly FrecuenciaGastoFijo[];

const POR_VALOR = new Map<FrecuenciaGastoFijo, DefinicionFrecuencia>(
  FRECUENCIAS_GASTO_FIJO.map((f) => [f.valor, f]),
);

export function normalizarFrecuencia(valor?: string | null): FrecuenciaGastoFijo {
  if (valor && POR_VALOR.has(valor as FrecuenciaGastoFijo)) {
    return valor as FrecuenciaGastoFijo;
  }
  return "mensual";
}

export function mesesDeFrecuencia(frecuencia: FrecuenciaGastoFijo): number {
  return POR_VALOR.get(frecuencia)?.meses ?? 1;
}

export function etiquetaFrecuencia(frecuencia: FrecuenciaGastoFijo): string {
  return POR_VALOR.get(frecuencia)?.etiqueta ?? "Mensual";
}

export function montoMensualEquivalente(monto: number, frecuencia: FrecuenciaGastoFijo): number {
  const meses = mesesDeFrecuencia(frecuencia);
  return Math.round((monto / meses) * 100) / 100;
}

export function resumirGastosFijos(
  gastos: Pick<GastoFijo, "monto" | "frecuencia" | "activo">[],
): { totalMensual: number; activos: number; inactivos: number } {
  let total = 0;
  let activos = 0;
  let inactivos = 0;
  for (const g of gastos) {
    if (g.activo) {
      activos += 1;
      total += montoMensualEquivalente(g.monto, normalizarFrecuencia(g.frecuencia));
    } else {
      inactivos += 1;
    }
  }
  return {
    totalMensual: Math.round(total * 100) / 100,
    activos,
    inactivos,
  };
}

function diferenciaMeses(desdePeriodo: Periodo, hastaPeriodo: Periodo): number {
  const [y1, m1] = desdePeriodo.split("-").map(Number);
  const [y2, m2] = hastaPeriodo.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

/** RF12: indica si un gasto fijo corresponde generarse en `periodo` según `fecha_inicio` y `frecuencia`. */
export function correspondeEnPeriodo(
  fechaInicio: FechaISO,
  periodo: Periodo,
  frecuencia: FrecuenciaGastoFijo,
): boolean {
  const diff = diferenciaMeses(periodoDe(fechaInicio), periodo);
  if (diff < 0) return false;
  return diff % mesesDeFrecuencia(frecuencia) === 0;
}

/** RF12: primer periodo >= `desdePeriodo` en que aplica el gasto fijo según su frecuencia. */
export function proximoPeriodoAplicable(
  fechaInicio: FechaISO,
  desdePeriodo: Periodo,
  frecuencia: FrecuenciaGastoFijo,
): Periodo {
  const inicio = periodoDe(fechaInicio);
  const diff = diferenciaMeses(inicio, desdePeriodo);
  if (diff <= 0) return inicio;
  const paso = mesesDeFrecuencia(frecuencia);
  const resto = diff % paso;
  return resto === 0 ? desdePeriodo : sumarPeriodo(desdePeriodo, paso - resto);
}

export interface ResumenGeneracionMes {
  corresponden: number;
  generados: number;
  sinGenerar: number;
  pendientes: number;
  vencidos: number;
  pagados: number;
  noCorresponden: number;
  montoPendiente: number;
  montoPagado: number;
}

/** RF12: resume el estado de generación y pago de los gastos fijos activos para un periodo. */
export function resumirEstadoPeriodoGastosFijos(
  gastos: Pick<GastoFijo, "id" | "monto" | "frecuencia" | "activo" | "fecha_inicio">[],
  movimientosPorGastoFijoId: Map<string, Pick<Movimiento, "monto" | "estado" | "fecha_vencimiento">>,
  periodo: Periodo,
  hoy: FechaISO,
): ResumenGeneracionMes {
  const r: ResumenGeneracionMes = {
    corresponden: 0,
    generados: 0,
    sinGenerar: 0,
    pendientes: 0,
    vencidos: 0,
    pagados: 0,
    noCorresponden: 0,
    montoPendiente: 0,
    montoPagado: 0,
  };

  for (const g of gastos) {
    if (!g.activo) continue;
    const freq = normalizarFrecuencia(g.frecuencia);
    const mov = movimientosPorGastoFijoId.get(g.id);
    const aplica = correspondeEnPeriodo(g.fecha_inicio, periodo, freq);

    if (!aplica && !mov) {
      r.noCorresponden += 1;
      continue;
    }

    r.corresponden += 1;
    if (!mov) {
      r.sinGenerar += 1;
      continue;
    }

    r.generados += 1;
    const est = estadoEfectivo(mov, hoy);
    if (est === "pagado" || est === "auto") {
      r.pagados += 1;
      r.montoPagado += mov.monto;
    } else {
      r.pendientes += 1;
      if (est === "vencido") r.vencidos += 1;
      r.montoPendiente += mov.monto;
    }
  }

  r.montoPendiente = Math.round(r.montoPendiente * 100) / 100;
  r.montoPagado = Math.round(r.montoPagado * 100) / 100;
  return r;
}
