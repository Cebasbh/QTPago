import { describe, expect, it } from "vitest";
import { enlacesPeriodo, leerPeriodoResumen, type ParametrosResumen } from "./periodo-resumen";

// Periodo de la pantalla de inicio según la dirección: un mes (?p=2026-11), un año (?p=2026), un rango de fechas
// (?desde=2026-10-15&hasta=2026-11-18) o todo el historial (?p=todo). Hoy es el 26/11/2026 en Lima.
const HOY = "2026-11-26";
const leer = (parametros: ParametrosResumen, hoy = HOY) => leerPeriodoResumen(parametros, hoy);
const MES_ACTUAL = { vista: "mes", mes: "2026-11", anio: null, desde: "2026-11-01", hasta: "2026-11-30", titulo: "Noviembre 2026", contieneHoy: true };

describe("Periodo del resumen", () => {
  it("sin periodo en la dirección abre el mes actual de Lima", () => {
    expect(leer({})).toEqual(MES_ACTUAL);
    expect(leer({}, "2026-12-01")).toMatchObject({ mes: "2026-12", desde: "2026-12-01", hasta: "2026-12-31" });
  });

  it("un mes va del primer al último día y dice si contiene el día de hoy", () => {
    expect(leer({ p: "2024-02" })).toEqual({ vista: "mes", mes: "2024-02", anio: null, desde: "2024-02-01", hasta: "2024-02-29", titulo: "Febrero 2024", contieneHoy: false });
    expect(leer({ p: "2026-11" })).toEqual(MES_ACTUAL);
  });

  it("un año va del 1 de enero al 31 de diciembre, de 1000 a 9999", () => {
    expect(leer({ p: "2025" })).toEqual({ vista: "anio", mes: null, anio: 2025, desde: "2025-01-01", hasta: "2025-12-31", titulo: "Año 2025", contieneHoy: false });
    expect(leer({ p: "2026" })).toMatchObject({ vista: "anio", anio: 2026, contieneHoy: true });
    expect(leer({ p: "1000" })).toMatchObject({ vista: "anio", desde: "1000-01-01" });
    expect(leer({ p: "9999" })).toMatchObject({ vista: "anio", hasta: "9999-12-31" });
  });

  it("un rango incluye sus dos días; si es de un solo día, el título es esa fecha", () => {
    expect(leer({ desde: "2026-10-15", hasta: "2026-11-18" })).toEqual({
      vista: "rango",
      mes: null,
      anio: null,
      desde: "2026-10-15",
      hasta: "2026-11-18",
      titulo: "15/10/2026 – 18/11/2026",
      contieneHoy: false,
    });
    expect(leer({ desde: "2026-11-26", hasta: "2026-11-26" })).toMatchObject({ titulo: "26/11/2026", contieneHoy: true });
    expect(leer({ desde: "1000-01-01", hasta: "9999-12-31" })).toMatchObject({ vista: "rango", contieneHoy: true });
  });

  it("todo el historial no tiene límites de fecha", () => {
    expect(leer({ p: "todo" })).toEqual({ vista: "todo", mes: null, anio: null, desde: null, hasta: null, titulo: "Todo el historial", contieneHoy: true });
  });

  it("un periodo inválido abre el mes actual, sin error", () => {
    const invalidos: ParametrosResumen[] = [
      { p: "0999" },
      { p: "10000" },
      { p: "999" },
      { p: "0000-01" },
      { p: "2026-13" },
      { p: "2026-1" },
      { p: "Todo" },
      { p: "abc" },
      { p: "" },
      { p: ["2026-10", "2026-11"] },
      { desde: "2026-11-20", hasta: "2026-11-01" },
      { desde: "2026-02-30", hasta: "2026-03-01" },
      { desde: "0999-12-31", hasta: "2026-01-01" },
      { desde: "2026-11-01" },
      { hasta: "2026-11-30" },
      { desde: "2026-1-5", hasta: "2026-11-30" },
      { desde: ["2026-10-01", "2026-10-02"], hasta: "2026-11-30" },
    ];
    for (const parametros of invalidos) expect(leer(parametros), JSON.stringify(parametros)).toEqual(MES_ACTUAL);
  });

  it("si la dirección trae un periodo y además fechas, manda el periodo", () => {
    expect(leer({ p: "2025", desde: "2026-10-01", hasta: "2026-10-31" })).toMatchObject({ vista: "anio", anio: 2025 });
    expect(leer({ p: "2026-13", desde: "2026-10-01", hasta: "2026-10-31" })).toEqual(MES_ACTUAL);
  });
});

describe("Enlaces del selector de periodo", () => {
  it("desde el mes actual, cada pestaña abre su vista con el mismo mes o año, y no hace falta volver a hoy", () => {
    expect(enlacesPeriodo(leer({ p: "2026-11" }), HOY)).toEqual({
      mes: "/?p=2026-11",
      anio: "/?p=2026",
      rango: "/?desde=2026-11-01&hasta=2026-11-30",
      todo: "/?p=todo",
      hoy: null,
    });
  });

  it("desde un mes pasado, las pestañas conservan ese mes y el botón Hoy vuelve al mes actual", () => {
    expect(enlacesPeriodo(leer({ p: "2025-03" }), HOY)).toEqual({
      mes: "/?p=2025-03",
      anio: "/?p=2025",
      rango: "/?desde=2025-03-01&hasta=2025-03-31",
      todo: "/?p=todo",
      hoy: "/",
    });
  });

  it("desde un año, Mes abre su mes de hoy o su enero, y Hoy vuelve al año actual", () => {
    expect(enlacesPeriodo(leer({ p: "2026" }), HOY)).toMatchObject({ mes: "/?p=2026-11", anio: "/?p=2026", hoy: null });
    expect(enlacesPeriodo(leer({ p: "2025" }), HOY)).toEqual({
      mes: "/?p=2025-01",
      anio: "/?p=2025",
      rango: "/?desde=2025-01-01&hasta=2025-12-31",
      todo: "/?p=todo",
      hoy: "/?p=2026",
    });
  });

  it("desde un rango pasado, Mes y Año abren el de su primer día", () => {
    expect(enlacesPeriodo(leer({ desde: "2025-10-15", hasta: "2025-11-18" }), HOY)).toEqual({
      mes: "/?p=2025-10",
      anio: "/?p=2025",
      rango: "/?desde=2025-10-15&hasta=2025-11-18",
      todo: "/?p=todo",
      hoy: "/",
    });
  });

  it("desde todo el historial, Rango propone del primer al último movimiento (o el mes actual si no hay)", () => {
    expect(enlacesPeriodo(leer({ p: "todo" }), HOY, { desde: "2024-07-01", hasta: "2026-12-01" })).toEqual({
      mes: "/?p=2026-11",
      anio: "/?p=2026",
      rango: "/?desde=2024-07-01&hasta=2026-12-01",
      todo: "/?p=todo",
      hoy: null,
    });
    expect(enlacesPeriodo(leer({ p: "todo" }), HOY).rango).toBe("/?desde=2026-11-01&hasta=2026-11-30");
  });
});
