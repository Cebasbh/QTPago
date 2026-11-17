"use client";

import Link from "next/link";
import { useActionState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import { iniciarSesion, registrarse } from "./acciones";

export function FormLogin() {
  const [estado, accion] = useActionState(iniciarSesion, undefined);
  return (
    <form key={JSON.stringify(estado?.valores ?? null)} action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      <Campo etiqueta="Correo" htmlFor="correo">
        <input id="correo" name="correo" type="email" autoComplete="email" required defaultValue={estado?.valores?.correo} className="campo" />
      </Campo>
      <Campo etiqueta="Contraseña" htmlFor="clave">
        <input id="clave" name="clave" type="password" autoComplete="current-password" required className="campo" />
      </Campo>
      <BotonEnviar className="w-full" pendiente="Ingresando…">Iniciar sesión</BotonEnviar>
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
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombres" htmlFor="nombres">
          <input id="nombres" name="nombres" autoComplete="given-name" required maxLength={60} defaultValue={estado?.valores?.nombres} className="campo" />
        </Campo>
        <Campo etiqueta="Apellidos" htmlFor="apellidos">
          <input id="apellidos" name="apellidos" autoComplete="family-name" maxLength={60} defaultValue={estado?.valores?.apellidos} className="campo" />
        </Campo>
      </div>
      <Campo etiqueta="Correo" htmlFor="correo">
        <input id="correo" name="correo" type="email" autoComplete="email" required defaultValue={estado?.valores?.correo} className="campo" />
      </Campo>
      <Campo etiqueta="Contraseña" htmlFor="clave" ayuda="Mínimo 8 caracteres.">
        <input id="clave" name="clave" type="password" autoComplete="new-password" minLength={8} required className="campo" />
      </Campo>
      <Campo etiqueta="Repite la contraseña" htmlFor="clave2">
        <input id="clave2" name="clave2" type="password" autoComplete="new-password" minLength={8} required className="campo" />
      </Campo>
      <BotonEnviar className="w-full" pendiente="Creando cuenta…">Crear cuenta</BotonEnviar>
      <p className="text-center text-sm text-tenue">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-semibold text-marca-700 hover:underline">
          Inicia sesión
        </Link>
      </p>
    </form>
  );
}
