import { describe, expect, it } from "vitest";
import { leerPeriodoResumen } from "./periodo-resumen";
import { armarResumen, leerSumas, porcentajesEnteros, tablaDelPeriodo, type GrupoGasto, type SumasPeriodo } from "./resumen-mensual";
import type { Categoria, MetodoPago } from "./tipos";

// El resumen de la pantalla de inicio llega sumado desde la base de datos (función resumen_periodo, probada en
// supabase/tests/bd.test.mjs con el mismo conjunto de prueba). Aquí se prueba lo que hace la app con esas sumas:
// nombres y colores de cada grupo, orden, porcentajes enteros que suman 100, saldos y la tabla mes a mes o año a año.
// Las sumas son las del conjunto de prueba: 14 movimientos de octubre a diciembre de 2026.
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

const VACIAS: SumasPeriodo = {
  saldo_anterior: 0,
  saldo_hoy: 0,
  ingresos: 0,
  gastos: 0,
  gastos_fijos: 0,
  primera_fecha: null,
  ultima_fecha: null,
  en_otra_moneda: 0,
  por_categoria: [],
  por_metodo: [],
  por_mes: [],
};
const sumas = (s: Partial<SumasPeriodo>): SumasPeriodo => ({ ...VACIAS, primera_fecha: "2026-10-01", ultima_fecha: "2026-12-01", saldo_hoy: 1309.4, ...s });
const cat = (nombre: string, total: number) => ({ id: `cat-${nombre}`, total });
const met = (nombre: string | null, total: number) => ({ id: nombre && `met-${nombre}`, total });
const SUMAS: Record<string, SumasPeriodo> = {
  "2026-10": sumas({
    ingresos: 3500,
    gastos: 1180.4,
    gastos_fijos: 944.9,
    por_categoria: [cat("Alimentación", 120.5), cat("Vivienda", 900), cat("Salud", 80), cat("Transporte", 35), cat("Entretenimiento", 44.9)],
    por_metodo: [met("Efectivo", 120.5), met(null, 44.9), met("Tarjeta de débito", 980), met("Yape / Plin", 35)],
    por_mes: [{ mes: "2026-10", ingresos: 3500, gastos: 1180.4 }],
  }),
  "2026-11": sumas({
    saldo_anterior: 2319.6,
    ingresos: 250,
    gastos: 1400.2,
    gastos_fijos: 944.9,
    por_categoria: [cat("Alimentación", 255.3), cat("Vivienda", 900), cat("Educación", 140), cat("Transporte", 60), cat("Entretenimiento", 44.9)],
    por_metodo: [met("Efectivo", 45.1), met(null, 44.9), met("Tarjeta de débito", 1110.2), met("Yape / Plin", 200)],
    por_mes: [{ mes: "2026-11", ingresos: 250, gastos: 1400.2 }],
  }),
  "2026-12": sumas({
    saldo_anterior: 1169.4,
    gastos: 99.99,
    por_categoria: [cat("Alimentación", 99.99)],
    por_metodo: [met("Efectivo", 99.99)],
    por_mes: [{ mes: "2026-12", ingresos: 0, gastos: 99.99 }],
  }),
};
const resumen = (s: SumasPeriodo) => armarResumen(s, CATEGORIAS, METODOS);
const ver = (grupos: GrupoGasto[]) => grupos.map((g) => `${g.nombre} ${g.total.toFixed(2)} ${g.porcentaje}%`);
const centimos = (n: number) => Math.round(n * 100);
const HOY = "2026-11-26";

describe("Resumen del periodo · grupos y porcentajes", () => {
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
    for (const [mes, e] of Object.entries(esperados)) {
      const r = resumen(SUMAS[mes]);
      expect({ gastos: r.gastos, ingresos: r.ingresos, balance: r.balance }, mes).toEqual(e.totales);
      expect(ver(r.porCategoria), mes).toEqual(e.categoria);
      expect(ver(r.porMetodo), mes).toEqual(e.metodo);
      expect(ver(r.fijosYVariables), mes).toEqual(e.tipo);
    }
  });

  it("en cada resumen los grupos suman el gasto del periodo y los porcentajes suman 100", () => {
    for (const [mes, s] of Object.entries(SUMAS)) {
      const r = resumen(s);
      for (const grupos of [r.porCategoria, r.porMetodo, r.fijosYVariables]) {
        expect(grupos.reduce((t, g) => t + centimos(g.total), 0), mes).toBe(centimos(r.gastos));
        expect(grupos.reduce((t, g) => t + g.porcentaje, 0), mes).toBe(100);
      }
    }
  });

  it("los gastos sin método y los de un método que ya no existe van juntos en «Sin método de pago»", () => {
    const r = resumen(sumas({ gastos: 60, por_categoria: [cat("Salud", 60)], por_metodo: [met(null, 20), met("Plin borrado", 10), met("Efectivo", 30)] }));
    expect(ver(r.porMetodo)).toEqual(["Efectivo 30.00 50%", "Sin método de pago 30.00 50%"]);
    expect(r.porMetodo.find((g) => g.nombre === "Sin método de pago")?.color).toBe("#64748b");
  });

  it("una categoría que ya no existe sale como «Sin categoría», con un color neutro", () => {
    const r = resumen(sumas({ gastos: 10, por_categoria: [{ id: "cat-borrada", total: 10 }], por_metodo: [met("Efectivo", 10)] }));
    expect(r.porCategoria).toEqual([{ clave: "cat-borrada", nombre: "Sin categoría", color: "#94a3b8", total: 10, porcentaje: 100 }]);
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
    const r = resumen(sumas({ gastos: 180, por_categoria: [cat("Transporte", 50), cat("Salud", 50), cat("Educación", 80)], por_metodo: [met("Efectivo", 180)] }));
    expect(ver(r.porCategoria)).toEqual(["Educación 80.00 44%", "Salud 50.00 28%", "Transporte 50.00 28%"]);
  });

  it("un periodo sin movimientos no tiene grupos y todo queda en cero", () => {
    expect(resumen(VACIAS)).toEqual({
      ingresos: 0,
      gastos: 0,
      balance: 0,
      saldoAnterior: 0,
      saldoCierre: 0,
      saldoActual: 0,
      porCategoria: [],
      porMetodo: [],
      fijosYVariables: [],
      enOtraMoneda: 0,
      primeraFecha: null,
      ultimaFecha: null,
      porMes: [],
    });
  });
});

describe("Resumen del periodo · saldos", () => {
  it("el saldo al cierre es el anterior más los ingresos menos los gastos, y el cierre de un mes abre el siguiente", () => {
    const [octubre, noviembre, diciembre] = ["2026-10", "2026-11", "2026-12"].map((m) => resumen(SUMAS[m]));
    expect([octubre.saldoAnterior, octubre.saldoCierre]).toEqual([0, 2319.6]);
    expect([noviembre.saldoAnterior, noviembre.saldoCierre]).toEqual([2319.6, 1169.4]);
    expect([diciembre.saldoAnterior, diciembre.saldoCierre]).toEqual([1169.4, 1069.41]);
  });

  it("el saldo actual es el de hoy que entrega la base de datos, igual en todos los periodos", () => {
    expect(Object.values(SUMAS).map((s) => resumen(s).saldoActual)).toEqual([1309.4, 1309.4, 1309.4]);
  });

  it("suma en céntimos: los totales y los saldos son exactos aunque los montos tengan decimales", () => {
    const r = resumen(sumas({ saldo_anterior: 0.1, ingresos: 0.2, gastos: 0.3, por_categoria: [cat("Salud", 0.1), cat("Educación", 0.2)], por_metodo: [met("Efectivo", 0.3)] }));
    expect(r.saldoCierre).toBe(0);
    expect(r.balance).toBe(-0.1);
    expect(r.porCategoria.reduce((t, g) => t + centimos(g.total), 0)).toBe(30);
  });

  it("los movimientos en otra moneda no se suman y se cuentan aparte", () => {
    expect(resumen({ ...SUMAS["2026-11"], en_otra_moneda: 2 }).enOtraMoneda).toBe(2);
  });

  it("lee la respuesta de la base de datos aunque los montos lleguen como texto o falte una lista", () => {
    const s = leerSumas({ ...SUMAS["2026-11"], saldo_anterior: "2319.60", gastos: "1400.20", en_otra_moneda: "1", por_mes: null, por_metodo: [{ id: null, total: "44.90" }] });
    expect(s.saldo_anterior).toBe(2319.6);
    expect(s.gastos).toBe(1400.2);
    expect(s.en_otra_moneda).toBe(1);
    expect(s.por_mes).toEqual([]);
    expect(s.por_metodo).toEqual([{ id: null, total: 44.9 }]);
    expect(leerSumas(null)).toEqual(VACIAS);
  });
});

describe("Resumen del periodo · tabla mes a mes y año a año", () => {
  const ANIO = sumas({
    ingresos: 3750,
    gastos: 2680.59,
    por_mes: [
      { mes: "2026-10", ingresos: 3500, gastos: 1180.4 },
      { mes: "2026-11", ingresos: 250, gastos: 1400.2 },
      { mes: "2026-12", ingresos: 0, gastos: 99.99 },
    ],
  });

  it("un año muestra sus 12 meses con el saldo al cierre de cada uno, y cada mes abre su resumen", () => {
    const tabla = tablaDelPeriodo(leerPeriodoResumen({ p: "2026" }, HOY), resumen(ANIO));
    expect(tabla?.agrupacion).toBe("mes");
    expect(tabla?.filas.map((f) => f.nombre)).toEqual([
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre",
    ]);
    expect(tabla?.filas.map((f) => f.href)).toEqual(Array.from({ length: 12 }, (_, i) => `/?p=2026-${String(i + 1).padStart(2, "0")}`));
    expect(tabla?.filas.slice(9).map((f) => [f.ingresos, f.gastos, f.saldoCierre])).toEqual([
      [3500, 1180.4, 2319.6],
      [250, 1400.2, 1169.4],
      [0, 99.99, 1069.41],
    ]);
    expect(tabla?.filas.slice(0, 9).every((f) => f.sinMovimientos && f.saldoCierre === 0 && f.detalle === null)).toBe(true);
    expect(tabla?.filas.slice(9).some((f) => f.sinMovimientos)).toBe(false);
  });

  it("el saldo al cierre de cada fila parte del saldo anterior del periodo", () => {
    const tabla = tablaDelPeriodo(leerPeriodoResumen({ p: "2026" }, HOY), resumen({ ...ANIO, saldo_anterior: -100 }));
    expect(tabla?.filas[0].saldoCierre).toBe(-100);
    expect(tabla?.filas.at(-1)?.saldoCierre).toBe(969.41);
  });

  it("un rango muestra sus meses y dice qué parte de cada mes entra", () => {
    const rango = leerPeriodoResumen({ desde: "2026-10-15", hasta: "2026-11-18" }, HOY);
    const r = resumen(
      sumas({
        saldo_anterior: -1020.5,
        ingresos: 3750,
        gastos: 1420.1,
        por_mes: [
          { mes: "2026-10", ingresos: 3500, gastos: 159.9 },
          { mes: "2026-11", ingresos: 250, gastos: 1260.2 },
        ],
      }),
    );
    expect(tablaDelPeriodo(rango, r)).toEqual({
      agrupacion: "mes",
      filas: [
        { clave: "2026-10", nombre: "Octubre 2026", detalle: "del 15 al 31", href: "/?p=2026-10", ingresos: 3500, gastos: 159.9, saldoCierre: 2319.6, sinMovimientos: false },
        { clave: "2026-11", nombre: "Noviembre 2026", detalle: "del 1 al 18", href: "/?p=2026-11", ingresos: 250, gastos: 1260.2, saldoCierre: 1309.4, sinMovimientos: false },
      ],
    });
  });

  it("un mes, o un rango dentro de un solo mes, no lleva tabla", () => {
    expect(tablaDelPeriodo(leerPeriodoResumen({ p: "2026-11" }, HOY), resumen(SUMAS["2026-11"]))).toBeNull();
    expect(tablaDelPeriodo(leerPeriodoResumen({ desde: "2026-11-02", hasta: "2026-11-20" }, HOY), resumen(SUMAS["2026-11"]))).toBeNull();
  });

  it("en el último año válido, 9999, la tabla termina en diciembre de 9999", () => {
    const anio = tablaDelPeriodo(leerPeriodoResumen({ p: "9999" }, HOY), resumen(VACIAS));
    expect(anio?.filas.map((f) => f.clave)).toEqual(Array.from({ length: 12 }, (_, i) => `9999-${String(i + 1).padStart(2, "0")}`));
    const rango = tablaDelPeriodo(leerPeriodoResumen({ desde: "9998-12-15", hasta: "9999-12-31" }, HOY), resumen(VACIAS));
    expect(rango?.filas).toHaveLength(13);
    expect(rango?.filas.at(-1)).toMatchObject({ clave: "9999-12", detalle: null });
  });

  it("un rango de más de 24 meses se muestra por años", () => {
    const rango = leerPeriodoResumen({ desde: "2024-07-01", hasta: "2026-12-01" }, HOY);
    const r = resumen(sumas({ primera_fecha: "2024-08-10", ultima_fecha: "2026-12-01", por_mes: [{ mes: "2024-08", ingresos: 0, gastos: 10 }, { mes: "2025-03", ingresos: 100, gastos: 20 }, { mes: "2026-12", ingresos: 0, gastos: 5 }] }));
    const tabla = tablaDelPeriodo(rango, r);
    expect(tabla?.agrupacion).toBe("anio");
    expect(tabla?.filas.map((f) => [f.nombre, f.detalle, f.href, f.ingresos, f.gastos, f.saldoCierre])).toEqual([
      ["2024", "desde el 01/07", "/?p=2024", 0, 10, -10],
      ["2025", null, "/?p=2025", 100, 20, 70],
      ["2026", "hasta el 01/12", "/?p=2026", 0, 5, 65],
    ]);
  });

  it("todo el historial se muestra año a año, del primer movimiento al último", () => {
    const todo = leerPeriodoResumen({ p: "todo" }, HOY);
    const r = resumen(sumas({ primera_fecha: "2024-07-03", ultima_fecha: "2026-12-01", por_mes: [{ mes: "2024-07", ingresos: 0, gastos: 1 }, { mes: "2026-11", ingresos: 3, gastos: 0 }] }));
    expect(tablaDelPeriodo(todo, r)).toEqual({
      agrupacion: "anio",
      filas: [
        { clave: "2024", nombre: "2024", detalle: null, href: "/?p=2024", ingresos: 0, gastos: 1, saldoCierre: -1, sinMovimientos: false },
        { clave: "2025", nombre: "2025", detalle: null, href: "/?p=2025", ingresos: 0, gastos: 0, saldoCierre: -1, sinMovimientos: true },
        { clave: "2026", nombre: "2026", detalle: null, href: "/?p=2026", ingresos: 3, gastos: 0, saldoCierre: 2, sinMovimientos: false },
      ],
    });
    expect(tablaDelPeriodo(todo, resumen(VACIAS))).toBeNull();
  });
});
