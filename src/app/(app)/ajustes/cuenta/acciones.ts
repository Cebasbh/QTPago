"use server";

import { errorClaveNueva } from "@/lib/credenciales";
import { mensajeAuth, type ErrorAuth } from "@/lib/mensajes-auth";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { abrirSesionVerificada } from "./verificar";

// Mi cuenta: cambio de contraseña. El correo sale siempre de la sesión, nunca del formulario.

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
