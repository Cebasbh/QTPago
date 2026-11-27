"use server";

import { revalidatePath } from "next/cache";
import { obtenerMonedaCuenta } from "@/lib/datos";
import { hoyLima } from "@/lib/fechas";
import { simularPrepago, type CuotaPendiente } from "@/lib/finanzas";
import { dinero } from "@/lib/formato";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, esFechaValidaCampo, mensajeError, monto, uuid } from "@/lib/validacion";

/** RF10: aplica un prepago a una compra en cuotas (el cálculo se repite en el servidor). */
export async function aplicarPrepago(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const compraId = uuid(fd, "compra_id", { etiqueta: "la compra" })!;
    const importe = monto(fd, "monto", "El monto del prepago");

    const [{ data: compra, error: errorCompra }, { data: cuotas, error }] = await Promise.all([
      supabase.from("compras_cuotas").select("id, tea_pct, estado").eq("id", compraId).single(),
      supabase
        .from("cuotas")
        .select("numero, fecha_vencimiento, capital, interes, monto")
        .eq("compra_id", compraId)
        .eq("estado", "pendiente")
        .order("numero"),
    ]);
    if (errorCompra) throw errorCompra;
    if (error) throw error;
    if (!compra || compra.estado !== "activa" || !cuotas?.length) {
      throw new ErrorValidacion("Esta compra no tiene cuotas pendientes.");
    }
    const pendientes: CuotaPendiente[] = cuotas.map((c) => ({
      numero: c.numero,
      fecha_vencimiento: c.fecha_vencimiento,
      capital: Number(c.capital),
      interes: Number(c.interes),
      monto: Number(c.monto),
    }));
    const r = simularPrepago(pendientes, Number(compra.tea_pct), importe);

    const { error: e2 } = await supabase.rpc("aplicar_prepago", {
      p_compra_id: compraId,
      p_fecha: hoyLima(),
      p_monto: r.montoAplicado,
      p_interes_ahorrado: r.interesAhorrado,
      p_nuevas: r.nuevasCuotas,
    });
    if (e2) throw e2;
    revalidatePath("/", "layout");
    const moneda = await obtenerMonedaCuenta();
    return {
      ok: r.esTotal
        ? `Compra cancelada por completo. Ahorraste ${dinero(r.interesAhorrado, moneda)} en intereses.`
        : `Prepago aplicado: te quedan ${r.nuevasCuotas.length} cuotas y ahorras ${dinero(r.interesAhorrado, moneda)} en intereses.`,
    };
  } catch (e) {
    return { error: mensajeError(e) };
  }
}

/** RF13: registra el pago del estado de cuenta de una tarjeta para un vencimiento. */
export async function pagarTarjeta(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const tarjetaId = String(fd.get("tarjeta_id") ?? "");
  const vencimiento = String(fd.get("vencimiento") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(tarjetaId) || !esFechaValidaCampo(vencimiento)) return;
  await supabase.rpc("pagar_tarjeta", { p_tarjeta_id: tarjetaId, p_vencimiento: vencimiento, p_fecha_pago: hoyLima() });
  revalidatePath("/", "layout");
}
