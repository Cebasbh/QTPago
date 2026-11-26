import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import LayoutAuth from "./layout";
import PaginaLogin from "./login/page";
import PaginaRegistro from "./registro/page";

// Pantallas de acceso: qué entra con movimiento al llegar y qué se queda quieto. Se prueba por el HTML;
// el movimiento en sí está en globals.css y se comprueba en el navegador.
vi.mock("./acciones", () => ({ iniciarSesion: vi.fn(), registrarse: vi.fn() }));

const login = async () => renderToStaticMarkup(await PaginaLogin({ searchParams: Promise.resolve({}) }));
const registro = () => renderToStaticMarkup(createElement(PaginaRegistro));

describe("Pantallas de acceso · entrada del contenido", () => {
  it("el título y el formulario entran al llegar; el formulario, dentro de un bloque propio que no se vuelve a montar", async () => {
    for (const html of [await login(), registro()]) {
      expect(html).toMatch(/^<div class="entrada"><div\b[^>]*><h1\b/);
      // Tras un error del servidor se vuelve a montar el formulario, no su bloque: por eso no vuelve a entrar.
      expect(html).toMatch(/<div><form\b/);
    }
  });

  it("la zona de acceso activa el movimiento y el logo queda fuera de lo que entra", async () => {
    const html = renderToStaticMarkup(LayoutAuth({ children: await PaginaLogin({ searchParams: Promise.resolve({}) }) }));
    expect(html).toMatch(/<main class="animada /);
    expect(html.indexOf("<img")).toBeGreaterThan(-1);
    expect(html.indexOf("<img")).toBeLessThan(html.indexOf('class="entrada"'));
  });
});
