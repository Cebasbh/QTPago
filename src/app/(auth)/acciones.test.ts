import { beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJE_REGISTRO_NO_COMPLETADO } from "@/lib/mensajes-auth";
import { cerrarSesion, iniciarSesion, registrarse } from "./acciones";

// Dobles de Supabase y de Next: las acciones se prueban por sus entradas y salidas.
const { auth, Redireccion } = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  return { Redireccion, auth: { signInWithPassword: vi.fn(), signUp: vi.fn(), signOut: vi.fn() } };
});

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => ({ auth }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "http://localhost:3000" }) }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Redireccion(destino);
  },
}));

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  return fd;
}

/** Ejecuta la acción y devuelve el destino si redirigió, o el estado que devolvió. */
async function ejecutar<T>(accion: () => Promise<T>): Promise<{ destino?: string; estado?: T }> {
  try {
    return { estado: await accion() };
  } catch (e) {
    if (e instanceof Redireccion) return { destino: e.destino };
    throw e;
  }
}

const CLAVE = "Frase-de-prueba-2026";
const registro = (cambios: Record<string, string> = {}) =>
  formulario({ nombres: "Ana", apellidos: "Quispe", correo: "ana@ejemplo.com", clave: CLAVE, clave2: CLAVE, ...cambios });
const ALTA_CORRECTA = { data: { session: {}, user: {} }, error: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("iniciarSesion (CA-01.8 a CA-01.12)", () => {
  it("CP-01.18: con los campos vacíos no consulta a Supabase", async () => {
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo: "", clave: "" })));
    expect(r.estado).toEqual({ error: "Ingresa tu correo y contraseña.", valores: { correo: "" } });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("CP-01.20: sin contraseña no consulta a Supabase", async () => {
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo: "ana@ejemplo.com", clave: "" })));
    expect(r.estado?.error).toBe("Ingresa tu correo y contraseña.");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it.each(["ana@", "ana@dominio", "ana.ejemplo.com"])("CP-01.19: correo mal formado %s", async (correo) => {
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo, clave: CLAVE })));
    expect(r.estado?.error).toBe("Ingresa un correo válido.");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("CP-01.25 y CP-01.26: normaliza el correo, envía la contraseña sin cambios y entra", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo: "  ANA@Ejemplo.COM ", clave: " Clave Con Espacios " })));
    expect(r.destino).toBe("/");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: "ana@ejemplo.com", password: " Clave Con Espacios " });
  });

  it("CP-01.21 y CP-01.22: credenciales inválidas reciben un mensaje genérico y no se devuelve la contraseña", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials" } });
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo: "ana@ejemplo.com", clave: "incorrecta-123" })));
    expect(r.estado).toEqual({ error: "Correo o contraseña incorrectos.", valores: { correo: "ana@ejemplo.com" } });
  });

  it("CP-01.28: con demasiados intentos pide esperar", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "over_request_rate_limit", message: "Request rate limit reached" } });
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo: "ana@ejemplo.com", clave: CLAVE })));
    expect(r.estado?.error).toBe("Demasiados intentos. Espera unos minutos e intenta de nuevo.");
  });

  it("CP-01.46: si Supabase no responde, muestra un mensaje genérico", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "fetch failed" } });
    const r = await ejecutar(() => iniciarSesion(undefined, formulario({ correo: "ana@ejemplo.com", clave: CLAVE })));
    expect(r.estado?.error).toBe("No se pudo completar la operación. Intenta nuevamente.");
  });
});

describe("registrarse (CA-01.1 a CA-01.5, CA-01.19)", () => {
  it("CP-01.01 y CP-01.02: con datos válidos crea la cuenta con el correo normalizado y entra", async () => {
    auth.signUp.mockResolvedValue(ALTA_CORRECTA);
    const r = await ejecutar(() => registrarse(undefined, registro({ correo: " Ana@Ejemplo.com " })));
    expect(r.destino).toBe("/");
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "ana@ejemplo.com",
      password: CLAVE,
      options: { data: { nombres: "Ana", apellidos: "Quispe" }, emailRedirectTo: "http://localhost:3000/auth/confirm" },
    });
  });

  it("CP-01.10 y CP-01.12: el nombre es obligatorio, también si solo tiene espacios", async () => {
    for (const nombres of ["", "   "]) {
      const r = await ejecutar(() => registrarse(undefined, registro({ nombres })));
      expect(r.estado?.error).toBe("El nombre es obligatorio.");
    }
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it.each([
    ["nombres", "El nombre es obligatorio."],
    ["correo", "Ingresa tu correo."],
    ["clave", "La contraseña debe tener al menos 15 caracteres."],
    ["clave2", "Las contraseñas no coinciden."],
  ])("CP-01.11: con %s vacío no consulta a Supabase", async (campo, mensaje) => {
    const r = await ejecutar(() => registrarse(undefined, registro({ [campo]: "" })));
    expect(r.estado?.error).toBe(mensaje);
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("CP-01.13: el nombre admite 60 caracteres y no 61", async () => {
    auth.signUp.mockResolvedValue(ALTA_CORRECTA);
    expect((await ejecutar(() => registrarse(undefined, registro({ nombres: "N".repeat(60) })))).destino).toBe("/");
    const r = await ejecutar(() => registrarse(undefined, registro({ nombres: "N".repeat(61) })));
    expect(r.estado?.error).toBe("El nombre admite como máximo 60 caracteres.");
  });

  it.each([
    ["vacío", "", "Ingresa tu correo."],
    ["sin @", "ana.ejemplo.com", "Ingresa un correo válido."],
    ["de 255 caracteres", `${"a".repeat(64)}@${"d".repeat(186)}.com`, "El correo admite como máximo 254 caracteres."],
  ])("CP-01.03 y CP-01.04: rechaza el correo %s", async (_caso, correo, mensaje) => {
    const r = await ejecutar(() => registrarse(undefined, registro({ correo })));
    expect(r.estado?.error).toBe(mensaje);
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("CP-01.06 y CP-01.07: 14 caracteres no, 15 sí (valor límite)", async () => {
    auth.signUp.mockResolvedValue(ALTA_CORRECTA);
    const r14 = await ejecutar(() => registrarse(undefined, registro({ clave: "frase-de-prueb", clave2: "frase-de-prueb" })));
    expect(r14.estado?.error).toBe("La contraseña debe tener al menos 15 caracteres.");
    const r15 = await ejecutar(() => registrarse(undefined, registro({ clave: "frase-de-prueba", clave2: "frase-de-prueba" })));
    expect(r15.destino).toBe("/");
  });

  it("CP-01.08: una contraseña de 73 bytes no llega a Supabase", async () => {
    const larga = "Qa-" + "x".repeat(70);
    const r = await ejecutar(() => registrarse(undefined, registro({ clave: larga, clave2: larga })));
    expect(r.estado?.error).toBe("La contraseña admite como máximo 72 caracteres (las letras con tilde y la ñ cuentan doble).");
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("CP-01.48: rechaza una contraseña de la lista de comunes (ASVS 6.2.4)", async () => {
    const r = await ejecutar(() => registrarse(undefined, registro({ clave: "1qaz2wsx3edc4rfv", clave2: "1qaz2wsx3edc4rfv" })));
    expect(r.estado?.error).toBe("Esa contraseña aparece en listas de contraseñas filtradas. Elige otra.");
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("CP-01.09: acepta espacios y ñ y no recorta la contraseña", async () => {
    auth.signUp.mockResolvedValue(ALTA_CORRECTA);
    const conEspacios = " año de la ñandú ";
    expect((await ejecutar(() => registrarse(undefined, registro({ clave: conEspacios, clave2: conEspacios })))).destino).toBe("/");
    expect(auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ password: conEspacios }));
  });

  it("CP-01.14: las contraseñas deben coincidir", async () => {
    const r = await ejecutar(() => registrarse(undefined, registro({ clave2: "Frase-de-prueba-2027" })));
    expect(r.estado?.error).toBe("Las contraseñas no coinciden.");
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("CP-01.05: con un correo ya registrado responde con un mensaje neutro y sin devolver contraseñas", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null, user: null }, error: { code: "user_already_exists", message: "User already registered" } });
    const r = await ejecutar(() => registrarse(undefined, registro()));
    expect(r.estado).toEqual({
      error: MENSAJE_REGISTRO_NO_COMPLETADO,
      valores: { nombres: "Ana", apellidos: "Quispe", correo: "ana@ejemplo.com" },
    });
  });

  it("si Supabase exigiera confirmar el correo, avisa en lugar de entrar", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null, user: { id: "u1" } }, error: null });
    const r = await ejecutar(() => registrarse(undefined, registro()));
    expect(r.estado).toEqual({ ok: "Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión." });
  });
});

describe("cerrarSesion (CA-01.16, CA-01.26)", () => {
  it("CP-01.33: cierra la sesión y vuelve a /login", async () => {
    auth.signOut.mockResolvedValue({ error: null });
    const r = await ejecutar(() => cerrarSesion());
    expect(r.destino).toBe("/login");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(auth.signOut).toHaveBeenCalledWith();
  });

  it("CP-01.38: si Supabase no responde, cierra al menos la sesión de este dispositivo", async () => {
    auth.signOut.mockResolvedValue({ error: { message: "fetch failed" } });
    const r = await ejecutar(() => cerrarSesion());
    expect(r.destino).toBe("/login");
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: "local" });
  });
});
