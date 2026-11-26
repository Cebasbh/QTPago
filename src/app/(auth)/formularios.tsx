"use client";

import Link, { useLinkStatus } from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo, claseBoton } from "@/components/ui";
import type { EstadoAccion } from "@/lib/tipos";
import { iniciarSesion, registrarse } from "./acciones";
import { CampoClave, ClavesRegistro } from "./campos-clave";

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

/** Texto del enlace a la otra pantalla de acceso; late mientras esa pantalla carga. */
function TextoEnlace({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={pending ? "animate-pulse" : undefined}>{children}</span>;
}

export function FormLogin() {
  const [estado, accion] = useActionState(iniciarSesion, undefined);
  const aviso = useFocoEnAviso(estado);
  return (
    <form key={JSON.stringify(estado?.valores ?? null)} action={accion} className="space-y-5">
      {estado?.error && (
        <div ref={aviso} tabIndex={-1} className="outline-none">
          <Alerta>{estado.error}</Alerta>
        </div>
      )}
      <Campo etiqueta="Correo" htmlFor="correo">
        <input id="correo" name="correo" type="email" autoComplete="email" required maxLength={254} defaultValue={estado?.valores?.correo} className="campo" />
      </Campo>
      <CampoClave id="clave" etiqueta="Contraseña" autoComplete="current-password" />
      <BotonEnviar className={BOTON_TACTIL} pendiente="Ingresando…">Iniciar sesión</BotonEnviar>
      <p className="border-t border-borde pt-5 text-center text-sm text-tenue">
        ¿No tienes cuenta?{" "}
        <Link href="/registro" className="rounded font-semibold text-marca-600 hover:underline">
          <TextoEnlace>Regístrate</TextoEnlace>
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
      <div className="space-y-5">
        <Alerta tipo="ok">{estado.ok}</Alerta>
        <Link href="/login" className={claseBoton("primario", BOTON_TACTIL)}>
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }
  return (
    <form key={JSON.stringify(estado?.valores ?? null)} action={accion} className="space-y-5">
      {estado?.error && (
        <div ref={aviso} tabIndex={-1} className="outline-none">
          <Alerta>{estado.error}</Alerta>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombres" htmlFor="nombres">
          <input id="nombres" name="nombres" autoComplete="given-name" autoCapitalize="words" required maxLength={60} defaultValue={estado?.valores?.nombres} className="campo" />
        </Campo>
        <Campo etiqueta="Apellidos" htmlFor="apellidos">
          <input id="apellidos" name="apellidos" autoComplete="family-name" autoCapitalize="words" maxLength={60} defaultValue={estado?.valores?.apellidos} className="campo" />
        </Campo>
      </div>
      <Campo etiqueta="Correo" htmlFor="correo">
        <input id="correo" name="correo" type="email" autoComplete="email" required maxLength={254} defaultValue={estado?.valores?.correo} className="campo" />
      </Campo>
      <ClavesRegistro />
      <BotonEnviar className={BOTON_TACTIL} pendiente="Creando cuenta…">Crear cuenta</BotonEnviar>
      <p className="border-t border-borde pt-5 text-center text-sm text-tenue">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="rounded font-semibold text-marca-600 hover:underline">
          <TextoEnlace>Inicia sesión</TextoEnlace>
        </Link>
      </p>
    </form>
  );
}
