import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarioMeses, PanelMeses } from "./calendario-meses";

// El estado de la navegación se simula: en reposo o con el resumen del mes elegido todavía en camino.
const navegacion = vi.hoisted(() => ({ pending: false }));
vi.mock("next/link", () => ({
  default: ({ href, className, children, ...resto }: { href: string; className?: string; children: ReactNode; "aria-label"?: string; "aria-current"?: string }) =>
    createElement("a", { href, className, "aria-label": resto["aria-label"], "aria-current": resto["aria-current"] }, children),
  useLinkStatus: () => ({ pending: navegacion.pending }),
}));

beforeEach(() => {
  navegacion.pending = false;
});

const enlaces = (html: string) =>
  [...html.matchAll(/<a\b([^>]*)>/g)].map((a) => ({
    href: a[1].match(/href="([^"]*)"/)?.[1],
    nombre: a[1].match(/aria-label="([^"]*)"/)?.[1],
    elegido: /aria-current="page"/.test(a[1]),
  }));

describe("Calendario de meses del resumen", () => {
  it("muestra los 12 meses del año; cada uno abre su resumen y se marcan el elegido y el de hoy", () => {
    const meses = enlaces(renderToStaticMarkup(createElement(PanelMeses, { anio: 2026, mes: "2026-10", mesHoy: "2026-11" })));
    expect(meses.map((m) => m.href)).toEqual(Array.from({ length: 12 }, (_, i) => `/?p=2026-${String(i + 1).padStart(2, "0")}`));
    expect(meses[0].nombre).toBe("Enero 2026");
    expect(meses[8].nombre).toBe("Setiembre 2026");
    expect(meses[10].nombre).toBe("Noviembre 2026, mes actual");
    expect(meses.filter((m) => m.elegido).map((m) => m.href)).toEqual(["/?p=2026-10"]);
  });

  it("en otro año no marca ningún mes", () => {
    const meses = enlaces(renderToStaticMarkup(createElement(PanelMeses, { anio: 2025, mes: "2026-10", mesHoy: "2026-11" })));
    expect(meses.map((m) => m.href)[0]).toBe("/?p=2025-01");
    expect(meses.some((m) => m.elegido || m.nombre?.includes("mes actual"))).toBe(false);
  });

  it("cerrado solo muestra el botón que lo abre, de 44 px", () => {
    const html = renderToStaticMarkup(createElement(CalendarioMeses, { mes: "2026-10", mesHoy: "2026-11" }));
    const boton = html.match(/<button\b[^>]*>/)?.[0] ?? "";
    expect(boton).toContain('aria-label="Elegir mes en el calendario"');
    expect(boton).toContain('aria-expanded="false"');
    expect(boton).toMatch(/\bsize-11\b/);
    expect(html).not.toContain("/?p=");
  });

  it("mientras llega el resumen del mes tocado, su casilla gira un indicador en lugar del nombre y conserva cómo se lee en voz alta", () => {
    const pintar = () => renderToStaticMarkup(createElement(PanelMeses, { anio: 2026, mes: "2026-10", mesHoy: "2026-11" }));
    const enReposo = pintar();
    expect(enReposo).toContain(">Ene</a>");
    expect(enReposo).not.toContain("data-cargando");
    navegacion.pending = true;
    const cargando = pintar();
    const enero = cargando.match(/<a\b[^>]*aria-label="Enero 2026"[^>]*>(<svg\b[^>]*>)/)?.[1] ?? "";
    expect(enero).toContain('data-cargando="true"');
    expect(enero).toContain('aria-hidden="true"');
    expect(cargando).not.toContain(">Ene</a>");
  });
});
