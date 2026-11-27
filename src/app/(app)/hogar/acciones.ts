"use server";

import { revalidatePath } from "next/cache";
import { calcularDivisionPorMonto, calcularDivisionPorPorcentaje } from "@/lib/compartidos";
import { obtenerMonedaCuenta } from "@/lib/datos";
import { esCodigoInvitacionValido, normalizarCorreoOpcional } from "@/lib/hogar";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, esUuid, fecha, mensajeError, monto, opcion, texto, uuid } from "@/lib/validacion";

function errorHogar(e: unknown): string {
  if (e instanceof ErrorValidacion) return e.message;
  const err = e as { code?: string; message?: string } | null;
  if (err?.code === "P0002") return "La invitación no existe o ya fue utilizada.";
  if (err?.code === "22023") return err.message || "Esta acción no aplica para tu cuenta.";
  if (err?.code === "23505") return "Ya existe un integrante con ese nombre o correo en tu hogar.";
  if (err?.code === "42P01" || err?.code === "PGRST205") {
    return "Falta aplicar la migración de Hogar en Supabase.";
  }
  return mensajeError(e);
}

/** RF14: crea el hogar del usuario y lo registra automáticamente como administrador. */
export async function crearHogar(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const nombre = texto(fd, "nombre", { requerido: true, max: 60, etiqueta: "El nombre del hogar" });
    const { error } = await supabase.rpc("crear_hogar", { p_nombre: nombre });
    if (error) throw error;
  } catch (e) {
    return { error: errorHogar(e) };
  }
  revalidatePath("/hogar");
  return { ok: "Hogar creado. Ya puedes agregar integrantes y dividir gastos." };
}

/** RF14: cambia el nombre del hogar propio. */
export async function renombrarHogar(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const id = uuid(fd, "id", { etiqueta: "el hogar" })!;
    const nombre = texto(fd, "nombre", { requerido: true, max: 60, etiqueta: "El nombre del hogar" });
    const { error } = await supabase.from("hogares").update({ nombre }).eq("id", id);
    if (error) throw error;
  } catch (e) {
    return { error: errorHogar(e) };
  }
  revalidatePath("/hogar");
  return { ok: "Nombre del hogar actualizado." };
}

/**
 * RF14: agrega un integrante al hogar con rol de solo consulta.
 * Si incluye correo, nace con estado 'pendiente' y código de invitación para vincular su cuenta.
 */
export async function agregarIntegrante(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const hogarId = uuid(fd, "hogar_id", { etiqueta: "el hogar" })!;
    const nombre = texto(fd, "nombre", { requerido: true, max: 60, etiqueta: "El nombre del integrante" });
    const correo = normalizarCorreoOpcional(String(fd.get("correo") ?? ""));
    if (correo === "__INVALIDO__") {
      throw new ErrorValidacion("Ingresa un correo electrónico válido o déjalo vacío.");
    }

    const estado = correo ? "pendiente" : "activo";
    const { error } = await supabase.from("integrantes_hogar").insert({
      hogar_id: hogarId,
      nombre,
      correo,
      rol: "consulta",
      estado,
    });
    if (error) throw error;
    revalidatePath("/hogar");
    return {
      ok: correo
        ? `Invitación creada para ${nombre}. Comparte el código para que consulte el hogar.`
        : `${nombre} se agregó al hogar.`,
    };
  } catch (e) {
    return { error: errorHogar(e) };
  }
}

/** RF14: edita el nombre o correo de un integrante del hogar propio. */
export async function actualizarIntegrante(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const id = uuid(fd, "id", { etiqueta: "el integrante" })!;
    const nombre = texto(fd, "nombre", { requerido: true, max: 60, etiqueta: "El nombre del integrante" });
    const correo = normalizarCorreoOpcional(String(fd.get("correo") ?? ""));
    if (correo === "__INVALIDO__") {
      throw new ErrorValidacion("Ingresa un correo electrónico válido o déjalo vacío.");
    }

    const { error } = await supabase.from("integrantes_hogar").update({ nombre, correo }).eq("id", id);
    if (error) throw error;
  } catch (e) {
    return { error: errorHogar(e) };
  }
  revalidatePath("/hogar");
  return { ok: "Datos del integrante actualizados." };
}

/** RF14: desactiva o reactiva un integrante con rol de solo consulta. */
export async function alternarEstadoIntegrante(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "").trim();
  if (!esUuid(id)) return;
  const nuevoEstado = String(fd.get("estado") ?? "");
  if (nuevoEstado !== "activo" && nuevoEstado !== "inactivo" && nuevoEstado !== "pendiente") return;

  const { error } = await supabase
    .from("integrantes_hogar")
    .update({ estado: nuevoEstado })
    .eq("id", id)
    .eq("rol", "consulta");
  if (error) throw error;
  revalidatePath("/hogar");
}

/** RF14: acepta una invitación por código para unirse a un hogar con rol de solo consulta. */
export async function aceptarInvitacionHogar(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const codigo = texto(fd, "codigo", { requerido: true, max: 32, etiqueta: "El código de invitación" }).toLowerCase();
    if (!esCodigoInvitacionValido(codigo)) {
      throw new ErrorValidacion("El código de invitación no tiene un formato válido.");
    }
    const { error } = await supabase.rpc("aceptar_invitacion_hogar", { p_codigo: codigo });
    if (error) throw error;
  } catch (e) {
    return { error: errorHogar(e) };
  }
  revalidatePath("/hogar");
  return { ok: "Te uniste al hogar con acceso de solo consulta." };
}

/** RF15: crea o actualiza un gasto compartido dividido por monto o porcentaje validando la suma total. */
export async function guardarGastoCompartido(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const gastoId = uuid(fd, "gasto_id", { opcional: true, etiqueta: "El gasto compartido" });
    const hogarId = uuid(fd, "hogar_id", { etiqueta: "el hogar" })!;
    const movimientoId = uuid(fd, "movimiento_id", { opcional: true, etiqueta: "El gasto vinculado" });
    const descripcion = texto(fd, "descripcion", { requerido: true, max: 120, etiqueta: "La descripción" });
    const montoTotal = monto(fd, "monto_total", "El monto total");
    const fechaGasto = fecha(fd, "fecha", "La fecha");
    const modoDivision = opcion(fd, "modo_division", ["monto", "porcentaje"] as const, "El modo de división");

    let crudo: unknown;
    try {
      crudo = JSON.parse(String(fd.get("divisiones_json") ?? "[]"));
    } catch {
      throw new ErrorValidacion("Las divisiones enviadas no son válidas.");
    }
    if (!Array.isArray(crudo) || crudo.length === 0) {
      throw new ErrorValidacion("Incluye al menos un integrante en la división.");
    }

    const filas = crudo.map((item) => {
      const obj = item as { integrante_id?: unknown; valor?: unknown };
      const integrante_id = String(obj?.integrante_id ?? "").trim();
      if (!esUuid(integrante_id)) throw new ErrorValidacion("Algún integrante seleccionado no es válido.");
      const valor = Number(String(obj?.valor ?? "0").trim().replace(",", "."));
      return { integrante_id, valor };
    });

    const resultado =
      modoDivision === "monto"
        ? calcularDivisionPorMonto(
            montoTotal,
            filas.map((f) => ({ integrante_id: f.integrante_id, monto: f.valor })),
          )
        : calcularDivisionPorPorcentaje(
            montoTotal,
            filas.map((f) => ({ integrante_id: f.integrante_id, porcentaje: f.valor })),
          );

    if (!resultado.ok) {
      throw new ErrorValidacion(resultado.error ?? "La suma de las divisiones debe coincidir con el monto total.");
    }

    const monedaCodigo = await obtenerMonedaCuenta();
    const { error } = await supabase.rpc("guardar_gasto_compartido", {
      p_gasto_id: gastoId,
      p_hogar_id: hogarId,
      p_movimiento_id: movimientoId,
      p_descripcion: descripcion,
      p_monto_total: montoTotal,
      p_fecha: fechaGasto,
      p_moneda_codigo: monedaCodigo,
      p_modo_division: modoDivision,
      p_divisiones: resultado.divisiones,
    });
    if (error) throw error;

    revalidatePath("/hogar");
    return { ok: gastoId ? "División actualizada correctamente." : "Gasto compartido guardado correctamente." };
  } catch (e) {
    return { error: errorHogar(e) };
  }
}

/** RF15: elimina un gasto compartido propio y sus divisiones. */
export async function eliminarGastoCompartido(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "").trim();
  if (!esUuid(id)) return;
  const { error } = await supabase.from("gastos_compartidos").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/hogar");
}
