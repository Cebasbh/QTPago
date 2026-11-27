import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  actualizarEstadoGastoFijoGenerado,
  alternarGastoFijo,
  generarGastosFijosMes,
  guardarGastoFijo,
} from "./acciones";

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
    rpcData: 0,
    rpcError: null as { code?: string; message?: string } | null,
    inserciones: [] as Record<string, unknown>[],
    actualizaciones: [] as { tabla: string; id: string; datos: Record<string, unknown>; filtros: string[] }[],
    rpcs: [] as { nombre: string; args?: Record<string, unknown> }[],
  };
  const supabase = {
    from: (tabla: string) => ({
      insert: async (fila: Record<string, unknown>) => {
        if (bd.errorEscritura) return { error: bd.errorEscritura };
        bd.inserciones.push(fila);
        return { error: null };
      },
      update: (datos: Record<string, unknown>) => {
        const filtros: string[] = [];
        let id = "";
        const q = {
          eq: (col: string, val: string) => {
            if (col === "id") id = val;
            filtros.push(`${col}=${val}`);
            return q;
          },
          not: (col: string, op: string, val: unknown) => {
            filtros.push(`not.${col}.${op}.${String(val)}`);
            return q;
          },
          then: (
            ok: (r: { error: typeof bd.errorEscritura }) => unknown,
            mal?: (e: unknown) => unknown,
          ) => {
            const res = bd.errorEscritura ? { error: bd.errorEscritura } : { error: null };
            if (!bd.errorEscritura) bd.actualizaciones.push({ tabla, id, datos, filtros });
            return Promise.resolve(res).then(ok, mal);
          },
        };
        return q;
      },
    }),
    rpc: async (nombre: string, args?: Record<string, unknown>) => {
      bd.rpcs.push({ nombre, args });
      return { data: bd.rpcData, error: bd.rpcError };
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
const MOVIMIENTO = "7d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a";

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
  h.bd.rpcData = 0;
  h.bd.rpcError = null;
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
    expect(h.bd.rpcs.map((x) => x.nombre)).toEqual(["generar_gastos_fijos"]);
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
    expect(h.bd.actualizaciones[0]).toMatchObject({
      tabla: "gastos_fijos",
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
    });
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
    expect(h.bd.actualizaciones[0]).toMatchObject({ tabla: "gastos_fijos", id: GASTO_FIJO, datos: { activo: false } });
    expect(h.bd.rpcs).toEqual([]);

    expect(await ejecutarAlternar({ id: GASTO_FIJO, activo: "true" })).toEqual({ destino: "/gastos-fijos" });
    expect(h.bd.actualizaciones[1]).toMatchObject({ tabla: "gastos_fijos", id: GASTO_FIJO, datos: { activo: true } });
    expect(h.bd.rpcs.map((x) => x.nombre)).toEqual(["generar_gastos_fijos"]);
  });

  it("ignora alternarGastoFijo cuando el id no es un UUID válido", async () => {
    expect(await ejecutarAlternar({ id: "no-uuid", activo: "false" })).toEqual({});
    expect(h.bd.actualizaciones).toHaveLength(0);
  });
});

describe("RF12 · Generación mensual y actualización de estado de gastos fijos", () => {
  it("genera gastos pendientes del periodo y reporta la cantidad creada", async () => {
    h.bd.rpcData = 2;
    const res = await generarGastosFijosMes(undefined, formulario({ periodo: "2026-11" }));
    expect(res).toEqual({ ok: "Se generaron 2 gastos fijos pendientes para este mes." });
    expect(h.bd.rpcs).toEqual([{ nombre: "generar_gastos_fijos", args: { p_periodo: "2026-11" } }]);
  });

  it("es idempotente cuando ya se generaron los gastos del mes (0 creados)", async () => {
    h.bd.rpcData = 0;
    const res = await generarGastosFijosMes(undefined, formulario({}));
    expect(res).toEqual({ info: "Los gastos fijos de este mes ya estaban al día (sin duplicados)." });
    expect(h.bd.rpcs).toEqual([{ nombre: "generar_gastos_fijos", args: { p_periodo: "2026-11" } }]);
  });

  it("rechaza periodos inválidos sin llamar al RPC", async () => {
    const res = await generarGastosFijosMes(undefined, formulario({ periodo: "2026-13" }));
    expect(res).toEqual({ error: "El periodo seleccionado no es válido." });
    expect(h.bd.rpcs).toHaveLength(0);
  });

  it("marca un gasto fijo generado como pagado hoy y permite revertirlo a pendiente", async () => {
    await actualizarEstadoGastoFijoGenerado(formulario({ id: MOVIMIENTO, accion: "pagar" }));
    expect(h.bd.actualizaciones[0]).toEqual({
      tabla: "movimientos",
      id: MOVIMIENTO,
      datos: { estado: "pagado", fecha_pago: "2026-11-27" },
      filtros: [`id=${MOVIMIENTO}`, "estado=pendiente", "not.gasto_fijo_id.is.null"],
    });

    await actualizarEstadoGastoFijoGenerado(formulario({ id: MOVIMIENTO, accion: "deshacer" }));
    expect(h.bd.actualizaciones[1]).toEqual({
      tabla: "movimientos",
      id: MOVIMIENTO,
      datos: { estado: "pendiente", fecha_pago: null },
      filtros: [`id=${MOVIMIENTO}`, "not.gasto_fijo_id.is.null", "not.fecha_vencimiento.is.null"],
    });
  });
});
