"use client";

import { useActionState, useMemo, useState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo, cx } from "@/components/ui";
import { alertaAlGastar, type DatosPresupuesto } from "@/lib/alertas-presupuesto";
import { fechaCorta, periodoDe, primeraFechaPago, type FechaISO, type Periodo } from "@/lib/fechas";
import { CampoFecha } from "../campo-fecha";
import { diferenciaConBanco, ErrorCronograma, generarCronograma, resumirCronograma } from "@/lib/finanzas";
import { dinero, porcentaje } from "@/lib/formato";
import type { Categoria, MetodoPago, Moneda, Movimiento, Tarjeta, TipoMovimiento } from "@/lib/tipos";
import { actualizarMovimiento, crearMovimiento } from "./acciones";

interface Props {
  categorias: Categoria[];
  metodos: MetodoPago[];
  tarjetas: Tarjeta[];
  /** Moneda de la cuenta (HU02): todos los movimientos se registran en ella. */
  moneda: Moneda;
  hoy: FechaISO;
  movimiento?: Movimiento;
  /** Si el movimiento es una compra en cuotas, la edición se limita. */
  esCompraCuotas?: boolean;
  /** RF17: presupuestos de un mes, para avisar antes de guardar un gasto de ese mes que lo acerca o lo pasa. */
  presupuestos?: { periodo: Periodo; lista: DatosPresupuesto[] };
}

export function FormMovimiento(p: Props) {
  const editando = !!p.movimiento;
  const [estado, accion] = useActionState(editando ? actualizarMovimiento : crearMovimiento, undefined);
  const [tipo, setTipo] = useState<TipoMovimiento>(p.movimiento?.tipo ?? "gasto");
  const [montoTxt, setMontoTxt] = useState(p.movimiento ? String(p.movimiento.monto) : "");
  const [fechaMov, setFechaMov] = useState<FechaISO>(p.movimiento?.fecha ?? p.hoy);
  const [metodoId, setMetodoId] = useState(p.movimiento?.metodo_pago_id ?? "");
  const [estadoPago, setEstadoPago] = useState<string>(p.movimiento?.estado ?? "pagado");
  const [vencimiento, setVencimiento] = useState<FechaISO | null>(p.movimiento?.fecha_vencimiento ?? null);
  const [categoriaId, setCategoriaId] = useState(p.movimiento?.categoria_id ?? "");
  const [cuotasTxt, setCuotasTxt] = useState("1");
  const [teaTxt, setTeaTxt] = useState<string | null>(null);
  const [cuotaBancoTxt, setCuotaBancoTxt] = useState("");

  const metodosVisibles = p.metodos.filter(
    (m) => (m.activo || m.id === p.movimiento?.metodo_pago_id) && !(editando && m.tipo === "credito" && m.id !== p.movimiento?.metodo_pago_id),
  );
  const metodo = p.metodos.find((m) => m.id === metodoId);
  const tarjeta = metodo?.tarjeta_id ? p.tarjetas.find((t) => t.id === metodo.tarjeta_id) : undefined;
  const esCredito = tipo === "gasto" && !!tarjeta && !editando;
  const tea = teaTxt ?? String(tarjeta?.tea_pct ?? 0);

  const simulacion = useMemo(() => {
    if (!esCredito || !tarjeta) return null;
    const capital = Number(montoTxt);
    const n = Number(cuotasTxt);
    const teaN = Number(tea);
    if (!(capital > 0) || !Number.isInteger(n) || n < 1 || n > 60 || !(teaN >= 0 && teaN <= 999) || !fechaMov) return null;
    try {
      const filas = generarCronograma({
        capital,
        teaPct: teaN,
        numeroCuotas: n,
        fechaPrimera: primeraFechaPago(fechaMov, tarjeta.dia_corte, tarjeta.dia_pago),
        diaPago: tarjeta.dia_pago,
      });
      return { datos: { filas, resumen: resumirCronograma(filas, teaN) } };
    } catch (e) {
      if (e instanceof ErrorCronograma) return { error: e.message };
      return null;
    }
  }, [esCredito, tarjeta, montoTxt, cuotasTxt, tea, fechaMov]);

  const categorias = p.categorias.filter((c) => c.tipo === tipo && (c.activo || c.id === p.movimiento?.categoria_id));
  const soloLectura = editando && p.esCompraCuotas;
  const cuotaBanco = Number(cuotaBancoTxt);
  const alertaPresupuesto = useMemo(() => {
    const pr = p.presupuestos;
    if (tipo !== "gasto" || soloLectura || !pr || periodoDe(fechaMov) !== pr.periodo) return null;
    const presupuesto = pr.lista.find((x) => x.categoria_id === categoriaId);
    if (!presupuesto) return null;
    // Al editar, lo que ya sumaba este gasto en su categoría y mes no se cuenta dos veces.
    const m = p.movimiento;
    const yaContado = m && m.categoria_id === categoriaId && periodoDe(m.fecha) === pr.periodo ? m.monto : 0;
    return alertaAlGastar({ ...presupuesto, gastado: presupuesto.gastado - yaContado }, Number(montoTxt));
  }, [p.presupuestos, p.movimiento, tipo, soloLectura, fechaMov, categoriaId, montoTxt]);

  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {p.movimiento && <input type="hidden" name="id" value={p.movimiento.id} />}
      <input type="hidden" name="tipo" value={tipo} />

      {!editando && (
        <div role="radiogroup" aria-label="Tipo de movimiento" className="grid grid-cols-2 rounded-xl bg-superficie-3 p-1">
          {(["gasto", "ingreso"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tipo === t}
              onClick={() => {
                setTipo(t);
                // La lista de categorías cambia con el tipo y vuelve a «Selecciona…».
                setCategoriaId("");
              }}
              className={cx(
                "rounded-lg py-2 text-sm font-semibold",
                tipo === t ? (t === "gasto" ? "bg-superficie text-red-400 shadow-none" : "bg-superficie text-emerald-400 shadow-none") : "text-tenue",
              )}
            >
              {t === "gasto" ? "Gasto" : "Ingreso"}
            </button>
          ))}
        </div>
      )}

      {soloLectura && (
        <Alerta tipo="info">
          Es una compra en cuotas: solo puedes cambiar la descripción y la categoría. Para cambiar monto, fecha o cuotas, elimínala y
          regístrala de nuevo.
        </Alerta>
      )}

      {/* HU02 (CA-02.31): sin selector de moneda; el monto va en la moneda de la cuenta. */}
      <Campo etiqueta={`Monto (${p.moneda.simbolo})`} htmlFor="monto" ayuda="En la moneda de tu cuenta; se cambia en Ajustes › Mi cuenta.">
        <input
          id="monto"
          name="monto"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          disabled={soloLectura}
          value={montoTxt}
          onChange={(e) => setMontoTxt(e.target.value)}
          placeholder="0.00"
          className="campo text-lg font-semibold num"
          autoFocus={!editando}
        />
      </Campo>

      <CampoFecha name="fecha" etiqueta="Fecha" valor={fechaMov} alCambiar={setFechaMov} hoy={p.hoy} required disabled={soloLectura} />

      <Campo etiqueta="Categoría" htmlFor="categoria_id">
        <select
          key={tipo}
          id="categoria_id"
          name="categoria_id"
          required
          defaultValue={p.movimiento?.tipo === tipo ? p.movimiento.categoria_id : ""}
          onChange={(e) => setCategoriaId(e.target.value)}
          className="campo lista-desplegable"
        >
          <option value="" disabled>
            Selecciona…
          </option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </Campo>

      <Campo etiqueta={tipo === "gasto" ? "Método de pago" : "Recibido en (opcional)"} htmlFor="metodo_pago_id">
        <select
          id="metodo_pago_id"
          name="metodo_pago_id"
          required={tipo === "gasto"}
          disabled={soloLectura}
          value={metodoId}
          onChange={(e) => setMetodoId(e.target.value)}
          className="campo lista-desplegable"
        >
          <option value="">{tipo === "gasto" ? "Selecciona…" : "Sin especificar"}</option>
          {metodosVisibles
            .filter((m) => tipo === "gasto" || m.tipo !== "credito")
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
        </select>
      </Campo>

      {alertaPresupuesto && (
        <div aria-live="polite">
          {alertaPresupuesto.nivel === "superado" ? (
            <Alerta>
              Con este gasto superas el presupuesto de la categoría por {dinero(-alertaPresupuesto.disponible, p.moneda.codigo)} (
              {porcentaje(alertaPresupuesto.porcentaje, 0)} de {dinero(alertaPresupuesto.limite, p.moneda.codigo)}).
            </Alerta>
          ) : (
            <p className="alerta flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-sm leading-snug text-amber-200">
              Con este gasto llegas al {porcentaje(alertaPresupuesto.porcentaje, 0)} del presupuesto de la categoría: quedarían{" "}
              {dinero(alertaPresupuesto.disponible, p.moneda.codigo)} de {dinero(alertaPresupuesto.limite, p.moneda.codigo)}.
            </p>
          )}
        </div>
      )}

      {esCredito && tarjeta && (
        <fieldset className="space-y-3 rounded-2xl border border-marca-100 bg-marca-50/60 p-3">
          <legend className="px-1 text-sm font-semibold text-marca-600">Compra con {tarjeta.alias}</legend>
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="N.º de cuotas" htmlFor="numero_cuotas">
              <input
                id="numero_cuotas"
                name="numero_cuotas"
                type="number"
                inputMode="numeric"
                min={1}
                max={60}
                required
                value={cuotasTxt}
                onChange={(e) => setCuotasTxt(e.target.value)}
                className="campo"
              />
            </Campo>
            <Campo etiqueta="TEA (%)" htmlFor="tea_pct">
              <input
                id="tea_pct"
                name="tea_pct"
                type="number"
                inputMode="decimal"
                min={0}
                max={999}
                step="0.01"
                required
                value={tea}
                onChange={(e) => setTeaTxt(e.target.value)}
                className="campo"
              />
            </Campo>
          </div>
          <Campo etiqueta="Cuota que informa el banco (opcional)" htmlFor="cuota_banco" ayuda="Para comparar con el cálculo de QTPago.">
            <input
              id="cuota_banco"
              name="cuota_banco"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={cuotaBancoTxt}
              onChange={(e) => setCuotaBancoTxt(e.target.value)}
              className="campo"
            />
          </Campo>
          {simulacion?.error && <Alerta>{simulacion.error}</Alerta>}
          {simulacion?.datos && (
            <div className="rounded-xl bg-superficie p-3 text-sm" aria-live="polite">
              <div className="flex items-baseline justify-between">
                <span className="text-tenue">Cuota mensual</span>
                <span className="text-lg font-bold num">{dinero(simulacion.datos.resumen.cuota, p.moneda.codigo)}</span>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-y-1 text-tenue">
                <dt>Primera cuota</dt>
                <dd className="text-right num">{fechaCorta(simulacion.datos.filas[0].fecha_vencimiento)}</dd>
                <dt>Interés total</dt>
                <dd className="text-right num">{dinero(simulacion.datos.resumen.totalInteres, p.moneda.codigo)}</dd>
                <dt>Total a pagar</dt>
                <dd className="text-right font-medium text-texto num">{dinero(simulacion.datos.resumen.totalPagar, p.moneda.codigo)}</dd>
                <dt>TEM</dt>
                <dd className="text-right num">{porcentaje(simulacion.datos.resumen.tem * 100, 4)}</dd>
              </dl>
              <details className="mt-3 border-t border-borde pt-2">
                <summary className="cursor-pointer font-semibold text-marca-600">Ver cronograma de cuotas</summary>
                <ul className="mt-1 max-h-56 divide-y divide-borde overflow-y-auto">
                  {simulacion.datos.filas.map((fila) => (
                    <li key={fila.numero} className="flex justify-between gap-2 py-2">
                      <span>Cuota {fila.numero} · {fechaCorta(fila.fecha_vencimiento)}</span>
                      <span className="font-medium num">{dinero(fila.monto, p.moneda.codigo)}</span>
                    </li>
                  ))}
                </ul>
              </details>
              {cuotaBanco > 0 && (
                <p
                  className={cx(
                    "mt-2 rounded-lg px-2 py-1 text-xs",
                    Math.abs(diferenciaConBanco(simulacion.datos.resumen.cuota, cuotaBanco)) < 1 ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-400",
                  )}
                >
                  Diferencia con el banco: {porcentaje(diferenciaConBanco(simulacion.datos.resumen.cuota, cuotaBanco))}
                  {Math.abs(diferenciaConBanco(simulacion.datos.resumen.cuota, cuotaBanco)) >= 1 &&
                    " — revisa la TEA; el banco puede incluir seguros o comisiones."}
                </p>
              )}
            </div>
          )}
        </fieldset>
      )}

      {tipo === "gasto" && !esCredito && !soloLectura && (
        <div className="space-y-3">
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-texto-2">Estado del pago</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["pagado", "Pagado"],
                  ["pendiente", "Por pagar"],
                  ...(p.movimiento?.estado === "auto" ? [["auto", "Cobro automático"]] : []),
                ] as [string, string][]
              ).map(([v, t]) => (
                <label
                  key={v}
                  className={cx(
                    "flex cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium",
                    estadoPago === v ? "border-marca-600 bg-marca-50 text-marca-600" : "border-borde-2 bg-superficie text-tenue",
                  )}
                >
                  <input type="radio" name="estado" value={v} checked={estadoPago === v} onChange={() => setEstadoPago(v)} className="sr-only" />
                  {t}
                </label>
              ))}
            </div>
          </fieldset>
          {(estadoPago === "pendiente" || vencimiento) && (
            <CampoFecha
              name="fecha_vencimiento"
              etiqueta="Fecha de vencimiento"
              valor={vencimiento ?? fechaMov}
              alCambiar={setVencimiento}
              hoy={p.hoy}
              required={estadoPago === "pendiente"}
            />
          )}
          {estadoPago === "pendiente" && (vencimiento ?? fechaMov) < p.hoy && (
            <Alerta>Este pago está vencido desde el {fechaCorta(vencimiento ?? fechaMov)}. Márcalo como pagado cuando lo pagues.</Alerta>
          )}
          {(vencimiento ?? fechaMov) < fechaMov && <Alerta>El vencimiento no puede ser anterior a la fecha del gasto.</Alerta>}
        </div>
      )}

      <Campo etiqueta="Descripción (opcional)" htmlFor="descripcion">
        <input id="descripcion" name="descripcion" defaultValue={p.movimiento?.descripcion} maxLength={120} placeholder="Ej. Menú del almuerzo" className="campo" />
      </Campo>

      <BotonEnviar className="w-full">{editando ? "Guardar cambios" : tipo === "gasto" ? "Guardar gasto" : "Guardar ingreso"}</BotonEnviar>
    </form>
  );
}
