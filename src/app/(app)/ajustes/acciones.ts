"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, esUuid, mensajeError, nombrePersona, numeroReq, opcion, texto } from "@/lib/validacion";

const TIPOS_METODO = ["efectivo", "debito", "billetera", "transferencia"] as const;

function refrescar() {
  revalidatePath("/", "layout");
}

/** Lo que el usuario escribió en esos campos, tal cual, para volver a pintarlo si el servidor rechaza los datos. */
function loEscrito<C extends string>(fd: FormData, campos: readonly C[]): Record<C, string> {
  return Object.fromEntries(campos.map((c) => [c, String(fd.get(c) ?? "")])) as Record<C, string>;
}

/** Error de Postgres cuando un índice único rechaza un nombre repetido. */
const esRepetido = (e: unknown) => (e as { code?: string } | null)?.code === "23505";

/** Error de Postgres cuando una clave foránea impide borrar una fila que un movimiento o un gasto fijo todavía usa. */
const estaEnUso = (e: unknown) => (e as { code?: string } | null)?.code === "23503";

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
const CAMPOS_CATEGORIA = ["nombre", "color"] as const;

export async function guardarCategoria(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  // Fuera del try: sin sesión, requerirUsuario lanza la redirección a /login y el catch no debe atraparla.
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  try {
    const nombre = texto(fd, "nombre", { requerido: true, max: 40, etiqueta: "El nombre" });
    const color = String(fd.get("color") ?? "#64748b");
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new ErrorValidacion("Color inválido.");
    if (id) {
      if (!esUuid(id)) throw new ErrorValidacion("Categoría inválida.");
      // Solo nombre y color: si cambiara el tipo, sus movimientos pasarían de gastos a ingresos.
      const { error } = await supabase.from("categorias").update({ nombre, color }).eq("id", id);
      if (error) throw error;
    } else {
      const tipo = opcion(fd, "tipo", ["gasto", "ingreso"] as const, "El tipo");
      const { error } = await supabase.from("categorias").insert({ nombre, color, tipo });
      if (error) throw error;
    }
  } catch (e) {
    const lista = fd.get("tipo") === "ingreso" ? "Ingresos" : "Gastos";
    const error = esRepetido(e) ? `Ya tienes una categoría con ese nombre en ${lista}.` : mensajeError(e);
    return { error, valores: loEscrito(fd, CAMPOS_CATEGORIA) };
  }
  refrescar();
  return { ok: id ? "Categoría actualizada." : "Categoría creada." };
}

export async function alternarCategoria(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  await supabase.from("categorias").update({ activo: fd.get("activo") === "true" }).eq("id", id);
  refrescar();
}

/** Borra una categoría que nunca se usó. La que tiene movimientos o gastos fijos solo se puede desactivar. */
export async function eliminarCategoria(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return { error: "Categoría inválida." };
  // La base de datos rechaza el borrado si algún movimiento o gasto fijo la usa, aunque la pantalla esté desactualizada.
  const { data, error } = await supabase.from("categorias").delete().eq("id", id).select("id");
  if (error) {
    return { error: estaEnUso(error) ? "No se puede eliminar porque tiene movimientos o gastos fijos. Puedes desactivarla." : mensajeError(error) };
  }
  if (!data?.length) return { error: "No se encontró la categoría." };
  refrescar();
  return { ok: "Categoría eliminada." };
}

// ---------- RF3.3 · Métodos de pago ----------
const CAMPOS_METODO = ["nombre", "tipo"] as const;

/** Agrega un método de pago o, si llega su id, le cambia el nombre. */
export async function guardarMetodo(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  try {
    const nombre = texto(fd, "nombre", { requerido: true, max: 60, etiqueta: "El nombre" });
    if (id) {
      if (!esUuid(id)) throw new ErrorValidacion("Método de pago inválido.");
      // El tipo no cambia, y el método de una tarjeta toma su nombre de la tarjeta.
      const { error } = await supabase.from("metodos_pago").update({ nombre }).eq("id", id).neq("tipo", "credito");
      if (error) throw error;
    } else {
      const tipo = opcion(fd, "tipo", TIPOS_METODO, "El tipo");
      const { error } = await supabase.from("metodos_pago").insert({ nombre, tipo });
      if (error) throw error;
    }
  } catch (e) {
    const error = esRepetido(e) ? "Ya tienes un método de pago con ese nombre." : mensajeError(e);
    return { error, valores: loEscrito(fd, CAMPOS_METODO) };
  }
  refrescar();
  return { ok: id ? "Método de pago actualizado." : "Método de pago agregado." };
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

/** Borra un método de pago que nunca se usó. El que tiene movimientos o gastos fijos solo se puede desactivar. */
export async function eliminarMetodo(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return { error: "Método de pago inválido." };
  // El método de una tarjeta va con su tarjeta, y la base de datos rechaza borrar uno que todavía se usa.
  const { data, error } = await supabase.from("metodos_pago").delete().eq("id", id).neq("tipo", "credito").select("id");
  if (error) {
    return { error: estaEnUso(error) ? "No se puede eliminar porque tiene movimientos o gastos fijos. Puedes desactivarlo." : mensajeError(error) };
  }
  if (!data?.length) return { error: "No se encontró el método de pago." };
  refrescar();
  return { ok: "Método de pago eliminado." };
}

// ---------- RF3.2 · Tarjetas de crédito ----------
const CAMPOS_TARJETA = ["alias", "entidad_bancaria", "ultimos_digitos", "linea_credito", "tea_pct", "dia_corte", "dia_pago"] as const;
/** Lo más que admite la columna linea_credito, numeric(12,2). */
const MAX_LINEA = 9_999_999_999.99;

function ultimosDigitos(fd: FormData): string {
  const v = String(fd.get("ultimos_digitos") ?? "").trim();
  if (!v) throw new ErrorValidacion("Los últimos 4 dígitos son obligatorios.");
  if (!/^\d{4}$/.test(v)) throw new ErrorValidacion("Los últimos dígitos deben ser 4 números.");
  return v;
}

function lineaCredito(fd: FormData): number {
  if (!String(fd.get("linea_credito") ?? "").trim()) throw new ErrorValidacion("La línea de crédito es obligatoria.");
  const n = numeroReq(fd, "linea_credito", { etiqueta: "La línea de crédito" });
  if (!(n > 0)) throw new ErrorValidacion("La línea de crédito debe ser mayor a 0.");
  if (n > MAX_LINEA) throw new ErrorValidacion("La línea de crédito no puede superar 9,999,999,999.99.");
  // Redondear a 2 decimales devuelve el mismo número solo si no tenía más de 2.
  if (Number(n.toFixed(2)) !== n) throw new ErrorValidacion("La línea de crédito admite como máximo 2 decimales.");
  return n;
}

function tea(fd: FormData): number {
  if (!String(fd.get("tea_pct") ?? "").trim()) throw new ErrorValidacion("La TEA es obligatoria.");
  return numeroReq(fd, "tea_pct", { min: 0, max: 999, etiqueta: "La TEA" });
}

export async function guardarTarjeta(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  let alias = "";
  try {
    alias = texto(fd, "alias", { requerido: true, max: 40, etiqueta: "El nombre de la tarjeta" });
    // De la tarjeta solo se guardan el banco y los últimos 4 dígitos, nunca el número completo ni el código de seguridad.
    const datos = {
      alias,
      entidad_bancaria: texto(fd, "entidad_bancaria", { requerido: true, max: 60, etiqueta: "El banco" }),
      ultimos_digitos: ultimosDigitos(fd),
      linea_credito: lineaCredito(fd),
      tea_pct: tea(fd),
      dia_corte: numeroReq(fd, "dia_corte", { min: 1, max: 31, entero: true, etiqueta: "El día de corte" }),
      dia_pago: numeroReq(fd, "dia_pago", { min: 1, max: 31, entero: true, etiqueta: "El día de pago" }),
    };
    if (id) {
      if (!esUuid(id)) throw new ErrorValidacion("Tarjeta inválida.");
      const { error } = await supabase.from("tarjetas").update(datos).eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("tarjetas").insert(datos);
      if (error) throw error;
    }
  } catch (e) {
    const valores = loEscrito(fd, CAMPOS_TARJETA);
    // Lo que no son 4 números podría ser el número completo de la tarjeta: no se devuelve al navegador.
    if (!/^\d{4}$/.test(valores.ultimos_digitos.trim())) valores.ultimos_digitos = "";
    // El método de pago de la tarjeta se llama «Tarjeta» más su nombre, y en una cuenta no se repite.
    const error = esRepetido(e)
      ? `Ya tienes un método de pago llamado «Tarjeta ${alias}». Usa otro nombre para la tarjeta.`
      : mensajeError(e);
    return { error, valores };
  }
  refrescar();
  redirect("/ajustes/tarjetas");
}

export async function alternarTarjeta(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  await supabase.from("tarjetas").update({ activo: fd.get("activo") === "true" }).eq("id", id);
  refrescar();
}
