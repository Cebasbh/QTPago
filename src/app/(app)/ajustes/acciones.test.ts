import { beforeEach, describe, expect, it, vi } from "vitest";
import { actualizarPerfil } from "./acciones";

// HU02 · Dobles de Supabase y de Next: la acción se prueba por sus entradas y salidas.
const h = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  type FallaBd = null | { code?: string; message?: string };
  const bd = {
    actual: { nombres: "Ana", apellidos: "Quispe", moneda_codigo: "PEN" } as Record<string, string>,
    monedas: ["EUR", "PEN", "USD"],
    errorLectura: null as FallaBd,
    errorEscritura: null as FallaBd,
    errorMovimientos: null as FallaBd,
    escrituras: [] as { tabla: string; datos: Record<string, unknown>; filtros: [string, string][] }[],
    sinSesion: false,
  };
  const supabase = {
    from: (tabla: string) => ({
      select: () => ({
        eq: (_columna: string, valor: string) => ({
          single: async () => ({ data: bd.errorLectura ? null : { ...bd.actual }, error: bd.errorLectura }),
          maybeSingle: async () => ({ data: bd.monedas.includes(valor) ? { codigo: valor } : null, error: null }),
        }),
      }),
      // update().eq() se puede esperar directamente o seguir con .neq(); en los dos casos anota la escritura.
      update: (datos: Record<string, unknown>) => ({
        eq: (columna: string, valor: string) => {
          const filtros: [string, string][] = [[columna, valor]];
          const escribir = () => {
            bd.escrituras.push({ tabla, datos, filtros });
            return { error: tabla === "movimientos" ? bd.errorMovimientos : bd.errorEscritura };
          };
          return {
            neq: async (otraColumna: string, otroValor: string) => {
              filtros.push([`distinto de ${otraColumna}`, otroValor]);
              return escribir();
            },
            then: (resolver: (r: { error: FallaBd }) => unknown, rechazar?: (e: unknown) => unknown) =>
              Promise.resolve().then(escribir).then(resolver, rechazar),
          };
        },
      }),
    }),
  };
  return { Redireccion, bd, supabase, revalidar: vi.fn() };
});

vi.mock("@/lib/supabase/server", () => ({
  requerirUsuario: async () => {
    if (h.bd.sinSesion) throw new h.Redireccion("/login");
    return { supabase: h.supabase, userId: "uid-de-la-sesion", email: "ana@ejemplo.com" };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidar }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new h.Redireccion(destino);
  },
}));

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  return fd;
}
/** Ejecuta la acción y devuelve el destino si redirigió, o el estado que devolvió. */
async function ejecutar(campos: Record<string, string>) {
  try {
    return { estado: await actualizarPerfil(undefined, formulario(campos)) };
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}
const VALIDOS = { nombres: "María José", apellidos: "Núñez-O’Brien", moneda_codigo: "PEN" };
const conNombres = (nombres: string) => ({ ...VALIDOS, nombres });

beforeEach(() => {
  h.bd.actual = { nombres: "Ana", apellidos: "Quispe", moneda_codigo: "PEN" };
  h.bd.monedas = ["EUR", "PEN", "USD"];
  h.bd.errorLectura = null;
  h.bd.errorEscritura = null;
  h.bd.errorMovimientos = null;
  h.bd.escrituras = [];
  h.bd.sinSesion = false;
  h.revalidar.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("actualizarPerfil · edición válida (CA-02.3, CA-02.4, CA-02.24)", () => {
  it("CP-02.03 y CP-02.04: guarda nombres, apellidos y moneda en el perfil del usuario de la sesión, confirma y refresca la app", async () => {
    const r = await ejecutar(VALIDOS);
    expect(r.estado).toEqual({ ok: "Datos actualizados." });
    expect(h.bd.escrituras).toEqual([{ tabla: "perfiles", datos: VALIDOS, filtros: [["id", "uid-de-la-sesion"]] }]);
    expect(h.revalidar).toHaveBeenCalledWith("/", "layout");
  });

  it("CP-02.31: un id, un rol o una fecha de alta enviados en el formulario se ignoran", async () => {
    await ejecutar({ ...VALIDOS, id: "uid-de-otro", rol: "miembro", creado_en: "2000-01-01" });
    expect(h.bd.escrituras).toEqual([{ tabla: "perfiles", datos: VALIDOS, filtros: [["id", "uid-de-la-sesion"]] }]);
  });

  it("CP-02.10: guarda sin los espacios de los extremos", async () => {
    await ejecutar(conNombres("  Ana Lucía  "));
    expect(h.bd.escrituras[0].datos.nombres).toBe("Ana Lucía");
  });

  it.each([1, 59, 60])("CP-02.11 a CP-02.13: admite un nombre de %i caracteres", async (n) => {
    const r = await ejecutar(conNombres("a".repeat(n)));
    expect(r.estado).toEqual({ ok: "Datos actualizados." });
  });

  it.each([["vacío", ""], ["con solo espacios", "   "]])("CP-02.16 y CP-02.17: el apellido es opcional; %s se guarda vacío", async (_, apellidos) => {
    const r = await ejecutar({ ...VALIDOS, apellidos });
    expect(r.estado).toEqual({ ok: "Datos actualizados." });
    expect(h.bd.escrituras[0].datos.apellidos).toBe("");
  });

  it("CP-02.18: admite un apellido de 60 caracteres", async () => {
    expect((await ejecutar({ ...VALIDOS, apellidos: "b".repeat(60) })).estado).toEqual({ ok: "Datos actualizados." });
  });
});

describe("actualizarPerfil · sin cambios (CA-02.9, PA-11)", () => {
  it("CP-02.24: si los datos son los mismos, no escribe en la BD y avisa que no había cambios", async () => {
    h.bd.actual = { ...VALIDOS };
    const r = await ejecutar(VALIDOS);
    expect(r.estado).toEqual({ info: "No hay cambios que guardar." });
    expect(h.bd.escrituras).toHaveLength(0);
    expect(h.revalidar).not.toHaveBeenCalled();
  });

  it("CP-02.24: compara lo normalizado, así que agregar espacios alrededor tampoco es un cambio", async () => {
    h.bd.actual = { ...VALIDOS };
    expect((await ejecutar(conNombres("  María   José "))).estado).toEqual({ info: "No hay cambios que guardar." });
  });
});

describe("actualizarPerfil · edición inválida (CA-02.5 a CA-02.8, CA-02.20)", () => {
  it.each([
    ["CP-02.08 vacío", ""],
    ["CP-02.09 con solo espacios", "     "],
    ["CP-02.23 con solo caracteres invisibles", "\u200B\u200B"],
  ])("%s: el nombre es obligatorio y no se escribe en la BD", async (_, nombres) => {
    const r = await ejecutar(conNombres(nombres));
    expect(r.estado?.error).toBe("El nombre es obligatorio.");
    expect(h.bd.escrituras).toHaveLength(0);
  });

  it("CP-02.15: rechaza un nombre de 61 caracteres", async () => {
    expect((await ejecutar(conNombres("a".repeat(61)))).estado?.error).toBe("El nombre admite como máximo 60 caracteres.");
  });

  it("CP-02.19: rechaza un apellido de 61 caracteres", async () => {
    expect((await ejecutar({ ...VALIDOS, apellidos: "b".repeat(61) })).estado?.error).toBe("El apellido admite como máximo 60 caracteres.");
  });

  it.each([["CP-02.20 dígitos", "Ana123"], ["CP-02.21 símbolos", "@#$%"], ["CP-02.22 HTML", "<b>Ana</b>"]])(
    "%s: rechaza el nombre y no escribe en la BD",
    async (_, nombres) => {
      const r = await ejecutar(conNombres(nombres));
      expect(r.estado?.error).toBe("El nombre solo puede tener letras, espacios, apóstrofos, guiones y puntos.");
      expect(h.bd.escrituras).toHaveLength(0);
    },
  );

  it("CP-02.37: rechaza un carácter invisible entre letras", async () => {
    expect((await ejecutar(conNombres("Ana\u200BMaría"))).estado?.error).toBe("El nombre tiene caracteres invisibles. Bórralo y escríbelo de nuevo.");
  });

  it("CP-02.38: exige al menos una letra", async () => {
    expect((await ejecutar(conNombres("'-."))).estado?.error).toBe("El nombre debe tener al menos una letra.");
  });

  it("CP-02.26: al fallar devuelve lo escrito, sin normalizar, para no vaciar el formulario", async () => {
    const enviado = { nombres: "  ", apellidos: "Nuevo Apellido", moneda_codigo: "USD" };
    const r = await ejecutar(enviado);
    expect(r.estado).toEqual({ error: "El nombre es obligatorio.", valores: enviado });
  });
});

describe("actualizarPerfil · sesión y fallas (CA-02.12, CA-02.25)", () => {
  it("CP-02.29: si la sesión venció al enviar, lleva a /login en lugar de mostrar un error", async () => {
    h.bd.sinSesion = true;
    expect(await ejecutar(VALIDOS)).toEqual({ destino: "/login" });
    expect(h.bd.escrituras).toHaveLength(0);
  });

  it.each([["al leer el perfil", "errorLectura"], ["al guardar", "errorEscritura"]] as const)(
    "CP-02.35: si Supabase falla %s, avisa con un mensaje genérico, conserva lo escrito y no confirma",
    async (_, falla) => {
      h.bd[falla] = { message: "fetch failed" };
      const r = await ejecutar(VALIDOS);
      expect(r.estado).toEqual({ error: "Ocurrió un error inesperado. Intenta nuevamente.", valores: VALIDOS });
      expect(h.revalidar).not.toHaveBeenCalled();
    },
  );
});

describe("actualizarPerfil · una sola moneda por cuenta (CA-02.26 a CA-02.29, CA-02.32, CA-02.33)", () => {
  const EN_DOLARES = { ...VALIDOS, moneda_codigo: "USD" };
  const PIDE_CONFIRMAR = { cambioMoneda: { de: "PEN", a: "USD" }, valores: EN_DOLARES };
  const MOVIMIENTOS_A_DOLARES = {
    tabla: "movimientos",
    datos: { moneda_codigo: "USD" },
    filtros: [["owner_id", "uid-de-la-sesion"], ["distinto de moneda_codigo", "USD"]],
  };
  const PERFIL_EN_DOLARES = { tabla: "perfiles", datos: EN_DOLARES, filtros: [["id", "uid-de-la-sesion"]] };

  it("CP-02.39: cambiar la moneda sin confirmar no escribe nada y pide confirmación conservando lo escrito", async () => {
    const r = await ejecutar(EN_DOLARES);
    expect(r.estado).toEqual(PIDE_CONFIRMAR);
    expect(h.bd.escrituras).toHaveLength(0);
    expect(h.revalidar).not.toHaveBeenCalled();
  });

  it("CP-02.40: al confirmar, primero pasa los movimientos a la nueva moneda (mismo monto) y luego el perfil", async () => {
    const r = await ejecutar({ ...EN_DOLARES, confirmar_moneda: "USD" });
    expect(r.estado).toEqual({ ok: "Datos actualizados." });
    expect(h.bd.escrituras).toEqual([MOVIMIENTOS_A_DOLARES, PERFIL_EN_DOLARES]);
    expect(h.revalidar).toHaveBeenCalledWith("/", "layout");
  });

  it("CP-02.41: «Cancelar» no guarda nada, ni la moneda ni los nombres, y el formulario vuelve a lo guardado", async () => {
    const r = await ejecutar({ ...EN_DOLARES, nombres: "Otro Nombre", cancelar: "1" });
    expect(r.estado).toEqual({ info: "No se guardó ningún cambio." });
    expect(h.bd.escrituras).toHaveLength(0);
    expect(h.revalidar).not.toHaveBeenCalled();
  });

  it("CP-02.42: una petición que confirma otra moneda no cambia nada y vuelve a pedir confirmación", async () => {
    const r = await ejecutar({ ...EN_DOLARES, confirmar_moneda: "EUR" });
    expect(r.estado).toEqual(PIDE_CONFIRMAR);
    expect(h.bd.escrituras).toHaveLength(0);
  });

  it.each([["fuera del catálogo", "ZZZ"], ["vacía", ""]])("CP-02.43: una moneda %s se rechaza sin escribir", async (_, moneda_codigo) => {
    const r = await ejecutar({ ...VALIDOS, moneda_codigo, confirmar_moneda: moneda_codigo });
    expect(r.estado).toEqual({ error: "Elige una moneda de la lista.", valores: { ...VALIDOS, moneda_codigo } });
    expect(h.bd.escrituras).toHaveLength(0);
  });

  it("CP-02.44: si también cambian los nombres, al confirmar se guardan junto con la moneda", async () => {
    const enviado = { ...EN_DOLARES, nombres: "Lucía" };
    expect((await ejecutar(enviado)).estado).toEqual({ ...PIDE_CONFIRMAR, valores: enviado });
    expect((await ejecutar({ ...enviado, confirmar_moneda: "USD" })).estado).toEqual({ ok: "Datos actualizados." });
    expect(h.bd.escrituras).toEqual([MOVIMIENTOS_A_DOLARES, { ...PERFIL_EN_DOLARES, datos: enviado }]);
  });

  it("CP-02.45: con un nombre inválido no pide confirmación: primero se corrige el nombre", async () => {
    const r = await ejecutar({ ...EN_DOLARES, nombres: "", confirmar_moneda: "USD" });
    expect(r.estado).toEqual({ error: "El nombre es obligatorio.", valores: { ...EN_DOLARES, nombres: "" } });
    expect(h.bd.escrituras).toHaveLength(0);
  });

  it("CP-02.48: el cambio se limita a los movimientos del usuario de la sesión, aunque el formulario traiga otro dueño", async () => {
    await ejecutar({ ...EN_DOLARES, confirmar_moneda: "USD", owner_id: "uid-de-otro", id: "uid-de-otro" });
    expect(h.bd.escrituras).toEqual([MOVIMIENTOS_A_DOLARES, PERFIL_EN_DOLARES]);
  });

  it("CP-02.49: si falla el perfil después de cambiar los movimientos, avisa; al volver a confirmar se completa", async () => {
    h.bd.errorEscritura = { message: "fetch failed" };
    const r1 = await ejecutar({ ...EN_DOLARES, confirmar_moneda: "USD" });
    expect(r1.estado).toEqual({ error: "Ocurrió un error inesperado. Intenta nuevamente.", valores: EN_DOLARES });
    expect(h.revalidar).not.toHaveBeenCalled();
    h.bd.errorEscritura = null;
    h.bd.escrituras = [];
    expect((await ejecutar({ ...EN_DOLARES, confirmar_moneda: "USD" })).estado).toEqual({ ok: "Datos actualizados." });
    expect(h.bd.escrituras).toEqual([MOVIMIENTOS_A_DOLARES, PERFIL_EN_DOLARES]);
  });

  it("CP-02.49: si falla el cambio de los movimientos, el perfil no se toca", async () => {
    h.bd.errorMovimientos = { message: "fetch failed" };
    const r = await ejecutar({ ...EN_DOLARES, confirmar_moneda: "USD" });
    expect(r.estado).toEqual({ error: "Ocurrió un error inesperado. Intenta nuevamente.", valores: EN_DOLARES });
    expect(h.bd.escrituras.map((e) => e.tabla)).toEqual(["movimientos"]);
  });

  it("CP-02.03: si la moneda no cambia, no pide confirmación ni toca los movimientos", async () => {
    expect((await ejecutar({ ...VALIDOS, nombres: "Lucía" })).estado).toEqual({ ok: "Datos actualizados." });
    expect(h.bd.escrituras.map((e) => e.tabla)).toEqual(["perfiles"]);
  });
});
