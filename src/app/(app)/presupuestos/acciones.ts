"use server";

import { revalidatePath } from "next/cache";
import { esPeriodoPresupuesto } from "@/lib/presupuestos";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, mensajeError, monto, opcion, uuid } from "@/lib/validacion";

export async function guardarPresupuesto(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase } = await requerirUsuario();
  const valores = {
    categoria_id: String(fd.get("categoria_id") ?? ""),
    limite: String(fd.get("limite") ?? ""),
  };

  try {
    const periodo = String(fd.get("periodo") ?? "");
    if (!esPeriodoPresupuesto(periodo)) throw new ErrorValidacion("El mes no es válido.");
    const categoriaId = uuid(fd, "categoria_id", { etiqueta: "una categoría" })!;
    const limite = monto(fd, "limite", "El límite");
    const accion = opcion(fd, "modo", ["crear", "editar"] as const, "La acción");
    const mes = `${periodo}-01`;

    if (accion === "crear") {
      const categoria = await supabase.from("categorias").select("id").eq("id", categoriaId)
        .eq("tipo", "gasto").eq("activo", true).maybeSingle();
      if (categoria.error) throw categoria.error;
      if (!categoria.data) throw new ErrorValidacion("Selecciona una categoría de gasto activa.");

      const { error } = await supabase.from("presupuestos").insert({ periodo: mes, categoria_id: categoriaId, limite });
      if (error?.code === "23505") throw new ErrorValidacion("Esta categoría ya tiene un presupuesto para este mes.");
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("presupuestos").update({ limite })
        .eq("periodo", mes).eq("categoria_id", categoriaId).select("categoria_id").maybeSingle();
      if (error) throw error;
      if (!data) throw new ErrorValidacion("No se encontró el presupuesto de esta categoría para este mes.");
    }
  } catch (e) {
    return { error: mensajeError(e), valores };
  }

  revalidatePath("/presupuestos");
  revalidatePath("/ajustes/categorias");
  return { ok: "Presupuesto guardado." };
}
