import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PantallaError from "./error";

// Dobles de Next y de la acción de cierre: la pantalla se prueba por lo que muestra.
const navegacion = vi.hoisted(() => ({ ruta: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navegacion.ruta }));
vi.mock("./(auth)/acciones", () => ({ cerrarSesion: async () => {} }));

const pintar = (error: unknown) => renderToStaticMarkup(createElement(PantallaError, { error, retry: () => {} }));

beforeEach(() => {
  navegacion.ruta = "/";
});

describe("CP-01.49 · pantalla de error (CA-01.26)", () => {
  it("si falla una pantalla con sesión, por ejemplo porque no existe el perfil, ofrece reintentar y cerrar sesión", () => {
    navegacion.ruta = "/ajustes";
    const sinPerfil = Object.assign(new Error("JSON object requested, multiple (or no) rows returned"), { digest: "1234567890" });
    const html = pintar(sinPerfil);
    expect(html).toContain("No pudimos cargar esta pantalla");
    expect(html).toContain("Reintentar");
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("Código para soporte: 1234567890");
    expect(html).not.toContain("rows returned");
  });

  it.each(["/login", "/registro"])("en %s no ofrece cerrar sesión, porque no hay sesión", (ruta) => {
    navegacion.ruta = ruta;
    const html = pintar(new Error("fallo"));
    expect(html).toContain("Reintentar");
    expect(html).not.toContain("Cerrar sesión");
  });

  it("si lo lanzado no es un Error, no muestra código", () => {
    expect(pintar("texto")).not.toContain("Código para soporte");
  });

  it("los botones tienen área táctil de 44 px (PA-7)", () => {
    navegacion.ruta = "/";
    const html = pintar(new Error("fallo"));
    expect(html.match(/min-h-11/g)).toHaveLength(2);
  });
});
