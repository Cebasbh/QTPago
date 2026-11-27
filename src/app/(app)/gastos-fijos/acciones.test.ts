import { beforeEach, describe, expect, it, vi } from "vitest";
import { alternarGastoFijo, guardarGastoFijo } from "./acciones";

const h = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  const bd = {
    errorEscritura: null as { code?: string; message?: string } | null,
    inserciones: [] as Record<string, unknown>[],
    actualizaciones: [] as { id: string; datos: Record<string, unknown> }[],
    rpcs: [] as string[],
  };
  const supabase = {
    from: () => ({
      insert: async (fila: Record<string, unknown>) => {
        if (bd.errorEscritura) return { error: bd.errorEscritura };
        bd.inserciones.push(fila);
        return { error: null };
      },
      update: (datos: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          if (bd.errorEscritura) return { error: bd.errorEscritura };
          bd.actualizaciones.push({ id, datos });
          return { error: null };
        },
      }),
    }),
    rpc: async (nombre: string) => {
      bd.rpcs.push(nombre);
      return { error: null };
    },
  };
  return { Redireccion, bd, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1" }) }));
vi.mock("@/lib/fechas", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/fechas")>();
  return { ...real, hoyLima: () => "2026-11-27" };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new h.Redireccion(destino);
  },
}));

const CATEGORIA = "3f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f";
const METODO = "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const GASTO_FIJO = "6c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return fd;
}

async function ejecutarGuardar(campos: Record<string, string>) {
  try {
    return { estado: await guardarGastoFijo(undefined, formulario(campos)) };
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}

async function ejecutarAlternar(campos: Record<string, string>) {
  try {
    await alternarGastoFijo(formulario(campos));
    return {};
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}

const BASE = {
  descripcion: "Internet fibra",
  monto: "120.50",
  frecuencia: "mensual",
  dia_vencimiento: "15",
  categoria_id: CATEGORIA,
  metodo_pago_id: METODO,
};

beforeEach(() => {
  h.bd.errorEscritura = null;
  h.bd.inserciones = [];
  h.bd.actualizaciones = [];
  h.bd.rpcs = [];
});

describe("RF11 · Gestión de gastos fijos recurrentes", () => {
  it("crea un gasto fijo con monto, frecuencia y fecha de inicio por defecto", async () => {
    const r = await ejecutarGuardar({ ...BASE, frecuencia: "bimestral" });
    expect(r).toEqual({ destino: "/gastos-fijos" });
    expect(h.bd.inserciones).toEqual([
      {
        descripcion: "Internet fibra",
        monto: 120.5,
        frecuencia: "bimestral",
        categoria_id: CATEGORIA,
        metodo_pago_id: METODO,
        dia_vencimiento: 15,
        cobro_automatico: false,
        fecha_inicio: "2026-11-27",
      },
    ]);
    expect(h.bd.rpcs).toEqual(["generar_gastos_fijos"]);
  });

  it("usa frecuencia mensual por defecto si no llega en el formulario", async () => {
    const { frecuencia: _, ...sinFrecuencia } = BASE;
    void _;
    const r = await ejecutarGuardar(sinFrecuencia);
    expect(r).toEqual({ destino: "/gastos-fijos" });
    expect(h.bd.inserciones[0].frecuencia).toBe("mensual");
  });

  it("edita un gasto fijo existente cambiando monto, frecuencia y fecha de inicio", async () => {
    const r = await ejecutarGuardar({
      ...BASE,
      id: GASTO_FIJO,
      descripcion: "Seguro vehicular",
      monto: "600",
      frecuencia: "semestral",
      dia_vencimiento: "28",
      fecha_inicio: "2026-12-01",
      cobro_automatico: "on",
    });
    expect(r).toEqual({ destino: "/gastos-fijos" });
    expect(h.bd.actualizaciones).toEqual([
      {
        id: GASTO_FIJO,
        datos: {
          descripcion: "Seguro vehicular",
          monto: 600,
          frecuencia: "semestral",
          categoria_id: CATEGORIA,
          metodo_pago_id: METODO,
          dia_vencimiento: 28,
          cobro_automatico: true,
          fecha_inicio: "2026-12-01",
        },
      },
    ]);
  });

  it("rechaza una frecuencia no válida", async () => {
    const r = await ejecutarGuardar({ ...BASE, frecuencia: "diaria" });
    expect(r.estado?.error).toBe("La frecuencia no es válido.");
    expect(h.bd.inserciones).toHaveLength(0);
  });

  it("rechaza montos menores o iguales a cero y días fuera de 1..31", async () => {
    expect((await ejecutarGuardar({ ...BASE, monto: "0" })).estado?.error).toMatch(/mayor a 0/i);
    expect((await ejecutarGuardar({ ...BASE, dia_vencimiento: "32" })).estado?.error).toMatch(/entre 1 y 31/i);
    expect(h.bd.inserciones).toHaveLength(0);
  });

  it("traduce el error RLS (42501) cuando la BD rechaza la escritura", async () => {
    h.bd.errorEscritura = { code: "42501" };
    const r = await ejecutarGuardar(BASE);
    expect(r.estado?.error).toBe("No tienes permiso para realizar esta acción.");
  });

  it("desactiva un gasto fijo sin disparar generación y lo reactiva generando el periodo", async () => {
    expect(await ejecutarAlternar({ id: GASTO_FIJO, activo: "false" })).toEqual({ destino: "/gastos-fijos" });
    expect(h.bd.actualizaciones).toEqual([{ id: GASTO_FIJO, datos: { activo: false } }]);
    expect(h.bd.rpcs).toEqual([]);

    expect(await ejecutarAlternar({ id: GASTO_FIJO, activo: "true" })).toEqual({ destino: "/gastos-fijos" });
    expect(h.bd.actualizaciones[1]).toEqual({ id: GASTO_FIJO, datos: { activo: true } });
    expect(h.bd.rpcs).toEqual(["generar_gastos_fijos"]);
  });

  it("ignora alternarGastoFijo cuando el id no es un UUID válido", async () => {
    expect(await ejecutarAlternar({ id: "no-uuid", activo: "false" })).toEqual({});
    expect(h.bd.actualizaciones).toHaveLength(0);
  });
});
