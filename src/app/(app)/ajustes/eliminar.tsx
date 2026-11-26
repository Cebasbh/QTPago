"use client";

import { Trash2 } from "lucide-react";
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
      <details className="plegable group/eliminar">
        {/* Abierto, el mismo botón sirve para cancelar. */}
        <summary
          className={claseBoton(
            "peligro",
            "w-full min-h-11 cursor-pointer list-none group-open/eliminar:border-borde-2 group-open/eliminar:text-texto-2 group-open/eliminar:hover:bg-superficie-2",
          )}
        >
          <Trash2 className="size-4 group-open/eliminar:hidden" aria-hidden />
          <span className="group-open/eliminar:hidden">Eliminar</span>
          <span className="hidden group-open/eliminar:inline">Cancelar</span>
        </summary>
        <div className="mt-2 space-y-3 rounded-xl border border-red-500/25 bg-red-500/5 p-3">
          <p className="text-sm text-texto-2">{`¿Eliminar «${nombre}»? No se puede deshacer.`}</p>
          <BotonEnviar variante="peligro" className="w-full min-h-11" pendiente="Eliminando…">
            Sí, eliminar
          </BotonEnviar>
        </div>
      </details>
    </form>
  );
}
