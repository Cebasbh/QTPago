import type { Metadata } from "next";
import { Eye, Home, ShieldCheck, Split, Users } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import {
  Alerta,
  Encabezado,
  IndicadorEditar,
  Insignia,
  Seccion,
  SeccionDesplegable,
  Tarjeta,
  TituloSeccion,
  Vacio,
} from "@/components/ui";
import { etiquetaModoDivision, resumirAportesPorIntegrante } from "@/lib/compartidos";
import { num, obtenerMonedaCuenta } from "@/lib/datos";
import { fechaCorta, hoyLima } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import {
  etiquetaEstadoIntegrante,
  etiquetaRolHogar,
  puedeAdministrarHogar,
  resumirIntegrantesHogar,
} from "@/lib/hogar";
import { requerirUsuario } from "@/lib/supabase/server";
import type {
  DivisionGastoCompartido,
  GastoCompartido,
  Hogar,
  IntegranteHogar,
  Movimiento,
} from "@/lib/tipos";
import { alternarEstadoIntegrante, eliminarGastoCompartido } from "./acciones";
import {
  BotonCopiarCodigo,
  FormAceptarInvitacion,
  FormAgregarIntegrante,
  FormCrearHogar,
  FormEditarIntegrante,
  FormRenombrarHogar,
} from "./componentes-hogar";
import { FormGastoCompartido } from "./form-gasto-compartido";

export const metadata: Metadata = { title: "Hogar" };

function claseEstado(estado: IntegranteHogar["estado"]): string {
  if (estado === "activo") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  if (estado === "pendiente") return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  return "border-borde-2 bg-superficie-2 text-apagado";
}

function esTablaFaltante(err: { code?: string } | null): boolean {
  return err?.code === "42P01" || err?.code === "PGRST205";
}

export default async function PaginaHogar() {
  const { supabase, userId } = await requerirUsuario();
  const hoy = hoyLima();

  const [{ data: hogaresData, error: errorHogares }, moneda] = await Promise.all([
    supabase.from("hogares").select("*").order("creado_en"),
    obtenerMonedaCuenta(),
  ]);

  if (esTablaFaltante(errorHogares)) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <Encabezado titulo="Hogar" subtitulo="Integrantes y gastos compartidos" />
        <Alerta tipo="info">
          Aún falta aplicar las migraciones <code>0008_hogar_integrantes.sql</code> y{" "}
          <code>0009_gastos_compartidos.sql</code> en Supabase para habilitar el módulo de Hogar y gastos compartidos
          en esta base de datos.
        </Alerta>
      </div>
    );
  }
  if (errorHogares) throw errorHogares;

  const hogares = (hogaresData ?? []) as Hogar[];
  const hogarPropio = hogares.find((h) => puedeAdministrarHogar(h, userId)) ?? null;
  const hogaresInvitado = hogares.filter((h) => !puedeAdministrarHogar(h, userId));

  const hogarIds = hogares.map((h) => h.id);
  const integrantesPorHogar = new Map<string, IntegranteHogar[]>();
  const gastosPorHogar = new Map<string, GastoCompartido[]>();
  const divisionesPorGasto = new Map<string, DivisionGastoCompartido[]>();
  let faltaMigracionCompartidos = false;
  let movimientosRecientes: Pick<Movimiento, "id" | "descripcion" | "monto" | "fecha">[] = [];

  if (hogarIds.length > 0) {
    const [resInts, resGastos, resMovs] = await Promise.all([
      supabase
        .from("integrantes_hogar")
        .select("*")
        .in("hogar_id", hogarIds)
        .order("rol")
        .order("creado_en"),
      supabase
        .from("gastos_compartidos")
        .select("*")
        .in("hogar_id", hogarIds)
        .order("fecha", { ascending: false })
        .order("creado_en", { ascending: false }),
      hogarPropio
        ? supabase
            .from("movimientos")
            .select("id, descripcion, monto, fecha")
            .eq("tipo", "gasto")
            .order("fecha", { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (resInts.error) throw resInts.error;
    for (const i of (resInts.data ?? []) as IntegranteHogar[]) {
      const lista = integrantesPorHogar.get(i.hogar_id) ?? [];
      lista.push(i);
      integrantesPorHogar.set(i.hogar_id, lista);
    }

    if (resMovs.error) throw resMovs.error;
    movimientosRecientes = (resMovs.data ?? []).map((m) =>
      num(m as Pick<Movimiento, "id" | "descripcion" | "monto" | "fecha">, ["monto"]),
    );

    if (esTablaFaltante(resGastos.error)) {
      faltaMigracionCompartidos = true;
    } else if (resGastos.error) {
      throw resGastos.error;
    } else {
      const gastosLista = (resGastos.data ?? []).map((g) => num(g as GastoCompartido, ["monto_total"]));
      for (const g of gastosLista) {
        const lista = gastosPorHogar.get(g.hogar_id) ?? [];
        lista.push(g);
        gastosPorHogar.set(g.hogar_id, lista);
      }

      const gastoIds = gastosLista.map((g) => g.id);
      if (gastoIds.length > 0) {
        const { data: divsData, error: errorDivs } = await supabase
          .from("gastos_compartidos_divisiones")
          .select("*")
          .in("gasto_compartido_id", gastoIds);
        if (errorDivs) throw errorDivs;
        for (const d of (divsData ?? []).map((x) =>
          num(x as DivisionGastoCompartido, ["monto", "porcentaje"]),
        )) {
          const lista = divisionesPorGasto.get(d.gasto_compartido_id) ?? [];
          lista.push(d);
          divisionesPorGasto.set(d.gasto_compartido_id, lista);
        }
      }
    }
  }

  const integrantesPropios = hogarPropio ? (integrantesPorHogar.get(hogarPropio.id) ?? []) : [];
  const integrantesHabilitados = integrantesPropios.filter((i) => i.estado !== "inactivo");
  const resumenInts = resumirIntegrantesHogar(integrantesPropios);
  const gastosPropios = hogarPropio ? (gastosPorHogar.get(hogarPropio.id) ?? []) : [];
  const divisionesPropias = gastosPropios.flatMap((g) => divisionesPorGasto.get(g.id) ?? []);
  const aportesPropios = resumirAportesPorIntegrante(integrantesPropios, divisionesPropias);
  const nombreIntegrantePropio = new Map(integrantesPropios.map((i) => [i.id, i.nombre]));

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <Encabezado
        titulo={hogarPropio ? hogarPropio.nombre : "Hogar"}
        subtitulo={
          hogarPropio
            ? `${resumenInts.activos} activo${resumenInts.activos === 1 ? "" : "s"}${resumenInts.pendientes > 0 ? ` · ${resumenInts.pendientes} invitación${resumenInts.pendientes === 1 ? "" : "es"} pendiente${resumenInts.pendientes === 1 ? "" : "s"}` : ""}${gastosPropios.length > 0 ? ` · ${gastosPropios.length} gasto${gastosPropios.length === 1 ? "" : "s"} compartido${gastosPropios.length === 1 ? "" : "s"}` : ""}`
            : "Organiza los integrantes de tu hogar y divide los gastos compartidos por monto o porcentaje."
        }
      />

      {!hogarPropio ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Seccion
            titulo="Crea tu hogar"
            descripcion="Serás el administrador, podrás invitar integrantes (solo consulta) y dividir gastos compartidos."
          >
            <FormCrearHogar />
          </Seccion>
          <Seccion
            titulo="¿Te invitaron a un hogar?"
            descripcion="Ingresa el código compartido por el administrador para consultar los gastos compartidos."
          >
            <FormAceptarInvitacion />
          </Seccion>
        </div>
      ) : (
        <div className="space-y-5">
          {faltaMigracionCompartidos ? (
            <Alerta tipo="info">
              Falta aplicar la migración <code>0009_gastos_compartidos.sql</code> en Supabase para habilitar la
              división de gastos compartidos.
            </Alerta>
          ) : (
            <>
              <Seccion
                titulo="Dividir gasto del hogar"
                descripcion="Reparte un gasto por monto exacto o por porcentaje entre los integrantes; la suma siempre debe coincidir con el monto total."
              >
                {integrantesHabilitados.length === 0 ? (
                  <Vacio>
                    <Split className="mx-auto mb-2 size-6 text-apagado" />
                    Agrega al menos un integrante activo en tu hogar para dividir gastos compartidos.
                  </Vacio>
                ) : (
                  <FormGastoCompartido
                    hogarId={hogarPropio.id}
                    integrantes={integrantesHabilitados}
                    moneda={moneda}
                    hoy={hoy}
                    movimientosRecientes={movimientosRecientes}
                  />
                )}
              </Seccion>

              {gastosPropios.length > 0 && (
                <Seccion
                  titulo="Cuánto corresponde a cada integrante"
                  descripcion="Acumulado de todos los gastos compartidos registrados en tu hogar."
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {aportesPropios.map((a) => (
                      <div
                        key={a.integrante_id}
                        className="rounded-xl border border-borde bg-superficie-2/60 p-3.5"
                      >
                        <p className="truncate text-sm font-medium text-texto-2">{a.nombre}</p>
                        <p className="mt-1 text-xl font-bold text-texto num">{dinero(a.total, moneda)}</p>
                        <p className="mt-0.5 text-xs text-tenue">
                          {a.cantidadGastos} gasto{a.cantidadGastos === 1 ? "" : "s"}
                        </p>
                      </div>
                    ))}
                  </div>
                </Seccion>
              )}

              <Seccion
                titulo="Gastos compartidos registrados"
                descripcion="Consulta el detalle por integrante o edita la distribución cuando lo necesites."
              >
                {gastosPropios.length === 0 ? (
                  <Vacio>
                    <Split className="mx-auto mb-2 size-6 text-apagado" />
                    Aún no has dividido ningún gasto del hogar.
                  </Vacio>
                ) : (
                  <ul className="divide-y divide-borde">
                    {gastosPropios.map((g) => {
                      const divs = divisionesPorGasto.get(g.id) ?? [];
                      return (
                        <li key={g.id} className="py-3 first:pt-0 last:pb-0">
                          <details className="group">
                            <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 select-none">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate font-medium">{g.descripcion}</span>
                                  <Insignia>{etiquetaModoDivision(g.modo_division)}</Insignia>
                                </div>
                                <p className="mt-0.5 text-xs text-tenue">
                                  {fechaCorta(g.fecha)} · {divs.length} integrante{divs.length === 1 ? "" : "s"}
                                </p>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="font-semibold num">{dinero(g.monto_total, g.moneda_codigo)}</span>
                                <IndicadorEditar />
                              </div>
                            </summary>

                            <div className="mt-3 space-y-4 rounded-xl border border-borde bg-superficie-2/50 p-3.5">
                              <div>
                                <TituloSeccion>Detalle de la división</TituloSeccion>
                                <table className="w-full text-sm num">
                                  <thead className="text-xs text-tenue">
                                    <tr>
                                      <th className="py-1 text-left font-medium">Integrante</th>
                                      <th className="py-1 text-right font-medium">Aporte</th>
                                      <th className="py-1 text-right font-medium">Porcentaje</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-borde">
                                    {divs.map((d) => (
                                      <tr key={d.id}>
                                        <td className="py-1.5">
                                          {nombreIntegrantePropio.get(d.integrante_id) ?? "Integrante"}
                                        </td>
                                        <td className="py-1.5 text-right font-medium">
                                          {dinero(d.monto, g.moneda_codigo)}
                                        </td>
                                        <td className="py-1.5 text-right text-tenue">
                                          {d.porcentaje.toFixed(2)}%
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>

                              <div className="border-t border-borde pt-3">
                                <p className="mb-3 text-xs font-semibold tracking-wide text-tenue uppercase">
                                  Editar división
                                </p>
                                <FormGastoCompartido
                                  hogarId={hogarPropio.id}
                                  integrantes={integrantesHabilitados}
                                  moneda={moneda}
                                  hoy={hoy}
                                  gastoInicial={g}
                                  divisionesIniciales={divs}
                                />
                              </div>

                              <div className="border-t border-borde pt-3">
                                <form action={eliminarGastoCompartido}>
                                  <input type="hidden" name="id" value={g.id} />
                                  <BotonEnviar
                                    variante="peligro"
                                    className="px-3 py-1.5 text-xs"
                                    pendiente="Eliminando…"
                                    confirmar={`¿Eliminar el gasto compartido "${g.descripcion}"?`}
                                  >
                                    Eliminar gasto compartido
                                  </BotonEnviar>
                                </form>
                              </div>
                            </div>
                          </details>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Seccion>
            </>
          )}

          <Seccion
            titulo="Integrantes del hogar"
            descripcion="Los integrantes invitados tienen acceso de solo consulta; solo tú puedes editar la configuración y dividir gastos."
          >
            {integrantesPropios.length === 0 ? (
              <Vacio>
                <Users className="mx-auto mb-2 size-6 text-apagado" />
                Aún no hay integrantes registrados en tu hogar.
              </Vacio>
            ) : (
              <ul className="divide-y divide-borde">
                {integrantesPropios.map((it) => {
                  const esAdmin = it.rol === "administrador";
                  const inactivo = it.estado === "inactivo";
                  return (
                    <li key={it.id} className="py-3 first:pt-0 last:pb-0">
                      <details className="group">
                        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 select-none">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={
                                  inactivo ? "truncate font-medium text-apagado line-through" : "truncate font-medium"
                                }
                              >
                                {it.nombre}
                              </span>
                              <Insignia>
                                <span className="inline-flex items-center gap-1">
                                  {esAdmin ? (
                                    <ShieldCheck className="size-3 text-marca-500" aria-hidden />
                                  ) : (
                                    <Eye className="size-3 text-tenue" aria-hidden />
                                  )}
                                  {etiquetaRolHogar(it.rol)}
                                </span>
                              </Insignia>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${claseEstado(it.estado)}`}
                              >
                                {etiquetaEstadoIntegrante(it.estado)}
                              </span>
                            </div>
                            {it.correo && <p className="mt-0.5 truncate text-xs text-tenue">{it.correo}</p>}
                          </div>
                          <IndicadorEditar />
                        </summary>

                        <div className="mt-3 space-y-3 rounded-xl border border-borde bg-superficie-2/50 p-3.5">
                          {it.estado === "pendiente" && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs">
                              <span className="text-amber-200">
                                Comparte este código para que acepte su invitación de solo consulta:
                              </span>
                              <BotonCopiarCodigo codigo={it.codigo_invitacion} />
                            </div>
                          )}

                          <FormEditarIntegrante integrante={it} />

                          {!esAdmin && (
                            <div className="border-t border-borde pt-3">
                              <form action={alternarEstadoIntegrante}>
                                <input type="hidden" name="id" value={it.id} />
                                <input
                                  type="hidden"
                                  name="estado"
                                  value={inactivo ? (it.correo && !it.usuario_id ? "pendiente" : "activo") : "inactivo"}
                                />
                                <BotonEnviar
                                  variante={inactivo ? "secundario" : "peligro"}
                                  className="px-3 py-1.5 text-xs"
                                  pendiente="…"
                                >
                                  {inactivo ? "Reactivar integrante" : "Desactivar integrante"}
                                </BotonEnviar>
                              </form>
                            </div>
                          )}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </Seccion>

          <Seccion
            titulo="Agregar o invitar integrante"
            descripcion="Agrega a las personas con quienes compartes gastos. Si indicas su correo, podrán unirse con rol de solo consulta."
          >
            <FormAgregarIntegrante hogarId={hogarPropio.id} />
          </Seccion>

          <SeccionDesplegable
            titulo="Configuración del hogar e invitaciones recibidas"
            descripcion="Cambia el nombre de tu hogar o únete como invitado a otro hogar."
            icono={Home}
          >
            <div className="space-y-6">
              <FormRenombrarHogar id={hogarPropio.id} nombre={hogarPropio.nombre} />
              <div className="border-t border-borde pt-5">
                <p className="mb-3 text-sm font-medium text-texto-2">Unirme a otro hogar por invitación</p>
                <FormAceptarInvitacion />
              </div>
            </div>
          </SeccionDesplegable>
        </div>
      )}

      {hogaresInvitado.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-texto-2">Hogares donde participas (solo consulta)</h2>
          {hogaresInvitado.map((h) => {
            const listaInts = integrantesPorHogar.get(h.id) ?? [];
            const nombreInt = new Map(listaInts.map((i) => [i.id, i.nombre]));
            const gastosHogar = gastosPorHogar.get(h.id) ?? [];
            const divsHogar = gastosHogar.flatMap((g) => divisionesPorGasto.get(g.id) ?? []);
            const aportes = resumirAportesPorIntegrante(listaInts, divsHogar);
            const monedaHogar = gastosHogar[0]?.moneda_codigo ?? moneda;

            return (
              <Tarjeta key={h.id} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{h.nombre}</p>
                    <p className="text-xs text-tenue">
                      {listaInts.length} integrante{listaInts.length === 1 ? "" : "s"} · {gastosHogar.length} gasto
                      {gastosHogar.length === 1 ? "" : "s"} compartido{gastosHogar.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Insignia>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="size-3" aria-hidden /> Solo consulta
                    </span>
                  </Insignia>
                </div>

                {gastosHogar.length > 0 && (
                  <div className="space-y-2">
                    <TituloSeccion>Resumen por integrante</TituloSeccion>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {aportes.map((a) => (
                        <div key={a.integrante_id} className="rounded-xl border border-borde bg-superficie-2/60 p-3">
                          <p className="truncate text-xs text-tenue">{a.nombre}</p>
                          <p className="mt-0.5 font-semibold num">{dinero(a.total, monedaHogar)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {gastosHogar.length > 0 && (
                  <div className="space-y-2">
                    <TituloSeccion>Gastos compartidos</TituloSeccion>
                    <ul className="divide-y divide-borde text-sm">
                      {gastosHogar.map((g) => {
                        const divs = divisionesPorGasto.get(g.id) ?? [];
                        return (
                          <li key={g.id} className="py-2.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-medium">{g.descripcion}</span>
                              <span className="font-semibold num">{dinero(g.monto_total, g.moneda_codigo)}</span>
                            </div>
                            <p className="text-xs text-tenue">
                              {fechaCorta(g.fecha)} · {etiquetaModoDivision(g.modo_division)}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-texto-2 num">
                              {divs.map((d) => (
                                <span key={d.id}>
                                  {nombreInt.get(d.integrante_id) ?? "Integrante"}:{" "}
                                  <strong>{dinero(d.monto, g.moneda_codigo)}</strong> ({d.porcentaje.toFixed(0)}%)
                                </span>
                              ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </Tarjeta>
            );
          })}
        </div>
      )}
    </div>
  );
}
