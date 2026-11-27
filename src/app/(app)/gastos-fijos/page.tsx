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
import { hoyLima, nombrePeriodo, periodoDe } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import {
  etiquetaFrecuencia,
  montoMensualEquivalente,
  normalizarFrecuencia,
  resumirGastosFijos,
} from "@/lib/gastos-fijos";
import { requerirUsuario } from "@/lib/supabase/server";
import { estadoEfectivo, type GastoFijo, type Movimiento } from "@/lib/tipos";
import { alternarGastoFijo } from "./acciones";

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
          los gestionará por ti.
        </Vacio>
      ) : (
        <div className="space-y-4">
          {activos.length > 0 && (
            <Tarjeta className="p-0">
              <div className="px-4 pt-4">
                <TituloSeccion>Activos · {nombrePeriodo(periodo).toLowerCase()}</TituloSeccion>
              </div>
              <ul className="divide-y divide-borde">
                {activos.map((g) => {
                  const mov = delMes.get(g.id);
                  const cat = catPorId.get(g.categoria_id);
                  return (
                    <li key={g.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                      <Punto color={cat?.color ?? "#94a3b8"} />
                      <Link href={`/gastos-fijos/${g.id}`} className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-medium">{g.descripcion}</p>
                          <Insignia>{etiquetaFrecuencia(g.frecuencia)}</Insignia>
                        </div>
                        <p className="mt-0.5 text-xs text-tenue">
                          Día {g.dia_vencimiento} · {cat?.nombre ?? "Sin categoría"}
                          {g.cobro_automatico && " · se cobra solo"}
                        </p>
                      </Link>
                      <div className="ml-auto flex flex-col items-end gap-1">
                        <span className="font-semibold num">{dinero(g.monto, moneda)}</span>
                        {g.frecuencia !== "mensual" && (
                          <span className="text-[11px] text-apagado num">
                            {dinero(montoMensualEquivalente(g.monto, g.frecuencia), moneda)}/mes
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          {mov && (
                            <Link href={`/movimientos/${mov.id}`}>
                              <InsigniaEstado estado={estadoEfectivo(mov, hoy)} />
                            </Link>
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
