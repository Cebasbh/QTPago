import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { alternarGastoFijo, guardarGastoFijo } from "./gastos-fijos/acciones";
import { actualizarMovimiento, cambiarEstadoPago, crearMovimiento, eliminarMovimiento } from "./movimientos/acciones";

// La pantalla de inicio (resumen mensual) se arma en el servidor con los movimientos del mes y el navegador guarda las
// pantallas que ya visitó. Se mantiene al día porque cada acción que cambia movimientos o gastos fijos llama a
// revalidatePath("/", "layout"), que vacía esa caché (node_modules/next/dist/docs, revalidatePath.md). Si una de
// estas acciones deja de hacerlo, el resumen mostraría montos viejos al volver al inicio.
const h = vi.hoisted(() => {
  class Redireccion extends Error {}
  const movimiento = { id: "6c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f", tipo: "gasto", fecha: "2026-11-10", compras_cuotas: [] as unknown[] };
  const metodo = { id: "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", tipo: "efectivo", tarjeta_id: null };
  /** Consulta encadenable de Supabase: cada filtro devuelve la misma consulta y, al esperarla, responde sin error. */
  function consulta(datos: unknown) {
    const resultado = { data: datos, error: null };
    const q: Record<string, unknown> = {
      single: async () => resultado,
      maybeSingle: async () => resultado,
      then: (ok: (r: typeof resultado) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(resultado).then(ok, mal),
    };
    for (const nombre of ["select", "insert", "update", "delete", "eq", "not"]) q[nombre] = () => q;
    return q;
  }
  const supabase = {
    from: (tabla: string) => consulta(tabla === "metodos_pago" ? metodo : tabla === "movimientos" ? movimiento : null),
    rpc: async () => ({ data: 1, error: null }),
  };
  return { Redireccion, movimiento, metodo, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1" }) }));
vi.mock("@/lib/datos", () => ({ obtenerMonedaCuenta: async () => "PEN" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new h.Redireccion();
  },
}));

const CATEGORIA = "3f1e2d3c-4b5a-4c6d-8e7f-0a1b2c3d4e5f";
function formulario(campos: Record<string, string>) {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  return fd;
}
/** Ejecuta la acción como lo hace Next: una redirección al terminar no es un error. */
async function ejecutar(accion: () => Promise<unknown>) {
  try {
    return await accion();
  } catch (e) {
    if (!(e instanceof h.Redireccion)) throw e;
  }
}
const GASTO = { tipo: "gasto", monto: "19.80", fecha: "2026-11-20", categoria_id: CATEGORIA, metodo_pago_id: h.metodo.id, estado: "pagado" };

beforeEach(() => {
  vi.mocked(revalidatePath).mockClear();
});

describe("El resumen mensual se mantiene al día", () => {
  it("registrar, editar, eliminar y marcar como pagado un movimiento vacían la caché de la pantalla de inicio", async () => {
    const acciones = [
      () => crearMovimiento(undefined, formulario(GASTO)),
      () => actualizarMovimiento(undefined, formulario({ ...GASTO, id: h.movimiento.id })),
      () => eliminarMovimiento(undefined, formulario({ id: h.movimiento.id })),
      () => cambiarEstadoPago(undefined, formulario({ id: h.movimiento.id })),
    ];
    for (const [i, accion] of acciones.entries()) {
      const estado = await ejecutar(accion);
      expect(estado, `acción ${i + 1}`).toBeUndefined();
      expect(revalidatePath, `acción ${i + 1}`).toHaveBeenCalledTimes(i + 1);
      expect(revalidatePath, `acción ${i + 1}`).toHaveBeenLastCalledWith("/", "layout");
    }
  });

  it("crear, editar y desactivar un gasto fijo también la vacían, porque generan o dejan de generar gastos del mes", async () => {
    const gastoFijo = { descripcion: "Alquiler", monto: "900", categoria_id: CATEGORIA, dia_vencimiento: "1" };
    const acciones = [
      () => guardarGastoFijo(undefined, formulario(gastoFijo)),
      () => guardarGastoFijo(undefined, formulario({ ...gastoFijo, id: h.movimiento.id })),
      () => alternarGastoFijo(formulario({ id: h.movimiento.id, activo: "false" })),
    ];
    for (const [i, accion] of acciones.entries()) {
      expect(await ejecutar(accion), `acción ${i + 1}`).toBeUndefined();
      expect(revalidatePath, `acción ${i + 1}`).toHaveBeenCalledTimes(i + 1);
      expect(revalidatePath, `acción ${i + 1}`).toHaveBeenLastCalledWith("/", "layout");
    }
  });
});
