"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { esUuid, mensajeError, numero, numeroReq, opcion, texto } from "@/lib/validacion";

const TIPOS_METODO = ["efectivo", "debito", "billetera", "transferencia"] as const;

function refrescar() {
  revalidatePath("/", "layout");
}

// ---------- RF2 · Cuenta ----------
export async function actualizarPerfil(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase, userId } = await requerirUsuario();
    const nombres = texto(fd, "nombres", { requerido: true, max: 60, etiqueta: "El nombre" });
    const apellidos = texto(fd, "apellidos", { max: 60, etiqueta: "El apellido" });
    const moneda = texto(fd, "moneda_codigo", { requerido: true, max: 3, etiqueta: "La moneda" });
    const { error } = await supabase
      .from("perfiles")
      .update({ nombres, apellidos, moneda_codigo: moneda })
      .eq("id", userId);
    if (error) throw error;
    refrescar();
    return { ok: "Datos actualizados." };
  } catch (e) {
    return { error: mensajeError(e) };
  }
}

// ---------- RF3.1 · Categorías ----------
export async function guardarCategoria(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const id = String(fd.get("id") ?? "");
    const nombre = texto(fd, "nombre", { requerido: true, max: 40, etiqueta: "El nombre" });
    const color = String(fd.get("color") ?? "#64748b");
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: "Color inválido." };
    if (id) {
      if (!esUuid(id)) return { error: "Categoría inválida." };
      const { error } = await supabase.from("categorias").update({ nombre, color }).eq("id", id);
      if (error) throw error;
    } else {
      const tipo = opcion(fd, "tipo", ["gasto", "ingreso"] as const, "El tipo");
      const { error } = await supabase.from("categorias").insert({ nombre, color, tipo });
      if (error) throw error;
    }
    refrescar();
    return { ok: id ? "Categoría actualizada." : "Categoría creada." };
  } catch (e) {
    return { error: mensajeError(e) };
  }
}

export async function alternarCategoria(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  await supabase.from("categorias").update({ activo: fd.get("activo") === "true" }).eq("id", id);
  refrescar();
}

// ---------- RF3.3 · Métodos de pago ----------
export async function guardarMetodo(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const nombre = texto(fd, "nombre", { requerido: true, max: 60, etiqueta: "El nombre" });
    const tipo = opcion(fd, "tipo", TIPOS_METODO, "El tipo");
    const { error } = await supabase.from("metodos_pago").insert({ nombre, tipo });
    if (error) throw error;
    refrescar();
    return { ok: "Método de pago agregado." };
  } catch (e) {
    return { error: mensajeError(e) };
  }
}

export async function alternarMetodo(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  // Los métodos de tipo crédito se activan/desactivan desde su tarjeta.
  await supabase
    .from("metodos_pago")
    .update({ activo: fd.get("activo") === "true" })
    .eq("id", id)
    .neq("tipo", "credito");
  refrescar();
}

// ---------- RF3.2 · Tarjetas de crédito ----------
export async function guardarTarjeta(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  let destino: string;
  try {
    const { supabase } = await requerirUsuario();
    const id = String(fd.get("id") ?? "");
    const ultimos = texto(fd, "ultimos_digitos", { max: 4 });
    if (ultimos && !/^\d{4}$/.test(ultimos)) return { error: "Los últimos dígitos deben ser 4 números." };
    const datos = {
      alias: texto(fd, "alias", { requerido: true, max: 40, etiqueta: "El nombre de la tarjeta" }),
      entidad_bancaria: texto(fd, "entidad_bancaria", { requerido: true, max: 60, etiqueta: "El banco" }),
      ultimos_digitos: ultimos || null,
      linea_credito: numero(fd, "linea_credito", { min: 0, opcional: true, etiqueta: "La línea de crédito" }),
      tea_pct: numeroReq(fd, "tea_pct", { min: 0, max: 999, etiqueta: "La TEA" }),
      dia_corte: numeroReq(fd, "dia_corte", { min: 1, max: 31, entero: true, etiqueta: "El día de corte" }),
      dia_pago: numeroReq(fd, "dia_pago", { min: 1, max: 31, entero: true, etiqueta: "El día de pago" }),
    };
    if (id) {
      if (!esUuid(id)) return { error: "Tarjeta inválida." };
      const { error } = await supabase.from("tarjetas").update(datos).eq("id", id);
      if (error) throw error;
      destino = `/tarjetas/${id}`;
    } else {
      const { data, error } = await supabase.from("tarjetas").insert(datos).select("id").single();
      if (error) throw error;
      destino = `/tarjetas/${data.id}`;
    }
  } catch (e) {
    return { error: mensajeError(e) };
  }
  refrescar();
  redirect(destino);
}

export async function alternarTarjeta(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  await supabase.from("tarjetas").update({ activo: fd.get("activo") === "true" }).eq("id", id);
  refrescar();
}
