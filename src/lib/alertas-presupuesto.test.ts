import { describe, expect, it } from "vitest";
import { alertaAlGastar, alertasPresupuesto, nivelPresupuesto, porcentajeUsado, UMBRAL_ALERTA } from "./alertas-presupuesto";

const p = (gastado: number, limite = 500, categoria_id = "c") => ({ categoria_id, limite, gastado });

describe("RF17 · nivel de un presupuesto", () => {
  it("el umbral de aviso es el 80 %", () => {
    expect(UMBRAL_ALERTA).toBe(80);
  });

  it.each([
    [0, "normal"],
    [399.99, "normal"],
    [400, "cerca"],
    [499.99, "cerca"],
    [500, "cerca"],
    [500.01, "superado"],
    [1200, "superado"],
  ] as const)("gastado %s de 500 → %s", (gastado, nivel) => {
    expect(nivelPresupuesto(p(gastado))).toBe(nivel);
  });

  it("compara en céntimos: 0.1 + 0.2 no supera un límite de 0.3", () => {
    expect(nivelPresupuesto({ gastado: 0.1 + 0.2, limite: 0.3 })).toBe("cerca");
  });

  it("calcula el porcentaje usado y no divide entre cero", () => {
    expect(porcentajeUsado(p(125))).toBe(25);
    expect(porcentajeUsado({ gastado: 10, limite: 0 })).toBe(0);
  });
});

describe("RF17 · lista de alertas", () => {
  it("solo incluye las categorías cerca o por encima del límite, primero las superadas y luego las más usadas", () => {
    const alertas = alertasPresupuesto([p(100, 500, "normal"), p(450, 500, "cerca90"), p(600, 500, "pasada120"), p(420, 500, "cerca84"), p(1500, 1000, "pasada150")]);
    expect(alertas.map((a) => a.categoria_id)).toEqual(["pasada150", "pasada120", "cerca90", "cerca84"]);
    expect(alertas[1]).toMatchObject({ nivel: "superado", porcentaje: 120, disponible: -100 });
    expect(alertas[2]).toMatchObject({ nivel: "cerca", porcentaje: 90, disponible: 50 });
  });

  it("sin presupuestos o sin gastos no hay alertas", () => {
    expect(alertasPresupuesto([])).toEqual([]);
    expect(alertasPresupuesto([p(0)])).toEqual([]);
  });
});

describe("RF17 · aviso antes de guardar un gasto", () => {
  it("avisa cuando el gasto deja la categoría cerca del límite", () => {
    expect(alertaAlGastar(p(300), 100)).toMatchObject({ nivel: "cerca", gastado: 400, porcentaje: 80, disponible: 100 });
  });

  it("avisa cuando el gasto la hace superar el límite", () => {
    expect(alertaAlGastar(p(450), 80.5)).toMatchObject({ nivel: "superado", gastado: 530.5, disponible: -30.5 });
  });

  it("no avisa si el gasto la deja lejos del límite, ni con un monto vacío o inválido", () => {
    expect(alertaAlGastar(p(100), 50)).toBeNull();
    expect(alertaAlGastar(p(450), 0)).toBeNull();
    expect(alertaAlGastar(p(450), Number.NaN)).toBeNull();
  });
});
