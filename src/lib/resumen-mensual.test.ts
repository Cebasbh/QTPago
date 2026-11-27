import { describe, expect, it } from "vitest";
import { esGastoFijo, porcentajesEnteros, resumirMes, type GrupoGasto, type MovimientoDelMes } from "./resumen-mensual";
import type { Categoria, MetodoPago } from "./tipos";

// Conjunto de prueba del resumen mensual: 14 movimientos de octubre a diciembre de 2026 con varias categorías y
// métodos de pago, ingresos, gastos fijos (los que generan «Alquiler» y «Netflix») y gastos variables, con días en
// el borde del mes. Los esperados se calcularon aparte, en céntimos.
const categoria = (nombre: string, tipo: "gasto" | "ingreso", color: string): Categoria => ({ id: `cat-${nombre}`, nombre, tipo, color, activo: true });
const CATEGORIAS: Categoria[] = [
  categoria("Alimentación", "gasto", "#f97316"),
  categoria("Transporte", "gasto", "#0ea5e9"),
  categoria("Vivienda", "gasto", "#8b5cf6"),
  categoria("Salud", "gasto", "#ef4444"),
  categoria("Entretenimiento", "gasto", "#ec4899"),
  categoria("Educación", "gasto", "#6366f1"),
  categoria("Sueldo", "ingreso", "#16a34a"),
  categoria("Otros ingresos", "ingreso", "#65a30d"),
];
const metodo = (nombre: string, tipo: MetodoPago["tipo"]): MetodoPago => ({ id: `met-${nombre}`, nombre, tipo, tarjeta_id: null, activo: true });
const METODOS: MetodoPago[] = [metodo("Efectivo", "efectivo"), metodo("Tarjeta de débito", "debito"), metodo("Yape / Plin", "billetera")];

type Fila = [fecha: string, tipo: "gasto" | "ingreso", categoria: string, metodo: string | null, gastoFijo: string | null, monto: number];
const FILAS: Fila[] = [
  ["2026-10-01", "gasto", "Vivienda", "Tarjeta de débito", "Alquiler", 900],
  ["2026-10-15", "gasto", "Entretenimiento", null, "Netflix", 44.9],
  ["2026-10-05", "gasto", "Alimentación", "Efectivo", null, 120.5],
  ["2026-10-20", "gasto", "Transporte", "Yape / Plin", null, 35],
  ["2026-10-31", "gasto", "Salud", "Tarjeta de débito", null, 80],
  ["2026-10-30", "ingreso", "Sueldo", null, null, 3500],
  ["2026-11-10", "ingreso", "Otros ingresos", "Efectivo", null, 250],
  ["2026-11-01", "gasto", "Vivienda", "Tarjeta de débito", "Alquiler", 900],
  ["2026-11-15", "gasto", "Entretenimiento", null, "Netflix", 44.9],
  ["2026-11-01", "gasto", "Alimentación", "Efectivo", null, 45.1],
  ["2026-11-12", "gasto", "Alimentación", "Tarjeta de débito", null, 210.2],
  ["2026-11-18", "gasto", "Transporte", "Yape / Plin", null, 60],
  ["2026-11-30", "gasto", "Educación", "Yape / Plin", null, 140],
  ["2026-12-01", "gasto", "Alimentación", "Efectivo", null, 99.99],
];
const movimiento = ([fecha, tipo, cat, met, fijo, monto]: Fila): MovimientoDelMes & { fecha: string } => ({
  fecha,
  tipo,
  monto,
  moneda_codigo: "PEN",
  categoria_id: `cat-${cat}`,
  metodo_pago_id: met ? `met-${met}` : null,
  gasto_fijo_id: fijo ? `gf-${fijo}` : null,
  periodo: fijo ? fecha.slice(0, 7) : null,
});
const MOVIMIENTOS = FILAS.map(movimiento);
/** Un gasto variable cualquiera (el almuerzo del 1 de noviembre), para armar casos propios. */
const GASTO = MOVIMIENTOS.find((m) => m.fecha === "2026-11-01" && m.categoria_id === "cat-Alimentación")!;
/** Lo que trae la consulta de la pantalla: los movimientos con fecha dentro del mes. */
const delMes = (periodo: string) => MOVIMIENTOS.filter((m) => m.fecha.startsWith(`${periodo}-`));
const resumen = (periodo: string) => resumirMes(delMes(periodo), "PEN", CATEGORIAS, METODOS);
const ver = (grupos: GrupoGasto[]) => grupos.map((g) => `${g.nombre} ${g.total.toFixed(2)} ${g.porcentaje}%`);
const centimos = (n: number) => Math.round(n * 100);

describe("Resumen mensual · cálculo", () => {
  it("cada mes da por categoría, por método de pago y por tipo de gasto los totales y porcentajes esperados", () => {
    const esperados = {
      "2026-10": {
        totales: { gastos: 1180.4, ingresos: 3500, balance: 2319.6 },
        categoria: ["Vivienda 900.00 76%", "Alimentación 120.50 10%", "Salud 80.00 7%", "Entretenimiento 44.90 4%", "Transporte 35.00 3%"],
        metodo: ["Tarjeta de débito 980.00 83%", "Efectivo 120.50 10%", "Sin método de pago 44.90 4%", "Yape / Plin 35.00 3%"],
        tipo: ["Gastos fijos 944.90 80%", "Gastos variables 235.50 20%"],
      },
      "2026-11": {
        totales: { gastos: 1400.2, ingresos: 250, balance: -1150.2 },
        categoria: ["Vivienda 900.00 64%", "Alimentación 255.30 18%", "Educación 140.00 10%", "Transporte 60.00 5%", "Entretenimiento 44.90 3%"],
        metodo: ["Tarjeta de débito 1110.20 80%", "Yape / Plin 200.00 14%", "Efectivo 45.10 3%", "Sin método de pago 44.90 3%"],
        tipo: ["Gastos fijos 944.90 67%", "Gastos variables 455.30 33%"],
      },
      "2026-12": {
        totales: { gastos: 99.99, ingresos: 0, balance: -99.99 },
        categoria: ["Alimentación 99.99 100%"],
        metodo: ["Efectivo 99.99 100%"],
        tipo: ["Gastos fijos 0.00 0%", "Gastos variables 99.99 100%"],
      },
    };
    for (const [periodo, e] of Object.entries(esperados)) {
      const r = resumen(periodo);
      expect({ gastos: r.gastos, ingresos: r.ingresos, balance: r.balance }, periodo).toEqual(e.totales);
      expect(ver(r.porCategoria), periodo).toEqual(e.categoria);
      expect(ver(r.porMetodo), periodo).toEqual(e.metodo);
      expect(ver(r.fijosYVariables), periodo).toEqual(e.tipo);
    }
  });

  it("en cada resumen los grupos suman el total de gastos del mes y los porcentajes suman 100", () => {
    for (const periodo of ["2026-10", "2026-11", "2026-12"]) {
      const r = resumen(periodo);
      for (const grupos of [r.porCategoria, r.porMetodo, r.fijosYVariables]) {
        expect(grupos.reduce((s, g) => s + centimos(g.total), 0), periodo).toBe(centimos(r.gastos));
        expect(grupos.reduce((s, g) => s + g.porcentaje, 0), periodo).toBe(100);
      }
    }
  });

  it("los ingresos no cuentan como gasto aunque tengan método de pago", () => {
    const r = resumen("2026-11");
    const nombres = [...r.porCategoria, ...r.porMetodo].map((g) => g.nombre);
    expect(nombres).not.toContain("Otros ingresos");
    expect(r.porMetodo.find((g) => g.nombre === "Efectivo")?.total).toBe(45.1);
    expect(r.gastos).toBe(1400.2);
  });

  it("un gasto que generó un gasto fijo sigue siendo fijo aunque el gasto fijo se haya eliminado", () => {
    expect(esGastoFijo({ gasto_fijo_id: "gf-Alquiler", periodo: "2026-10" })).toBe(true);
    expect(esGastoFijo({ gasto_fijo_id: null, periodo: "2026-10" })).toBe(true);
    expect(esGastoFijo({ gasto_fijo_id: null, periodo: null })).toBe(false);
    // Así queda en la BD el alquiler de octubre si se elimina el gasto fijo «Alquiler».
    const huerfano = delMes("2026-10").map((m) => (m.gasto_fijo_id === "gf-Alquiler" ? { ...m, gasto_fijo_id: null } : m));
    expect(ver(resumirMes(huerfano, "PEN", CATEGORIAS, METODOS).fijosYVariables)).toEqual(["Gastos fijos 944.90 80%", "Gastos variables 235.50 20%"]);
  });

  it("suma en céntimos: los totales son exactos aunque los montos tengan decimales", () => {
    const r = resumirMes([0.1, 0.2, 45.1, 210.2].map((monto) => ({ ...GASTO, monto })), "PEN", CATEGORIAS, METODOS);
    expect(r.gastos).toBe(255.6);
    expect(r.porCategoria[0].total).toBe(255.6);
  });

  it("los porcentajes son enteros que suman 100 por el resto mayor; en empate van al de mayor monto y luego al primero", () => {
    expect(porcentajesEnteros([10000, 10000, 10000])).toEqual([34, 33, 33]);
    expect(porcentajesEnteros([1250, 1250, 7500])).toEqual([13, 12, 75]);
    expect(porcentajesEnteros([6000, 4510, 4490])).toEqual([40, 30, 30]);
    expect(porcentajesEnteros([1, 0])).toEqual([100, 0]);
    expect(porcentajesEnteros([0, 0])).toEqual([0, 0]);
    expect(porcentajesEnteros([])).toEqual([]);
  });

  it("los grupos van de mayor a menor monto y, si empatan, por nombre", () => {
    const r = resumirMes(
      [
        { ...GASTO, categoria_id: "cat-Transporte", monto: 50 },
        { ...GASTO, categoria_id: "cat-Salud", monto: 50 },
        { ...GASTO, categoria_id: "cat-Educación", monto: 80 },
      ],
      "PEN",
      CATEGORIAS,
      METODOS,
    );
    expect(ver(r.porCategoria)).toEqual(["Educación 80.00 44%", "Salud 50.00 28%", "Transporte 50.00 28%"]);
  });

  it("un mes sin movimientos no tiene grupos y sus totales son cero", () => {
    const r = resumen("2027-01");
    expect(r).toEqual({ ingresos: 0, gastos: 0, balance: 0, porCategoria: [], porMetodo: [], fijosYVariables: [], enOtraMoneda: 0 });
  });

  it("un movimiento en otra moneda no se suma a ningún total y se cuenta aparte", () => {
    const enDolares = { ...GASTO, moneda_codigo: "USD", monto: 500 };
    const r = resumirMes([...delMes("2026-11"), enDolares], "PEN", CATEGORIAS, METODOS);
    expect(r.gastos).toBe(1400.2);
    expect(r.enOtraMoneda).toBe(1);
  });
});
