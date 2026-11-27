"use client";

import { useActionState, useMemo, useState } from "react";
import { Scale } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo, cx } from "@/components/ui";
import {
  calcularDivisionPorMonto,
  calcularDivisionPorPorcentaje,
  dividirEnPartesIguales,
} from "@/lib/compartidos";
import type { FechaISO } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import type {
  DivisionGastoCompartido,
  GastoCompartido,
  IntegranteHogar,
  ModoDivisionGasto,
  Movimiento,
} from "@/lib/tipos";
import { guardarGastoCompartido } from "./acciones";

interface Props {
  hogarId: string;
  integrantes: IntegranteHogar[];
  moneda: string;
  hoy: FechaISO;
  movimientosRecientes?: Pick<Movimiento, "id" | "descripcion" | "monto" | "fecha">[];
  gastoInicial?: GastoCompartido;
  divisionesIniciales?: DivisionGastoCompartido[];
}

export function FormGastoCompartido({
  hogarId,
  integrantes,
  moneda,
  hoy,
  movimientosRecientes = [],
  gastoInicial,
  divisionesIniciales = [],
}: Props) {
  const [estado, accion] = useActionState(guardarGastoCompartido, undefined);
  const [movimientoId, setMovimientoId] = useState<string>(gastoInicial?.movimiento_id ?? "");
  const [descripcion, setDescripcion] = useState<string>(gastoInicial?.descripcion ?? "");
  const [montoTexto, setMontoTexto] = useState<string>(gastoInicial ? String(gastoInicial.monto_total) : "");
  const [fecha, setFecha] = useState<string>(gastoInicial?.fecha ?? hoy);
  const [modo, setModo] = useState<ModoDivisionGasto>(gastoInicial?.modo_division ?? "porcentaje");

  const [valores, setValores] = useState<Record<string, string>>(() => {
    const mapa: Record<string, string> = {};
    if (gastoInicial && divisionesIniciales.length > 0) {
      const porInt = new Map(divisionesIniciales.map((d) => [d.integrante_id, d]));
      for (const i of integrantes) {
        const d = porInt.get(i.id);
        mapa[i.id] = d
          ? String(gastoInicial.modo_division === "porcentaje" ? d.porcentaje : d.monto)
          : "0";
      }
      return mapa;
    }
    const iguales = dividirEnPartesIguales(100, integrantes.map((i) => i.id));
    for (const d of iguales) {
      mapa[d.integrante_id] = String(d.porcentaje);
    }
    return mapa;
  });

  const montoTotal = Number(montoTexto.replace(",", "."));
  const totalValido = Number.isFinite(montoTotal) && montoTotal > 0;

  const resultado = useMemo(() => {
    const entradas = integrantes.map((i) => ({
      integrante_id: i.id,
      valor: Number(String(valores[i.id] ?? "0").replace(",", ".")),
    }));
    if (modo === "monto") {
      return calcularDivisionPorMonto(
        totalValido ? montoTotal : 0,
        entradas.map((e) => ({ integrante_id: e.integrante_id, monto: Number.isFinite(e.valor) ? e.valor : NaN })),
      );
    }
    return calcularDivisionPorPorcentaje(
      totalValido ? montoTotal : 0,
      entradas.map((e) => ({ integrante_id: e.integrante_id, porcentaje: Number.isFinite(e.valor) ? e.valor : NaN })),
    );
  }, [integrantes, modo, montoTotal, totalValido, valores]);

  const divisionPorId = new Map(resultado.divisiones.map((d) => [d.integrante_id, d]));

  function cambiarModo(nuevoModo: ModoDivisionGasto) {
    if (nuevoModo === modo) return;
    const nuevos: Record<string, string> = {};
    if (resultado.divisiones.length > 0 && totalValido) {
      for (const d of resultado.divisiones) {
        nuevos[d.integrante_id] = String(nuevoModo === "monto" ? d.monto : d.porcentaje);
      }
    } else if (nuevoModo === "porcentaje") {
      for (const d of dividirEnPartesIguales(100, integrantes.map((i) => i.id))) {
        nuevos[d.integrante_id] = String(d.porcentaje);
      }
    } else {
      for (const i of integrantes) nuevos[i.id] = "0";
    }
    setModo(nuevoModo);
    setValores(nuevos);
  }

  function aplicarPartesIguales() {
    const base = totalValido ? montoTotal : 100;
    const iguales = dividirEnPartesIguales(base, integrantes.map((i) => i.id));
    const nuevos: Record<string, string> = {};
    for (const d of iguales) {
      nuevos[d.integrante_id] = String(modo === "monto" ? (totalValido ? d.monto : 0) : d.porcentaje);
    }
    setValores(nuevos);
  }

  function seleccionarMovimiento(id: string) {
    setMovimientoId(id);
    const mov = movimientosRecientes.find((m) => m.id === id);
    if (!mov) return;
    setDescripcion(mov.descripcion || "Gasto compartido");
    setMontoTexto(String(mov.monto));
    setFecha(mov.fecha);
    if (modo === "monto") {
      const iguales = dividirEnPartesIguales(mov.monto, integrantes.map((i) => i.id));
      const nuevos: Record<string, string> = {};
      for (const d of iguales) nuevos[d.integrante_id] = String(d.monto);
      setValores(nuevos);
    }
  }

  const divisionesPayload = JSON.stringify(
    integrantes.map((i) => ({
      integrante_id: i.id,
      valor: valores[i.id] ?? "0",
    })),
  );

  const prefijoId = gastoInicial ? `edit-${gastoInicial.id}` : "nuevo-comp";

  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}

      <input type="hidden" name="hogar_id" value={hogarId} />
      {gastoInicial && <input type="hidden" name="gasto_id" value={gastoInicial.id} />}
      <input type="hidden" name="movimiento_id" value={movimientoId} />
      <input type="hidden" name="modo_division" value={modo} />
      <input type="hidden" name="divisiones_json" value={divisionesPayload} />

      {!gastoInicial && movimientosRecientes.length > 0 && (
        <Campo
          etiqueta="Usar un gasto ya registrado (opcional)"
          htmlFor={`${prefijoId}-mov`}
          ayuda="Rellena descripción, monto y fecha desde tus movimientos recientes."
        >
          <select
            id={`${prefijoId}-mov`}
            value={movimientoId}
            onChange={(e) => seleccionarMovimiento(e.target.value)}
            className="campo lista-desplegable"
          >
            <option value="">Ingresar manualmente</option>
            {movimientosRecientes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.descripcion || "Gasto"} · {dinero(m.monto, moneda)} ({m.fecha})
              </option>
            ))}
          </select>
        </Campo>
      )}

      <Campo etiqueta="Descripción del gasto" htmlFor={`${prefijoId}-desc`}>
        <input
          id={`${prefijoId}-desc`}
          name="descripcion"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Ej. Alquiler, Luz, Supermercado"
          required
          maxLength={120}
          className="campo"
        />
      </Campo>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Monto total" htmlFor={`${prefijoId}-monto`}>
          <input
            id={`${prefijoId}-monto`}
            name="monto_total"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={montoTexto}
            onChange={(e) => setMontoTexto(e.target.value)}
            placeholder="0.00"
            required
            className="campo num"
          />
        </Campo>

        <Campo etiqueta="Fecha" htmlFor={`${prefijoId}-fecha`}>
          <input
            id={`${prefijoId}-fecha`}
            name="fecha"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            required
            className="campo num"
          />
        </Campo>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-texto-2">Dividir por</p>
          <button
            type="button"
            onClick={aplicarPartesIguales}
            className="inline-flex items-center gap-1.5 rounded-lg border border-borde-2 bg-superficie-2 px-2.5 py-1 text-xs font-medium text-texto-2 transition-colors hover:border-zinc-600 hover:text-texto"
          >
            <Scale className="size-3.5" aria-hidden /> Partes iguales
          </button>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-superficie-3 p-1 text-sm font-semibold">
          {(
            [
              ["monto", "Monto"],
              ["porcentaje", "Porcentaje"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => cambiarModo(m)}
              aria-pressed={modo === m}
              className={cx(
                "rounded-lg py-2 text-center transition-colors",
                modo === m ? "bg-superficie text-texto" : "text-tenue hover:text-texto-2",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-borde">
        <table className="w-full text-sm num">
          <thead className="bg-superficie-2 text-xs text-tenue">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Integrante</th>
              <th className="px-3 py-2 text-right font-medium">{modo === "monto" ? "Aporte" : "Porcentaje"}</th>
              <th className="px-3 py-2 text-right font-medium">{modo === "monto" ? "%" : "Corresponde"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {integrantes.map((it) => {
              const div = divisionPorId.get(it.id);
              return (
                <tr key={it.id}>
                  <td className="px-3 py-2 font-medium">{it.nombre}</td>
                  <td className="px-3 py-2 text-right">
                    <input
                      aria-label={`${modo === "monto" ? "Monto" : "Porcentaje"} para ${it.nombre}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={modo === "porcentaje" ? "100" : undefined}
                      step="0.01"
                      value={valores[it.id] ?? "0"}
                      onChange={(e) => setValores((prev) => ({ ...prev, [it.id]: e.target.value }))}
                      className="ml-auto w-28 rounded-lg border border-borde-2 bg-superficie-2 px-2.5 py-1.5 text-right text-sm text-texto focus:border-marca-700 focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2 text-right text-tenue">
                    {modo === "monto"
                      ? `${(div?.porcentaje ?? 0).toFixed(2)}%`
                      : totalValido
                        ? dinero(div?.monto ?? 0, moneda)
                        : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalValido && (
        <div
          role="status"
          className={cx(
            "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium num",
            resultado.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-amber-500/30 bg-amber-500/10 text-amber-200",
          )}
        >
          <span>
            {resultado.ok
              ? `Cuadra exacto con el total (${dinero(resultado.sumaMontos, moneda)} · 100%)`
              : resultado.error}
          </span>
          <span>
            {modo === "monto"
              ? `Suma: ${dinero(resultado.sumaMontos, moneda)} / ${dinero(montoTotal, moneda)}`
              : `Suma: ${resultado.sumaPorcentajes.toFixed(2)}% / 100%`}
          </span>
        </div>
      )}

      <BotonEnviar className="w-full">
        {gastoInicial ? "Guardar cambios de la división" : "Guardar gasto compartido"}
      </BotonEnviar>
    </form>
  );
}
