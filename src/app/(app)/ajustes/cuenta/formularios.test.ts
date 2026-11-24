import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FormClave, FormFoto } from "./formularios";

// Formularios de Mi cuenta para la contraseña y la foto: se prueban por el HTML que pintan.
vi.mock("./acciones", () => ({ cambiarClave: vi.fn(), subirFoto: vi.fn(), quitarFoto: vi.fn() }));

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

describe("Mi cuenta · foto de perfil", () => {
  it("acepta solo JPG, PNG y WebP, dice el máximo y, sin foto, no ofrece quitarla", () => {
    const html = renderToStaticMarkup(createElement(FormFoto, { tieneFoto: false }));
    expect(campo(html, "foto")).toMatch(/type="file"/);
    expect(campo(html, "foto")).toMatch(/name="foto"/);
    expect(campo(html, "foto")).toMatch(/accept="image\/jpeg,image\/png,image\/webp"/);
    expect(html).toContain("hasta 2 MB");
    expect(boton(html, "Subir foto")).toContain("min-h-11");
    expect(html).not.toContain("Quitar foto");
  });

  it("con foto ofrece «Quitar foto», con área táctil de 44 px", () => {
    const html = renderToStaticMarkup(createElement(FormFoto, { tieneFoto: true }));
    expect(boton(html, "Quitar foto")).toContain("min-h-11");
  });
});
