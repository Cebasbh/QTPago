import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import {
  Encabezado,
  EnlaceBoton,
  Insignia,
  InsigniaEstado,
  Punto,
  Tarjeta,
  TituloSeccion,
  Vacio,
} from "@/components/ui";
import { num, obtenerCategorias, obtenerMonedaCuenta } from "@/lib/datos";
import { fechaCorta, hoyLima, nombrePeriodo, periodoDe } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import {
  correspondeEnPeriodo,
  etiquetaFrecuencia,
  montoMensualEquivalente,
  normalizarFrecuencia,
  proximoPeriodoAplicable,
  resumirEstadoPeriodoGastosFijos,
  resumirGastosFijos,
} from "@/lib/gastos-fijos";
import { requerirUsuario } from "@/lib/supabase/server";
import { estadoEfectivo, type GastoFijo, type Movimiento } from "@/lib/tipos";
import { actualizarEstadoGastoFijoGenerado, alternarGastoFijo } from "./acciones";
import { PanelGeneracionMes } from "./boton-generar";

export const metadata: Metadata = { title: "Gastos fijos" };

export default async function PaginaGastosFijos() {
  const { supabase } = await requerirUsuario();
  const hoy = hoyLima();
  const periodo = periodoDe(hoy);
  const [{ data: gf }, { data: movs }, categorias, moneda] = await Promise.all([
    supabase.from("gastos_fijos").select("*").order("activo", { ascending: false }).order("dia_vencimiento"),
    supabase.from("movimientos").select("*").eq("periodo", periodo).not("gasto_fijo_id", "is", null),
    obtenerCategorias(),
    obtenerMonedaCuenta(),
  ]);

  const gastos = (gf ?? []).map((g) => {
    const fila = num(g as GastoFijo, ["monto"]);
    return { ...fila, frecuencia: normalizarFrecuencia(fila.frecuencia) };
  });
  const activos = gastos.filter((g) => g.activo);
  const inactivos = gastos.filter((g) => !g.activo);
  const delMes = new Map(
    (movs ?? []).map((m) => [(m as Movimiento).gasto_fijo_id!, num(m as Movimiento, ["monto"])]),
  );
  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  const resumen = resumirGastosFijos(gastos);
  const estadoMes = resumirEstadoPeriodoGastosFijos(gastos, delMes, periodo, hoy);

  const subtitulo =
    gastos.length === 0
      ? `Total mensual estimado: ${dinero(0, moneda)}`
      : `Total mensual estimado: ${dinero(resumen.totalMensual, moneda)} · ${resumen.activos} activo${resumen.activos === 1 ? "" : "s"}${resumen.inactivos > 0 ? ` · ${resumen.inactivos} desactivado${resumen.inactivos === 1 ? "" : "s"}` : ""}`;

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo="Gastos fijos"
        subtitulo={subtitulo}
        accion={
          <EnlaceBoton href="/gastos-fijos/nuevo" className="px-3 py-2">
            <Plus className="size-4" /> Nuevo
          </EnlaceBoton>
        }
      />

      {gastos.length === 0 ? (
        <Vacio>
          <Repeat className="mx-auto mb-2 size-6 text-apagado" />
          Define una vez tus pagos recurrentes (alquiler, servicios, suscripciones) con su monto y frecuencia, y QTPago
          los generará automáticamente según su ciclo.
        </Vacio>
      ) : (
        <div className="space-y-4">
          {activos.length > 0 && (
            <Tarjeta className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-tenue">Corresponden en {nombrePeriodo(periodo).toLowerCase()}</p>
                  <p className="mt-0.5 text-lg font-bold num">
                    {estadoMes.generados} / {estadoMes.corresponden}
                  </p>
                  {estadoMes.noCorresponden > 0 && (
                    <p className="text-xs text-apagado">
                      {estadoMes.noCorresponden} en otro mes por frecuencia
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-tenue">Pendientes del mes</p>
                  <p className="mt-0.5 text-lg font-bold text-amber-400 num">
                    {dinero(estadoMes.montoPendiente, moneda)}
                  </p>
                  <p className="text-xs text-apagado">
                    {estadoMes.pendientes} pendiente{estadoMes.pendientes === 1 ? "" : "s"}
                    {estadoMes.vencidos > 0 && ` (${estadoMes.vencidos} vencido${estadoMes.vencidos === 1 ? "" : "s"})`}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-xs text-tenue">Pagados del mes</p>
                  <p className="mt-0.5 text-lg font-bold text-emerald-400 num">
                    {dinero(estadoMes.montoPagado, moneda)}
                  </p>
                  <p className="text-xs text-apagado">
                    {estadoMes.pagados} pagado{estadoMes.pagados === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              <div className="border-t border-borde pt-3">
                <PanelGeneracionMes periodo={periodo} sinGenerar={estadoMes.sinGenerar} />
              </div>
            </Tarjeta>
          )}

          {activos.length > 0 && (
            <Tarjeta className="p-0">
              <div className="px-4 pt-4">
                <TituloSeccion>Activos · {nombrePeriodo(periodo).toLowerCase()}</TituloSeccion>
              </div>
              <ul className="divide-y divide-borde">
                {activos.map((g) => {
                  const mov = delMes.get(g.id);
                  const cat = catPorId.get(g.categoria_id);
                  const aplicaMes = correspondeEnPeriodo(g.fecha_inicio, periodo, g.frecuencia);
                  const estadoMov = mov ? estadoEfectivo(mov, hoy) : null;
                  const proximo = !aplicaMes
                    ? proximoPeriodoAplicable(g.fecha_inicio, periodo, g.frecuencia)
                    : null;

                  return (
                    <li key={g.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                      <Punto color={cat?.color ?? "#94a3b8"} />
                      <Link href={`/gastos-fijos/${g.id}`} className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-medium">{g.descripcion}</p>
                          <Insignia>{etiquetaFrecuencia(g.frecuencia)}</Insignia>
                        </div>
                        <p className="mt-0.5 text-xs text-tenue">
                          Día {g.dia_vencimiento} · {cat?.nombre ?? "Sin categoría"}
                          {g.cobro_automatico && " · se cobra solo"}
                          {mov?.estado === "pagado" && mov.fecha_pago && ` · pagado ${fechaCorta(mov.fecha_pago)}`}
                          {mov?.estado === "pendiente" &&
                            mov.fecha_vencimiento &&
                            ` · vence ${fechaCorta(mov.fecha_vencimiento)}`}
                          {!mov && proximo && ` · próximo: ${nombrePeriodo(proximo).toLowerCase()}`}
                        </p>
                      </Link>
                      <div className="ml-auto flex flex-col items-end gap-1.5">
                        <div className="text-right">
                          <span className="font-semibold num">{dinero(g.monto, moneda)}</span>
                          {g.frecuencia !== "mensual" && (
                            <span className="block text-[11px] text-apagado num">
                              {dinero(montoMensualEquivalente(g.monto, g.frecuencia), moneda)}/mes
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {mov && estadoMov ? (
                            <>
                              <Link href={`/movimientos/${mov.id}`}>
                                <InsigniaEstado estado={estadoMov} />
                              </Link>
                              {(estadoMov === "pendiente" || estadoMov === "vencido") && (
                                <form action={actualizarEstadoGastoFijoGenerado}>
                                  <input type="hidden" name="id" value={mov.id} />
                                  <input type="hidden" name="accion" value="pagar" />
                                  <BotonEnviar
                                    variante="secundario"
                                    className="px-2.5 py-1 text-xs"
                                    pendiente="…"
                                  >
                                    Marcar pagado
                                  </BotonEnviar>
                                </form>
                              )}
                              {mov.estado === "pagado" && mov.fecha_vencimiento && (
                                <form action={actualizarEstadoGastoFijoGenerado}>
                                  <input type="hidden" name="id" value={mov.id} />
                                  <input type="hidden" name="accion" value="deshacer" />
                                  <BotonEnviar variante="fantasma" className="px-2 py-1 text-xs" pendiente="…">
                                    Deshacer
                                  </BotonEnviar>
                                </form>
                              )}
                            </>
                          ) : aplicaMes ? (
                            <Insignia>Pendiente de generar</Insignia>
                          ) : (
                            <Insignia>No aplica este mes</Insignia>
                          )}
                          <Link
                            href={`/gastos-fijos/${g.id}`}
                            className="rounded-lg px-2 py-1 text-xs font-medium text-tenue transition-colors hover:bg-superficie-2 hover:text-texto"
                          >
                            Editar
                          </Link>
                          <form action={alternarGastoFijo}>
                            <input type="hidden" name="id" value={g.id} />
                            <input type="hidden" name="activo" value="false" />
                            <BotonEnviar
                              variante="fantasma"
                              className="px-2 py-1 text-xs text-red-400 hover:bg-red-500/10"
                              pendiente="…"
                              confirmar={`¿Desactivar "${g.descripcion}"? Dejará de generarse en próximos periodos.`}
                            >
                              Desactivar
                            </BotonEnviar>
                          </form>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Tarjeta>
          )}

          {inactivos.length > 0 && (
            <Tarjeta className="p-0">
              <div className="px-4 pt-4">
                <TituloSeccion>Desactivados ({inactivos.length})</TituloSeccion>
              </div>
              <ul className="divide-y divide-borde">
                {inactivos.map((g) => {
                  const cat = catPorId.get(g.categoria_id);
                  return (
                    <li key={g.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                      <Punto color={cat?.color ?? "#94a3b8"} />
                      <Link href={`/gastos-fijos/${g.id}`} className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-medium text-apagado line-through">{g.descripcion}</p>
                          <Insignia>{etiquetaFrecuencia(g.frecuencia)}</Insignia>
                        </div>
                        <p className="mt-0.5 text-xs text-tenue">
                          Día {g.dia_vencimiento} · {cat?.nombre ?? "Sin categoría"}
                        </p>
                      </Link>
                      <div className="ml-auto flex flex-col items-end gap-1">
                        <span className="font-semibold text-apagado num">{dinero(g.monto, moneda)}</span>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/gastos-fijos/${g.id}`}
                            className="rounded-lg px-2 py-1 text-xs font-medium text-tenue transition-colors hover:bg-superficie-2 hover:text-texto"
                          >
                            Editar
                          </Link>
                          <form action={alternarGastoFijo}>
                            <input type="hidden" name="id" value={g.id} />
                            <input type="hidden" name="activo" value="true" />
                            <BotonEnviar variante="fantasma" className="px-2 py-1 text-xs" pendiente="…">
                              Reactivar
                            </BotonEnviar>
                          </form>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Tarjeta>
          )}
        </div>
      )}
    </div>
  );
}
