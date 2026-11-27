import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BarraCarga, FlechaFila } from "./cliente";

// La flecha de las filas de Ajustes avisa de que la pantalla de destino está cargando.
// El estado de la navegación se simula: en reposo o con la pantalla de destino todavía en camino.
const enlace = vi.hoisted(() => ({ pending: false }));
vi.mock("next/link", () => ({ default: () => null, useLinkStatus: () => ({ pending: enlace.pending }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/ajustes" }));

const pintar = () => renderToStaticMarkup(createElement(FlechaFila));
const clases = (html: string) => html.match(/<svg\b[^>]*class="([^"]*)"/)?.[1].split(" ") ?? [];

beforeEach(() => {
  enlace.pending = false;
});

describe("Flecha de las filas que llevan a otra pantalla", () => {
  it("en reposo muestra la flecha y nada indica carga", () => {
    const html = pintar();
    expect(clases(html)).toContain("lucide-chevron-right");
    expect(html).not.toContain("data-cargando");
    expect(clases(html)).not.toContain("animate-spin");
  });

  it("mientras carga la pantalla de destino gira un indicador del mismo tamaño, que no se lee en voz alta", () => {
    const reposo = pintar();
    enlace.pending = true;
    const cargando = pintar();
    expect(cargando).toMatch(/<svg\b[^>]*data-cargando="true"/);
    expect(clases(cargando)).toContain("animate-spin");
    expect(clases(cargando)).not.toContain("lucide-chevron-right");
    // Mismo tamaño que la flecha: la fila no se mueve al cambiar una por otro.
    for (const html of [reposo, cargando]) {
      expect(clases(html)).toEqual(expect.arrayContaining(["size-5", "shrink-0"]));
      expect(html).toMatch(/<svg\b[^>]*aria-hidden="true"/);
    }
  });
});

describe("Aviso de carga de los enlaces que cambian lo que se ve sin salir de la pantalla", () => {
  const pintarBarra = () => renderToStaticMarkup(createElement(BarraCarga));

  it("en reposo no pinta nada: el enlace conserva solo su texto", () => {
    expect(pintarBarra()).toBe("");
  });

  it("mientras llega lo pedido late una barra al pie, fuera del flujo (no mueve nada), que no se lee en voz alta ni recibe toques", () => {
    enlace.pending = true;
    const html = pintarBarra();
    expect(html).toMatch(/^<span\b[^>]*><\/span>$/);
    expect(html).toContain('data-cargando="true"');
    expect(html).toContain('aria-hidden="true"');
    const clasesBarra = html.match(/class="([^"]*)"/)?.[1].split(" ") ?? [];
    expect(clasesBarra).toEqual(expect.arrayContaining(["absolute", "pointer-events-none", "animate-pulse"]));
  });
});
