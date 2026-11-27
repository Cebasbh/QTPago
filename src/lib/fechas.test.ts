import { describe, expect, it } from "vitest";
import {
  diaSemana,
  diferenciaDias,
  esFechaValida,
  esPeriodoValido,
  fechaEnPeriodo,
  fechaLarga,
  formatearFechaTecleada,
  hoyLima,
  leerFechaTecleada,
  nombrePeriodo,
  primeraFechaPago,
  semanasDelMes,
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

describe("calendario de un mes", () => {
  it("sabe qué día de la semana cae una fecha y cómo se lee", () => {
    expect(diaSemana("2026-11-01")).toBe(0); // domingo
    expect(diaSemana("2026-11-26")).toBe(4); // jueves
    expect(diaSemana("2028-02-29")).toBe(2); // martes de un año bisiesto
    expect(fechaLarga("2026-09-05")).toBe("5 de setiembre de 2026");
  });

  it("arma las semanas de domingo a sábado y deja vacías las casillas de fuera del mes", () => {
    // Febrero de 2026 empieza en domingo y tiene 28 días: cuatro semanas justas.
    const febrero = semanasDelMes("2026-02");
    expect(febrero).toHaveLength(4);
    expect(febrero[0]).toEqual(["2026-02-01", "2026-02-02", "2026-02-03", "2026-02-04", "2026-02-05", "2026-02-06", "2026-02-07"]);
    expect(febrero.flat()).not.toContain(null);
    // Octubre de 2026 empieza en jueves y termina en sábado: cinco semanas.
    const octubre = semanasDelMes("2026-10");
    expect(octubre).toHaveLength(5);
    expect(octubre[0]).toEqual([null, null, null, null, "2026-10-01", "2026-10-02", "2026-10-03"]);
    expect(octubre[4].at(-1)).toBe("2026-10-31");
    // Agosto de 2026 empieza en sábado: necesita seis semanas, y la última solo tiene dos días.
    const agosto = semanasDelMes("2026-08");
    expect(agosto).toHaveLength(6);
    expect(agosto[0]).toEqual([null, null, null, null, null, null, "2026-08-01"]);
    expect(agosto[5]).toEqual(["2026-08-30", "2026-08-31", null, null, null, null, null]);
    for (const mes of [febrero, octubre, agosto]) expect(mes.every((semana) => semana.length === 7)).toBe(true);
  });
});

describe("fecha escrita a mano", () => {
  it("se lee como día, mes y año, con una o dos cifras y con barra, guion, punto, espacio o todo seguido", () => {
    for (const texto of ["15/10/2026", "15-10-2026", "15.10.2026", "15 10 2026", "15102026", " 15/10/2026 "]) expect(leerFechaTecleada(texto)).toBe("2026-10-15");
    expect(leerFechaTecleada("1/7/2026")).toBe("2026-07-01");
    expect(leerFechaTecleada("29/02/2028")).toBe("2028-02-29");
  });

  it("no es una fecha si está a medias, si el día no existe o si el año no lleva sus cuatro cifras", () => {
    for (const texto of ["", "15/10", "15/10/20", "15/10/26", "31/02/2026", "29/02/2026", "00/10/2026", "15/13/2026", "2026-10-15", "1572026", "hoy"]) {
      expect(leerFechaTecleada(texto)).toBeNull();
    }
  });

  it("al teclear solo números, las barras se ponen solas", () => {
    expect(["1", "15", "151", "1510", "15102", "15102026"].map(formatearFechaTecleada)).toEqual(["1", "15/", "15/1", "15/10/", "15/10/2", "15/10/2026"]);
    // Lo que sobra tras el año se descarta, y lo que no es cifra ni separador no cuenta.
    expect(formatearFechaTecleada("151020269")).toBe("15/10/2026");
    expect(formatearFechaTecleada("15a10b2026")).toBe("15/10/2026");
  });

  it("un separador escrito tras una sola cifra completa el día o el mes con un cero", () => {
    expect(formatearFechaTecleada("1/")).toBe("01/");
    expect(formatearFechaTecleada("1/7/2026")).toBe("01/07/2026");
    expect(formatearFechaTecleada("15//")).toBe("15/");
    expect(leerFechaTecleada(formatearFechaTecleada("1-7-2026"))).toBe("2026-07-01");
  });
});

describe("esPeriodoValido", () => {
  it("acepta un mes con un año de cuatro cifras y rechaza los demás, para que un mes absurdo en la dirección abra el mes en curso", () => {
    for (const p of ["2026-11", "1000-01", "9999-12"]) expect(esPeriodoValido(p), p).toBe(true);
    for (const p of ["0000-01", "0001-01", "0999-12", "2026-13", "2026-00", "2026-1", "abc", ""]) expect(esPeriodoValido(p), p).toBe(false);
    expect(esPeriodoValido(undefined)).toBe(false);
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
