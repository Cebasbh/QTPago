"use client";

import { useActionState } from "react";
import { Trash2 } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, type VarianteBoton } from "@/components/ui";
import { cambiarEstadoPago, eliminarMovimiento } from "./acciones";

/** RF5: botón Eliminar con confirmación. Si el servidor no puede borrarlo, el motivo aparece encima. */
export function FormEliminarMovimiento({ id, esCompra }: { id: string; esCompra: boolean }) {
  const [estado, accion] = useActionState(eliminarMovimiento, undefined);
  return (
    <form action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      <input type="hidden" name="id" value={id} />
      <BotonEnviar
        variante="peligro"
        className="min-h-11 w-full"
        pendiente="Eliminando…"
        confirmar={
          esCompra
            ? "Se eliminará la compra con todas sus cuotas y prepagos. No se puede deshacer. ¿Continuar?"
            : "Se eliminará este movimiento y se actualizarán tus totales. No se puede deshacer. ¿Continuar?"
        }
      >
        <Trash2 className="size-4" aria-hidden /> Eliminar
      </BotonEnviar>
    </form>
  );
}

/**
 * RF6: registra el pago de un gasto pendiente o lo deshace. Es un botón pequeño dentro de una fila; si algo falla
 * (por ejemplo, ya se pagó en otra pestaña), el motivo aparece debajo del botón.
 */
export function FormEstadoPago({
  id,
  deshacer,
  variante = "secundario",
  className,
  children,
}: {
  id: string;
  deshacer?: boolean;
  variante?: VarianteBoton;
  className?: string;
  children: React.ReactNode;
}) {
  const [estado, accion] = useActionState(cambiarEstadoPago, undefined);
  return (
    <form action={accion} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      {deshacer && <input type="hidden" name="accion" value="deshacer" />}
      <BotonEnviar variante={variante} className={className} pendiente="…">
        {children}
      </BotonEnviar>
      {estado?.error && (
        <p role="alert" className="max-w-48 text-right text-xs text-red-400">
          {estado.error}
        </p>
      )}
    </form>
  );
}
