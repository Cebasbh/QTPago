import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, EnlaceBoton, InsigniaEstado, Punto, Tarjeta, TituloSeccion, Vacio } from "@/components/ui";
import { num, obtenerCategorias, obtenerMonedaCuenta } from "@/lib/datos";
import { hoyLima, nombrePeriodo, periodoDe } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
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
  const gastos = (gf ?? []).map((g) => num(g as GastoFijo, ["monto"]));
  const delMes = new Map((movs ?? []).map((m) => [(m as Movimiento).gasto_fijo_id!, num(m as Movimiento, ["monto"])]));
  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  const totalMes = gastos.filter((g) => g.activo).reduce((s, g) => s + g.monto, 0);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo="Gastos fijos"
        subtitulo={`Total mensual: ${dinero(totalMes, moneda)}`}
        volver="/ajustes"
        accion={
          <EnlaceBoton href="/gastos-fijos/nuevo" className="px-3 py-2">
            <Plus className="size-4" /> Nuevo
          </EnlaceBoton>
        }
      />
      {gastos.length === 0 ? (
        <Vacio>
          <Repeat className="mx-auto mb-2 size-6 text-apagado" />
          Define una vez tus pagos recurrentes (alquiler, servicios, suscripciones) y QTPago los generará cada mes.
        </Vacio>
      ) : (
        <Tarjeta className="p-0">
          <div className="px-4 pt-4">
            <TituloSeccion>Estado en {nombrePeriodo(periodo).toLowerCase()}</TituloSeccion>
          </div>
          <ul className="divide-y divide-borde">
            {gastos.map((g) => {
              const mov = delMes.get(g.id);
              return (
                <li key={g.id} className="flex items-center gap-3 px-4 py-3">
                  <Punto color={catPorId.get(g.categoria_id)?.color ?? "#94a3b8"} />
                  <Link href={`/gastos-fijos/${g.id}`} className="min-w-0 flex-1">
                    <p className={g.activo ? "truncate font-medium" : "truncate font-medium text-apagado line-through"}>{g.descripcion}</p>
                    <p className="text-xs text-tenue">
                      Día {g.dia_vencimiento} · {catPorId.get(g.categoria_id)?.nombre}
                      {g.cobro_automatico && " · se cobra solo"}
                    </p>
                  </Link>
                  <div className="flex flex-col items-end gap-1">
                    <span className="font-semibold num">{dinero(g.monto, moneda)}</span>
                    {mov ? (
                      <Link href={`/movimientos/${mov.id}`}>
                        <InsigniaEstado estado={estadoEfectivo(mov, hoy)} />
                      </Link>
                    ) : !g.activo ? (
                      <form action={alternarGastoFijo}>
                        <input type="hidden" name="id" value={g.id} />
                        <input type="hidden" name="activo" value="true" />
                        <BotonEnviar variante="fantasma" className="px-2 py-0.5 text-xs" pendiente="…">
                          Reactivar
                        </BotonEnviar>
                      </form>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}
