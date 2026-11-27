import { describe, expect, it } from "vitest";
import { datosDePago, textoVencimiento, validarFechaMovimiento } from "./movimientos";
import { estadoEfectivo } from "./tipos";

describe("RF4 · fechas que admite un movimiento", () => {
  it("acepta del 2000 al 2099, extremos incluidos", () => {
    expect(validarFechaMovimiento("2000-01-01")).toBe("2000-01-01");
    expect(validarFechaMovimiento("2026-11-27")).toBe("2026-11-27");
    expect(validarFechaMovimiento("2099-12-31")).toBe("2099-12-31");
  });

  it("rechaza años tecleados a medias o fuera de rango", () => {
    expect(() => validarFechaMovimiento("0202-11-27")).toThrow("entre el año 2000 y el 2099");
    expect(() => validarFechaMovimiento("1999-12-31")).toThrow();
    expect(() => validarFechaMovimiento("2100-01-01")).toThrow();
  });
});

describe("RF6 · columnas de estado coherentes", () => {
  const base = { tipo: "gasto" as const, fecha: "2026-11-10", fechaVencimiento: null };

  it("un ingreso siempre queda cobrado en su fecha y sin vencimiento", () => {
    expect(datosDePago({ ...base, tipo: "ingreso", estado: "pendiente", fechaVencimiento: "2026-11-20" })).toEqual({
      estado: "pagado",
      fecha_vencimiento: null,
      fecha_pago: "2026-11-10",
    });
  });

  it("un gasto pendiente exige vencimiento y no tiene fecha de pago", () => {
    expect(() => datosDePago({ ...base, estado: "pendiente" })).toThrow("Indica la fecha de vencimiento.");
    expect(datosDePago({ ...base, estado: "pendiente", fechaVencimiento: "2026-11-15" })).toEqual({
      estado: "pendiente",
      fecha_vencimiento: "2026-11-15",
      fecha_pago: null,
    });
  });

  it("el vencimiento puede ser el mismo día, pero no anterior a la fecha del gasto", () => {
    expect(datosDePago({ ...base, estado: "pendiente", fechaVencimiento: "2026-11-10" }).fecha_vencimiento).toBe("2026-11-10");
    expect(() => datosDePago({ ...base, estado: "pendiente", fechaVencimiento: "2026-11-09" })).toThrow("anterior a la fecha del gasto");
  });

  it("un pagado usa la fecha de pago que ya tenía o, si no, la del gasto; conserva su vencimiento", () => {
    expect(datosDePago({ ...base, estado: "pagado" })).toEqual({ estado: "pagado", fecha_vencimiento: null, fecha_pago: "2026-11-10" });
    expect(datosDePago({ ...base, estado: "pagado", fechaVencimiento: "2026-11-15", fechaPagoAnterior: "2026-11-14" })).toEqual({
      estado: "pagado",
      fecha_vencimiento: "2026-11-15",
      fecha_pago: "2026-11-14",
    });
  });

  it("el cobro automático solo se conserva en un gasto que viene de un gasto fijo", () => {
    expect(() => datosDePago({ ...base, estado: "auto" })).toThrow("gastos fijos");
    expect(datosDePago({ ...base, estado: "auto", fechaVencimiento: "2026-11-10", admiteAuto: true }).estado).toBe("auto");
  });

  it("«vencido» no se guarda: es un pendiente cuyo vencimiento ya pasó en Lima", () => {
    const pendiente = datosDePago({ ...base, estado: "pendiente", fechaVencimiento: "2026-11-15" });
    expect(estadoEfectivo(pendiente, "2026-11-15")).toBe("pendiente");
    expect(estadoEfectivo(pendiente, "2026-11-16")).toBe("vencido");
    expect(estadoEfectivo({ ...pendiente, estado: "pagado" }, "2026-12-01")).toBe("pagado");
  });
});

describe("RF6 · texto del vencimiento", () => {
  it.each([
    ["2026-11-20", "Venció hace 7 días"],
    ["2026-11-26", "Venció ayer"],
    ["2026-11-27", "Vence hoy"],
    ["2026-11-28", "Vence mañana"],
    ["2026-12-04", "Vence en 7 días"],
  ])("%s visto el 27/11/2026: %s", (vencimiento, texto) => {
    expect(textoVencimiento(vencimiento, "2026-11-27")).toBe(texto);
  });

  it("cuenta bien al cruzar de año", () => {
    expect(textoVencimiento("2027-01-02", "2026-12-31")).toBe("Vence en 2 días");
    expect(textoVencimiento("2026-12-31", "2027-01-01")).toBe("Venció ayer");
  });
});
