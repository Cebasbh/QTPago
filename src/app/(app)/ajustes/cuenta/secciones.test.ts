import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FormClave, FormEliminarCuenta } from "./formularios";
import PaginaCuenta from "./page";

// Mi cuenta: contraseña y eliminar cuenta van plegadas; foto y datos personales, siempre a la vista.
// El estado de la última respuesta del servidor se simula para pintar los formularios como después de enviarlos.
const respuesta = vi.hoisted(() => ({ estado: undefined as unknown }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [respuesta.estado ?? inicial, () => {}, false] };
});
vi.mock("@/lib/supabase/server", () => ({
  requerirUsuario: async () => ({ supabase: {}, userId: "uid-1", email: "ana@ejemplo.com" }),
}));
vi.mock("@/lib/datos", () => ({
  obtenerPerfil: async () => ({
    id: "uid-1",
    nombres: "Ana",
    apellidos: "Quispe Ñaupa",
    moneda_codigo: "PEN",
    rol: "principal",
    creado_en: "2026-11-17T00:12:26.618Z",
    foto_ruta: null,
  }),
  obtenerMonedas: async () => [{ codigo: "PEN", nombre: "Sol peruano", simbolo: "S/" }],
}));
vi.mock("./acciones", () => ({ cambiarClave: vi.fn(), subirFoto: vi.fn(), quitarFoto: vi.fn(), eliminarCuenta: vi.fn() }));
vi.mock("../acciones", () => ({ actualizarPerfil: vi.fn(), guardarCategoria: vi.fn(), guardarMetodo: vi.fn(), guardarTarjeta: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/ajustes/cuenta", redirect: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => createElement("a", { href, ...resto }, children),
  useLinkStatus: () => ({ pending: false }),
}));

/** Título de cada desplegable y si se pinta abierto. */
const desplegables = (html: string) =>
  [...html.matchAll(/<details\b([^>]*)>[\s\S]*?<h2\b[^>]*>([^<]+)<\/h2>/g)].map((m) => ({
    titulo: m[2],
    abierto: /\sopen=""/.test(m[1]),
  }));

beforeEach(() => {
  respuesta.estado = undefined;
});

describe("Mi cuenta · secciones plegadas", () => {
  it("contraseña y eliminar cuenta se pliegan; foto y datos personales quedan a la vista", async () => {
    const html = renderToStaticMarkup(await PaginaCuenta());
    expect(desplegables(html)).toEqual([
      { titulo: "Contraseña", abierto: false },
      { titulo: "Eliminar cuenta", abierto: false },
    ]);
    expect(html.match(/<details\b/g)).toHaveLength(2);
  });

  it("el título se toca para abrir: va dentro del resumen del desplegable", () => {
    const html = renderToStaticMarkup(createElement(FormClave));
    expect(html).toMatch(/<summary\b[^>]*>[\s\S]*?<h2\b[^>]*>Contraseña<\/h2>[\s\S]*?<\/summary>/);
  });

  it("con un aviso del servidor, la contraseña se pinta abierta (también sin JavaScript)", () => {
    respuesta.estado = { error: "Las contraseñas no coinciden." };
    const html = renderToStaticMarkup(createElement(FormClave));
    expect(desplegables(html)).toEqual([{ titulo: "Contraseña", abierto: true }]);
    expect(html).toContain("Las contraseñas no coinciden.");
  });

  it("con un aviso del servidor, eliminar cuenta se pinta abierta con el correo escrito", () => {
    respuesta.estado = { error: "Escribe tu correo tal como aparece arriba para confirmar.", valores: { confirmar_correo: "otro@ejemplo.com" } };
    const html = renderToStaticMarkup(createElement(FormEliminarCuenta, { correo: "ana@ejemplo.com" }));
    expect(desplegables(html)).toEqual([{ titulo: "Eliminar cuenta", abierto: true }]);
    expect(html).toMatch(/<input\b[^>]*\bid="confirmar_correo"[^>]*\bvalue="otro@ejemplo\.com"/);
  });
});
