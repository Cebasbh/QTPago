"use client";

import { useActionState, useState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { FechaISO } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import {
  FRECUENCIAS_GASTO_FIJO,
  montoMensualEquivalente,
  normalizarFrecuencia,
} from "@/lib/gastos-fijos";
import type { Categoria, FrecuenciaGastoFijo, GastoFijo, MetodoPago } from "@/lib/tipos";
import { guardarGastoFijo } from "./acciones";

export function FormGastoFijo({
  gasto,
  categorias,
  metodos,
  moneda,
  hoy,
}: {
  gasto?: GastoFijo;
  categorias: Categoria[];
  metodos: MetodoPago[];
  moneda: string;
  hoy: FechaISO;
}) {
  const [estado, accion] = useActionState(guardarGastoFijo, undefined);
  const [frecuencia, setFrecuencia] = useState<FrecuenciaGastoFijo>(normalizarFrecuencia(gasto?.frecuencia));
  const [montoTexto, setMontoTexto] = useState<string>(gasto ? String(gasto.monto) : "");

  const montoNumero = Number(montoTexto.replace(",", "."));
  const mostrarEquivalente = frecuencia !== "mensual" && Number.isFinite(montoNumero) && montoNumero > 0;

  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {gasto && <input type="hidden" name="id" value={gasto.id} />}
      <Campo etiqueta="Descripción" htmlFor="descripcion">
        <input
          id="descripcion"
          name="descripcion"
          defaultValue={gasto?.descripcion}
          placeholder="Ej. Alquiler, Internet, Seguro vehicular"
          required
          maxLength={80}
          className="campo"
        />
      </Campo>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo
          etiqueta="Monto"
          htmlFor="monto"
          ayuda={
            mostrarEquivalente
              ? `Equivale a ${dinero(montoMensualEquivalente(montoNumero, frecuencia), moneda)} al mes.`
              : undefined
          }
        >
          <input
            id="monto"
            name="monto"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={montoTexto}
            onChange={(e) => setMontoTexto(e.target.value)}
            required
            className="campo num"
          />
        </Campo>

        <Campo etiqueta="Frecuencia" htmlFor="frecuencia">
          <select
            id="frecuencia"
            name="frecuencia"
            value={frecuencia}
            onChange={(e) => setFrecuencia(normalizarFrecuencia(e.target.value))}
            required
            className="campo lista-desplegable"
          >
            {FRECUENCIAS_GASTO_FIJO.map((f) => (
              <option key={f.valor} value={f.valor}>
                {f.etiqueta} ({f.detalle.toLowerCase()})
              </option>
            ))}
          </select>
        </Campo>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo
          etiqueta="Vence el día"
          htmlFor="dia_vencimiento"
          ayuda="Si el mes es más corto, vence el último día."
        >
          <input
            id="dia_vencimiento"
            name="dia_vencimiento"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            defaultValue={gasto?.dia_vencimiento}
            required
            className="campo num"
          />
        </Campo>

        <Campo
          etiqueta="A partir de"
          htmlFor="fecha_inicio"
          ayuda="Define desde qué mes inicia la recurrencia."
        >
          <input
            id="fecha_inicio"
            name="fecha_inicio"
            type="date"
            defaultValue={gasto?.fecha_inicio ?? hoy}
            required
            className="campo num"
          />
        </Campo>
      </div>

      <Campo etiqueta="Categoría" htmlFor="categoria_id">
        <select
          id="categoria_id"
          name="categoria_id"
          required
          defaultValue={gasto?.categoria_id ?? ""}
          className="campo lista-desplegable"
        >
          <option value="" disabled>
            Selecciona…
          </option>
          {categorias
            .filter((c) => c.tipo === "gasto" && (c.activo || c.id === gasto?.categoria_id))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
        </select>
      </Campo>

      <Campo etiqueta="Método de pago (opcional)" htmlFor="metodo_pago_id">
        <select
          id="metodo_pago_id"
          name="metodo_pago_id"
          defaultValue={gasto?.metodo_pago_id ?? ""}
          className="campo lista-desplegable"
        >
          <option value="">Sin especificar</option>
          {metodos
            .filter((m) => m.activo || m.id === gasto?.metodo_pago_id)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
        </select>
      </Campo>

      <label className="flex items-start gap-3 rounded-xl border border-borde p-3">
        <input
          type="checkbox"
          name="cobro_automatico"
          defaultChecked={gasto?.cobro_automatico}
          className="mt-1 size-4 accent-marca-700"
        />
        <span className="text-sm">
          <span className="font-medium">Se cobra solo</span>
          <br />
          <span className="text-tenue">
            Débito automático: al llegar el vencimiento se registra como pagado sin que hagas nada.
          </span>
        </span>
      </label>

      <BotonEnviar className="w-full">{gasto ? "Guardar cambios" : "Crear gasto fijo"}</BotonEnviar>
      {gasto && (
        <p className="text-center text-xs text-tenue">
          Los cambios aplican a los periodos que aún no se generan.
        </p>
      )}
    </form>
  );
}
