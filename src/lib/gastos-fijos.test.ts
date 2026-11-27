import { describe, expect, it } from "vitest";
import {
  correspondeEnPeriodo,
  etiquetaFrecuencia,
  FRECUENCIAS_GASTO_FIJO,
  mesesDeFrecuencia,
  montoMensualEquivalente,
  normalizarFrecuencia,
  proximoPeriodoAplicable,
  resumirEstadoPeriodoGastosFijos,
  resumirGastosFijos,
  VALORES_FRECUENCIA,
} from "./gastos-fijos";

describe("gastos fijos · frecuencias y equivalente mensual (RF11)", () => {
  it("expone las 5 frecuencias soportadas con su cantidad de meses", () => {
    expect(VALORES_FRECUENCIA).toEqual(["mensual", "bimestral", "trimestral", "semestral", "anual"]);
    expect(FRECUENCIAS_GASTO_FIJO.map((f) => [f.valor, f.meses])).toEqual([
      ["mensual", 1],
      ["bimestral", 2],
      ["trimestral", 3],
      ["semestral", 6],
      ["anual", 12],
    ]);
  });

  it("normaliza frecuencias válidas y usa mensual por defecto si falta o es desconocida", () => {
    expect(normalizarFrecuencia("trimestral")).toBe("trimestral");
    expect(normalizarFrecuencia("anual")).toBe("anual");
    expect(normalizarFrecuencia(undefined)).toBe("mensual");
    expect(normalizarFrecuencia(null)).toBe("mensual");
    expect(normalizarFrecuencia("semanal")).toBe("mensual");
  });

  it("calcula el monto mensual equivalente redondeado a 2 decimales", () => {
    expect(montoMensualEquivalente(150, "mensual")).toBe(150);
    expect(montoMensualEquivalente(180, "bimestral")).toBe(90);
    expect(montoMensualEquivalente(100, "trimestral")).toBe(33.33);
    expect(montoMensualEquivalente(600, "semestral")).toBe(100);
    expect(montoMensualEquivalente(1200, "anual")).toBe(100);
  });

  it("entrega etiquetas y meses por frecuencia", () => {
    expect(etiquetaFrecuencia("bimestral")).toBe("Bimestral");
    expect(mesesDeFrecuencia("semestral")).toBe(6);
  });

  it("resume solo gastos activos en el total mensual equivalente y cuenta inactivos aparte", () => {
    const r = resumirGastosFijos([
      { monto: 900, frecuencia: "mensual", activo: true },
      { monto: 240, frecuencia: "bimestral", activo: true },
      { monto: 1200, frecuencia: "anual", activo: true },
      { monto: 500, frecuencia: "mensual", activo: false },
    ]);
    expect(r).toEqual({ totalMensual: 1120, activos: 3, inactivos: 1 });
  });
});

describe("gastos fijos · programación por frecuencia y estado del mes (RF12)", () => {
  it("determina si corresponde generar en un periodo según frecuencia y fecha de inicio", () => {
    expect(correspondeEnPeriodo("2026-10-15", "2026-09", "mensual")).toBe(false);
    expect(correspondeEnPeriodo("2026-10-15", "2026-10", "mensual")).toBe(true);
    expect(correspondeEnPeriodo("2026-10-15", "2026-11", "mensual")).toBe(true);

    expect(correspondeEnPeriodo("2026-10-15", "2026-10", "bimestral")).toBe(true);
    expect(correspondeEnPeriodo("2026-10-15", "2026-11", "bimestral")).toBe(false);
    expect(correspondeEnPeriodo("2026-10-15", "2026-12", "bimestral")).toBe(true);
    expect(correspondeEnPeriodo("2026-10-15", "2027-02", "bimestral")).toBe(true);

    expect(correspondeEnPeriodo("2026-01-05", "2026-04", "trimestral")).toBe(true);
    expect(correspondeEnPeriodo("2026-01-05", "2026-05", "trimestral")).toBe(false);

    expect(correspondeEnPeriodo("2026-01-05", "2026-07", "semestral")).toBe(true);
    expect(correspondeEnPeriodo("2026-01-05", "2026-06", "semestral")).toBe(false);

    expect(correspondeEnPeriodo("2026-03-01", "2027-03", "anual")).toBe(true);
    expect(correspondeEnPeriodo("2026-03-01", "2027-02", "anual")).toBe(false);
  });

  it("calcula el próximo periodo aplicable cuando el mes actual no corresponde", () => {
    expect(proximoPeriodoAplicable("2026-10-15", "2026-11", "bimestral")).toBe("2026-12");
    expect(proximoPeriodoAplicable("2026-10-15", "2026-12", "bimestral")).toBe("2026-12");
    expect(proximoPeriodoAplicable("2026-01-10", "2026-02", "trimestral")).toBe("2026-04");
    expect(proximoPeriodoAplicable("2027-01-10", "2026-11", "anual")).toBe("2027-01");
  });

  it("resume generados, pendientes, vencidos, pagados y los que no corresponden al mes", () => {
    const gastos = [
      { id: "g1", monto: 900, frecuencia: "mensual" as const, activo: true, fecha_inicio: "2026-01-01" },
      { id: "g2", monto: 120, frecuencia: "mensual" as const, activo: true, fecha_inicio: "2026-01-01" },
      { id: "g3", monto: 45, frecuencia: "mensual" as const, activo: true, fecha_inicio: "2026-01-01" },
      { id: "g4", monto: 200, frecuencia: "mensual" as const, activo: true, fecha_inicio: "2026-01-01" },
      { id: "g5", monto: 300, frecuencia: "bimestral" as const, activo: true, fecha_inicio: "2026-10-01" },
      { id: "g6", monto: 50, frecuencia: "mensual" as const, activo: false, fecha_inicio: "2026-01-01" },
    ];
    const movs = new Map([
      ["g1", { monto: 900, estado: "pendiente" as const, fecha_vencimiento: "2026-11-10" }], // vencido
      ["g2", { monto: 120, estado: "pendiente" as const, fecha_vencimiento: "2026-11-28" }], // pendiente
      ["g3", { monto: 45, estado: "pagado" as const, fecha_vencimiento: "2026-11-05" }], // pagado
    ]);
    const r = resumirEstadoPeriodoGastosFijos(gastos, movs, "2026-11", "2026-11-20");
    expect(r).toEqual({
      corresponden: 4,
      generados: 3,
      sinGenerar: 1,
      pendientes: 2,
      vencidos: 1,
      pagados: 1,
      noCorresponden: 1,
      montoPendiente: 1020,
      montoPagado: 45,
    });
  });
});
