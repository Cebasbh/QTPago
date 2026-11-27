import { describe, expect, it } from "vitest";
import {
  etiquetaFrecuencia,
  FRECUENCIAS_GASTO_FIJO,
  mesesDeFrecuencia,
  montoMensualEquivalente,
  normalizarFrecuencia,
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
