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

describe("proxy sin sesión en las pantallas de configuración financiera", () => {
  it("ajustes, categorías, métodos de pago y tarjetas llevan al inicio de sesión", async () => {
    const rutas = ["/ajustes", "/ajustes/categorias", "/ajustes/metodos", "/ajustes/tarjetas", "/ajustes/tarjetas/nueva"];
    for (const ruta of [...rutas, "/ajustes/tarjetas/0b6f5a8e-1c2d-4e3f-8a9b-0c1d2e3f4a5b"]) {
      const res = await proxy(pedir(ruta));
      expect(res.status, ruta).toBe(307);
      expect(destino(res), ruta).toBe(`${BASE}/login`);
    }
  });
});

describe("proxy sin sesión en una llamada a una Server Action (HU02, CA-02.12)", () => {
  const accion = (ruta: string) =>
    new NextRequest(new URL(ruta, BASE), { method: "POST", headers: { "next-action": "7f00aa11", "content-type": "text/plain;charset=UTF-8" }, body: "[]" });

  it("CP-02.29: en lugar de un 307, que el cliente de Next no puede seguir, responde con su señal de redirección a /login", async () => {
    const res = await proxy(accion("/ajustes/cuenta"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-action-redirect")).toBe("/login;replace");
  });

  it("un formulario enviado sin JavaScript (sin la cabecera Next-Action) sigue yendo a /login con un 307", async () => {
    const res = await proxy(new NextRequest(new URL("/ajustes/cuenta", BASE), { method: "POST", body: new FormData() }));
    expect(res.status).toBe(307);
    expect(destino(res)).toBe(`${BASE}/login`);
  });

  it("con sesión, la llamada a la Server Action pasa", async () => {
    sesion.sub = "usuario-1";
    expect(continua(await proxy(accion("/ajustes/cuenta")))).toBe(true);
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
