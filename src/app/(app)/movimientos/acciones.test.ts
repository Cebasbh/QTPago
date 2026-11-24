import { beforeEach, describe, expect, it, vi } from "vitest";
import { actualizarMovimiento, crearMovimiento } from "./acciones";

// HU02 · Una sola moneda por cuenta: los movimientos se guardan con la moneda de la cuenta, llegue lo que llegue
// en la petición (CA-02.31). Dobles de Supabase, de la sesión y de Next; solo se mira la moneda guardada.
const h = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  const bd = {
    metodo: { id: "", tipo: "efectivo", tarjeta_id: null as string | null },
    tarjeta: { id: "", dia_corte: 10, dia_pago: 5, tea_pct: 40 },
    actual: { id: "", tipo: "gasto", fecha: "2026-11-10", compras_cuotas: [] as unknown[] },
    inserciones: [] as Record<string, unknown>[],
    actualizaciones: [] as Record<string, unknown>[],
    rpc: [] as { nombre: string; args: Record<string, unknown> }[],
  };
  const supabase = {
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: tabla === "metodos_pago" ? bd.metodo : tabla === "tarjetas" ? bd.tarjeta : bd.actual, error: null }),
        }),
      }),
      insert: async (fila: Record<string, unknown>) => {
        bd.inserciones.push(fila);
        return { error: null };
      },
      update: (datos: Record<string, unknown>) => ({
        eq: async () => {
          bd.actualizaciones.push(datos);
          return { error: null };
        },
      }),
    }),
    rpc: async (nombre: string, args: Record<string, unknown>) => {
      bd.rpc.push({ nombre, args });
      return { error: null };
    },
  };
  return { Redireccion, bd, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1" }) }));
vi.mock("@/lib/datos", () => ({ obtenerMonedaCuenta: async () => "USD" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new h.Redireccion(destino);
  },
}));

const CATEGORIA = "3f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f";
const METODO = "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TARJETA = "5b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const MOVIMIENTO = "6c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  return fd;
}
type Accion = typeof crearMovimiento;
async function ejecutar(accion: Accion, campos: Record<string, string>) {
  try {
    return { estado: await accion(undefined, formulario(campos)) };
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}
const GASTO = { tipo: "gasto", monto: "12.34", fecha: "2026-11-10", categoria_id: CATEGORIA, metodo_pago_id: METODO, estado: "pagado" };

beforeEach(() => {
  h.bd.metodo = { id: METODO, tipo: "efectivo", tarjeta_id: null };
  h.bd.tarjeta = { id: TARJETA, dia_corte: 10, dia_pago: 5, tea_pct: 40 };
  h.bd.actual = { id: MOVIMIENTO, tipo: "gasto", fecha: "2026-11-10", compras_cuotas: [] };
  h.bd.inserciones = [];
  h.bd.actualizaciones = [];
  h.bd.rpc = [];
});

describe("Movimientos · siempre en la moneda de la cuenta (HU02, CA-02.31)", () => {
  it("CP-02.47: al registrar un gasto, ignora la moneda de la petición y guarda la de la cuenta", async () => {
    expect(await ejecutar(crearMovimiento, { ...GASTO, moneda_codigo: "EUR" })).toEqual({ destino: "/movimientos?p=2026-11" });
    expect(h.bd.inserciones).toHaveLength(1);
    expect(h.bd.inserciones[0].moneda_codigo).toBe("USD");
  });

  it("CP-02.47: sin moneda en la petición (el formulario ya no la envía), también guarda la de la cuenta", async () => {
    expect(await ejecutar(crearMovimiento, GASTO)).toEqual({ destino: "/movimientos?p=2026-11" });
    expect(h.bd.inserciones[0].moneda_codigo).toBe("USD");
  });

  it("CP-02.47: una compra con tarjeta de crédito también usa la moneda de la cuenta", async () => {
    h.bd.metodo = { id: METODO, tipo: "credito", tarjeta_id: TARJETA };
    const r = await ejecutar(crearMovimiento, { ...GASTO, monto: "300", numero_cuotas: "3", tea_pct: "40", moneda_codigo: "EUR" });
    expect(r).toEqual({ destino: "/movimientos?p=2026-11" });
    expect(h.bd.rpc[0].nombre).toBe("registrar_compra_cuotas");
    expect((h.bd.rpc[0].args.p_mov as Record<string, unknown>).moneda_codigo).toBe("USD");
  });

  it("CP-02.47: al editar, ignora la moneda de la petición y guarda la de la cuenta", async () => {
    const r = await ejecutar(actualizarMovimiento, { ...GASTO, id: MOVIMIENTO, monto: "20", fecha: "2026-11-12", moneda_codigo: "EUR" });
    expect(r).toEqual({ destino: "/movimientos?p=2026-11" });
    expect(h.bd.actualizaciones[0].moneda_codigo).toBe("USD");
  });
});
