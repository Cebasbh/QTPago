import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FormClave } from "./formularios";

// Formulario de Mi cuenta para cambiar la contraseña: se prueba por el HTML que pinta.
vi.mock("./acciones", () => ({ cambiarClave: vi.fn() }));

const etiqueta = (html: string, patron: RegExp) => html.match(patron)?.[0] ?? "";
const campo = (html: string, id: string) => etiqueta(html, new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`));
/** La etiqueta de apertura del botón con ese texto (React no garantiza el orden de los atributos). */
const boton = (html: string, texto: string) => etiqueta(html, new RegExp(`<button\\b[^>]*>(?=${texto}</button>)`));

describe("Mi cuenta · contraseña", () => {
  const html = renderToStaticMarkup(createElement(FormClave));

  it("pide la contraseña actual y la nueva dos veces, con el autocompletado de un gestor de contraseñas", () => {
    expect(campo(html, "clave_actual")).toMatch(/type="password"/);
    expect(campo(html, "clave_actual")).toMatch(/autoComplete="current-password"/i);
    expect(campo(html, "clave_actual")).toMatch(/\brequired\b/);
    for (const id of ["clave_nueva", "clave_nueva2"]) {
      expect(campo(html, id)).toMatch(/type="password"/);
      expect(campo(html, id)).toMatch(/autoComplete="new-password"/i);
      expect(campo(html, id)).toMatch(/minLength="15"/i);
    }
    expect(html).toContain("Mínimo 15 caracteres");
  });

  it("sin maxLength en las contraseñas: el navegador recortaría en silencio lo pegado (igual que en el registro)", () => {
    for (const id of ["clave_actual", "clave_nueva", "clave_nueva2"]) expect(campo(html, id)).not.toMatch(/maxLength/i);
  });

  it("«Cambiar contraseña» tiene área táctil de 44 px", () => {
    expect(boton(html, "Cambiar contraseña")).toContain("min-h-11");
  });
});
