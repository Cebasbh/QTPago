import type { Metadata } from "next";
import { Eye, Home, ShieldCheck, Users } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import {
  Alerta,
  Encabezado,
  IndicadorEditar,
  Insignia,
  Seccion,
  SeccionDesplegable,
  Tarjeta,
  Vacio,
} from "@/components/ui";
import {
  etiquetaEstadoIntegrante,
  etiquetaRolHogar,
  puedeAdministrarHogar,
  resumirIntegrantesHogar,
} from "@/lib/hogar";
import { requerirUsuario } from "@/lib/supabase/server";
import type { Hogar, IntegranteHogar } from "@/lib/tipos";
import { alternarEstadoIntegrante } from "./acciones";
import {
  BotonCopiarCodigo,
  FormAceptarInvitacion,
  FormAgregarIntegrante,
  FormCrearHogar,
  FormEditarIntegrante,
  FormRenombrarHogar,
} from "./componentes-hogar";

export const metadata: Metadata = { title: "Hogar" };

function claseEstado(estado: IntegranteHogar["estado"]): string {
  if (estado === "activo") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  if (estado === "pendiente") return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  return "border-borde-2 bg-superficie-2 text-apagado";
}

export default async function PaginaHogar() {
  const { supabase, userId } = await requerirUsuario();

  const { data: hogaresData, error: errorHogares } = await supabase
    .from("hogares")
    .select("*")
    .order("creado_en");

  if (errorHogares && (errorHogares.code === "42P01" || errorHogares.code === "PGRST205")) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <Encabezado titulo="Hogar" subtitulo="Integrantes e invitaciones de solo consulta" />
        <Alerta tipo="info">
          Aún falta aplicar la migración <code>0008_hogar_integrantes.sql</code> en Supabase para habilitar el módulo
          de Hogar e integrantes en esta base de datos.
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

  if (hogarIds.length > 0) {
    const { data: intsData, error: errorInts } = await supabase
      .from("integrantes_hogar")
      .select("*")
      .in("hogar_id", hogarIds)
      .order("rol")
      .order("creado_en");
    if (errorInts) throw errorInts;
    for (const i of (intsData ?? []) as IntegranteHogar[]) {
      const lista = integrantesPorHogar.get(i.hogar_id) ?? [];
      lista.push(i);
      integrantesPorHogar.set(i.hogar_id, lista);
    }
  }

  const integrantesPropios = hogarPropio ? (integrantesPorHogar.get(hogarPropio.id) ?? []) : [];
  const resumen = resumirIntegrantesHogar(integrantesPropios);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <Encabezado
        titulo={hogarPropio ? hogarPropio.nombre : "Hogar"}
        subtitulo={
          hogarPropio
            ? `${resumen.activos} activo${resumen.activos === 1 ? "" : "s"}${resumen.pendientes > 0 ? ` · ${resumen.pendientes} invitación${resumen.pendientes === 1 ? "" : "es"} pendiente${resumen.pendientes === 1 ? "" : "s"}` : ""}${resumen.inactivos > 0 ? ` · ${resumen.inactivos} desactivado${resumen.inactivos === 1 ? "" : "s"}` : ""}`
            : "Organiza los integrantes de tu hogar e invítalos con acceso de solo consulta."
        }
      />

      {!hogarPropio ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Seccion
            titulo="Crea tu hogar"
            descripcion="Serás el administrador y podrás invitar a otros integrantes con rol de solo consulta."
          >
            <FormCrearHogar />
          </Seccion>
          <Seccion
            titulo="¿Te invitaron a un hogar?"
            descripcion="Ingresa el código compartido por el administrador para consultar los datos del hogar."
          >
            <FormAceptarInvitacion />
          </Seccion>
        </div>
      ) : (
        <div className="space-y-4">
          <Seccion
            titulo="Integrantes del hogar"
            descripcion="Los integrantes invitados tienen acceso de solo consulta; solo tú puedes editar la configuración."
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
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-texto-2">Hogares donde participas (solo consulta)</h2>
          {hogaresInvitado.map((h) => {
            const lista = integrantesPorHogar.get(h.id) ?? [];
            return (
              <Tarjeta key={h.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{h.nombre}</p>
                    <p className="text-xs text-tenue">{lista.length} integrante{lista.length === 1 ? "" : "s"}</p>
                  </div>
                  <Insignia>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="size-3" aria-hidden /> Solo consulta
                    </span>
                  </Insignia>
                </div>
                <ul className="divide-y divide-borde text-sm">
                  {lista.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                      <span className={m.estado === "inactivo" ? "text-apagado line-through" : ""}>{m.nombre}</span>
                      <span className="text-xs text-tenue">{etiquetaRolHogar(m.rol)}</span>
                    </li>
                  ))}
                </ul>
              </Tarjeta>
            );
          })}
        </div>
      )}
    </div>
  );
}
