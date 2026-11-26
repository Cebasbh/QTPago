"use client";

import { useActionState, useId } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { Periodo } from "@/lib/fechas";
import type { Categoria } from "@/lib/tipos";
import { guardarPresupuesto } from "./acciones";

type Props = {
  periodo: Periodo;
  moneda: string;
} & (
  | { categorias: Categoria[]; presupuesto?: never }
  | { categorias?: never; presupuesto: { categoria_id: string; limite: number } }
);

export function FormPresupuesto({ periodo, moneda, categorias, presupuesto }: Props) {
  const [estado, accion] = useActionState(guardarPresupuesto, undefined);
  const id = useId();
  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="periodo" value={periodo} />
      <input type="hidden" name="modo" value={presupuesto ? "editar" : "crear"} />
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {presupuesto && estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      {presupuesto ? (
        <input type="hidden" name="categoria_id" value={presupuesto.categoria_id} />
      ) : (
        <Campo etiqueta="Categoría" htmlFor={`${id}-categoria`}>
          <select id={`${id}-categoria`} name="categoria_id" defaultValue={estado?.valores?.categoria_id ?? ""} required className="campo">
            <option value="" disabled>Selecciona una categoría</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
      )}
      <Campo etiqueta={`Límite mensual (${moneda})`} htmlFor={`${id}-limite`}>
        <input
          id={`${id}-limite`}
          name="limite"
          type="number"
          inputMode="decimal"
          min="0.01"
          max="9999999999"
          step="0.01"
          defaultValue={estado?.valores?.limite ?? presupuesto?.limite}
          required
          className="campo num"
        />
      </Campo>
      <BotonEnviar className="w-full sm:w-auto">{presupuesto ? "Guardar cambios" : "Crear presupuesto"}</BotonEnviar>
    </form>
  );
}
