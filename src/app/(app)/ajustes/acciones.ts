"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, esUuid, mensajeError, nombrePersona, numero, numeroReq, opcion, texto } from "@/lib/validacion";

const TIPOS_METODO = ["efectivo", "debito", "billetera", "transferencia"] as const;

function refrescar() {
  revalidatePath("/", "layout");
}

// ---------- RF2 · Cuenta (HU02) ----------
const CAMPOS_PERFIL = ["nombres", "apellidos", "moneda_codigo"] as const;
/** Lo escrito en el formulario, sin normalizar, para volver a pintarlo tal cual. */
const escrito = (fd: FormData) => Object.fromEntries(CAMPOS_PERFIL.map((c) => [c, String(fd.get(c) ?? "")]));

export async function actualizarPerfil(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  // Fuera del try: sin sesión, requerirUsuario lanza la redirección a /login y el catch no debe atraparla (CA-02.12).
  const { supabase, userId } = await requerirUsuario();
  // «Cancelar» en el aviso del cambio de moneda: no se guarda nada y el formulario vuelve a lo guardado (CA-02.28).
  if (fd.get("cancelar") === "1") return { info: "No se guardó ningún cambio." };
  try {
    const datos = {
      nombres: nombrePersona(fd, "nombres", { requerido: true, etiqueta: "El nombre" }),
      apellidos: nombrePersona(fd, "apellidos", { etiqueta: "El apellido" }),
      moneda_codigo: String(fd.get("moneda_codigo") ?? "").trim(),
    };
    const { data, error: errorLectura } = await supabase.from("perfiles").select(CAMPOS_PERFIL.join(", ")).eq("id", userId).single();
    if (errorLectura) throw errorLectura;
    const actual = data as unknown as Record<(typeof CAMPOS_PERFIL)[number], string>;
    // Guardar sin cambios no escribe en la BD y lo dice (CA-02.9, PA-11: heurística 1 de Nielsen).
    if (CAMPOS_PERFIL.every((c) => actual[c] === datos[c])) return { info: "No hay cambios que guardar." };
    if (datos.moneda_codigo !== actual.moneda_codigo) {
      // Solo monedas del catálogo (CA-02.29).
      const { data: moneda, error: errorMoneda } = await supabase.from("monedas").select("codigo").eq("codigo", datos.moneda_codigo).maybeSingle();
      if (errorMoneda) throw errorMoneda;
      if (!moneda) throw new ErrorValidacion("Elige una moneda de la lista.");
      // Una sola moneda por cuenta: cambiarla pide confirmación y el servidor no la cambia sin la de esa misma
      // moneda, así que una petición manipulada no se la salta (CA-02.26, CA-02.29).
      if (fd.get("confirmar_moneda") !== datos.moneda_codigo) {
        return { cambioMoneda: { de: actual.moneda_codigo, a: datos.moneda_codigo }, valores: escrito(fd) };
      }
      // Mismo número, otra moneda: primero los movimientos y después el perfil. Si lo segundo falla, el perfil
      // sigue con la moneda anterior y al volver a confirmar se completa (CA-02.27, CA-02.33). Se filtra por el
      // usuario de la sesión y RLS lo garantiza también en la BD (CA-02.32).
      const { error: errorMovimientos } = await supabase
        .from("movimientos")
        .update({ moneda_codigo: datos.moneda_codigo })
        .eq("owner_id", userId)
        .neq("moneda_codigo", datos.moneda_codigo);
      if (errorMovimientos) throw errorMovimientos;
    }
    const { error } = await supabase.from("perfiles").update(datos).eq("id", userId);
    if (error) throw error;
  } catch (e) {
    // Devuelve lo escrito para que el formulario no se vacíe (CA-02.22).
    return { error: mensajeError(e), valores: escrito(fd) };
  }
  refrescar();
  return { ok: "Datos actualizados." };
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
