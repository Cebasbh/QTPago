import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RangoFechas } from "./rango-fechas";

// Las fechas del rango del resumen. El navegador se simula: sin JavaScript (lo que entrega el servidor) o con el
// JavaScript de la página ya en marcha. Teclear una fecha y abrir el calendario se comprueban en el navegador; cómo se
// lee lo tecleado, en src/lib/fechas.test.ts.
const navegador = vi.hoisted(() => ({ conJavaScript: false }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useSyncExternalStore: <T,>(_suscribir: unknown, enNavegador: () => T, enServidor: () => T) => (navegador.conJavaScript ? enNavegador() : enServidor()) };
});

const pintarRango = () => renderToStaticMarkup(createElement(RangoFechas, { desde: "2026-10-15", hasta: "2026-11-18", hoy: "2026-11-26" }));
const etiquetas = (html: string, nombre: string) => html.match(new RegExp(`<${nombre}\\b[^>]*>`, "g")) ?? [];
// Sin distinguir mayúsculas: React escribe «inputMode» y «maxLength», y el navegador los lee igual.
const atributo = (etiqueta: string, nombre: string) => etiqueta.match(new RegExp(`\\s${nombre}="([^"]*)"`, "i"))?.[1] ?? null;

beforeEach(() => {
  navegador.conJavaScript = false;
});

describe("Fechas del rango", () => {
  it("sin JavaScript son campos de fecha del navegador, con su valor y sus límites", () => {
    const campos = etiquetas(pintarRango(), "input");
    expect(campos.map((c) => [atributo(c, "type"), atributo(c, "name"), atributo(c, "value")])).toEqual([
      ["date", "desde", "2026-10-15"],
      ["date", "hasta", "2026-11-18"],
    ]);
    for (const campo of campos) expect([atributo(campo, "min"), atributo(campo, "max")]).toEqual(["1000-01-01", "9999-12-31"]);
  });

  it("con JavaScript cada fecha se teclea en un campo de texto con el teclado de números, y viaja en un campo oculto con el mismo nombre", () => {
    navegador.conJavaScript = true;
    const html = pintarRango();
    const campos = etiquetas(html, "input");
    expect(campos.map((c) => [atributo(c, "type"), atributo(c, "name"), atributo(c, "value")])).toEqual([
      ["hidden", "desde", "2026-10-15"],
      ["text", null, "15/10/2026"],
      ["hidden", "hasta", "2026-11-18"],
      ["text", null, "18/11/2026"],
    ]);
    const tecleables = campos.filter((c) => atributo(c, "type") === "text");
    for (const campo of tecleables) expect([atributo(campo, "inputmode"), atributo(campo, "placeholder"), atributo(campo, "maxlength")]).toEqual(["numeric", "dd/mm/aaaa", "10"]);
    // Cada campo lleva su rótulo, y ninguno nace marcado como erróneo.
    const rotulos = [...html.matchAll(/<label\b[^>]*\sfor="([^"]*)"[^>]*>([^<]*)<\/label>/g)].map((m) => [m[2], tecleables.findIndex((c) => atributo(c, "id") === m[1])]);
    expect(rotulos).toEqual([
      ["Desde", 0],
      ["Hasta", 1],
    ]);
    expect(html).not.toContain("aria-invalid");
  });

  it("con JavaScript, junto a cada fecha hay un botón que abre su calendario, cerrado al llegar", () => {
    navegador.conJavaScript = true;
    const html = pintarRango();
    const botones = etiquetas(html, "button");
    expect(botones.map((b) => atributo(b, "aria-label"))).toEqual(["Abrir el calendario de la fecha inicial", "Abrir el calendario de la fecha final"]);
    for (const boton of botones) {
      expect([atributo(boton, "type"), atributo(boton, "aria-haspopup"), atributo(boton, "aria-expanded")]).toEqual(["button", "dialog", "false"]);
      // 44 px de ancho y todo el alto del campo.
      expect(atributo(boton, "class")?.split(" ")).toEqual(expect.arrayContaining(["w-11", "inset-y-0"]));
    }
    expect(html).not.toContain('role="dialog"');
  });
});
