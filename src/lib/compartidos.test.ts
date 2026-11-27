import { describe, expect, it } from "vitest";
import {
  calcularDivisionPorMonto,
  calcularDivisionPorPorcentaje,
  dividirEnPartesIguales,
  etiquetaModoDivision,
  resumirAportesPorIntegrante,
} from "./compartidos";

describe("gastos compartidos · división por monto y proporción (RF15)", () => {
  it("divide en partes iguales ajustando centavos para cuadrar exactamente al total y al 100%", () => {
    const d = dividirEnPartesIguales(100, ["u1", "u2", "u3"]);
    expect(d).toEqual([
      { integrante_id: "u1", monto: 33.34, porcentaje: 33.34 },
      { integrante_id: "u2", monto: 33.33, porcentaje: 33.33 },
      { integrante_id: "u3", monto: 33.33, porcentaje: 33.33 },
    ]);
    const suma = Math.round(d.reduce((s, x) => s + x.monto, 0) * 100) / 100;
    const sumaPct = Math.round(d.reduce((s, x) => s + x.porcentaje, 0) * 100) / 100;
    expect(suma).toBe(100);
    expect(sumaPct).toBe(100);
  });

  it("valida división por monto cuando coincide con el total y calcula porcentajes derivados", () => {
    const r = calcularDivisionPorMonto(900, [
      { integrante_id: "yo", monto: 450 },
      { integrante_id: "ana", monto: 270 },
      { integrante_id: "luis", monto: 180 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.diferenciaMonto).toBe(0);
    expect(r.sumaMontos).toBe(900);
    expect(r.divisiones).toEqual([
      { integrante_id: "yo", monto: 450, porcentaje: 50 },
      { integrante_id: "ana", monto: 270, porcentaje: 30 },
      { integrante_id: "luis", monto: 180, porcentaje: 20 },
    ]);
  });

  it("rechaza división por monto si la suma es menor o mayor al monto total", () => {
    const falta = calcularDivisionPorMonto(900, [
      { integrante_id: "yo", monto: 450 },
      { integrante_id: "ana", monto: 400 },
    ]);
    expect(falta.ok).toBe(false);
    expect(falta.diferenciaMonto).toBe(50);
    expect(falta.error).toMatch(/faltan 50\.00/i);

    const sobra = calcularDivisionPorMonto(900, [
      { integrante_id: "yo", monto: 500 },
      { integrante_id: "ana", monto: 450 },
    ]);
    expect(sobra.ok).toBe(false);
    expect(sobra.diferenciaMonto).toBe(-50);
    expect(sobra.error).toMatch(/excede.*50\.00/i);
  });

  it("valida división por porcentaje al 100% exacto y garantiza suma exacta de montos", () => {
    const r = calcularDivisionPorPorcentaje(900, [
      { integrante_id: "yo", porcentaje: 50 },
      { integrante_id: "ana", porcentaje: 30 },
      { integrante_id: "luis", porcentaje: 20 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.sumaMontos).toBe(900);
    expect(r.divisiones).toEqual([
      { integrante_id: "yo", monto: 450, porcentaje: 50 },
      { integrante_id: "ana", monto: 270, porcentaje: 30 },
      { integrante_id: "luis", monto: 180, porcentaje: 20 },
    ]);

    // Caso con redondeo de centavos (100.01 dividido 33.34 / 33.33 / 33.33)
    const r2 = calcularDivisionPorPorcentaje(100.01, [
      { integrante_id: "a", porcentaje: 33.34 },
      { integrante_id: "b", porcentaje: 33.33 },
      { integrante_id: "c", porcentaje: 33.33 },
    ]);
    expect(r2.ok).toBe(true);
    const totalCalculado = Math.round(r2.divisiones.reduce((s, d) => s + d.monto, 0) * 100) / 100;
    expect(totalCalculado).toBe(100.01);
  });

  it("rechaza división por porcentaje si no suma 100% o si hay integrantes duplicados", () => {
    const incompleto = calcularDivisionPorPorcentaje(500, [
      { integrante_id: "yo", porcentaje: 60 },
      { integrante_id: "ana", porcentaje: 35 },
    ]);
    expect(incompleto.ok).toBe(false);
    expect(incompleto.diferenciaPorcentaje).toBe(5);
    expect(incompleto.error).toMatch(/faltan 5\.00%/i);

    const duplicado = calcularDivisionPorMonto(100, [
      { integrante_id: "yo", monto: 50 },
      { integrante_id: "yo", monto: 50 },
    ]);
    expect(duplicado.ok).toBe(false);
    expect(duplicado.error).toMatch(/repetir/i);
  });

  it("resume cuánto corresponde en total a cada integrante y entrega etiquetas de modo", () => {
    expect(etiquetaModoDivision("monto")).toBe("Por monto");
    expect(etiquetaModoDivision("porcentaje")).toBe("Por porcentaje");

    const resumen = resumirAportesPorIntegrante(
      [
        { id: "yo", nombre: "Yo" },
        { id: "ana", nombre: "Ana" },
        { id: "luis", nombre: "Luis" },
      ],
      [
        { integrante_id: "yo", monto: 450 },
        { integrante_id: "ana", monto: 270 },
        { integrante_id: "luis", monto: 180 },
        { integrante_id: "yo", monto: 50 },
        { integrante_id: "ana", monto: 50 },
      ],
    );
    expect(resumen).toEqual([
      { integrante_id: "yo", nombre: "Yo", total: 500, cantidadGastos: 2 },
      { integrante_id: "ana", nombre: "Ana", total: 320, cantidadGastos: 2 },
      { integrante_id: "luis", nombre: "Luis", total: 180, cantidadGastos: 1 },
    ]);
  });
});
