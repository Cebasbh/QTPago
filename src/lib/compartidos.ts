import type { DivisionGastoCompartido, IntegranteHogar, ModoDivisionGasto } from "./tipos";

export interface DivisionCalculada {
  integrante_id: string;
  monto: number;
  porcentaje: number;
}

export interface ResultadoDivision {
  ok: boolean;
  error?: string;
  divisiones: DivisionCalculada[];
  sumaMontos: number;
  diferenciaMonto: number;
  sumaPorcentajes: number;
  diferenciaPorcentaje: number;
}

function aCentavos(n: number): number {
  return Math.round(n * 100);
}

function deCentavos(c: number): number {
  return Math.round(c) / 100;
}

function tieneMasDeDosDecimales(n: number): boolean {
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6;
}

/**
 * Reparte `totalCentavos` proporcionalmente a `pesos` usando el método del resto mayor
 * (Hamilton / largest remainder), garantizando que la suma de enteros sea exactamente `totalCentavos`.
 */
function repartirCentavosExacto(totalCentavos: number, pesos: number[]): number[] {
  const sumaPesos = pesos.reduce((s, p) => s + p, 0);
  if (sumaPesos <= 0 || pesos.length === 0) return pesos.map(() => 0);

  const exactos = pesos.map((p) => (totalCentavos * p) / sumaPesos);
  const pisos = exactos.map((x) => Math.floor(x));
  let faltan = totalCentavos - pisos.reduce((s, x) => s + x, 0);

  const orden = exactos
    .map((x, idx) => ({ idx, resto: x - pisos[idx] }))
    .sort((a, b) => b.resto - a.resto || a.idx - b.idx);

  for (let i = 0; i < orden.length && faltan > 0; i += 1) {
    pisos[orden[i].idx] += 1;
    faltan -= 1;
  }
  return pisos;
}

/** RF15: divide el monto total en partes iguales (ajustando centavos exactos para cuadrar al 100%). */
export function dividirEnPartesIguales(
  montoTotal: number,
  integranteIds: string[],
): DivisionCalculada[] {
  if (integranteIds.length === 0 || !Number.isFinite(montoTotal) || montoTotal <= 0) return [];
  const pesos = integranteIds.map(() => 1);
  const montosCts = repartirCentavosExacto(aCentavos(montoTotal), pesos);
  const pctsCts = repartirCentavosExacto(10000, pesos);
  return integranteIds.map((integrante_id, i) => ({
    integrante_id,
    monto: deCentavos(montosCts[i]),
    porcentaje: deCentavos(pctsCts[i]),
  }));
}

/** RF15: valida y arma divisiones por monto verificando que la suma coincida exactamente con `montoTotal`. */
export function calcularDivisionPorMonto(
  montoTotal: number,
  entradas: { integrante_id: string; monto: number }[],
): ResultadoDivision {
  const vacio: ResultadoDivision = {
    ok: false,
    divisiones: [],
    sumaMontos: 0,
    diferenciaMonto: Number.isFinite(montoTotal) ? Math.round(montoTotal * 100) / 100 : 0,
    sumaPorcentajes: 0,
    diferenciaPorcentaje: 100,
  };

  if (!Number.isFinite(montoTotal) || montoTotal <= 0 || tieneMasDeDosDecimales(montoTotal)) {
    return { ...vacio, error: "El monto total debe ser mayor a 0 con como máximo 2 decimales." };
  }
  if (entradas.length === 0) {
    return { ...vacio, error: "Incluye al menos un integrante en la división." };
  }

  const vistos = new Set<string>();
  const centavosPorFila: number[] = [];
  for (const e of entradas) {
    if (vistos.has(e.integrante_id)) {
      return { ...vacio, error: "No se puede repetir el mismo integrante en la división." };
    }
    vistos.add(e.integrante_id);
    if (!Number.isFinite(e.monto) || e.monto < 0 || tieneMasDeDosDecimales(e.monto)) {
      return { ...vacio, error: "Cada monto debe ser mayor o igual a 0 con máximo 2 decimales." };
    }
    centavosPorFila.push(aCentavos(e.monto));
  }

  const totalCts = aCentavos(montoTotal);
  const sumaCts = centavosPorFila.reduce((s, c) => s + c, 0);
  const difCts = totalCts - sumaCts;

  const pctsCts = sumaCts > 0 ? repartirCentavosExacto(10000, centavosPorFila) : entradas.map(() => 0);
  const divisiones: DivisionCalculada[] = entradas.map((e, i) => ({
    integrante_id: e.integrante_id,
    monto: deCentavos(centavosPorFila[i]),
    porcentaje: deCentavos(pctsCts[i]),
  }));

  if (difCts !== 0) {
    const absDif = deCentavos(Math.abs(difCts)).toFixed(2);
    return {
      ok: false,
      error:
        difCts > 0
          ? `La suma de las divisiones no coincide con el monto total: faltan ${absDif}.`
          : `La suma de las divisiones excede el monto total en ${absDif}.`,
      divisiones,
      sumaMontos: deCentavos(sumaCts),
      diferenciaMonto: deCentavos(difCts),
      sumaPorcentajes: deCentavos(pctsCts.reduce((s, c) => s + c, 0)),
      diferenciaPorcentaje: deCentavos(10000 - pctsCts.reduce((s, c) => s + c, 0)),
    };
  }

  return {
    ok: true,
    divisiones,
    sumaMontos: deCentavos(sumaCts),
    diferenciaMonto: 0,
    sumaPorcentajes: 100,
    diferenciaPorcentaje: 0,
  };
}

/** RF15: valida y arma divisiones por porcentaje verificando 100% exacto y suma de montos igual a `montoTotal`. */
export function calcularDivisionPorPorcentaje(
  montoTotal: number,
  entradas: { integrante_id: string; porcentaje: number }[],
): ResultadoDivision {
  const vacio: ResultadoDivision = {
    ok: false,
    divisiones: [],
    sumaMontos: 0,
    diferenciaMonto: Number.isFinite(montoTotal) ? Math.round(montoTotal * 100) / 100 : 0,
    sumaPorcentajes: 0,
    diferenciaPorcentaje: 100,
  };

  if (!Number.isFinite(montoTotal) || montoTotal <= 0 || tieneMasDeDosDecimales(montoTotal)) {
    return { ...vacio, error: "El monto total debe ser mayor a 0 con como máximo 2 decimales." };
  }
  if (entradas.length === 0) {
    return { ...vacio, error: "Incluye al menos un integrante en la división." };
  }

  const vistos = new Set<string>();
  const pctsCts: number[] = [];
  for (const e of entradas) {
    if (vistos.has(e.integrante_id)) {
      return { ...vacio, error: "No se puede repetir el mismo integrante en la división." };
    }
    vistos.add(e.integrante_id);
    if (!Number.isFinite(e.porcentaje) || e.porcentaje < 0 || e.porcentaje > 100 || tieneMasDeDosDecimales(e.porcentaje)) {
      return { ...vacio, error: "Cada porcentaje debe estar entre 0% y 100% con máximo 2 decimales." };
    }
    pctsCts.push(aCentavos(e.porcentaje));
  }

  const sumaPctCts = pctsCts.reduce((s, c) => s + c, 0);
  const difPctCts = 10000 - sumaPctCts;
  const totalCts = aCentavos(montoTotal);

  if (difPctCts !== 0) {
    const montosPrelim = pctsCts.map((p) => Math.round((totalCts * p) / 10000));
    const sumaPrelim = montosPrelim.reduce((s, c) => s + c, 0);
    const absDif = deCentavos(Math.abs(difPctCts)).toFixed(2);
    return {
      ok: false,
      error:
        difPctCts > 0
          ? `Los porcentajes deben sumar 100%: faltan ${absDif}%.`
          : `Los porcentajes exceden el 100% en ${absDif}%.`,
      divisiones: entradas.map((e, i) => ({
        integrante_id: e.integrante_id,
        monto: deCentavos(montosPrelim[i]),
        porcentaje: deCentavos(pctsCts[i]),
      })),
      sumaMontos: deCentavos(sumaPrelim),
      diferenciaMonto: deCentavos(totalCts - sumaPrelim),
      sumaPorcentajes: deCentavos(sumaPctCts),
      diferenciaPorcentaje: deCentavos(difPctCts),
    };
  }

  const montosCts = repartirCentavosExacto(totalCts, pctsCts);
  const divisiones: DivisionCalculada[] = entradas.map((e, i) => ({
    integrante_id: e.integrante_id,
    monto: deCentavos(montosCts[i]),
    porcentaje: deCentavos(pctsCts[i]),
  }));

  return {
    ok: true,
    divisiones,
    sumaMontos: deCentavos(totalCts),
    diferenciaMonto: 0,
    sumaPorcentajes: 100,
    diferenciaPorcentaje: 0,
  };
}

export function etiquetaModoDivision(modo: ModoDivisionGasto): string {
  return modo === "porcentaje" ? "Por porcentaje" : "Por monto";
}

export interface ResumenAporteIntegrante {
  integrante_id: string;
  nombre: string;
  total: number;
  cantidadGastos: number;
}

/** RF15: suma cuánto corresponde en total a cada integrante a través de los gastos compartidos del hogar. */
export function resumirAportesPorIntegrante(
  integrantes: Pick<IntegranteHogar, "id" | "nombre">[],
  divisiones: Pick<DivisionGastoCompartido, "integrante_id" | "monto">[],
): ResumenAporteIntegrante[] {
  const mapa = new Map<string, ResumenAporteIntegrante>(
    integrantes.map((i) => [i.id, { integrante_id: i.id, nombre: i.nombre, total: 0, cantidadGastos: 0 }]),
  );

  for (const d of divisiones) {
    const fila = mapa.get(d.integrante_id);
    if (!fila) continue;
    fila.total = Math.round((fila.total + d.monto) * 100) / 100;
    if (d.monto > 0) fila.cantidadGastos += 1;
  }

  return [...mapa.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
}
