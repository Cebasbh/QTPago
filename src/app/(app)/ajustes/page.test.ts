import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PaginaAjustes from "./page";

// Ajustes muestra la foto de perfil en la fila que lleva a Mi cuenta.
vi.mock("@/lib/supabase/server", () => ({
  requerirUsuario: async () => ({ supabase: {}, userId: "uid-1", email: "ana@ejemplo.com" }),
}));
vi.mock("@/lib/datos", () => ({
  obtenerPerfil: async () => ({
    id: "uid-1",
    nombres: "Ana",
    apellidos: "Quispe",
    moneda_codigo: "PEN",
    rol: "principal",
    creado_en: "2026-11-17T00:12:26.618Z",
    foto_ruta: "uid-1/100.png",
  }),
}));
vi.mock("../../(auth)/acciones", () => ({ cerrarSesion: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/ajustes" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => createElement("a", { href, ...resto }, children),
  useLinkStatus: () => ({ pending: false }),
}));

describe("Ajustes", () => {
  it("la fila de Mi cuenta muestra la foto de perfil", async () => {
    const html = renderToStaticMarkup(await PaginaAjustes());
    const fila = html.match(/<a\b[^>]*href="\/ajustes\/cuenta"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    expect(fila).toContain('src="/ajustes/cuenta/foto?v=uid-1%2F100.png"');
    expect(fila).toContain("Mi cuenta");
  });

  it("los bloques entran al llegar y cada fila que lleva a otra pantalla termina en su flecha", async () => {
    const html = renderToStaticMarkup(await PaginaAjustes());
    expect(html).toMatch(/<div class="entrada mx-auto /);
    const filas = html.match(/<a\b[^>]*href="\/(?:ajustes\/|gastos-fijos)[^"]*"[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(filas).toHaveLength(5);
    for (const fila of filas) expect(fila).toMatch(/lucide-chevron-right[^"]*"[^>]*><path[^>]*><\/path><\/svg><\/a>$/);
  });
});
