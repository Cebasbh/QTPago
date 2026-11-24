"use client";

import { useActionState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, claseBoton } from "@/components/ui";
import { eliminarCategoria, eliminarMetodo } from "./acciones";

const ACCIONES = { categoria: eliminarCategoria, metodo: eliminarMetodo };

/** Elimina una categoría o un método que nunca se usó. Pide confirmar en un segundo paso, porque no se puede deshacer. */
export function FormEliminar({ que, id, nombre }: { que: keyof typeof ACCIONES; id: string; nombre: string }) {
  const [estado, accion] = useActionState(ACCIONES[que], undefined);
  return (
    <form action={accion} className="space-y-2">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      <input type="hidden" name="id" value={id} />
      <details>
        <summary className={claseBoton("peligro", "w-full min-h-11 cursor-pointer list-none")}>Eliminar</summary>
        <div className="mt-2 space-y-2">
          <p className="text-sm text-texto-2">{`¿Eliminar «${nombre}»? No se puede deshacer.`}</p>
          <BotonEnviar variante="peligro" className="w-full min-h-11" pendiente="Eliminando…">
            Sí, eliminar
          </BotonEnviar>
        </div>
      </details>
    </form>
  );
}
