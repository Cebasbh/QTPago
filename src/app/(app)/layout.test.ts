import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LayoutApp from "./layout";

// La foto de perfil también se ve fuera de Mi cuenta: en la barra lateral (escritorio) y en la cabecera (celular).
const perfil = vi.hoisted(() => ({ foto_ruta: null as string | null }));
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
    foto_ruta: perfil.foto_ruta,
  }),
}));
vi.mock("../(auth)/acciones", () => ({ cerrarSesion: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => createElement("a", { href, ...resto }, children),
  useLinkStatus: () => ({ pending: false }),
}));

const pintar = async () => renderToStaticMarkup(await LayoutApp({ children: createElement("p", null, "contenido") }));

beforeEach(() => {
  perfil.foto_ruta = null;
});

describe("La foto de perfil en la barra lateral y en la cabecera", () => {
  it("con foto, se ve en los dos lugares y la de la cabecera lleva a Ajustes", async () => {
    perfil.foto_ruta = "uid-1/100.png";
    const html = await pintar();
    expect(html.match(/<img\b[^>]*src="\/ajustes\/cuenta\/foto\?v=uid-1%2F100\.png"/g)).toHaveLength(2);
    const enlaceCabecera = html.match(/<a\b[^>]*aria-label="Ajustes"[^>]*>/)?.[0] ?? "";
    expect(enlaceCabecera).toContain('href="/ajustes"');
    expect(enlaceCabecera).toContain("size-11");
  });

  it("sin foto, muestra las iniciales en los dos lugares", async () => {
    const html = await pintar();
    expect(html.match(/>AQ</g)).toHaveLength(2);
    expect(html).not.toContain("/ajustes/cuenta/foto");
  });

  it("la barra lateral sigue mostrando el nombre y el correo, y lleva a Mi cuenta", async () => {
    const html = await pintar();
    expect(html).toMatch(/<a\b[^>]*href="\/ajustes\/cuenta"[^>]*>[\s\S]*?Ana Quispe[\s\S]*?ana@ejemplo\.com[\s\S]*?<\/a>/);
  });
});

describe("Zona de gestos del celular", () => {
  it("con la app instalada, el final del contenido deja libre la zona de gestos de abajo", async () => {
    const principal = (await pintar()).match(/<main\b[^>]*>/)?.[0] ?? "";
    expect(principal).toContain("pb-[calc(4rem+env(safe-area-inset-bottom))]");
  });
});
