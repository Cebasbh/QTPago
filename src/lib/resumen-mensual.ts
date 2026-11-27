// Resumen de la pantalla de inicio para cualquier periodo, armado con las sumas que entrega la base de datos (función
// resumen_periodo, supabase/migrations/0005_resumen_periodo.sql): totales y saldos, gastos por categoría, por método de
// pago y fijos frente a variables, y la tabla mes a mes o año a año. Las reglas de qué cuenta (la moneda de la cuenta,
// todos los estados, una compra en cuotas una vez, el gasto fijo por su periodo) están en esa función.
// Trabaja en céntimos enteros para que los grupos den exactamente el total (0.1 + 0.2 no da 0.3 con decimales).
import { fechaCorta, nombrePeriodo, periodoDe, rangoPeriodo, type FechaISO, type Periodo } from "./fechas";
import { hrefAnio, hrefMes, type PeriodoResumen } from "./periodo-resumen";
import type { Categoria, MetodoPago, TipoMetodo } from "./tipos";

/** Un renglón de un resumen: el total del grupo y su parte del gasto del periodo, en un porcentaje entero. */
export interface GrupoGasto {
  clave: string;
  nombre: string;
  color: string;
  total: number;
  porcentaje: number;
}

export interface SumaMes {
  mes: Periodo;
  ingresos: number;
  gastos: number;
}

/** Lo que devuelve resumen_periodo, con los montos en la moneda de la cuenta. */
export interface SumasPeriodo {
  saldo_anterior: number;
  saldo_hoy: number;
  ingresos: number;
  gastos: number;
  gastos_fijos: number;
  primera_fecha: FechaISO | null;
  ultima_fecha: FechaISO | null;
  en_otra_moneda: number;
  por_categoria: { id: string; total: number }[];
  por_metodo: { id: string | null; total: number }[];
  por_mes: SumaMes[];
}

export interface ResumenPeriodo {
  ingresos: number;
  gastos: number;
  balance: number;
  /** Saldo de todo lo anterior al primer día del periodo. */
  saldoAnterior: number;
  /** Saldo anterior + ingresos − gastos del periodo. */
  saldoCierre: number;
  /** Saldo de todo lo registrado hasta hoy: no depende del periodo. */
  saldoActual: number;
  porCategoria: GrupoGasto[];
  porMetodo: GrupoGasto[];
  /** Gastos fijos y gastos variables, en ese orden; vacío si el periodo no tiene gastos. */
  fijosYVariables: GrupoGasto[];
  /** Movimientos del periodo en una moneda distinta de la de la cuenta: no se suman, porque no hay conversión. */
  enOtraMoneda: number;
  /** Primer y último movimiento de la cuenta, en su moneda. */
  primeraFecha: FechaISO | null;
  ultimaFecha: FechaISO | null;
  porMes: SumaMes[];
}

export const SIN_METODO = "Sin método de pago";
const SIN_CATEGORIA = "Sin categoría";
const CLAVE_SIN_METODO = "sin-metodo";
const COLOR_NEUTRO = "#94a3b8";
const COLOR_SIN_METODO = "#64748b";
const COLOR_METODO: Record<TipoMetodo, string> = {
  efectivo: "#22c55e",
  debito: "#0ea5e9",
  credito: "#f43f5e",
  billetera: "#a855f7",
  transferencia: "#f59e0b",
};
const COLOR_FIJOS = "#a78bfa";
const COLOR_VARIABLES = "#38bdf8";

const aCentimos = (monto: number) => Math.round(monto * 100);
/** El + 0 evita mostrar «-0» cuando un saldo queda en cero. */
const aSoles = (centimos: number) => centimos / 100 + 0;

const numero = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const fecha = (v: unknown): FechaISO | null => (typeof v === "string" && v ? v : null);
const lista = <T>(v: unknown, leer: (x: Record<string, unknown>) => T): T[] =>
  Array.isArray(v) ? v.map((x) => leer((x ?? {}) as Record<string, unknown>)) : [];

/** Lee la respuesta de resumen_periodo; acepta los montos como número o como texto y una lista que falte. */
export function leerSumas(datos: unknown): SumasPeriodo {
  const d = (datos && typeof datos === "object" ? datos : {}) as Record<string, unknown>;
  return {
    saldo_anterior: numero(d.saldo_anterior),
    saldo_hoy: numero(d.saldo_hoy),
    ingresos: numero(d.ingresos),
    gastos: numero(d.gastos),
    gastos_fijos: numero(d.gastos_fijos),
    primera_fecha: fecha(d.primera_fecha),
    ultima_fecha: fecha(d.ultima_fecha),
    en_otra_moneda: numero(d.en_otra_moneda),
    por_categoria: lista(d.por_categoria, (x) => ({ id: String(x.id), total: numero(x.total) })),
    por_metodo: lista(d.por_metodo, (x) => ({ id: typeof x.id === "string" ? x.id : null, total: numero(x.total) })),
    por_mes: lista(d.por_mes, (x) => ({ mes: String(x.mes), ingresos: numero(x.ingresos), gastos: numero(x.gastos) })),
  };
}

/**
 * Porcentajes enteros que suman 100 (método del resto mayor). Cada parte recibe la parte entera de su porcentaje y
 * los puntos que faltan van a las de mayor resto; en empate, a la de mayor monto y luego a la que va primero en la
 * lista. Trabaja con enteros, así que el resultado no depende de errores de redondeo.
 */
export function porcentajesEnteros(centimos: number[]): number[] {
  const total = centimos.reduce((s, c) => s + c, 0);
  if (total <= 0) return centimos.map(() => 0);
  const resto = centimos.map((c) => (c * 100) % total);
  const base = centimos.map((c, i) => (c * 100 - resto[i]) / total);
  const orden = centimos.map((_, i) => i).sort((a, b) => resto[b] - resto[a] || centimos[b] - centimos[a] || a - b);
  let faltan = 100 - base.reduce((s, p) => s + p, 0);
  for (const i of orden) {
    if (faltan <= 0) break;
    base[i] += 1;
    faltan -= 1;
  }
  return base;
}

interface GrupoEnCentimos {
  clave: string;
  nombre: string;
  color: string;
  centimos: number;
}

function conPorcentajes(grupos: GrupoEnCentimos[]): GrupoGasto[] {
  const porcentajes = porcentajesEnteros(grupos.map((g) => g.centimos));
  return grupos.map((g, i) => ({ clave: g.clave, nombre: g.nombre, color: g.color, total: aSoles(g.centimos), porcentaje: porcentajes[i] }));
}

/** Junta las sumas de la misma clave y las ordena de mayor a menor monto (y por nombre si empatan). */
function agrupar(sumas: { clave: string; total: number }[], describir: (clave: string) => { nombre: string; color: string }): GrupoGasto[] {
  const totales = new Map<string, number>();
  for (const s of sumas) totales.set(s.clave, (totales.get(s.clave) ?? 0) + aCentimos(s.total));
  const grupos = [...totales].map(([clave, centimos]) => ({ clave, centimos, ...describir(clave) }));
  grupos.sort((a, b) => b.centimos - a.centimos || a.nombre.localeCompare(b.nombre, "es"));
  return conPorcentajes(grupos);
}

/** Resumen del periodo en la moneda de la cuenta, con los nombres y colores de los catálogos de la cuenta. */
export function armarResumen(s: SumasPeriodo, categorias: Categoria[], metodos: MetodoPago[]): ResumenPeriodo {
  const categoriaPorId = new Map(categorias.map((c) => [c.id, c]));
  const metodoPorId = new Map(metodos.map((m) => [m.id, m]));
  const ingresos = aCentimos(s.ingresos);
  const gastos = aCentimos(s.gastos);
  const anterior = aCentimos(s.saldo_anterior);
  const fijos = aCentimos(s.gastos_fijos);

  const porCategoria = agrupar(
    s.por_categoria.map((g) => ({ clave: g.id, total: g.total })),
    (id) => {
      const c = categoriaPorId.get(id);
      return { nombre: c?.nombre ?? SIN_CATEGORIA, color: c?.color ?? COLOR_NEUTRO };
    },
  );
  // Un gasto sin método, o con un método que ya no está en el catálogo, va a «Sin método de pago».
  const porMetodo = agrupar(
    s.por_metodo.map((g) => ({ clave: g.id && metodoPorId.has(g.id) ? g.id : CLAVE_SIN_METODO, total: g.total })),
    (id) => {
      const m = metodoPorId.get(id);
      return m ? { nombre: m.nombre, color: COLOR_METODO[m.tipo] ?? COLOR_NEUTRO } : { nombre: SIN_METODO, color: COLOR_SIN_METODO };
    },
  );
  const fijosYVariables =
    gastos === 0
      ? []
      : conPorcentajes([
          { clave: "fijos", nombre: "Gastos fijos", color: COLOR_FIJOS, centimos: fijos },
          { clave: "variables", nombre: "Gastos variables", color: COLOR_VARIABLES, centimos: gastos - fijos },
        ]);

  return {
    ingresos: aSoles(ingresos),
    gastos: aSoles(gastos),
    balance: aSoles(ingresos - gastos),
    saldoAnterior: aSoles(anterior),
    saldoCierre: aSoles(anterior + ingresos - gastos),
    saldoActual: aSoles(aCentimos(s.saldo_hoy)),
    porCategoria,
    porMetodo,
    fijosYVariables,
    enOtraMoneda: s.en_otra_moneda,
    primeraFecha: s.primera_fecha,
    ultimaFecha: s.ultima_fecha,
    porMes: s.por_mes,
  };
}

/** Una fila de la tabla mes a mes o año a año. */
export interface FilaPeriodo {
  clave: string;
  nombre: string;
  /** Qué parte del mes o del año entra, cuando un rango lo toma en parte. */
  detalle: string | null;
  href: string;
  ingresos: number;
  gastos: number;
  saldoCierre: number;
  sinMovimientos: boolean;
}

export interface TablaPeriodo {
  agrupacion: "mes" | "anio";
  filas: FilaPeriodo[];
}

/** Un rango de hasta 24 meses se muestra mes a mes; uno más largo, año a año. */
const MESES_EN_TABLA = 24;

const numeroDeMes = (mes: Periodo) => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1;
const mesDeNumero = (n: number): Periodo => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
const diaYMes = (f: FechaISO) => fechaCorta(f).slice(0, 5);

/**
 * Tabla del periodo: los 12 meses de un año, los meses de un rango (o sus años, si pasa de 24 meses) y los años de todo
 * el historial, cada fila con su saldo al cierre a partir del saldo anterior del periodo. Un mes no lleva tabla, y
 * tampoco un rango dentro de un solo mes. Las filas por año van del primer al último año con movimientos de la cuenta.
 */
export function tablaDelPeriodo(periodo: PeriodoResumen, r: ResumenPeriodo): TablaPeriodo | null {
  if (periodo.vista === "mes") return null;
  const todo = periodo.vista === "todo";
  const desde = todo ? r.primeraFecha : periodo.desde;
  const hasta = todo ? r.ultimaFecha : periodo.hasta;
  if (!desde || !hasta) return null;
  const meses = numeroDeMes(periodoDe(hasta)) - numeroDeMes(periodoDe(desde)) + 1;
  const porAnio = todo || meses > MESES_EN_TABLA;
  if (!porAnio && meses < 2) return null;

  const porMes = new Map(r.porMes.map((m) => [m.mes, m]));
  let saldo = aCentimos(r.saldoAnterior);
  const fila = (clave: string, nombre: string, detalle: string | null, href: string, sumas: SumaMes[]): FilaPeriodo => {
    const ingresos = sumas.reduce((t, m) => t + aCentimos(m.ingresos), 0);
    const gastos = sumas.reduce((t, m) => t + aCentimos(m.gastos), 0);
    saldo += ingresos - gastos;
    return { clave, nombre, detalle, href, ingresos: aSoles(ingresos), gastos: aSoles(gastos), saldoCierre: aSoles(saldo), sinMovimientos: sumas.length === 0 };
  };

  if (!porAnio) {
    const filas: FilaPeriodo[] = [];
    // Por número de mes y no por texto: después de diciembre de 9999, «10000-01» quedaría antes que «9999-12».
    for (let n = numeroDeMes(periodoDe(desde)); n <= numeroDeMes(periodoDe(hasta)); n++) {
      const mes = mesDeNumero(n);
      const limites = rangoPeriodo(mes);
      const inicio = desde > limites.desde ? desde : limites.desde;
      const fin = hasta < limites.hasta ? hasta : limites.hasta;
      const parcial = inicio !== limites.desde || fin !== limites.hasta;
      const nombre = periodo.vista === "anio" ? nombrePeriodo(mes).split(" ")[0] : nombrePeriodo(mes);
      const datos = porMes.get(mes);
      filas.push(fila(mes, nombre, parcial ? `del ${Number(inicio.slice(8))} al ${Number(fin.slice(8))}` : null, hrefMes(mes), datos ? [datos] : []));
    }
    return { agrupacion: "mes", filas };
  }

  // Por años: solo los que hay entre el primer y el último movimiento de la cuenta, para que un rango de siglos no
  // dé miles de filas vacías.
  if (!r.primeraFecha || !r.ultimaFecha) return null;
  const desdeAnio = Math.max(Number(desde.slice(0, 4)), Number(r.primeraFecha.slice(0, 4)));
  const hastaAnio = Math.min(Number(hasta.slice(0, 4)), Number(r.ultimaFecha.slice(0, 4)));
  if (desdeAnio > hastaAnio) return null;
  const filas: FilaPeriodo[] = [];
  for (let anio = desdeAnio; anio <= hastaAnio; anio++) {
    const empieza = !todo && desde > `${anio}-01-01`;
    const termina = !todo && hasta < `${anio}-12-31`;
    const detalle =
      empieza && termina ? `del ${diaYMes(desde)} al ${diaYMes(hasta)}` : empieza ? `desde el ${diaYMes(desde)}` : termina ? `hasta el ${diaYMes(hasta)}` : null;
    filas.push(fila(String(anio), String(anio), detalle, hrefAnio(anio), r.porMes.filter((m) => m.mes.startsWith(`${anio}-`))));
  }
  return { agrupacion: "anio", filas };
}
