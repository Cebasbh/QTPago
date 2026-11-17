"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { EstadoAccion } from "@/lib/tipos";
import { ErrorValidacion, texto } from "@/lib/validacion";

const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function traducirAuth(mensaje: string): string {
  console.warn("[auth]", mensaje);
  const m = mensaje.toLowerCase();
  if (m.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("email not confirmed")) return "Debes confirmar tu correo antes de iniciar sesión.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Ya existe una cuenta con ese correo.";
  if (m.includes("rate limit")) return "Demasiados intentos. Espera unos minutos e intenta de nuevo.";
  if (m.includes("password")) return "La contraseña no cumple los requisitos de seguridad.";
  if (m.includes("signups") && m.includes("disabled")) return "El registro de nuevas cuentas está deshabilitado por ahora.";
  if (m.includes("email") && m.includes("invalid")) return "Ese correo no es válido. Usa una dirección real.";
  return "No se pudo completar la operación. Intenta nuevamente.";
}

/** Devuelve lo escrito (sin contraseñas) para no vaciar el formulario al fallar. */
function valoresDe(fd: FormData, campos: string[]) {
  return Object.fromEntries(campos.map((c) => [c, String(fd.get(c) ?? "")]));
}

export async function iniciarSesion(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  const correo = String(fd.get("correo") ?? "").trim().toLowerCase();
  const clave = String(fd.get("clave") ?? "");
  const valores = valoresDe(fd, ["correo"]);
  if (!RE_CORREO.test(correo) || !clave) return { error: "Ingresa tu correo y contraseña.", valores };

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { error: traducirAuth(error.message), valores };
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
  const correo = String(fd.get("correo") ?? "").trim().toLowerCase();
  const clave = String(fd.get("clave") ?? "");
  const clave2 = String(fd.get("clave2") ?? "");
  if (!RE_CORREO.test(correo)) return { error: "Ingresa un correo válido.", valores };
  if (clave.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres.", valores };
  if (clave !== clave2) return { error: "Las contraseñas no coinciden.", valores };

  const origen = (await headers()).get("origin") ?? "";
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.signUp({
    email: correo,
    password: clave,
    options: { data: { nombres, apellidos }, emailRedirectTo: `${origen}/auth/confirm` },
  });
  if (error) return { error: traducirAuth(error.message), valores };
  if (data.session) redirect("/");
  return { ok: "Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión." };
}

export async function cerrarSesion() {
  const supabase = await crearClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
