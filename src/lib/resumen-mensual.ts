// Cálculo del resumen mensual de la pantalla de inicio: totales del mes, gastos por categoría, por método de pago y
// fijos frente a variables. Es una función pura: recibe los movimientos del periodo y los catálogos de la cuenta.
// Suma en céntimos enteros para que los grupos den exactamente el total del mes (0.1 + 0.2 no da 0.3 con decimales).
import type { Categoria, MetodoPago, Movimiento, TipoMetodo } from "./tipos";

/** Un renglón de un resumen: el total del grupo y su parte del gasto del mes, en un porcentaje entero. */
export interface GrupoGasto {
  clave: string;
  nombre: string;
  color: string;
  total: number;
  porcentaje: number;
}

export interface ResumenMensual {
  ingresos: number;
  gastos: number;
  balance: number;
  porCategoria: GrupoGasto[];
  porMetodo: GrupoGasto[];
  /** Gastos fijos y gastos variables, en ese orden; vacío si el mes no tiene gastos. */
  fijosYVariables: GrupoGasto[];
  /** Movimientos en una moneda distinta de la de la cuenta: no se suman, porque no hay conversión. */
  enOtraMoneda: number;
}

export type MovimientoDelMes = Pick<
  Movimiento,
  "tipo" | "monto" | "moneda_codigo" | "categoria_id" | "metodo_pago_id" | "gasto_fijo_id" | "periodo"
>;

export const SIN_METODO = "Sin método de pago";
const SIN_CATEGORIA = "Sin categoría";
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

/**
 * Un gasto es fijo si lo creó la generación mensual de gastos fijos. Se reconoce por su periodo, que la base de datos
 * conserva aunque después se elimine el gasto fijo (solo vacía `gasto_fijo_id`); cualquier otro gasto es variable.
 */
export function esGastoFijo(m: Pick<Movimiento, "gasto_fijo_id" | "periodo">): boolean {
  return m.periodo != null || m.gasto_fijo_id != null;
}

const aCentimos = (monto: number) => Math.round(monto * 100);
const aSoles = (centimos: number) => centimos / 100;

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

/** Suma los gastos por grupo y los ordena de mayor a menor monto (y por nombre si empatan). */
function agrupar(
  gastos: MovimientoDelMes[],
  claveDe: (m: MovimientoDelMes) => string,
  describir: (clave: string) => { nombre: string; color: string },
): GrupoGasto[] {
  const totales = new Map<string, number>();
  for (const m of gastos) {
    const clave = claveDe(m);
    totales.set(clave, (totales.get(clave) ?? 0) + aCentimos(m.monto));
  }
  const grupos = [...totales].map(([clave, centimos]) => ({ clave, centimos, ...describir(clave) }));
  grupos.sort((a, b) => b.centimos - a.centimos || a.nombre.localeCompare(b.nombre, "es"));
  return conPorcentajes(grupos);
}

/**
 * Resumen del mes en la moneda de la cuenta. Cuentan como gasto todos los movimientos de tipo gasto del periodo, en
 * cualquier estado (pagado, pendiente, vencido o con cobro automático); una compra en cuotas cuenta una vez, por su
 * total, en el mes de la compra, porque es un solo movimiento. Los ingresos no entran en ningún resumen de gastos.
 */
export function resumirMes(
  movimientos: MovimientoDelMes[],
  moneda: string,
  categorias: Categoria[],
  metodos: MetodoPago[],
): ResumenMensual {
  const enMoneda = movimientos.filter((m) => m.moneda_codigo === moneda);
  const gastos = enMoneda.filter((m) => m.tipo === "gasto");
  const suma = (lista: MovimientoDelMes[]) => lista.reduce((s, m) => s + aCentimos(m.monto), 0);
  const centimosIngresos = suma(enMoneda.filter((m) => m.tipo === "ingreso"));
  const centimosGastos = suma(gastos);
  const categoriaPorId = new Map(categorias.map((c) => [c.id, c]));
  const metodoPorId = new Map(metodos.map((m) => [m.id, m]));

  const porCategoria = agrupar(
    gastos,
    (m) => m.categoria_id,
    (id) => {
      const c = categoriaPorId.get(id);
      return { nombre: c?.nombre ?? SIN_CATEGORIA, color: c?.color ?? COLOR_NEUTRO };
    },
  );
  const porMetodo = agrupar(
    gastos,
    (m) => (m.metodo_pago_id && metodoPorId.has(m.metodo_pago_id) ? m.metodo_pago_id : "sin-metodo"),
    (id) => {
      const metodo = metodoPorId.get(id);
      return metodo ? { nombre: metodo.nombre, color: COLOR_METODO[metodo.tipo] ?? COLOR_NEUTRO } : { nombre: SIN_METODO, color: COLOR_SIN_METODO };
    },
  );
  const centimosFijos = suma(gastos.filter(esGastoFijo));
  const fijosYVariables =
    centimosGastos === 0
      ? []
      : conPorcentajes([
          { clave: "fijos", nombre: "Gastos fijos", color: COLOR_FIJOS, centimos: centimosFijos },
          { clave: "variables", nombre: "Gastos variables", color: COLOR_VARIABLES, centimos: centimosGastos - centimosFijos },
        ]);

  return {
    ingresos: aSoles(centimosIngresos),
    gastos: aSoles(centimosGastos),
    balance: aSoles(centimosIngresos - centimosGastos),
    porCategoria,
    porMetodo,
    fijosYVariables,
    enOtraMoneda: movimientos.length - enMoneda.length,
  };
}
