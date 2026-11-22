import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearClienteServidor, requerirUsuario } from "./server";

// Dobles de Next y de @supabase/ssr para revisar cómo se crea el cliente de servidor.
const { sesion, crearCliente } = vi.hoisted(() => {
  const sesion: { sub: string | null } = { sub: null };
  const crearCliente = vi.fn<(url?: string, clave?: string, opciones?: { cookieOptions?: Record<string, unknown> }) => unknown>(() => ({
    auth: {
      getClaims: async () => ({ data: sesion.sub ? { claims: { sub: sesion.sub, email: "ana@ejemplo.com" } } : null, error: null }),
    },
  }));
  return { sesion, crearCliente };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`NEXT_REDIRECT ${destino}`);
  },
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: crearCliente }));

beforeEach(() => {
  sesion.sub = null;
  crearCliente.mockClear();
});

describe("cliente de Supabase en el servidor", () => {
  it("usa cookies de sesión HttpOnly y SameSite=Lax (CA-01.28)", async () => {
    await crearClienteServidor();
    expect(crearCliente.mock.calls[0][2]?.cookieOptions).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("sin sesión, requerirUsuario lleva a /login (CA-01.13)", async () => {
    await expect(requerirUsuario()).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("con sesión, requerirUsuario devuelve el usuario de los claims", async () => {
    sesion.sub = "usuario-1";
    await expect(requerirUsuario()).resolves.toMatchObject({ userId: "usuario-1", email: "ana@ejemplo.com" });
  });
});
