"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { esUuid, mensajeError, monto, numeroReq, texto, uuid } from "@/lib/validacion";

/** RF11: crea o edita un gasto fijo y genera (idempotente) el del mes en curso. */
export async function guardarGastoFijo(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const id = String(fd.get("id") ?? "");
    const datos = {
      descripcion: texto(fd, "descripcion", { requerido: true, max: 80, etiqueta: "La descripción" }),
      monto: monto(fd, "monto"),
      categoria_id: uuid(fd, "categoria_id", { etiqueta: "una categoría" })!,
      metodo_pago_id: uuid(fd, "metodo_pago_id", { opcional: true, etiqueta: "El método de pago" }),
      dia_vencimiento: numeroReq(fd, "dia_vencimiento", { min: 1, max: 31, entero: true, etiqueta: "El día de vencimiento" }),
      cobro_automatico: fd.get("cobro_automatico") === "on",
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

export async function alternarGastoFijo(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  const activo = fd.get("activo") === "true";
  await supabase.from("gastos_fijos").update({ activo }).eq("id", id);
  if (activo) await supabase.rpc("generar_gastos_fijos");
  revalidatePath("/", "layout");
  redirect("/gastos-fijos");
}
