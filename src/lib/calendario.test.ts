import { describe, expect, it } from "vitest";
import { casillasCalendario, pasarPagina, tituloCalendario, VISTAS } from "./calendario";

// Las vistas del calendario de días: cómo se llega a una fecha lejana sin pasar mes por mes.
describe("Vistas del calendario", () => {
  it("del mes se sube al año, a la década y al siglo, y al elegir una casilla se vuelve a bajar por el mismo camino", () => {
    expect([VISTAS.dias.sube, VISTAS.meses.sube, VISTAS.anios.sube, VISTAS.decadas.sube]).toEqual(["meses", "anios", "decadas", null]);
    expect([VISTAS.decadas.baja, VISTAS.anios.baja, VISTAS.meses.baja, VISTAS.dias.baja]).toEqual(["anios", "meses", "dias", null]);
  });

  it("el título dice qué se está viendo: el mes, el año, la década o el siglo", () => {
    expect((["dias", "meses", "anios", "decadas"] as const).map((vista) => tituloCalendario(vista, "2026-11"))).toEqual(["Noviembre 2026", "2026", "2020 – 2029", "2000 – 2099"]);
  });

  it("pasar de página avanza un mes, un año, una década o un siglo, y conserva el mes que se veía", () => {
    expect(pasarPagina("dias", "2026-12", 1)).toBe("2027-01");
    expect(pasarPagina("dias", "2026-01", -1)).toBe("2025-12");
    expect(pasarPagina("meses", "2026-11", -1)).toBe("2025-11");
    expect(pasarPagina("anios", "2026-11", 1)).toBe("2036-11");
    expect(pasarPagina("decadas", "2026-11", -1)).toBe("1926-11");
  });

  it("no pasa a una página que se sale de los años 1000 a 9999", () => {
    expect(pasarPagina("dias", "1000-01", -1)).toBeNull();
    expect(pasarPagina("dias", "9999-12", 1)).toBeNull();
    expect(pasarPagina("meses", "1000-06", -1)).toBeNull();
    expect(pasarPagina("anios", "1005-06", -1)).toBeNull();
    expect(pasarPagina("anios", "9995-06", 1)).toBeNull();
    expect(pasarPagina("decadas", "1050-06", -1)).toBeNull();
    expect(pasarPagina("decadas", "9950-06", 1)).toBeNull();
    // Hasta el borde sí se llega.
    expect(pasarPagina("anios", "9985-06", 1)).toBe("9995-06");
    expect(pasarPagina("decadas", "1150-06", -1)).toBe("1050-06");
  });
});

describe("Casillas de meses, años y décadas", () => {
  const casillas = (vista: "meses" | "anios" | "decadas", mes = "2026-11") => casillasCalendario(vista, mes, "2026-11-18", "2026-11-26");

  it("los doce meses del año, con el de la fecha elegida y el de hoy señalados", () => {
    const meses = casillas("meses", "2026-03");
    expect(meses.map((c) => c.texto)).toEqual(["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Dic"]);
    expect(meses.map((c) => c.destino)).toEqual(Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`));
    expect(meses.filter((c) => c.elegida).map((c) => c.nombre)).toEqual(["Noviembre 2026, mes actual"]);
    expect(meses.filter((c) => c.actual)).toHaveLength(1);
    expect(meses[2].nombre).toBe("Marzo 2026");
    // En otro año no hay mes elegido ni mes actual.
    expect(casillas("meses", "2025-11").some((c) => c.elegida || c.actual)).toBe(false);
  });

  it("los diez años de la década entre el último de la anterior y el primero de la siguiente, que van atenuados", () => {
    const anios = casillas("anios");
    expect(anios.map((c) => c.texto)).toEqual(["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026", "2027", "2028", "2029", "2030"]);
    expect(anios.filter((c) => c.vecina).map((c) => c.texto)).toEqual(["2019", "2030"]);
    expect(anios.filter((c) => c.elegida).map((c) => c.nombre)).toEqual(["Año 2026, año actual"]);
    // Al elegir un año se llega a sus meses, con el mismo mes que se veía.
    expect(anios[4].destino).toBe("2023-11");
  });

  it("las diez décadas del siglo, y al elegir una se conserva la última cifra del año", () => {
    const decadas = casillas("decadas");
    expect(decadas.map((c) => c.texto)).toEqual([
      "1990–1999",
      "2000–2009",
      "2010–2019",
      "2020–2029",
      "2030–2039",
      "2040–2049",
      "2050–2059",
      "2060–2069",
      "2070–2079",
      "2080–2089",
      "2090–2099",
      "2100–2109",
    ]);
    expect(decadas.filter((c) => c.elegida).map((c) => c.nombre)).toEqual(["Años 2020 a 2029, década actual"]);
    expect(decadas[0].destino).toBe("1996-11");
    expect(decadas[5].nombre).toBe("Años 2040 a 2049");
  });

  it("lo que cae fuera de los años 1000 a 9999 no se puede elegir", () => {
    expect(casillas("anios", "1005-06").filter((c) => c.fuera).map((c) => c.texto)).toEqual(["999"]);
    expect(casillas("anios", "9995-06").filter((c) => c.fuera).map((c) => c.texto)).toEqual(["10000"]);
    expect(casillas("decadas", "1050-06").filter((c) => c.fuera).map((c) => c.texto)).toEqual(["990–999"]);
    expect(casillas("decadas", "9950-06").filter((c) => c.fuera).map((c) => c.texto)).toEqual(["10000–10009"]);
    expect(casillas("meses", "1000-06").some((c) => c.fuera)).toBe(false);
  });
});
