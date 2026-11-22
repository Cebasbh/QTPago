import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hoyLima } from "@/lib/fechas";
import { config, proxy } from "./proxy";

// Doble de @supabase/ssr: solo importa si hay sesión (claims) y con qué opciones se creó el cliente.
const { sesion, crearCliente } = vi.hoisted(() => {
  const sesion: { sub: string | null } = { sub: null };
  const crearCliente = vi.fn<(url?: string, clave?: string, opciones?: { cookieOptions?: Record<string, unknown> }) => unknown>(() => ({
    auth: { getClaims: async () => ({ data: sesion.sub ? { claims: { sub: sesion.sub } } : null, error: null }) },
    rpc: async () => ({ error: null }),
  }));
  return { sesion, crearCliente };
});
vi.mock("@supabase/ssr", () => ({ createServerClient: crearCliente }));

const BASE = "http://localhost:3000";
const pedir = (ruta: string, cookie?: string) => new NextRequest(new URL(ruta, BASE), cookie ? { headers: { cookie } } : undefined);
const destino = (res: Response) => res.headers.get("location");
const continua = (res: Response) => res.headers.get("x-middleware-next") === "1";

beforeEach(() => {
  sesion.sub = null;
  crearCliente.mockClear();
});

describe("proxy sin sesión (CA-01.13)", () => {
  it.each(["/", "/movimientos", "/pagos", "/ajustes/cuenta"])("CP-01.29: %s lleva a /login", async (ruta) => {
    const res = await proxy(pedir(ruta));
    expect(res.status).toBe(307);
    expect(destino(res)).toBe(`${BASE}/login`);
  });

  it("descarta la query al redirigir", async () => {
    expect(destino(await proxy(pedir("/movimientos?p=2026-11")))).toBe(`${BASE}/login`);
  });

  it.each(["/login", "/registro", "/auth/confirm"])("%s es pública", async (ruta) => {
    expect(continua(await proxy(pedir(ruta)))).toBe(true);
  });

  it("una ruta que solo empieza con las mismas letras que /auth no es pública", async () => {
    expect(destino(await proxy(pedir("/authx")))).toBe(`${BASE}/login`);
  });
});

describe("proxy con sesión (CA-01.14)", () => {
  beforeEach(() => {
    sesion.sub = "usuario-1";
  });

  it.each(["/login", "/registro"])("CP-01.30: %s lleva a la pantalla principal", async (ruta) => {
    const res = await proxy(pedir(ruta));
    expect(res.status).toBe(307);
    expect(destino(res)).toBe(`${BASE}/`);
  });

  it("deja pasar a las rutas protegidas", async () => {
    // La cookie marca que la generación diaria de gastos fijos (RF12) ya corrió hoy.
    expect(continua(await proxy(pedir("/movimientos", `qtp_gf=usuario-1:${hoyLima()}`)))).toBe(true);
  });
});

describe("cookies de sesión (CA-01.28)", () => {
  it("crea el cliente de Supabase con cookies HttpOnly y SameSite=Lax", async () => {
    await proxy(pedir("/login"));
    expect(crearCliente.mock.calls[0][2]?.cookieOptions).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });
});

describe("rutas que pasan por el proxy", () => {
  it.each([
    ["/login", true],
    ["/movimientos", true],
    ["/sw.js", false],
    ["/manifest.webmanifest", false],
    ["/offline.html", false],
    ["/icons/icon-192.png", false],
    ["/_next/static/chunks/app.js", false],
  ])("%s: %s", (url, esperado) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(esperado);
  });
});
