import { beforeEach, describe, expect, it, vi } from "vitest";
import { cambiarClave, eliminarCuenta, quitarFoto, subirFoto } from "./acciones";

// Mi cuenta: contraseña, foto de perfil y eliminación. Dobles de Supabase y de Next:
// cada acción se prueba por lo que escribe, lo que borra y lo que responde.
const h = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  type Falla = null | { code?: string; message: string };
  const bd = {
    sinSesion: false,
    fotoRuta: null as string | null,
    archivos: [] as string[],
    errorSubida: null as Falla,
    errorBorrado: null as Falla,
    errorLista: null as Falla,
    errorPerfil: null as Falla,
    errorClave: null as Falla,
    errorRpc: null as Falla,
    claveCorrecta: "frase actual muy larga",
    // Lo que hizo cada acción, en orden
    pasos: [] as string[],
    subidas: [] as { ruta: string; tipo?: string; bytes: number }[],
    borrados: [] as string[][],
    escrituras: [] as { datos: Record<string, unknown>; filtro: [string, string] }[],
  };
  // Sesión abierta con la contraseña recién escrita: la base de datos solo deja eliminar la cuenta con ella.
  const temporal = {
    auth: {
      updateUser: vi.fn(async (datos: { password: string }) => {
        bd.pasos.push(`cambiar clave (sesión verificada)`);
        void datos;
        return { data: {}, error: bd.errorClave };
      }),
    },
    rpc: async (funcion: string) => {
      bd.pasos.push(`rpc ${funcion} (sesión verificada)`);
      return { data: null, error: bd.errorRpc };
    },
  };
  const cerrarTemporal = vi.fn(async () => {
    bd.pasos.push("cerrar sesión verificada");
  });
  const supabase = {
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({ single: async () => ({ data: { foto_ruta: bd.fotoRuta }, error: null }) }),
      }),
      update: (datos: Record<string, unknown>) => ({
        eq: async (columna: string, valor: string) => {
          bd.pasos.push(`actualizar ${tabla}`);
          bd.escrituras.push({ datos, filtro: [columna, valor] });
          return { error: bd.errorPerfil };
        },
      }),
    }),
    storage: {
      from: (cubeta: string) => ({
        upload: async (ruta: string, archivo: Uint8Array, opciones?: { contentType?: string }) => {
          bd.pasos.push(`subir a ${cubeta}`);
          bd.subidas.push({ ruta, tipo: opciones?.contentType, bytes: archivo.byteLength });
          return { data: bd.errorSubida ? null : { path: ruta }, error: bd.errorSubida };
        },
        remove: async (rutas: string[]) => {
          bd.pasos.push(`borrar de ${cubeta}`);
          bd.borrados.push(rutas);
          return { data: [], error: bd.errorBorrado };
        },
        list: async (carpeta: string) => {
          bd.pasos.push(`listar ${cubeta}/${carpeta}`);
          return { data: bd.errorLista ? null : bd.archivos.map((name) => ({ name })), error: bd.errorLista };
        },
      }),
    },
    rpc: async (funcion: string) => {
      bd.pasos.push(`rpc ${funcion}`);
      return { data: null, error: bd.errorRpc };
    },
    auth: {
      signOut: async (opciones?: { scope?: string }) => {
        bd.pasos.push(`cerrar sesiones ${opciones?.scope ?? "global"}`);
        return { error: null };
      },
    },
  };
  const verificar = vi.fn(async (correo: string, clave: string) => {
    bd.pasos.push(`verificar ${correo}`);
    return clave === bd.claveCorrecta
      ? { cliente: temporal, cerrar: cerrarTemporal }
      : { error: { code: "invalid_credentials", message: "Invalid login credentials" } };
  });
  return { Redireccion, bd, supabase, temporal, cerrarTemporal, verificar, revalidar: vi.fn() };
});

vi.mock("@/lib/supabase/server", () => ({
  requerirUsuario: async () => {
    if (h.bd.sinSesion) throw new h.Redireccion("/login");
    return { supabase: h.supabase, userId: "uid-1", email: "ana@ejemplo.com" };
  },
}));
vi.mock("./verificar", () => ({ abrirSesionVerificada: h.verificar }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidar }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new h.Redireccion(destino);
  },
}));

type Accion = (estado: undefined, fd: FormData) => Promise<unknown>;
async function ejecutar(accion: Accion, campos: Record<string, string | File>) {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  try {
    return { estado: (await accion(undefined, fd)) as Record<string, unknown> };
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(200).fill(7)]);
const archivo = (bytes: Uint8Array<ArrayBuffer>, nombre: string, tipo: string) => new File([bytes], nombre, { type: tipo });
const NUEVA = "otra frase bastante larga";
const claves = (actual: string, nueva = NUEVA, repetida = nueva) => ({ clave_actual: actual, clave_nueva: nueva, clave_nueva2: repetida });

beforeEach(() => {
  Object.assign(h.bd, {
    sinSesion: false, fotoRuta: null, archivos: [], errorSubida: null, errorBorrado: null, errorLista: null,
    errorPerfil: null, errorClave: null, errorRpc: null, pasos: [], subidas: [], borrados: [], escrituras: [],
  });
  h.verificar.mockClear();
  h.temporal.auth.updateUser.mockClear();
  h.cerrarTemporal.mockClear();
  h.revalidar.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Cambiar contraseña", () => {
  it("con la contraseña actual correcta, cambia la clave con una sesión recién verificada y cierra las demás sesiones", async () => {
    const r = await ejecutar(cambiarClave, claves(h.bd.claveCorrecta));
    expect(r.estado).toEqual({ ok: "Contraseña actualizada. Cerramos tu sesión en los demás dispositivos." });
    expect(h.verificar).toHaveBeenCalledWith("ana@ejemplo.com", h.bd.claveCorrecta);
    expect(h.temporal.auth.updateUser).toHaveBeenCalledWith({ password: NUEVA });
    expect(h.bd.pasos).toEqual([
      "verificar ana@ejemplo.com",
      "cambiar clave (sesión verificada)",
      "cerrar sesión verificada",
      "cerrar sesiones others",
    ]);
  });

  it("la nueva contraseña cumple la misma regla que el registro (mínimo 15 caracteres) aunque Supabase acepte menos", async () => {
    const corta = await ejecutar(cambiarClave, claves(h.bd.claveCorrecta, "catorce letras"));
    expect(corta.estado).toEqual({ error: "La contraseña debe tener al menos 15 caracteres." });
    const distinta = await ejecutar(cambiarClave, claves(h.bd.claveCorrecta, NUEVA, NUEVA + "!"));
    expect(distinta.estado).toEqual({ error: "Las contraseñas no coinciden." });
    const igual = await ejecutar(cambiarClave, claves(h.bd.claveCorrecta, h.bd.claveCorrecta));
    expect(igual.estado).toEqual({ error: "La nueva contraseña debe ser distinta de la actual." });
    expect(h.verificar).not.toHaveBeenCalled();
    expect(h.temporal.auth.updateUser).not.toHaveBeenCalled();
  });

  it("con la contraseña actual vacía o incorrecta no cambia nada", async () => {
    const vacia = await ejecutar(cambiarClave, claves(""));
    expect(vacia.estado).toEqual({ error: "Escribe tu contraseña actual." });
    expect(h.verificar).not.toHaveBeenCalled();
    const mala = await ejecutar(cambiarClave, claves("no es la actual"));
    expect(mala.estado).toEqual({ error: "La contraseña actual no es correcta." });
    expect(h.temporal.auth.updateUser).not.toHaveBeenCalled();
    expect(h.bd.pasos).not.toContain("cerrar sesiones others");
  });

  it("si Supabase rechaza el cambio, avisa sin cerrar las otras sesiones y cierra la sesión verificada", async () => {
    h.bd.errorClave = { code: "unexpected_failure", message: "boom" };
    const r = await ejecutar(cambiarClave, claves(h.bd.claveCorrecta));
    expect(r.estado).toHaveProperty("error");
    expect(r.estado).not.toHaveProperty("ok");
    expect(h.cerrarTemporal).toHaveBeenCalled();
    expect(h.bd.pasos).not.toContain("cerrar sesiones others");
  });

  it("nunca devuelve las contraseñas escritas", async () => {
    for (const campos of [claves(""), claves(h.bd.claveCorrecta, "corta"), claves("no es la actual"), claves(h.bd.claveCorrecta)]) {
      const r = JSON.stringify(await ejecutar(cambiarClave, campos));
      for (const secreto of [h.bd.claveCorrecta, NUEVA, "no es la actual", "corta"]) expect(r).not.toContain(secreto);
    }
  });

  it("sin sesión lleva a /login y no comprueba nada", async () => {
    h.bd.sinSesion = true;
    expect(await ejecutar(cambiarClave, claves(h.bd.claveCorrecta))).toEqual({ destino: "/login" });
    expect(h.verificar).not.toHaveBeenCalled();
  });
});

describe("Foto de perfil", () => {
  it("sube la imagen a la carpeta del usuario, la registra en el perfil, borra la anterior y actualiza las pantallas", async () => {
    h.bd.fotoRuta = "uid-1/100.jpg";
    const r = await ejecutar(subirFoto, { foto: archivo(PNG, "yo.png", "image/png") });
    expect(r.estado).toEqual({ ok: "Foto actualizada." });
    expect(h.bd.subidas).toHaveLength(1);
    expect(h.bd.subidas[0]).toMatchObject({ tipo: "image/png", bytes: PNG.byteLength });
    expect(h.bd.subidas[0].ruta).toMatch(/^uid-1\/\d+\.png$/);
    expect(h.bd.escrituras).toEqual([{ datos: { foto_ruta: h.bd.subidas[0].ruta }, filtro: ["id", "uid-1"] }]);
    expect(h.bd.borrados).toEqual([["uid-1/100.jpg"]]);
    expect(h.revalidar).toHaveBeenCalledWith("/", "layout");
  });

  it("la ruta la decide el servidor: un campo «ruta» con otra carpeta se ignora", async () => {
    await ejecutar(subirFoto, { foto: archivo(PNG, "yo.png", "image/png"), ruta: "uid-2/robada.png" });
    expect(h.bd.subidas[0].ruta.startsWith("uid-1/")).toBe(true);
  });

  it("rechaza lo que no es JPG, PNG ni WebP aunque el navegador diga image/jpeg", async () => {
    const r = await ejecutar(subirFoto, { foto: archivo(new TextEncoder().encode("<svg onload=alert(1)>"), "foto.jpg", "image/jpeg") });
    expect(r.estado).toEqual({ error: "La foto debe ser JPG, PNG o WebP." });
    expect(h.bd.subidas).toHaveLength(0);
  });

  it("rechaza una foto de más de 2 MB y un envío sin foto", async () => {
    const grande = new Uint8Array(2 * 1024 * 1024 + 1);
    grande.set(PNG.subarray(0, 8));
    expect((await ejecutar(subirFoto, { foto: archivo(grande, "grande.png", "image/png") })).estado).toEqual({
      error: "La foto debe pesar como máximo 2 MB.",
    });
    expect((await ejecutar(subirFoto, {})).estado).toEqual({ error: "Elige una foto." });
    expect((await ejecutar(subirFoto, { foto: archivo(new Uint8Array(), "vacia.png", "image/png") })).estado).toEqual({ error: "Elige una foto." });
    expect(h.bd.subidas).toHaveLength(0);
  });

  it("si no se puede registrar la foto en el perfil, borra lo subido y no toca la anterior", async () => {
    h.bd.fotoRuta = "uid-1/100.jpg";
    h.bd.errorPerfil = { code: "XX000", message: "boom" };
    const r = await ejecutar(subirFoto, { foto: archivo(PNG, "yo.png", "image/png") });
    expect(r.estado).toEqual({ error: "No pudimos guardar la foto. Intenta nuevamente." });
    expect(h.bd.borrados).toEqual([[h.bd.subidas[0].ruta]]);
    expect(h.revalidar).not.toHaveBeenCalled();
  });

  it("quitar la foto la saca del perfil y borra el archivo", async () => {
    h.bd.fotoRuta = "uid-1/100.jpg";
    const r = await ejecutar(quitarFoto, {});
    expect(r.estado).toEqual({ ok: "Quitamos tu foto." });
    expect(h.bd.escrituras).toEqual([{ datos: { foto_ruta: null }, filtro: ["id", "uid-1"] }]);
    expect(h.bd.borrados).toEqual([["uid-1/100.jpg"]]);
    expect(h.revalidar).toHaveBeenCalledWith("/", "layout");
  });

  it("quitar sin foto avisa y no escribe", async () => {
    expect((await ejecutar(quitarFoto, {})).estado).toEqual({ info: "No tienes una foto que quitar." });
    expect(h.bd.escrituras).toHaveLength(0);
  });
});

describe("Eliminar cuenta", () => {
  const confirmar = (correo = "ana@ejemplo.com", clave = h.bd.claveCorrecta) => ({ confirmar_correo: correo, confirmar_clave: clave });

  it("con el correo y la contraseña, borra las fotos, elimina la cuenta con la sesión recién verificada, cierra la sesión y lleva a /login", async () => {
    h.bd.archivos = ["100.jpg", "200.png"];
    const r = await ejecutar(eliminarCuenta, confirmar(" Ana@Ejemplo.com "));
    expect(r).toEqual({ destino: "/login" });
    expect(h.bd.borrados).toEqual([["uid-1/100.jpg", "uid-1/200.png"]]);
    expect(h.bd.pasos).toEqual([
      "verificar ana@ejemplo.com",
      "listar avatares/uid-1",
      "borrar de avatares",
      "rpc eliminar_cuenta (sesión verificada)",
      "cerrar sesión verificada",
      "cerrar sesiones local",
    ]);
  });

  it("sin fotos no llama al borrado de archivos", async () => {
    expect(await ejecutar(eliminarCuenta, confirmar())).toEqual({ destino: "/login" });
    expect(h.bd.borrados).toHaveLength(0);
  });

  it("con otro correo o sin contraseña no comprueba ni borra nada, y conserva el correo escrito", async () => {
    const otro = await ejecutar(eliminarCuenta, confirmar("otra@ejemplo.com"));
    expect(otro.estado).toEqual({ error: "Escribe tu correo tal como aparece arriba para confirmar.", valores: { confirmar_correo: "otra@ejemplo.com" } });
    const sinClave = await ejecutar(eliminarCuenta, confirmar("ana@ejemplo.com", ""));
    expect(sinClave.estado).toEqual({ error: "Escribe tu contraseña para confirmar.", valores: { confirmar_correo: "ana@ejemplo.com" } });
    expect(h.verificar).not.toHaveBeenCalled();
    expect(h.bd.pasos).toEqual([]);
  });

  it("con la contraseña incorrecta no borra nada y no devuelve la contraseña", async () => {
    h.bd.archivos = ["100.jpg"];
    const r = await ejecutar(eliminarCuenta, confirmar("ana@ejemplo.com", "no es la mía"));
    expect(r.estado).toEqual({ error: "La contraseña no es correcta.", valores: { confirmar_correo: "ana@ejemplo.com" } });
    expect(h.bd.pasos).toEqual(["verificar ana@ejemplo.com"]);
    expect(JSON.stringify(r)).not.toContain("no es la mía");
  });

  it("si no se pueden borrar las fotos, la cuenta no se elimina", async () => {
    h.bd.archivos = ["100.jpg"];
    h.bd.errorBorrado = { message: "storage caído" };
    const r = await ejecutar(eliminarCuenta, confirmar());
    expect(r.estado).toEqual({ error: "No pudimos borrar tu foto. Tu cuenta sigue activa; intenta nuevamente.", valores: { confirmar_correo: "ana@ejemplo.com" } });
    expect(h.bd.pasos.join(" ")).not.toContain("rpc eliminar_cuenta");
    expect(h.bd.pasos).toContain("cerrar sesión verificada");
  });

  it("si la base no elimina la cuenta, avisa, cierra la sesión verificada y no la del navegador", async () => {
    h.bd.errorRpc = { code: "42501", message: "permission denied" };
    const r = await ejecutar(eliminarCuenta, confirmar());
    expect(r.estado).toEqual({ error: "No pudimos eliminar la cuenta. Tu cuenta sigue activa; intenta nuevamente.", valores: { confirmar_correo: "ana@ejemplo.com" } });
    expect(h.bd.pasos).toContain("cerrar sesión verificada");
    expect(h.bd.pasos).not.toContain("cerrar sesiones local");
  });

  it("la cuenta no se elimina con la sesión del navegador, solo con la recién verificada", async () => {
    await ejecutar(eliminarCuenta, confirmar());
    expect(h.bd.pasos).not.toContain("rpc eliminar_cuenta");
  });

  it("la cuenta que se elimina es la de la sesión: un campo con otro id se ignora", async () => {
    await ejecutar(eliminarCuenta, { ...confirmar(), id: "uid-2", owner_id: "uid-2" });
    expect(h.bd.pasos).toContain("listar avatares/uid-1");
    expect(h.bd.pasos.join(" ")).not.toContain("uid-2");
  });

  it("sin sesión lleva a /login y no borra nada", async () => {
    h.bd.sinSesion = true;
    expect(await ejecutar(eliminarCuenta, confirmar())).toEqual({ destino: "/login" });
    expect(h.bd.pasos).toEqual([]);
  });
});
