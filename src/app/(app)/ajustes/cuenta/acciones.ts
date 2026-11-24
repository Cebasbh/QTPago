"use server";

import { revalidatePath } from "next/cache";
import { errorClaveNueva } from "@/lib/credenciales";
import { mensajeAuth, type ErrorAuth } from "@/lib/mensajes-auth";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { MAX_FOTO_BYTES, extensionImagen, tipoImagen } from "./imagen";
import { abrirSesionVerificada } from "./verificar";

// Mi cuenta: contraseña y foto de perfil. El id, el correo y la carpeta de la foto salen siempre de la sesión;
// lo que llegue en el formulario con otro id se ignora.

const CUBETA = "avatares";
const NO_ES_LA_CLAVE = "invalid_credentials";

/** Texto de un campo tal como llegó: las contraseñas no se recortan (igual que en el registro). */
function texto(fd: FormData, campo: string): string {
  const valor = fd.get(campo);
  return typeof valor === "string" ? valor : "";
}

function registrar(operacion: string, error: { code?: string; message?: string }) {
  console.error(`[cuenta] ${operacion}:`, error.code ?? error.message);
}

function errorAlVerificar(error: ErrorAuth, incorrecta: string): string {
  return error.code === NO_ES_LA_CLAVE ? incorrecta : mensajeAuth(error);
}

/**
 * Cambia la contraseña con una sesión abierta con la contraseña actual (así se confirma quién la cambia sin tocar
 * la sesión del navegador) y después cierra la sesión en los demás dispositivos.
 */
export async function cambiarClave(_previo: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase, email } = await requerirUsuario();
  const actual = texto(fd, "clave_actual");
  const nueva = texto(fd, "clave_nueva");
  if (!actual) return { error: "Escribe tu contraseña actual." };
  const invalida = errorClaveNueva(nueva, texto(fd, "clave_nueva2"));
  if (invalida) return { error: invalida };
  if (nueva === actual) return { error: "La nueva contraseña debe ser distinta de la actual." };

  const sesion = await abrirSesionVerificada(email, actual);
  if ("error" in sesion) return { error: errorAlVerificar(sesion.error, "La contraseña actual no es correcta.") };
  let error: ErrorAuth | null = null;
  try {
    ({ error } = await sesion.cliente.auth.updateUser({ password: nueva }));
  } finally {
    await sesion.cerrar();
  }
  if (error) {
    if (error.code === "same_password") return { error: "La nueva contraseña debe ser distinta de la actual." };
    registrar("cambiar contraseña", error);
    return { error: mensajeAuth(error) };
  }
  await supabase.auth.signOut({ scope: "others" });
  return { ok: "Contraseña actualizada. Cerramos tu sesión en los demás dispositivos." };
}

/** Ruta de la foto actual del perfil, o null. */
async function fotoActual(supabase: Awaited<ReturnType<typeof requerirUsuario>>["supabase"], userId: string) {
  const { data } = await supabase.from("perfiles").select("foto_ruta").eq("id", userId).single();
  return (data?.foto_ruta as string | null | undefined) ?? null;
}

/**
 * Guarda la foto en la carpeta del usuario con un nombre nuevo, la registra en el perfil y borra la anterior.
 * El tipo se decide por el contenido del archivo; la ruta, en el servidor.
 */
export async function subirFoto(_previo: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const { supabase, userId } = await requerirUsuario();
  const foto = fd.get("foto");
  if (!(foto instanceof File) || foto.size === 0) return { error: "Elige una foto." };
  if (foto.size > MAX_FOTO_BYTES) return { error: "La foto debe pesar como máximo 2 MB." };
  const bytes = new Uint8Array(await foto.arrayBuffer());
  const tipo = tipoImagen(bytes);
  if (!tipo) return { error: "La foto debe ser JPG, PNG o WebP." };

  const anterior = await fotoActual(supabase, userId);
  const ruta = `${userId}/${Date.now()}.${extensionImagen(tipo)}`;
  const cubeta = supabase.storage.from(CUBETA);
  const subida = await cubeta.upload(ruta, bytes, { contentType: tipo, upsert: false });
  if (subida.error) {
    registrar("subir foto", subida.error);
    return { error: "No pudimos guardar la foto. Intenta nuevamente." };
  }
  const { error } = await supabase.from("perfiles").update({ foto_ruta: ruta }).eq("id", userId);
  if (error) {
    registrar("registrar foto", error);
    await cubeta.remove([ruta]);
    return { error: "No pudimos guardar la foto. Intenta nuevamente." };
  }
  // Si borrar la anterior falla, queda en la carpeta del usuario sin usarse.
  if (anterior && anterior !== ruta) await cubeta.remove([anterior]);
  revalidatePath("/", "layout");
  return { ok: "Foto actualizada." };
}

export async function quitarFoto(): Promise<EstadoAccion> {
  const { supabase, userId } = await requerirUsuario();
  const ruta = await fotoActual(supabase, userId);
  if (!ruta) return { info: "No tienes una foto que quitar." };
  const { error } = await supabase.from("perfiles").update({ foto_ruta: null }).eq("id", userId);
  if (error) {
    registrar("quitar foto", error);
    return { error: "No pudimos quitar la foto. Intenta nuevamente." };
  }
  await supabase.storage.from(CUBETA).remove([ruta]);
  revalidatePath("/", "layout");
  return { ok: "Quitamos tu foto." };
}
