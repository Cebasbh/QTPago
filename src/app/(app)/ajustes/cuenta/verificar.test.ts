import { beforeEach, describe, expect, it, vi } from "vitest";
import { abrirSesionVerificada } from "./verificar";

// La contraseña se comprueba con una sesión aparte: no toca las cookies de la sesión del usuario.
const h = vi.hoisted(() => ({
  entrar: vi.fn(),
  salir: vi.fn(async () => ({ error: null })),
  opciones: [] as unknown[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _clave: string, opciones: unknown) => {
    h.opciones.push(opciones);
    return { auth: { signInWithPassword: h.entrar, signOut: h.salir } };
  },
}));

beforeEach(() => {
  h.entrar.mockReset();
  h.salir.mockClear();
  h.opciones = [];
});

describe("Comprobar la contraseña sin tocar la sesión del navegador", () => {
  it("con la contraseña correcta entrega un cliente con sesión nueva y, al cerrar, la cierra solo a ella", async () => {
    h.entrar.mockResolvedValue({ data: { session: {} }, error: null });
    const r = await abrirSesionVerificada("ana@ejemplo.com", "una frase larga y secreta");
    expect(h.entrar).toHaveBeenCalledWith({ email: "ana@ejemplo.com", password: "una frase larga y secreta" });
    expect(h.opciones[0]).toMatchObject({ auth: { persistSession: false, autoRefreshToken: false } });
    expect("cliente" in r).toBe(true);
    if ("cliente" in r) await r.cerrar();
    expect(h.salir).toHaveBeenCalledWith({ scope: "local" });
  });

  it("con la contraseña incorrecta devuelve el error de Supabase y no abre nada", async () => {
    h.entrar.mockResolvedValue({ data: { session: null }, error: { code: "invalid_credentials", message: "Invalid login credentials" } });
    const r = await abrirSesionVerificada("ana@ejemplo.com", "otra");
    expect(r).toEqual({ error: { code: "invalid_credentials", message: "Invalid login credentials" } });
    expect(h.salir).not.toHaveBeenCalled();
  });
});
