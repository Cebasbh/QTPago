"use client";

import { useActionState } from "react";
import { RefreshCw } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta } from "@/components/ui";
import type { Periodo } from "@/lib/fechas";
import { generarGastosFijosMes } from "./acciones";

export function PanelGeneracionMes({ periodo, sinGenerar }: { periodo: Periodo; sinGenerar: number }) {
  const [estado, accion] = useActionState(generarGastosFijosMes, undefined);

  return (
    <div className="space-y-3">
      <form action={accion} className="flex flex-wrap items-center justify-between gap-3">
        <input type="hidden" name="periodo" value={periodo} />
        <p className="text-xs text-tenue">
          {sinGenerar > 0
            ? `Hay ${sinGenerar} gasto${sinGenerar === 1 ? "" : "s"} fijo${sinGenerar === 1 ? "" : "s"} pendiente${sinGenerar === 1 ? "" : "s"} de generar en este mes.`
            : "La generación se ejecuta automáticamente cada mes según la frecuencia configurada, sin duplicados."}
        </p>
        <BotonEnviar
          variante={sinGenerar > 0 ? "primario" : "secundario"}
          className="px-3 py-2 text-xs"
          pendiente="Generando…"
        >
          <RefreshCw className="size-3.5" aria-hidden />
          {sinGenerar > 0 ? "Generar pendientes del mes" : "Sincronizar mes"}
        </BotonEnviar>
      </form>
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      {estado?.info && <Alerta tipo="info">{estado.info}</Alerta>}
    </div>
  );
}
