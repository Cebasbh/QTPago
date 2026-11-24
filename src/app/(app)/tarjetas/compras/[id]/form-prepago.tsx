"use client";

import { useActionState, useMemo, useState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import { simularPrepago, type CuotaPendiente } from "@/lib/finanzas";
import { dinero } from "@/lib/formato";
import { aplicarPrepago } from "../../acciones";

export function FormPrepago({
  compraId,
  pendientes,
  teaPct,
  moneda,
}: {
  compraId: string;
  pendientes: CuotaPendiente[];
  teaPct: number;
  /** Moneda de la cuenta (HU02, CA-02.30). */
  moneda: string;
}) {
  const [estado, accion] = useActionState(aplicarPrepago, undefined);
  const saldo = Math.round(pendientes.reduce((s, c) => s + c.capital, 0) * 100) / 100;
  const [montoTxt, setMontoTxt] = useState("");

  const sim = useMemo(() => {
    const m = Number(montoTxt);
    if (!(m > 0) || pendientes.length === 0) return null;
    try {
      return simularPrepago(pendientes, teaPct, m);
    } catch {
      return null;
    }
  }, [montoTxt, pendientes, teaPct]);

  if (estado?.ok) return <Alerta tipo="ok">{estado.ok}</Alerta>;

  return (
    <form action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      <input type="hidden" name="compra_id" value={compraId} />
      <Campo etiqueta="Monto a prepagar" htmlFor="monto-prepago" ayuda={`Capital pendiente: ${dinero(saldo, moneda)}. Se mantiene la cuota y se reduce el plazo.`}>
        <div className="flex gap-2">
          <input
            id="monto-prepago"
            name="monto"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            value={montoTxt}
            onChange={(e) => setMontoTxt(e.target.value)}
            className="campo num"
          />
          <button type="button" onClick={() => setMontoTxt(saldo.toFixed(2))} className="shrink-0 rounded-xl border border-borde-2 px-3 text-sm font-medium text-texto-2 hover:bg-superficie-2">
            Todo
          </button>
        </div>
      </Campo>
      {sim && (
        <dl className="grid grid-cols-2 gap-y-1 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300" aria-live="polite">
          <dt>Interés ahorrado</dt>
          <dd className="text-right text-base font-bold num">{dinero(sim.interesAhorrado, moneda)}</dd>
          <dt>Monto aplicado</dt>
          <dd className="text-right num">{dinero(sim.montoAplicado, moneda)}</dd>
          <dt>Cuotas restantes</dt>
          <dd className="text-right num">
            {pendientes.length} → {sim.nuevasCuotas.length}
          </dd>
          {!sim.esTotal && (
            <>
              <dt>Última cuota</dt>
              <dd className="text-right num">{dinero(sim.nuevasCuotas.at(-1)!.monto, moneda)}</dd>
            </>
          )}
        </dl>
      )}
      <BotonEnviar className="w-full" pendiente="Aplicando…" confirmar="¿Registrar este prepago? Se recalcularán las cuotas pendientes.">
        Registrar prepago
      </BotonEnviar>
    </form>
  );
}
