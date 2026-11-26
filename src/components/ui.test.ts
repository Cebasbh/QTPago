import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Alerta, Encabezado, SeccionDesplegable } from "./ui";

// HU02 · «Volver» vive en el encabezado compartido: Mi cuenta y las demás pantallas con `volver` usan el mismo botón.
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => createElement("a", { href, ...resto }, children),
}));

describe("Encabezado · área táctil (CA-02.23)", () => {
  it("CP-02.36: «Volver» tiene área táctil de 44 px (PA-6)", () => {
    const html = renderToStaticMarkup(createElement(Encabezado, { titulo: "Mi cuenta", volver: "/ajustes" }));
    const volver = html.match(/<a\b[^>]*aria-label="Volver"[^>]*>/)?.[0] ?? "";
    expect(volver).toContain('href="/ajustes"');
    expect(volver).toContain("size-11");
  });
});

// Las pantallas animadas (globals.css) reconocen los avisos y los desplegables por su clase.
describe("Marcas para el movimiento", () => {
  it("los avisos llevan la clase «alerta» en sus tres tipos, sin cambiar cómo se anuncian", () => {
    for (const [tipo, rol] of [["error", "alert"], ["ok", "status"], ["info", "status"]] as const) {
      const html = renderToStaticMarkup(Alerta({ tipo, children: "Mensaje" }));
      expect(html).toMatch(new RegExp(`^<p role="${rol}" class="alerta `));
    }
  });

  it("la sección plegable lleva la clase «plegable», cerrada o abierta", () => {
    for (const abierta of [false, true]) {
      const html = renderToStaticMarkup(SeccionDesplegable({ titulo: "Contraseña", abierta, children: "contenido" }));
      const apertura = html.match(/^<details\b[^>]*>/)?.[0] ?? "";
      expect(apertura).toMatch(/class="plegable /);
      expect(/\sopen=""/.test(apertura)).toBe(abierta);
    }
  });
});
