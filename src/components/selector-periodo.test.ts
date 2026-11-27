import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SelectorPeriodo } from "./selector-periodo";

vi.mock("next/link", () => ({
  default: ({ href, className, children, ...resto }: { href: string; className?: string; children: ReactNode; "aria-label"?: string }) =>
    createElement("a", { href, className, "aria-label": resto["aria-label"] }, children),
  useLinkStatus: () => ({ pending: false }),
}));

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
});
