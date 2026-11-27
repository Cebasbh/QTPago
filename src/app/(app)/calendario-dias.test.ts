import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarioDias } from "./calendario-dias";

// El calendario con el que se elige un día del rango, tal como se abre. Subir a los meses, los años y las décadas,
// deslizar la rejilla y el teclado se comprueban en el navegador; qué muestra cada vista, en src/lib/calendario.test.ts.
const pintar = (extremo: "desde" | "hasta") =>
  renderToStaticMarkup(createElement(CalendarioDias, { id: "c", extremo, rango: { desde: "2026-11-10", hasta: "2026-11-18" }, hoy: "2026-11-26", alElegir: () => {} }));
const etiquetas = (html: string, nombre: string) => html.match(new RegExp(`<${nombre}\\b[^>]*>`, "g")) ?? [];
const atributo = (etiqueta: string, nombre: string) => etiqueta.match(new RegExp(`\\b${nombre}="([^"]*)"`))?.[1] ?? null;
const dias = (html: string) => etiquetas(html, "button").filter((b) => atributo(b, "data-dia"));
const dia = (html: string, fecha: string) => dias(html).find((b) => atributo(b, "data-dia") === fecha) ?? "";
const clases = (etiqueta: string) => atributo(etiqueta, "class")?.split(" ") ?? [];

describe("Calendario de días", () => {
  it("abre en el mes de la fecha, con las semanas de domingo a sábado y un día por casilla", () => {
    const html = pintar("hasta");
    expect(html).toContain(">Noviembre 2026<");
    expect([...html.matchAll(/<th\b[^>]*abbr="([^"]*)"[^>]*>([^<]*)<\/th>/g)].map((m) => `${m[2]}:${m[1]}`)).toEqual([
      "D:domingo",
      "L:lunes",
      "M:martes",
      "M:miércoles",
      "J:jueves",
      "V:viernes",
      "S:sábado",
    ]);
    expect(dias(html).map((b) => atributo(b, "data-dia"))).toEqual(Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`));
    // Siempre seis filas: el calendario no cambia de alto al pasar de un mes de cinco semanas a uno de seis.
    expect(html.match(/<tbody\b[^>]*>([\s\S]*)<\/tbody>/)?.[1].match(/<tr\b/g)).toHaveLength(6);
  });

  it("marca los dos extremos del rango, los días que quedan entre ellos y el día de hoy", () => {
    const html = pintar("hasta");
    for (const extremo of ["2026-11-10", "2026-11-18"]) expect(clases(dia(html, extremo))).toContain("bg-marca-700");
    expect(dias(html).filter((b) => clases(b).includes("bg-marca-50")).map((b) => atributo(b, "data-dia"))).toEqual(
      Array.from({ length: 7 }, (_, i) => `2026-11-${11 + i}`),
    );
    expect(dias(html).filter((b) => atributo(b, "aria-current") === "date").map((b) => atributo(b, "data-dia"))).toEqual(["2026-11-26"]);
    expect(atributo(dia(html, "2026-11-26"), "aria-label")).toBe("jueves 26 de noviembre de 2026, hoy");
    expect(atributo(dia(html, "2026-11-01"), "aria-label")).toBe("domingo 1 de noviembre de 2026");
  });

  it("la fecha que se está cambiando es la elegida y la única a la que llega el tabulador", () => {
    for (const [extremo, fecha] of [
      ["desde", "2026-11-10"],
      ["hasta", "2026-11-18"],
    ] as const) {
      const html = pintar(extremo);
      expect(dias(html).filter((b) => atributo(b, "aria-pressed") === "true").map((b) => atributo(b, "data-dia"))).toEqual([fecha]);
      expect(dias(html).filter((b) => atributo(b, "tabindex") === "0").map((b) => atributo(b, "data-dia"))).toEqual([fecha]);
      expect(html).toContain(extremo === "desde" ? 'aria-label="Elegir la fecha inicial"' : 'aria-label="Elegir la fecha final"');
    }
  });

  it("el título, entre las flechas de mes anterior y siguiente, es el botón que lleva a elegir otro mes; los tres miden 44 px", () => {
    const cabecera = etiquetas(pintar("hasta"), "button").filter((b) => !atributo(b, "data-dia"));
    expect(cabecera.map((b) => atributo(b, "aria-label"))).toEqual(["Mes anterior", "Noviembre 2026, elegir otro mes", "Mes siguiente"]);
    for (const boton of cabecera) expect(atributo(boton, "type")).toBe("button");
    expect(cabecera.map((b) => clases(b).some((c) => c === "size-11" || c === "min-h-11"))).toEqual([true, true, true]);
  });

  it("la rejilla se puede deslizar hacia los lados sin que la pantalla deje de desplazarse hacia arriba y abajo", () => {
    const zona = etiquetas(pintar("hasta"), "div").find((d) => d.includes("data-deslizable")) ?? "";
    expect(clases(zona)).toContain("touch-pan-y");
  });
});
