import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LayoutApp from "./layout";

// La foto de perfil también se ve fuera de Mi cuenta: en la barra lateral (escritorio) y en la cabecera (celular).
// En el celular la foto es, además, lo que abre el menú.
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
  const cabecera = (html: string) => html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] ?? "";

  it("con foto, se ve en los dos lugares y la de la cabecera es el botón que abre el menú", async () => {
    perfil.foto_ruta = "uid-1/100.png";
    const html = await pintar();
    expect(html.match(/<img\b[^>]*src="\/ajustes\/cuenta\/foto\?v=uid-1%2F100\.png"/g)).toHaveLength(2);
    const botonCabecera = cabecera(html).match(/<button\b[^>]*aria-label="Abrir menú"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
    expect(botonCabecera).toContain("/ajustes/cuenta/foto?v=uid-1%2F100.png");
    expect(botonCabecera.match(/<button\b[^>]*>/)?.[0]).toContain("size-11");
  });

  it("en la cabecera del celular la foto va a la izquierda y el logo al centro, sin más botones", async () => {
    const html = cabecera(await pintar());
    // Tres columnas: la foto, el logo y un hueco del ancho de la foto, que deja el logo en el centro de la pantalla.
    expect(html).toContain("grid-cols-[2.75rem_1fr_2.75rem]");
    expect(html.match(/<(?:button|a)\b/g)).toEqual(["<button", "<a"]);
    const logo = html.match(/<a\b[^>]*>/)?.[0] ?? "";
    expect(logo).toContain('href="/"');
    expect(logo.match(/class="([^"]*)"/)?.[1].split(" ")).toContain("justify-self-center");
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

describe("Menú con todas las pantallas", () => {
  const menu = (html: string) => html.match(/<aside\b[^>]*>[\s\S]*?<\/aside>/)?.[0] ?? "";
  // Sin distinguir mayúsculas: React escribe «popoverTarget» y el navegador lo lee igual.
  const atributo = (etiqueta: string, nombre: string) => etiqueta.match(new RegExp(`\\b${nombre}="([^"]*)"`, "i"))?.[1] ?? null;
  const boton = (html: string, nombre: string) => html.match(new RegExp(`<button\\b[^>]*aria-label="${nombre}"[^>]*>`))?.[0] ?? "";

  it("es uno solo, para el celular y para pantallas grandes, e incluye Recordatorios", async () => {
    const html = await pintar();
    expect(html.match(/<nav\b/g)).toHaveLength(1);
    expect([...menu(html).matchAll(/<nav\b[^>]*>([\s\S]*?)<\/nav>/g)].flatMap((nav) => [...nav[1].matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((a) => a[1]))).toEqual([
      "/",
      "/pagos",
      "/recordatorios",
      "/hogar",
      "/movimientos",
      "/tarjetas",
      "/gastos-fijos",
      "/presupuestos",
      "/ajustes",
    ]);
  });

  it("en el celular se abre desde la cabecera y se cierra desde dentro sin JavaScript, con botones de 44 px", async () => {
    const html = await pintar();
    const lateral = menu(html).match(/<aside\b[^>]*>/)?.[0] ?? "";
    expect(atributo(lateral, "popover")).toBe("auto");
    const id = atributo(lateral, "id");
    expect(id).toBeTruthy();

    const cabecera = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] ?? "";
    const abrir = boton(cabecera, "Abrir menú");
    expect(atributo(abrir, "popovertarget")).toBe(id);
    expect(atributo(abrir, "popovertargetaction")).toBeNull();
    const cerrar = boton(menu(html), "Cerrar menú");
    expect([atributo(cerrar, "popovertarget"), atributo(cerrar, "popovertargetaction")]).toEqual([id, "hide"]);
    for (const b of [abrir, cerrar]) expect(atributo(b, "class")?.split(" ")).toContain("size-11");
  });

  it("escondido no ocupa la pantalla del celular y en pantallas grandes es la barra fija; abierto respeta las zonas del sistema", async () => {
    const clases = atributo(menu(await pintar()).match(/<aside\b[^>]*>/)?.[0] ?? "", "class")?.split(" ") ?? [];
    // Sin «hidden» ni «flex» a secas: cerrado lo oculta el navegador, y solo se pinta abierto o en pantallas grandes.
    expect(clases).toEqual(expect.arrayContaining(["menu-lateral", "open:flex", "lg:flex"]));
    expect(clases).not.toContain("flex");
    expect(clases).not.toContain("hidden");
    expect(clases).toEqual(expect.arrayContaining(["pt-[calc(0.75rem+env(safe-area-inset-top))]", "pb-[calc(0.75rem+env(safe-area-inset-bottom))]"]));
  });
});
