"use client";

import { useActionState, useEffect, useRef } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { EstadoAccion } from "@/lib/tipos";
import { cambiarClave } from "./acciones";

/** Aviso de la última respuesta; recibe el foco para que el lector de pantalla lo lea y en el celular quede a la vista. */
function Aviso({ estado }: { estado: EstadoAccion }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (estado) ref.current?.focus();
  }, [estado]);
  if (!estado) return null;
  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      {estado.error && <Alerta>{estado.error}</Alerta>}
      {estado.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      {estado.info && <Alerta tipo="info">{estado.info}</Alerta>}
    </div>
  );
}

export function FormClave() {
  const [estado, accion] = useActionState(cambiarClave, undefined);
  return (
    <div className="space-y-4">
      <Aviso estado={estado} />
      {/* Sin maxLength: el navegador recortaría en silencio una contraseña pegada; el tope lo revisa el servidor. */}
      <form action={accion} className="space-y-4">
        <Campo etiqueta="Contraseña actual" htmlFor="clave_actual">
          <input id="clave_actual" name="clave_actual" type="password" autoComplete="current-password" required className="campo" />
        </Campo>
        <Campo etiqueta="Nueva contraseña" htmlFor="clave_nueva" ayuda="Mínimo 15 caracteres. Una frase que recuerdes sirve.">
          <input id="clave_nueva" name="clave_nueva" type="password" autoComplete="new-password" minLength={15} required className="campo" />
        </Campo>
        <Campo etiqueta="Repite la nueva contraseña" htmlFor="clave_nueva2">
          <input id="clave_nueva2" name="clave_nueva2" type="password" autoComplete="new-password" minLength={15} required className="campo" />
        </Campo>
        <BotonEnviar className="w-full min-h-11" pendiente="Cambiando…">
          Cambiar contraseña
        </BotonEnviar>
      </form>
    </div>
  );
}
