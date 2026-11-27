import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  aceptarInvitacionHogar,
  actualizarIntegrante,
  agregarIntegrante,
  alternarEstadoIntegrante,
  crearHogar,
  eliminarGastoCompartido,
  guardarGastoCompartido,
  renombrarHogar,
} from "./acciones";

const h = vi.hoisted(() => {
  const bd = {
    error: null as { code?: string; message?: string } | null,
    inserciones: [] as { tabla: string; datos: Record<string, unknown> }[],
    actualizaciones: [] as { tabla: string; datos: Record<string, unknown>; filtros: string[] }[],
    eliminaciones: [] as { tabla: string; id: string }[],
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
      delete: () => ({
        eq: async (_col: string, id: string) => {
          if (bd.error) return { error: bd.error };
          bd.eliminaciones.push({ tabla, id });
          return { error: null };
        },
      }),
    }),
    rpc: async (nombre: string, args?: Record<string, unknown>) => {
      bd.rpcs.push({ nombre, args });
      return { data: null, error: bd.error };
    },
  };
  return { bd, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1" }) }));
vi.mock("@/lib/datos", () => ({ obtenerMonedaCuenta: async () => "PEN" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const HOGAR = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const INT1 = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const INT2 = "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";
const GASTO = "4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a";

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return fd;
}

beforeEach(() => {
  h.bd.error = null;
  h.bd.inserciones = [];
  h.bd.actualizaciones = [];
  h.bd.eliminaciones = [];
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
      formulario({ id: INT1, nombre: "Ana María", correo: "ana@ejemplo.com" }),
    );
    expect(res?.ok).toMatch(/actualizados/i);
    expect(h.bd.actualizaciones[0]).toEqual({
      tabla: "integrantes_hogar",
      datos: { nombre: "Ana María", correo: "ana@ejemplo.com" },
      filtros: [`id=${INT1}`],
    });

    await alternarEstadoIntegrante(formulario({ id: INT1, estado: "inactivo" }));
    expect(h.bd.actualizaciones[1]).toEqual({
      tabla: "integrantes_hogar",
      datos: { estado: "inactivo" },
      filtros: [`id=${INT1}`, "rol=consulta"],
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

describe("RF15 · Gastos compartidos del hogar", () => {
  it("guarda un gasto compartido dividido por monto cuando suma el total exacto", async () => {
    const res = await guardarGastoCompartido(
      undefined,
      formulario({
        hogar_id: HOGAR,
        descripcion: "Alquiler",
        monto_total: "900",
        fecha: "2026-11-27",
        modo_division: "monto",
        divisiones_json: JSON.stringify([
          { integrante_id: INT1, valor: "540" },
          { integrante_id: INT2, valor: "360" },
        ]),
      }),
    );
    expect(res?.ok).toMatch(/guardado correctamente/i);
    expect(h.bd.rpcs).toEqual([
      {
        nombre: "guardar_gasto_compartido",
        args: {
          p_gasto_id: null,
          p_hogar_id: HOGAR,
          p_movimiento_id: null,
          p_descripcion: "Alquiler",
          p_monto_total: 900,
          p_fecha: "2026-11-27",
          p_moneda_codigo: "PEN",
          p_modo_division: "monto",
          p_divisiones: [
            { integrante_id: INT1, monto: 540, porcentaje: 60 },
            { integrante_id: INT2, monto: 360, porcentaje: 40 },
          ],
        },
      },
    ]);
  });

  it("guarda un gasto compartido dividido por porcentaje calculando los montos exactos", async () => {
    const res = await guardarGastoCompartido(
      undefined,
      formulario({
        hogar_id: HOGAR,
        descripcion: "Luz y agua",
        monto_total: "250",
        fecha: "2026-11-27",
        modo_division: "porcentaje",
        divisiones_json: JSON.stringify([
          { integrante_id: INT1, valor: "70" },
          { integrante_id: INT2, valor: "30" },
        ]),
      }),
    );
    expect(res?.ok).toMatch(/guardado/i);
    expect(h.bd.rpcs[0].args?.p_divisiones).toEqual([
      { integrante_id: INT1, monto: 175, porcentaje: 70 },
      { integrante_id: INT2, monto: 75, porcentaje: 30 },
    ]);
  });

  it("bloquea el guardado si la suma de montos no coincide con el total o porcentajes != 100%", async () => {
    const rMonto = await guardarGastoCompartido(
      undefined,
      formulario({
        hogar_id: HOGAR,
        descripcion: "Mercado",
        monto_total: "300",
        fecha: "2026-11-27",
        modo_division: "monto",
        divisiones_json: JSON.stringify([
          { integrante_id: INT1, valor: "100" },
          { integrante_id: INT2, valor: "150" },
        ]),
      }),
    );
    expect(rMonto?.error).toMatch(/no coincide con el monto total/i);

    const rPct = await guardarGastoCompartido(
      undefined,
      formulario({
        hogar_id: HOGAR,
        descripcion: "Internet",
        monto_total: "120",
        fecha: "2026-11-27",
        modo_division: "porcentaje",
        divisiones_json: JSON.stringify([
          { integrante_id: INT1, valor: "50" },
          { integrante_id: INT2, valor: "40" },
        ]),
      }),
    );
    expect(rPct?.error).toMatch(/100%/i);
    expect(h.bd.rpcs).toHaveLength(0);
  });

  it("elimina un gasto compartido propio por UUID", async () => {
    await eliminarGastoCompartido(formulario({ id: GASTO }));
    expect(h.bd.eliminaciones).toEqual([{ tabla: "gastos_compartidos", id: GASTO }]);
  });
});
