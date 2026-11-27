"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { esPeriodoValido, hoyLima, periodoDe } from "@/lib/fechas";
import { VALORES_FRECUENCIA } from "@/lib/gastos-fijos";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { esUuid, fecha, mensajeError, monto, numeroReq, opcion, texto, uuid } from "@/lib/validacion";

/** RF11: crea o edita un gasto fijo con monto y frecuencia, y genera (idempotente) el del mes en curso. */
export async function guardarGastoFijo(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const id = String(fd.get("id") ?? "").trim();
    const frecuenciaCruda = String(fd.get("frecuencia") ?? "").trim();
    const frecuencia = frecuenciaCruda ? opcion(fd, "frecuencia", VALORES_FRECUENCIA, "La frecuencia") : "mensual";
    const fechaInicioCruda = String(fd.get("fecha_inicio") ?? "").trim();
    const fechaInicio = fechaInicioCruda ? fecha(fd, "fecha_inicio", "La fecha de inicio") : undefined;

    const datos = {
      descripcion: texto(fd, "descripcion", { requerido: true, max: 80, etiqueta: "La descripción" }),
      monto: monto(fd, "monto"),
      frecuencia,
      categoria_id: uuid(fd, "categoria_id", { etiqueta: "una categoría" })!,
      metodo_pago_id: uuid(fd, "metodo_pago_id", { opcional: true, etiqueta: "El método de pago" }),
      dia_vencimiento: numeroReq(fd, "dia_vencimiento", { min: 1, max: 31, entero: true, etiqueta: "El día de vencimiento" }),
      cobro_automatico: fd.get("cobro_automatico") === "on",
      ...(fechaInicio ? { fecha_inicio: fechaInicio } : !id ? { fecha_inicio: hoyLima() } : {}),
    };

    if (id) {
      if (!esUuid(id)) return { error: "Gasto fijo inválido." };
      const { error } = await supabase.from("gastos_fijos").update(datos).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("gastos_fijos").insert(datos);
      if (error) throw error;
    }
    const { error } = await supabase.rpc("generar_gastos_fijos");
    if (error) throw error;
  } catch (e) {
    return { error: mensajeError(e) };
  }
  revalidatePath("/", "layout");
  redirect("/gastos-fijos");
}

/** RF11: desactiva o reactiva un gasto fijo sin alterar el historial generado. */
export async function alternarGastoFijo(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "").trim();
  if (!esUuid(id)) return;
  const activo = fd.get("activo") === "true";
  const { error } = await supabase.from("gastos_fijos").update({ activo }).eq("id", id);
  if (error) throw error;
  if (activo) {
    const { error: errGen } = await supabase.rpc("generar_gastos_fijos");
    if (errGen) throw errGen;
  }
  revalidatePath("/", "layout");
  redirect("/gastos-fijos");
}

/** RF12: ejecuta la generación mensual (idempotente) para el periodo indicado o el mes actual. */
export async function generarGastosFijosMes(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const pCrudo = String(fd.get("periodo") ?? "").trim();
    const periodo = pCrudo ? (esPeriodoValido(pCrudo) ? pCrudo : null) : periodoDe(hoyLima());
    if (!periodo) return { error: "El periodo seleccionado no es válido." };

    const { data, error } = await supabase.rpc("generar_gastos_fijos", { p_periodo: periodo });
    if (error) throw error;
    const creados = Number(data ?? 0);
    revalidatePath("/", "layout");
    if (creados > 0) {
      return {
        ok:
          creados === 1
            ? "Se generó 1 gasto fijo pendiente para este mes."
            : `Se generaron ${creados} gastos fijos pendientes para este mes.`,
      };
    }
    return { info: "Los gastos fijos de este mes ya estaban al día (sin duplicados)." };
  } catch (e) {
    return { error: mensajeError(e) };
  }
}

/** RF12: marca un gasto fijo generado como pagado (hoy, hora Lima) o lo revierte a pendiente. */
export async function actualizarEstadoGastoFijoGenerado(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "").trim();
  if (!esUuid(id)) return;
  const accion = String(fd.get("accion") ?? "pagar");
  if (accion === "deshacer") {
    const { error } = await supabase
      .from("movimientos")
      .update({ estado: "pendiente", fecha_pago: null })
      .eq("id", id)
      .not("gasto_fijo_id", "is", null)
      .not("fecha_vencimiento", "is", null);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("movimientos")
      .update({ estado: "pagado", fecha_pago: hoyLima() })
      .eq("id", id)
      .eq("estado", "pendiente")
      .not("gasto_fijo_id", "is", null);
    if (error) throw error;
  }
  revalidatePath("/", "layout");
}
