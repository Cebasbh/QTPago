import { describe, expect, it } from "vitest";
import {
  diferenciaDias,
  esFechaValida,
  fechaEnPeriodo,
  hoyLima,
  nombrePeriodo,
  primeraFechaPago,
  sumarDias,
  sumarMeses,
  sumarPeriodo,
} from "./fechas";

describe("hoyLima", () => {
  it("usa la zona America/Lima (UTC-5) y no la del servidor", () => {
    // 2026-11-17 03:00 UTC = 2026-11-16 22:00 en Lima
    expect(hoyLima(new Date("2026-11-17T03:00:00Z"))).toBe("2026-11-16");
    expect(hoyLima(new Date("2026-11-17T05:00:00Z"))).toBe("2026-11-17");
  });
});

describe("aritmética de fechas", () => {
  it("recorta el día al fin de mes", () => {
    expect(fechaEnPeriodo("2027-02", 31)).toBe("2027-02-28");
    expect(fechaEnPeriodo("2028-02", 30)).toBe("2028-02-29");
    expect(sumarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(sumarMeses("2026-11-15", 2)).toBe("2027-01-15");
  });
  it("suma días y periodos cruzando años", () => {
    expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02");
    expect(sumarPeriodo("2026-12", 1)).toBe("2027-01");
    expect(sumarPeriodo("2026-01", -1)).toBe("2025-12");
    expect(diferenciaDias("2026-11-16", "2026-11-23")).toBe(7);
  });
  it("valida fechas", () => {
    expect(esFechaValida("2026-02-29")).toBe(false);
    expect(esFechaValida("2028-02-29")).toBe(true);
    expect(esFechaValida("16/11/2026")).toBe(false);
  });
  it("nombra el periodo en español", () => {
    expect(nombrePeriodo("2026-10")).toBe("Octubre 2026");
  });
});

describe("primeraFechaPago", () => {
  it("compra antes del corte: se paga en el siguiente día de pago", () => {
    expect(primeraFechaPago("2026-11-10", 20, 5)).toBe("2026-12-05");
  });
  it("compra el día del corte entra en ese estado de cuenta", () => {
    expect(primeraFechaPago("2026-11-20", 20, 5)).toBe("2026-12-05");
  });
  it("compra después del corte pasa al siguiente ciclo", () => {
    expect(primeraFechaPago("2026-11-25", 20, 5)).toBe("2027-01-05");
  });
  it("día de pago posterior al corte en el mismo mes", () => {
    expect(primeraFechaPago("2026-11-03", 5, 25)).toBe("2026-11-25");
  });
  it("corte a fin de mes en febrero", () => {
    expect(primeraFechaPago("2027-02-27", 31, 15)).toBe("2027-03-15");
  });
});
