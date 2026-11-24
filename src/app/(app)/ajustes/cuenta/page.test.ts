import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PaginaCuenta from "./page";

// HU02 · Dobles de la sesión, de las lecturas y de Next: la pantalla se prueba por lo que muestra.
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
  obtenerMonedas: async () => [
    { codigo: "EUR", nombre: "Euro", simbolo: "€" },
    { codigo: "PEN", nombre: "Sol peruano", simbolo: "S/" },
  ],
}));
vi.mock("./acciones", () => ({ cambiarClave: vi.fn(), subirFoto: vi.fn(), quitarFoto: vi.fn(), eliminarCuenta: vi.fn() }));
vi.mock("../acciones", () => ({ actualizarPerfil: vi.fn(), guardarCategoria: vi.fn(), guardarMetodo: vi.fn(), guardarTarjeta: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/ajustes/cuenta", redirect: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => createElement("a", { href, ...resto }, children),
  useLinkStatus: () => ({ pending: false }),
}));

const pintar = async () => renderToStaticMarkup(await PaginaCuenta());
const etiqueta = (html: string, patron: RegExp) => html.match(patron)?.[0] ?? "";
const campo = (html: string, id: string) => etiqueta(html, new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`));

describe("Mi cuenta · consulta (CA-02.1, CA-02.2)", () => {
  it("CP-02.01: el formulario se pinta con los datos guardados", async () => {
    const html = await pintar();
    expect(campo(html, "nombres")).toContain('value="Ana"');
    expect(campo(html, "apellidos")).toContain('value="Quispe Ñaupa"');
    expect(html).toMatch(/<option\b[^>]*value="PEN"[^>]*selected|<option\b[^>]*selected[^>]*value="PEN"/);
  });

  it("CP-02.02: muestra el correo de la cuenta en solo lectura, fuera del formulario", async () => {
    const html = await pintar();
    expect(html).toMatch(/<dt\b[^>]*>Correo<\/dt>\s*<dd\b[^>]*>ana@ejemplo\.com<\/dd>/);
    expect(html).not.toMatch(/<input\b[^>]*\bname="correo"/);
  });
});

describe("Mi cuenta · campos y área táctil (CA-02.7, CA-02.15, CA-02.23)", () => {
  it("CP-02.14: los dos campos limitan a 60 caracteres; solo el nombre es obligatorio (PA-5)", async () => {
    const html = await pintar();
    expect(campo(html, "nombres")).toMatch(/maxLength="60"|maxlength="60"/i);
    expect(campo(html, "nombres")).toMatch(/\brequired\b/);
    expect(campo(html, "apellidos")).toMatch(/maxLength="60"|maxlength="60"/i);
    expect(campo(html, "apellidos")).not.toMatch(/\brequired\b/);
  });

  it("CP-02.36: el navegador puede autocompletar el nombre y el apellido", async () => {
    const html = await pintar();
    expect(campo(html, "nombres")).toMatch(/autoComplete="given-name"/i);
    expect(campo(html, "apellidos")).toMatch(/autoComplete="family-name"/i);
  });

  it("CP-02.36: «Guardar cambios» tiene área táctil de 44 px (PA-6)", async () => {
    const html = await pintar();
    expect(etiqueta(html, /<button\b[^>]*>(?=Guardar cambios<\/button>)/)).toContain("min-h-11");
  });
});

describe("Mi cuenta · fecha de registro y secciones", () => {
  it("muestra «Miembro desde» con el día del alta en Lima", async () => {
    const html = await pintar();
    expect(html).toMatch(/<dt\b[^>]*>Miembro desde<\/dt>\s*<dd\b[^>]*>16 de noviembre de 2026<\/dd>/);
  });

  it("Mi cuenta reúne foto, datos, contraseña y eliminar cuenta, en ese orden", async () => {
    const html = await pintar();
    const titulos = [...html.matchAll(/<h2\b[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);
    expect(titulos).toEqual(["Foto de perfil", "Datos personales", "Contraseña", "Eliminar cuenta"]);
  });
});
