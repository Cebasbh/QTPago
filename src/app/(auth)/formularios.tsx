"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { EstadoAccion } from "@/lib/tipos";
import { iniciarSesion, registrarse } from "./acciones";

/** Área táctil de 44 px en los botones de la HU01 (PA-7: WCAG 2.5.5 y guía de Apple). */
const BOTON_TACTIL = "w-full min-h-11";

/** Lleva el foco al aviso de error cada vez que el servidor responde con uno (C6): el lector de pantalla lo lee y en móvil queda a la vista. */
function useFocoEnAviso(estado: EstadoAccion) {
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (estado?.error) aviso.current?.focus();
  }, [estado]);
  return aviso;
}

export function FormLogin() {
  const [estado, accion] = useActionState(iniciarSesion, undefined);
  const aviso = useFocoEnAviso(estado);
  return (
    <form key={JSON.stringify(estado?.valores ?? null)} action={accion} className="space-y-4">
      {estado?.error && (
        <div ref={aviso} tabIndex={-1} className="outline-none">
          <Alerta>{estado.error}</Alerta>
        </div>
      )}
      <Campo etiqueta="Correo" htmlFor="correo">
        <input id="correo" name="correo" type="email" autoComplete="email" required maxLength={254} defaultValue={estado?.valores?.correo} className="campo" />
      </Campo>
      <Campo etiqueta="Contraseña" htmlFor="clave">
        <input id="clave" name="clave" type="password" autoComplete="current-password" required className="campo" />
      </Campo>
      <BotonEnviar className={BOTON_TACTIL} pendiente="Ingresando…">Iniciar sesión</BotonEnviar>
      <p className="text-center text-sm text-tenue">
        ¿No tienes cuenta?{" "}
        <Link href="/registro" className="font-semibold text-marca-700 hover:underline">
          Regístrate
        </Link>
      </p>
    </form>
  );
}

export function FormRegistro() {
  const [estado, accion] = useActionState(registrarse, undefined);
  const aviso = useFocoEnAviso(estado);
  if (estado?.ok) {
    return (
      <div className="space-y-4">
        <Alerta tipo="ok">{estado.ok}</Alerta>
        <Link href="/login" className="block text-center text-sm font-semibold text-marca-700 hover:underline">
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }
  return (
    <form key={JSON.stringify(estado?.valores ?? null)} action={accion} className="space-y-4">
      {estado?.error && (
        <div ref={aviso} tabIndex={-1} className="outline-none">
          <Alerta>{estado.error}</Alerta>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombres" htmlFor="nombres">
          <input id="nombres" name="nombres" autoComplete="given-name" required maxLength={60} defaultValue={estado?.valores?.nombres} className="campo" />
        </Campo>
        <Campo etiqueta="Apellidos" htmlFor="apellidos">
          <input id="apellidos" name="apellidos" autoComplete="family-name" maxLength={60} defaultValue={estado?.valores?.apellidos} className="campo" />
        </Campo>
      </div>
      <Campo etiqueta="Correo" htmlFor="correo">
        <input id="correo" name="correo" type="email" autoComplete="email" required maxLength={254} defaultValue={estado?.valores?.correo} className="campo" />
      </Campo>
      {/* Sin maxLength en las contraseñas: el navegador recortaría en silencio lo pegado. El servidor informa el máximo. */}
      <Campo etiqueta="Contraseña" htmlFor="clave" ayuda="Mínimo 15 caracteres. Una frase que recuerdes sirve.">
        <input id="clave" name="clave" type="password" autoComplete="new-password" minLength={15} required className="campo" />
      </Campo>
      <Campo etiqueta="Repite la contraseña" htmlFor="clave2">
        <input id="clave2" name="clave2" type="password" autoComplete="new-password" minLength={15} required className="campo" />
      </Campo>
      <BotonEnviar className={BOTON_TACTIL} pendiente="Creando cuenta…">Crear cuenta</BotonEnviar>
      <p className="text-center text-sm text-tenue">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-semibold text-marca-700 hover:underline">
          Inicia sesión
        </Link>
      </p>
    </form>
  );
}
