import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  aceptarInvitacionHogar,
  actualizarIntegrante,
  agregarIntegrante,
  alternarEstadoIntegrante,
  crearHogar,
  renombrarHogar,
} from "./acciones";

const h = vi.hoisted(() => {
  const bd = {
    error: null as { code?: string; message?: string } | null,
    inserciones: [] as { tabla: string; datos: Record<string, unknown> }[],
    actualizaciones: [] as { tabla: string; datos: Record<string, unknown>; filtros: string[] }[],
    rpcs: [] as { nombre: string; args?: Record<string, unknown> }[],
  };
  const supabase = {
    from: (tabla: string) => ({
      insert: async (datos: Record<string, unknown>) => {
        if (bd.error) return { error: bd.error };
        bd.inserciones.push({ tabla, datos });
        return { error: null };
      },
      update: (datos: Record<string, unknown>) => {
        const filtros: string[] = [];
        const q = {
          eq: (col: string, val: string) => {
            filtros.push(`${col}=${val}`);
            return q;
          },
          then: (
            ok: (r: { error: typeof bd.error }) => unknown,
            mal?: (e: unknown) => unknown,
          ) => {
            const res = bd.error ? { error: bd.error } : { error: null };
            if (!bd.error) bd.actualizaciones.push({ tabla, datos, filtros });
            return Promise.resolve(res).then(ok, mal);
          },
        };
        return q;
      },
    }),
    rpc: async (nombre: string, args?: Record<string, unknown>) => {
      bd.rpcs.push({ nombre, args });
      return { data: null, error: bd.error };
    },
  };
  return { bd, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1" }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const HOGAR = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const INTEGRANTE = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return fd;
}

beforeEach(() => {
  h.bd.error = null;
  h.bd.inserciones = [];
  h.bd.actualizaciones = [];
  h.bd.rpcs = [];
});

describe("RF14 · Hogar e integrantes", () => {
  it("crea el hogar llamando al RPC crear_hogar", async () => {
    const res = await crearHogar(undefined, formulario({ nombre: "  Casa Familia  " }));
    expect(res?.ok).toMatch(/Hogar creado/i);
    expect(h.bd.rpcs).toEqual([{ nombre: "crear_hogar", args: { p_nombre: "Casa Familia" } }]);
  });

  it("rechaza crear un hogar sin nombre", async () => {
    const res = await crearHogar(undefined, formulario({ nombre: "   " }));
    expect(res?.error).toMatch(/obligatorio/i);
    expect(h.bd.rpcs).toHaveLength(0);
  });

  it("renombra un hogar existente", async () => {
    const res = await renombrarHogar(undefined, formulario({ id: HOGAR, nombre: "Depa Miraflores" }));
    expect(res?.ok).toMatch(/actualizado/i);
    expect(h.bd.actualizaciones[0]).toEqual({
      tabla: "hogares",
      datos: { nombre: "Depa Miraflores" },
      filtros: [`id=${HOGAR}`],
    });
  });

  it("agrega un integrante local sin correo como activo y con rol consulta", async () => {
    const res = await agregarIntegrante(undefined, formulario({ hogar_id: HOGAR, nombre: "Ana", correo: "" }));
    expect(res?.ok).toBe("Ana se agregó al hogar.");
    expect(h.bd.inserciones[0]).toEqual({
      tabla: "integrantes_hogar",
      datos: { hogar_id: HOGAR, nombre: "Ana", correo: null, rol: "consulta", estado: "activo" },
    });
  });

  it("crea una invitación pendiente cuando se agrega un integrante con correo", async () => {
    const res = await agregarIntegrante(
      undefined,
      formulario({ hogar_id: HOGAR, nombre: "Luis", correo: "Luis@Ejemplo.com" }),
    );
    expect(res?.ok).toMatch(/Invitación creada para Luis/i);
    expect(h.bd.inserciones[0]).toEqual({
      tabla: "integrantes_hogar",
      datos: { hogar_id: HOGAR, nombre: "Luis", correo: "luis@ejemplo.com", rol: "consulta", estado: "pendiente" },
    });
  });

  it("rechaza correos con formato inválido y traduce duplicados (23505)", async () => {
    const inv = await agregarIntegrante(undefined, formulario({ hogar_id: HOGAR, nombre: "Luis", correo: "mal-correo" }));
    expect(inv?.error).toMatch(/correo electrónico válido/i);

    h.bd.error = { code: "23505" };
    const dup = await agregarIntegrante(undefined, formulario({ hogar_id: HOGAR, nombre: "Ana", correo: "" }));
    expect(dup?.error).toMatch(/Ya existe un integrante/i);
  });

  it("actualiza datos de un integrante y alterna su estado solo si tiene rol consulta", async () => {
    const res = await actualizarIntegrante(
      undefined,
      formulario({ id: INTEGRANTE, nombre: "Ana María", correo: "ana@ejemplo.com" }),
    );
    expect(res?.ok).toMatch(/actualizados/i);
    expect(h.bd.actualizaciones[0]).toEqual({
      tabla: "integrantes_hogar",
      datos: { nombre: "Ana María", correo: "ana@ejemplo.com" },
      filtros: [`id=${INTEGRANTE}`],
    });

    await alternarEstadoIntegrante(formulario({ id: INTEGRANTE, estado: "inactivo" }));
    expect(h.bd.actualizaciones[1]).toEqual({
      tabla: "integrantes_hogar",
      datos: { estado: "inactivo" },
      filtros: [`id=${INTEGRANTE}`, "rol=consulta"],
    });
  });

  it("acepta invitaciones por código válido y rechaza códigos mal formados o inexistentes", async () => {
    const mal = await aceptarInvitacionHogar(undefined, formulario({ codigo: "abc" }));
    expect(mal?.error).toMatch(/formato válido/i);

    const ok = await aceptarInvitacionHogar(undefined, formulario({ codigo: "A1B2C3D4E5F6" }));
    expect(ok?.ok).toMatch(/solo consulta/i);
    expect(h.bd.rpcs).toEqual([{ nombre: "aceptar_invitacion_hogar", args: { p_codigo: "a1b2c3d4e5f6" } }]);

    h.bd.error = { code: "P0002" };
    const noExiste = await aceptarInvitacionHogar(undefined, formulario({ codigo: "a1b2c3d4e5f6" }));
    expect(noExiste?.error).toMatch(/no existe o ya fue utilizada/i);
  });
});
