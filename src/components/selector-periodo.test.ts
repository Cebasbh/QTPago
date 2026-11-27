import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SelectorPeriodo } from "./selector-periodo";

// El estado de la navegación se simula: en reposo o con el mes vecino todavía en camino.
const navegacion = vi.hoisted(() => ({ pending: false }));
vi.mock("next/link", () => ({
  default: ({ href, className, children, ...resto }: { href: string; className?: string; children: ReactNode; "aria-label"?: string }) =>
    createElement("a", { href, className, "aria-label": resto["aria-label"] }, children),
  useLinkStatus: () => ({ pending: navegacion.pending }),
}));

beforeEach(() => {
  navegacion.pending = false;
});

describe("Selector de mes", () => {
  it("las flechas tienen un área táctil de 44 × 44 px y llevan al mes vecino sin perder los demás filtros", () => {
    const html = renderToStaticMarkup(createElement(SelectorPeriodo, { periodo: "2026-12", ruta: "/movimientos", extra: { tipo: "gasto" } }));
    const flechas = html.match(/<a\b[^>]*aria-label="Mes (anterior|siguiente)"[^>]*>/g) ?? [];
    expect(flechas).toHaveLength(2);
    for (const a of flechas) expect(a).toMatch(/\bsize-11\b.*\bshrink-0\b/);
    expect(flechas[0]).toContain('href="/movimientos?tipo=gasto&amp;p=2026-11"');
    expect(flechas[1]).toContain('href="/movimientos?tipo=gasto&amp;p=2027-01"');
    expect(html).toContain(">Diciembre 2026<");
  });

  it("mientras llega el mes vecino, la flecha gira en su mismo sitio y deja la marca con la que la pantalla se atenúa", () => {
    const pintar = () => renderToStaticMarkup(createElement(SelectorPeriodo, { periodo: "2026-12", ruta: "/" }));
    const flechas = (html: string) => html.match(/<svg\b[^>]*>/g) ?? [];
    const clases = (svg: string) => svg.match(/class="([^"]*)"/)?.[1].split(" ") ?? [];
    expect(pintar()).not.toContain("data-cargando");
    navegacion.pending = true;
    const cargando = flechas(pintar());
    expect(cargando).toHaveLength(2);
    for (const svg of cargando) {
      expect(svg).toContain('data-cargando="true"');
      expect(clases(svg)).toEqual(expect.arrayContaining(["size-5", "animate-spin"]));
    }
  });
});
