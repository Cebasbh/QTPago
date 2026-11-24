import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CampoClave, ClavesRegistro } from "./campos-clave";
import { FormLogin, FormRegistro } from "./formularios";

// Campos de contraseña: se prueban por el HTML que pintan. Lo que pasa al hacer clic o al
// escribir se prueba en el navegador.
vi.mock("./acciones", () => ({ iniciarSesion: vi.fn(), registrarse: vi.fn() }));

const etiqueta = (html: string, patron: RegExp) => html.match(patron)?.[0] ?? "";
const campo = (html: string, id: string) => etiqueta(html, new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`));
const boton = (html: string, controla: string) => etiqueta(html, new RegExp(`<button\\b[^>]*\\baria-controls="${controla}"[^>]*>`));
const login = () => renderToStaticMarkup(createElement(FormLogin));
const registro = () => renderToStaticMarkup(createElement(FormRegistro));

describe("botón para mostrar u ocultar la contraseña", () => {
  it("login y registro tienen uno por cada contraseña, y la contraseña empieza oculta", () => {
    for (const [html, ids] of [[login(), ["clave"]], [registro(), ["clave", "clave2"]]] as const) {
      for (const id of ids) {
        expect(campo(html, id)).toMatch(/type="password"/);
        expect(boton(html, id)).toMatch(/aria-label="Mostrar contraseña"/);
      }
    }
  });

  it("el botón no envía el formulario y su ícono no se lee", () => {
    const html = renderToStaticMarkup(createElement(CampoClave, { id: "clave", etiqueta: "Contraseña", autoComplete: "current-password" }));
    expect(boton(html, "clave")).toMatch(/type="button"/);
    expect(html).toMatch(/<svg\b[^>]*aria-hidden="true"/);
  });

  it("al mostrarla no pasa por el corrector ni por la autocorrección del teclado", () => {
    for (const html of [login(), registro()]) {
      const clave = campo(html, "clave");
      expect(clave).toMatch(/spellcheck="false"/i);
      expect(clave).toMatch(/autocapitalize="none"/i);
      expect(clave).toMatch(/autocorrect="off"/i);
    }
  });

  it("el gestor de contraseñas sigue reconociendo cada campo", () => {
    expect(campo(login(), "clave")).toMatch(/autocomplete="current-password"/i);
    for (const id of ["clave", "clave2"]) expect(campo(registro(), id)).toMatch(/autocomplete="new-password"/i);
  });

  it("el login no exige 15 caracteres: las cuentas creadas antes de la política siguen entrando", () => {
    expect(campo(login(), "clave")).not.toMatch(/minlength/i);
    for (const id of ["clave", "clave2"]) expect(campo(registro(), id)).toMatch(/minlength="15"/i);
  });
});

describe("requisitos de la contraseña a la vista en el registro", () => {
  it("antes de escribir muestra el mínimo pendiente, con el contador en 0", () => {
    const html = renderToStaticMarkup(createElement(ClavesRegistro));
    expect(html).toContain("Pendiente: </span>Al menos 15 caracteres");
    expect(html).toMatch(/\(0\/15\)/);
    expect(html).toContain("Las contraseñas muy usadas se rechazan al crear la cuenta.");
    expect(html).not.toContain("Las contraseñas coinciden");
    expect(html).not.toContain("Las contraseñas no coinciden");
  });

  it("cada campo anuncia su requisito al lector de pantalla", () => {
    const html = registro();
    expect(campo(html, "clave")).toMatch(/aria-describedby="requisitos-clave"/);
    expect(campo(html, "clave2")).toMatch(/aria-describedby="coincidencia-clave"/);
    expect(html).toMatch(/<ul\b[^>]*id="requisitos-clave"/);
    expect(html).toMatch(/<p\b[^>]*id="coincidencia-clave"[^>]*role="status"|<p\b[^>]*role="status"[^>]*id="coincidencia-clave"/);
  });

  it("el login no muestra los requisitos: solo se piden al crear la contraseña", () => {
    expect(login()).not.toContain("requisitos-clave");
  });
});
