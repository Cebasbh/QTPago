import { describe, expect, it } from "vitest";
import {
  cuotaFrancesa,
  diferenciaConBanco,
  generarCronograma,
  redondear,
  resumirCronograma,
  resumirDeuda,
  simularPrepago,
  teaATem,
} from "./finanzas";

const sumar = (xs: number[]) => redondear(xs.reduce((a, b) => a + b, 0));

/** Cálculo "manual" de referencia, independiente del motor. */
function cuotaManual(capital: number, teaPct: number, n: number) {
  const i = Math.pow(1 + teaPct / 100, 1 / 12) - 1;
  return i === 0 ? capital / n : capital * (i / (1 - Math.pow(1 + i, -n)));
}

describe("teaATem", () => {
  it("convierte TEA a TEM con capitalización compuesta", () => {
    expect(teaATem(0)).toBe(0);
    expect(teaATem(12.682503013196977)).toBeCloseTo(0.01, 10); // (1.01)^12 − 1
    expect(teaATem(45)).toBeCloseTo(0.031448, 6);
  });
  it("rechaza TEA negativa", () => {
    expect(() => teaATem(-1)).toThrow();
  });
});

describe("cuotaFrancesa", () => {
  it("sin interés divide el capital en partes iguales", () => {
    expect(cuotaFrancesa(900, 0, 3)).toBe(300);
  });
  it("coincide con un caso calculado a mano (1000 a 12 meses, TEM 1%)", () => {
    // 1000 · 0.01 / (1 − 1.01^−12) = 88.8487886...
    expect(cuotaFrancesa(1000, 0.01, 12)).toBeCloseTo(88.84879, 4);
  });
  it("valida datos de entrada", () => {
    expect(() => cuotaFrancesa(0, 0.01, 3)).toThrow();
    expect(() => cuotaFrancesa(100, 0.01, 0)).toThrow();
    expect(() => cuotaFrancesa(100, 0.01, 2.5)).toThrow();
  });
});

describe("generarCronograma", () => {
  const casos: Array<[number, number, number]> = [
    [1200, 45, 12],
    [3499.9, 59.99, 6],
    [500, 0, 3],
    [10000, 89.5, 36],
    [150, 35, 1],
    [2580.55, 24.9, 24],
  ];

  it.each(casos)("capital %d, TEA %d%%, %d cuotas: error < 1%% frente al cálculo manual", (capital, tea, n) => {
    const filas = generarCronograma({ capital, teaPct: tea, numeroCuotas: n, fechaPrimera: "2026-12-05", diaPago: 5 });
    const manual = cuotaManual(capital, tea, n);
    const totalManual = manual * n;
    const resumen = resumirCronograma(filas, tea);

    expect(filas).toHaveLength(n);
    // Objetivo del acta: margen de error < 1% frente al cálculo manual
    expect(Math.abs(filas[0].monto - manual) / manual).toBeLessThan(0.01);
    expect(Math.abs(resumen.totalPagar - totalManual) / totalManual).toBeLessThan(0.01);
    // El capital amortizado suma exactamente lo prestado y el saldo final es 0
    expect(sumar(filas.map((f) => f.capital))).toBe(redondear(capital));
    expect(filas.at(-1)!.saldo_final).toBe(0);
    // Cada fila es consistente
    for (const f of filas) expect(redondear(f.capital + f.interes)).toBe(f.monto);
  });

  it("cuotas sin interés: la última absorbe el redondeo", () => {
    const filas = generarCronograma({ capital: 1000, teaPct: 0, numeroCuotas: 3, fechaPrimera: "2026-12-05" });
    expect(filas.map((f) => f.monto)).toEqual([333.33, 333.33, 333.34]);
    expect(filas.every((f) => f.interes === 0)).toBe(true);
  });

  it("reparte diez soles en sesenta cuotas positivas sin exceder el capital", () => {
    const filas = generarCronograma({ capital: 10, teaPct: 0, numeroCuotas: 60, fechaPrimera: "2026-12-05" });
    expect(filas).toHaveLength(60);
    expect(new Set(filas.map((f) => f.monto))).toEqual(new Set([0.16, 0.17]));
    expect(sumar(filas.map((f) => f.capital))).toBe(10);
    expect(filas.at(-1)?.saldo_final).toBe(0);
  });

  it("reserva capital para todo el plazo al redondear una compra pequeña con interés", () => {
    const filas = generarCronograma({ capital: 0.6, teaPct: 999, numeroCuotas: 60, fechaPrimera: "2026-12-05" });
    expect(filas).toHaveLength(60);
    expect(filas.every((f) => f.capital === 0.01)).toBe(true);
    expect(sumar(filas.map((f) => f.capital))).toBe(0.6);
    expect(filas.at(-1)?.saldo_final).toBe(0);
  });

  it("rechaza plazos en los que el capital no alcanza para un céntimo por cuota", () => {
    expect(() => generarCronograma({ capital: 0.1, teaPct: 0, numeroCuotas: 24, fechaPrimera: "2026-12-05" }))
      .toThrow("El monto es demasiado bajo para ese número de cuotas.");
  });

  it("vencimientos mensuales manteniendo el día de pago (fin de mes recortado)", () => {
    const filas = generarCronograma({ capital: 400, teaPct: 0, numeroCuotas: 4, fechaPrimera: "2026-12-31", diaPago: 31 });
    expect(filas.map((f) => f.fecha_vencimiento)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("con cuota fija calcula el plazo necesario", () => {
    const filas = generarCronograma({ capital: 1000, teaPct: 0, cuotaFija: 300, fechaPrimera: "2026-12-05" });
    expect(filas.map((f) => f.monto)).toEqual([300, 300, 300, 100]);
  });

  it("rechaza una cuota fija que no cubre el interés", () => {
    expect(() =>
      generarCronograma({ capital: 1000, teaPct: 100, cuotaFija: 5, fechaPrimera: "2026-12-05" }),
    ).toThrow();
  });
});

describe("simularPrepago", () => {
  const base = () =>
    generarCronograma({ capital: 1200, teaPct: 45, numeroCuotas: 12, fechaPrimera: "2026-12-05", diaPago: 5 });

  it("prepago total: se ahorra todo el interés pendiente", () => {
    const filas = base();
    const pendientes = filas.slice(4); // ya se pagaron 4 cuotas
    const r = simularPrepago(pendientes, 45, 1_000_000);
    const interesPendiente = sumar(pendientes.map((c) => c.interes));

    expect(r.esTotal).toBe(true);
    expect(r.nuevasCuotas).toHaveLength(0);
    expect(r.montoAplicado).toBe(sumar(pendientes.map((c) => c.capital)));
    expect(r.interesAhorrado).toBeCloseTo(interesPendiente, 2);
  });

  it("prepago parcial: mantiene la cuota, reduce el plazo y ahorra interés", () => {
    const filas = base();
    const pendientes = filas.slice(2);
    const r = simularPrepago(pendientes, 45, 400);

    expect(r.esTotal).toBe(false);
    expect(r.nuevasCuotas.length).toBeLessThan(pendientes.length);
    expect(r.nuevasCuotas[0].numero).toBe(3);
    expect(r.nuevasCuotas[0].monto).toBe(pendientes[0].monto);
    expect(r.nuevasCuotas[0].fecha_vencimiento).toBe(pendientes[0].fecha_vencimiento);
    expect(sumar(r.nuevasCuotas.map((c) => c.capital))).toBe(r.saldoCapitalDespues);
    expect(r.saldoCapitalDespues).toBe(redondear(r.saldoCapitalAntes - 400));
    expect(r.interesAhorrado).toBeGreaterThan(0);
    // Conservación: lo pagado antes = prepago + lo que queda + ahorro
    expect(redondear(r.montoAplicado + r.totalDespues + r.interesAhorrado)).toBeCloseTo(r.totalAntes, 2);
  });

  it("sin interés no hay ahorro", () => {
    const filas = generarCronograma({ capital: 600, teaPct: 0, numeroCuotas: 6, fechaPrimera: "2026-12-05" });
    const r = simularPrepago(filas, 0, 250);
    expect(r.interesAhorrado).toBe(0);
    expect(r.totalDespues).toBe(350);
  });

  it("valida entradas", () => {
    expect(() => simularPrepago([], 45, 100)).toThrow();
    expect(() => simularPrepago(base(), 45, 0)).toThrow();
  });
});

describe("resumirDeuda y comparación con el banco", () => {
  it("suma capital, interés y deuda total de las cuotas pendientes", () => {
    const filas = generarCronograma({ capital: 1200, teaPct: 45, numeroCuotas: 12, fechaPrimera: "2026-12-05" });
    const d = resumirDeuda(filas);
    expect(d.capitalPendiente).toBe(1200);
    expect(d.deudaTotal).toBe(redondear(d.capitalPendiente + d.interesPendiente));
    expect(d.cuotasPendientes).toBe(12);
  });

  it("acepta montos como string (numeric de Postgres)", () => {
    const d = resumirDeuda([{ capital: "10.10", interes: "0.20", monto: "10.30" } as never]);
    expect(d.deudaTotal).toBe(10.3);
  });

  it("calcula la diferencia porcentual con la cuota del banco", () => {
    expect(diferenciaConBanco(101, 100)).toBeCloseTo(1, 10);
  });
});
