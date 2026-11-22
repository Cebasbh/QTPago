"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { errorClaveNueva, errorCorreo, normalizarCorreo } from "@/lib/credenciales";
import { mensajeAuth, type ErrorAuth } from "@/lib/mensajes-auth";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, texto } from "@/lib/validacion";

/** Registra el error del proveedor (código y texto, sin datos del usuario) y devuelve el mensaje para la pantalla. */
function traducirAuth(error: ErrorAuth): string {
  console.warn("[auth]", error.code ?? "sin-codigo", error.message);
  return mensajeAuth(error);
}

/** Devuelve lo escrito (sin contraseñas) para no vaciar el formulario al fallar. */
function valoresDe(fd: FormData, campos: string[]) {
  return Object.fromEntries(campos.map((c) => [c, String(fd.get(c) ?? "")]));
}

export async function iniciarSesion(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const correo = normalizarCorreo(fd.get("correo"));
  const clave = String(fd.get("clave") ?? "");
  const valores = valoresDe(fd, ["correo"]);
  if (!correo || !clave) return { error: "Ingresa tu correo y contraseña.", valores };
  const errCorreo = errorCorreo(correo);
  if (errCorreo) return { error: errCorreo, valores };

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { error: traducirAuth(error), valores };
  redirect("/");
}

export async function registrarse(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const valores = valoresDe(fd, ["nombres", "apellidos", "correo"]);
  let nombres: string, apellidos: string;
  try {
    nombres = texto(fd, "nombres", { requerido: true, max: 60, etiqueta: "El nombre" });
    apellidos = texto(fd, "apellidos", { max: 60, etiqueta: "El apellido" });
  } catch (e) {
    return { error: e instanceof ErrorValidacion ? e.message : "Datos inválidos.", valores };
  }
  const correo = normalizarCorreo(fd.get("correo"));
  const errCorreo = errorCorreo(correo);
  if (errCorreo) return { error: errCorreo, valores };
  const clave = String(fd.get("clave") ?? "");
  const errClave = errorClaveNueva(clave, String(fd.get("clave2") ?? ""));
  if (errClave) return { error: errClave, valores };

  const origen = (await headers()).get("origin") ?? "";
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.signUp({
    email: correo,
    password: clave,
    options: { data: { nombres, apellidos }, emailRedirectTo: `${origen}/auth/confirm` },
  });
  if (error) return { error: traducirAuth(error), valores };
  if (data.session) redirect("/");
  return { ok: "Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión." };
}

export async function cerrarSesion() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signOut();
  // Si Supabase no responde, al menos se cierra la sesión de este dispositivo (se borran las cookies).
  if (error) await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
