import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { actualizarMovimiento, cambiarEstadoPago, crearMovimiento, eliminarMovimiento } from "./acciones";

// RF4, RF5 y RF6 · Registrar, editar, eliminar y cambiar el estado de un pago. Supabase es un doble que anota cada
// consulta (tabla, operación, datos y filtros) y responde lo que diga cada prueba.
const h = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  interface Consulta {
    tabla: string;
    op: string;
    datos?: Record<string, unknown>;
    filtros: string[];
  }
  const bd = {
    consultas: [] as Consulta[],
    metodo: { id: "", tipo: "efectivo", tarjeta_id: null as string | null } as Record<string, unknown> | null,
    actual: {} as Record<string, unknown> | null,
    /** Fila que devuelve un delete o un update con select (null: no había fila que cumpliera los filtros). */
    afectada: { id: "x", fecha: "2026-11-10" } as Record<string, unknown> | null,
    errores: {} as Record<string, { code?: string; message: string } | undefined>,
  };
  function responder(c: Consulta) {
    const error = bd.errores[`${c.tabla}.${c.op}`] ?? null;
    if (c.op === "select") return { data: c.tabla === "metodos_pago" ? bd.metodo : bd.actual, error };
    if (c.filtros.includes("select")) return { data: error ? null : bd.afectada, error };
    return { data: null, error };
  }
  function consulta(tabla: string) {
    const c: Consulta = { tabla, op: "select", filtros: [] };
    bd.consultas.push(c);
    const q: Record<string, unknown> = {
      single: async () => responder(c),
      maybeSingle: async () => responder(c),
      then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(responder(c)).then(ok, mal),
    };
    for (const op of ["insert", "update", "delete"]) {
      q[op] = (datos?: Record<string, unknown>) => {
        c.op = op;
        c.datos = datos;
        return q;
      };
    }
    q.select = () => {
      if (c.op !== "select") c.filtros.push("select");
      return q;
    };
    for (const f of ["eq", "not"]) {
      q[f] = (...args: unknown[]) => {
        c.filtros.push(`${f}:${args.join(",")}`);
        return q;
      };
    }
    return q;
  }
  const supabase = { from: consulta, rpc: async () => ({ error: null }) };
  return { Redireccion, bd, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1" }) }));
vi.mock("@/lib/datos", () => ({ obtenerMonedaCuenta: async () => "PEN" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new h.Redireccion(destino);
  },
}));
vi.mock("@/lib/fechas", async (original) => ({ ...(await original<typeof import("@/lib/fechas")>()), hoyLima: () => "2026-11-27" }));

const CATEGORIA = "3f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f";
const METODO = "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const MOVIMIENTO = "6c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  return fd;
}
async function ejecutar(accion: (e: undefined, fd: FormData) => Promise<unknown>, campos: Record<string, string>) {
  try {
    return { estado: await accion(undefined, formulario(campos)) };
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}
const escrituras = (tabla: string, op: string) => h.bd.consultas.filter((c) => c.tabla === tabla && c.op === op);

const GASTO = { tipo: "gasto", monto: "45.90", fecha: "2026-11-10", categoria_id: CATEGORIA, metodo_pago_id: METODO, estado: "pagado" };
const EDICION = { ...GASTO, id: MOVIMIENTO };

beforeEach(() => {
  h.bd.consultas = [];
  h.bd.metodo = { id: METODO, tipo: "efectivo", tarjeta_id: null };
  h.bd.actual = { id: MOVIMIENTO, tipo: "gasto", fecha: "2026-11-10", estado: "pagado", fecha_pago: "2026-11-10", gasto_fijo_id: null, compras_cuotas: [] };
  h.bd.afectada = { id: MOVIMIENTO, fecha: "2026-11-10" };
  h.bd.errores = {};
  vi.mocked(revalidatePath).mockClear();
});

describe("RF4 · registrar gastos e ingresos", () => {
  it("guarda monto, fecha, categoría, método, moneda de la cuenta y estado pagado", async () => {
    expect(await ejecutar(crearMovimiento, GASTO)).toEqual({ destino: "/movimientos?p=2026-11" });
    expect(escrituras("movimientos", "insert")[0].datos).toMatchObject({
      tipo: "gasto",
      monto: 45.9,
      fecha: "2026-11-10",
      categoria_id: CATEGORIA,
      metodo_pago_id: METODO,
      moneda_codigo: "PEN",
      estado: "pagado",
      fecha_vencimiento: null,
      fecha_pago: "2026-11-10",
    });
  });

  it("un gasto por pagar se guarda con su vencimiento y sin fecha de pago", async () => {
    await ejecutar(crearMovimiento, { ...GASTO, estado: "pendiente", fecha_vencimiento: "2026-11-30" });
    expect(escrituras("movimientos", "insert")[0].datos).toMatchObject({ estado: "pendiente", fecha_vencimiento: "2026-11-30", fecha_pago: null });
  });

  it("un pagado ignora un vencimiento que llegue en la petición", async () => {
    await ejecutar(crearMovimiento, { ...GASTO, fecha_vencimiento: "2026-11-30" });
    expect(escrituras("movimientos", "insert")[0].datos).toMatchObject({ estado: "pagado", fecha_vencimiento: null });
  });

  it("un ingreso queda cobrado aunque la petición diga pendiente, y puede ir sin método", async () => {
    await ejecutar(crearMovimiento, { tipo: "ingreso", monto: "1500", fecha: "2026-11-01", categoria_id: CATEGORIA, estado: "pendiente" });
    expect(escrituras("movimientos", "insert")[0].datos).toMatchObject({ tipo: "ingreso", estado: "pagado", metodo_pago_id: null, fecha_pago: "2026-11-01" });
  });

  it.each([
    [{ monto: "0" }, "monto"],
    [{ monto: "abc" }, "monto"],
    [{ fecha: "2026-02-30" }, "fecha"],
    [{ fecha: "0202-11-10" }, "entre el año 2000 y el 2099"],
    [{ categoria_id: "" }, "categoría"],
    [{ metodo_pago_id: "" }, "método de pago"],
    [{ estado: "pendiente" }, "vencimiento"],
    [{ estado: "pendiente", fecha_vencimiento: "2026-11-01" }, "anterior a la fecha del gasto"],
  ])("rechaza %o sin guardar nada", async (cambio, mensaje) => {
    const r = await ejecutar(crearMovimiento, { ...GASTO, ...cambio });
    expect((r.estado as { error: string }).error.toLowerCase()).toContain(mensaje.toLowerCase());
    expect(escrituras("movimientos", "insert")).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("un error de la base de datos se muestra y no redirige", async () => {
    h.bd.errores["movimientos.insert"] = { code: "42501", message: "permiso" };
    expect(await ejecutar(crearMovimiento, GASTO)).toEqual({ estado: { error: "No tienes permiso para realizar esta acción." } });
  });
});

describe("RF5 · editar movimientos", () => {
  it("guarda los cambios, conserva la fecha de pago de la base de datos y vuelve al mes del movimiento", async () => {
    const r = await ejecutar(actualizarMovimiento, { ...EDICION, monto: "50", fecha: "2026-12-02", fecha_pago: "1999-01-01" });
    expect(r).toEqual({ destino: "/movimientos?p=2026-12" });
    expect(escrituras("movimientos", "update")[0].datos).toMatchObject({ monto: 50, fecha: "2026-12-02", estado: "pagado", fecha_pago: "2026-11-10" });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("pasar un pagado a por pagar borra su fecha de pago", async () => {
    await ejecutar(actualizarMovimiento, { ...EDICION, estado: "pendiente", fecha_vencimiento: "2026-11-20" });
    expect(escrituras("movimientos", "update")[0].datos).toMatchObject({ estado: "pendiente", fecha_vencimiento: "2026-11-20", fecha_pago: null });
  });

  it("pasar un pendiente a pagado le pone la fecha del gasto como fecha de pago", async () => {
    h.bd.actual = { ...h.bd.actual, estado: "pendiente", fecha_pago: null };
    await ejecutar(actualizarMovimiento, { ...EDICION, fecha_vencimiento: "2026-11-20" });
    expect(escrituras("movimientos", "update")[0].datos).toMatchObject({ estado: "pagado", fecha_vencimiento: "2026-11-20", fecha_pago: "2026-11-10" });
  });

  it("no deja elegir cobro automático en un gasto que no viene de un gasto fijo", async () => {
    const r = await ejecutar(actualizarMovimiento, { ...EDICION, estado: "auto" });
    expect((r.estado as { error: string }).error).toContain("gastos fijos");
    expect(escrituras("movimientos", "update")).toHaveLength(0);
  });

  it("un gasto fijo con cobro automático lo conserva al editarse", async () => {
    h.bd.actual = { ...h.bd.actual, estado: "auto", gasto_fijo_id: "g1" };
    await ejecutar(actualizarMovimiento, { ...EDICION, estado: "auto", fecha_vencimiento: "2026-11-10" });
    expect(escrituras("movimientos", "update")[0].datos).toMatchObject({ estado: "auto", fecha_pago: "2026-11-10" });
  });

  it("no deja pasar un gasto a tarjeta de crédito ni usar un método que no existe", async () => {
    h.bd.metodo = { id: METODO, tipo: "credito", tarjeta_id: "t1" };
    expect((await ejecutar(actualizarMovimiento, EDICION)).estado).toMatchObject({ error: expect.stringContaining("elimínalo") });
    h.bd.metodo = null;
    expect((await ejecutar(actualizarMovimiento, EDICION)).estado).toEqual({ error: "Método de pago inválido." });
    expect(escrituras("movimientos", "update")).toHaveLength(0);
  });

  it("si el movimiento ya no existe, lo dice", async () => {
    h.bd.actual = null;
    expect(await ejecutar(actualizarMovimiento, EDICION)).toEqual({ estado: { error: "El movimiento no existe." } });
  });

  it("en una compra en cuotas solo cambia descripción y categoría, en el movimiento y en la compra", async () => {
    h.bd.actual = { ...h.bd.actual, compras_cuotas: [{ id: "c1" }] };
    const r = await ejecutar(actualizarMovimiento, { ...EDICION, monto: "999", descripcion: "Laptop" });
    expect(r).toEqual({ destino: "/movimientos?p=2026-11" });
    expect(escrituras("movimientos", "update")[0].datos).toEqual({ descripcion: "Laptop", categoria_id: CATEGORIA });
    expect(escrituras("compras_cuotas", "update")[0].datos).toEqual({ descripcion: "Laptop" });
  });

  it("si falla guardar la descripción de la compra, avisa en lugar de dar por bueno el cambio", async () => {
    h.bd.actual = { ...h.bd.actual, compras_cuotas: [{ id: "c1" }] };
    h.bd.errores["compras_cuotas.update"] = { message: "fallo de red" };
    const r = await ejecutar(actualizarMovimiento, { ...EDICION, descripcion: "Laptop" });
    expect(r.estado).toHaveProperty("error");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("RF5 · eliminar movimientos", () => {
  it("borra el movimiento, actualiza los totales y vuelve a su mes", async () => {
    h.bd.afectada = { fecha: "2026-10-05" };
    expect(await ejecutar(eliminarMovimiento, { id: MOVIMIENTO })).toEqual({ destino: "/movimientos?p=2026-10" });
    const borrado = escrituras("movimientos", "delete")[0];
    expect(borrado.filtros).toContain(`eq:id,${MOVIMIENTO}`);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("si ya no existe (otra pestaña o de otro usuario), lo dice y no redirige", async () => {
    h.bd.afectada = null;
    const r = await ejecutar(eliminarMovimiento, { id: MOVIMIENTO });
    expect((r.estado as { error: string }).error).toContain("ya no existe");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("si la base de datos falla, muestra el error", async () => {
    h.bd.errores["movimientos.delete"] = { code: "42501", message: "permiso" };
    expect(await ejecutar(eliminarMovimiento, { id: MOVIMIENTO })).toEqual({ estado: { error: "No tienes permiso para realizar esta acción." } });
  });

  it("un id inválido no llega a la base de datos", async () => {
    expect((await ejecutar(eliminarMovimiento, { id: "1 or 1=1" })).estado).toHaveProperty("error");
    expect(h.bd.consultas).toHaveLength(0);
  });
});

describe("RF6 · registrar y deshacer pagos", () => {
  it("registrar pago: solo cambia un pendiente, a pagado con la fecha de hoy en Lima", async () => {
    expect(await ejecutar(cambiarEstadoPago, { id: MOVIMIENTO })).toEqual({ estado: undefined });
    const c = escrituras("movimientos", "update")[0];
    expect(c.datos).toEqual({ estado: "pagado", fecha_pago: "2026-11-27" });
    expect(c.filtros).toEqual(expect.arrayContaining([`eq:id,${MOVIMIENTO}`, "eq:estado,pendiente"]));
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("deshacer: solo un pagado con vencimiento vuelve a pendiente, sin fecha de pago", async () => {
    await ejecutar(cambiarEstadoPago, { id: MOVIMIENTO, accion: "deshacer" });
    const c = escrituras("movimientos", "update")[0];
    expect(c.datos).toEqual({ estado: "pendiente", fecha_pago: null });
    expect(c.filtros).toEqual(expect.arrayContaining(["eq:estado,pagado", "not:fecha_vencimiento,is,"]));
  });

  it("si el pago ya estaba registrado (doble clic u otra pestaña), lo dice", async () => {
    h.bd.afectada = null;
    expect((await ejecutar(cambiarEstadoPago, { id: MOVIMIENTO })).estado).toEqual({ error: expect.stringContaining("ya estaba registrado") });
    expect((await ejecutar(cambiarEstadoPago, { id: MOVIMIENTO, accion: "deshacer" })).estado).toEqual({
      error: expect.stringContaining("ya no se puede deshacer"),
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("un error de la base de datos se muestra", async () => {
    h.bd.errores["movimientos.update"] = { code: "42501", message: "permiso" };
    expect((await ejecutar(cambiarEstadoPago, { id: MOVIMIENTO })).estado).toEqual({ error: "No tienes permiso para realizar esta acción." });
  });
});
