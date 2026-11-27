import type { FrecuenciaGastoFijo, GastoFijo } from "./tipos";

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
