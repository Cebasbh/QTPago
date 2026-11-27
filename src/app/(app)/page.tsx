import Link from "next/link";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import { FilaMovimiento } from "@/components/fila-movimiento";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { EnlaceBoton, Tarjeta, TituloSeccion, Vacio, cx } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos, obtenerPerfil } from "@/lib/datos";
import { deudaPorTarjeta, obtenerCuotas } from "@/lib/deuda";
import { esPeriodoValido, hoyLima, periodoDe, rangoPeriodo, type FechaISO } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { obtenerPanelPagos } from "@/lib/pagos";
import { resumirMes } from "@/lib/resumen-mensual";
import { requerirUsuario } from "@/lib/supabase/server";
import type { Movimiento } from "@/lib/tipos";
import { ResumenGastos } from "./resumen-gastos";

/** La API de Supabase entrega como máximo 1 000 filas por consulta. */
const POR_PAGINA = 1000;

/** Todos los movimientos del periodo, pedidos por páginas para que un mes con muchos movimientos no quede incompleto. */
async function movimientosDelPeriodo(desde: FechaISO, hasta: FechaISO): Promise<Movimiento[]> {
  const { supabase } = await requerirUsuario();
  const movimientos: Movimiento[] = [];
  for (;;) {
    const { data, error, count } = await supabase
      .from("movimientos")
      .select("*", { count: "exact" })
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("fecha", { ascending: false })
      .order("creado_en", { ascending: false })
      .order("id")
      .range(movimientos.length, movimientos.length + POR_PAGINA - 1);
    if (error) throw error;
    movimientos.push(...(data ?? []).map((d) => num(d as Movimiento, ["monto"])));
    if (!data?.length || movimientos.length >= (count ?? 0)) return movimientos;
  }
}

export default async function PaginaResumen({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const sp = await searchParams;
  const hoy = hoyLima();
  const periodo = esPeriodoValido(sp.p) ? sp.p : periodoDe(hoy);
  const { desde, hasta } = rangoPeriodo(periodo);

  const [movs, categorias, metodos, panel, cuotasPend, perfil] = await Promise.all([
    movimientosDelPeriodo(desde, hasta),
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerPanelPagos(periodo, hoy),
    obtenerCuotas({ estado: "pendiente" }),
    obtenerPerfil(),
  ]);

  // Una sola moneda: los totales van en la de la cuenta, sin conversión.
  const moneda = perfil.moneda_codigo;
  const resumen = resumirMes(movs, moneda, categorias, metodos);
  const { ingresos, gastos, balance } = resumen;

  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  const metPorId = new Map(metodos.map((m) => [m.id, m]));
  const deudaTarjetas = [...deudaPorTarjeta(cuotasPend).values()].reduce((s, d) => s + d.deudaTotal, 0);
  const otrasMonedas = resumen.enOtraMoneda;

  const nVencidos = panel.totales.nVencidos;

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight lg:text-2xl">Resumen mensual</h1>
          <p className="text-sm text-tenue">Hola, {perfil.nombres || "bienvenido"}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex-1 sm:w-64 sm:flex-none [&>div]:mb-0">
            <SelectorPeriodo periodo={periodo} ruta="/" />
          </div>
          {/* max-lg:hidden y no «hidden lg:inline-flex»: el inline-flex del botón va después de hidden en el CSS y lo dejaba
              visible en el celular, donde ensanchaba la fila y achicaba las flechas del mes. */}
          <EnlaceBoton href="/movimientos/nuevo" className="max-lg:hidden">
            <Plus className="size-4" /> Nuevo movimiento
          </EnlaceBoton>
        </div>
      </div>

      {/* grid-cols-1 (minmax(0, 1fr)): una tarjeta con texto largo, como los últimos movimientos, ya no ensancha la columna
          más allá de la pantalla en el celular. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Balance del mes */}
        <Tarjeta className="relative overflow-hidden border-marca-100 bg-gradient-to-br from-marca-50 via-superficie to-superficie lg:col-span-2">
          <div className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-marca-700/10 blur-3xl" aria-hidden />
          <p className="text-sm text-tenue">Balance del mes</p>
          <p className={cx("mt-1 text-4xl font-bold tracking-tight num", balance < 0 && "text-red-400")}>{dinero(balance, moneda)}</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-borde bg-superficie-2/70 p-3">
              <p className="text-xs text-tenue">Ingresos</p>
              <p className="text-lg font-semibold text-emerald-400 num">{dinero(ingresos, moneda)}</p>
            </div>
            <div className="rounded-xl border border-borde bg-superficie-2/70 p-3">
              <p className="text-xs text-tenue">Gastos</p>
              <p className="text-lg font-semibold num">{dinero(gastos, moneda)}</p>
            </div>
          </div>
        </Tarjeta>

        {/* Por pagar / vencidos */}
        <Link href={`/pagos?p=${periodo}`} className="group block">
          <Tarjeta className={cx("flex h-full flex-col transition-colors group-hover:border-borde-2", nVencidos > 0 && "border-red-500/30")}>
            <div className="flex items-center justify-between">
              <p className="text-sm text-tenue">Por pagar este mes</p>
              {nVencidos > 0 && <AlertTriangle className="size-4 text-red-400" aria-hidden />}
            </div>
            <p className="mt-1 text-3xl font-bold tracking-tight num">{dinero(panel.totales.porPagar, moneda)}</p>
            <div className="mt-3 space-y-1 text-sm">
              <p className="flex justify-between">
                <span className="text-tenue">Vencidos</span>
                <span className={cx("num", nVencidos > 0 ? "font-medium text-red-400" : "text-texto-2")}>
                  {nVencidos > 0 ? `${nVencidos} · ${dinero(panel.totales.vencido, moneda)}` : "Ninguno"}
                </span>
              </p>
              <p className="flex justify-between">
                <span className="text-tenue">Vencen pronto</span>
                <span className="text-amber-400 num">{dinero(panel.totales.proximo, moneda)}</span>
              </p>
            </div>
            <span className="mt-auto flex items-center pt-4 text-sm font-semibold text-marca-600">
              Ver pagos <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Tarjeta>
        </Link>

        {/* Gastos por categoría */}
        <ResumenGastos titulo="Gastos por categoría" grupos={resumen.porCategoria} moneda={moneda} dosColumnas className="lg:col-span-2">
          {otrasMonedas > 0 && (
            <p className="mt-3 text-xs text-tenue">
              {otrasMonedas} movimiento{otrasMonedas > 1 ? "s" : ""} en otra moneda no se suma{otrasMonedas > 1 ? "n" : ""} a los totales.
            </p>
          )}
        </ResumenGastos>

        {/* Acciones y tarjetas */}
        <div className="flex flex-col gap-4">
          <EnlaceBoton href="/movimientos/nuevo" className="w-full py-3 lg:hidden">
            <Plus className="size-4" /> Nuevo movimiento
          </EnlaceBoton>
          <Link href="/tarjetas" className="group block">
            <Tarjeta className="flex items-center justify-between transition-colors group-hover:border-borde-2">
              <div>
                <p className="text-sm text-tenue">Deuda total en tarjetas</p>
                <p className="mt-1 text-2xl font-bold num">{dinero(deudaTarjetas, moneda)}</p>
              </div>
              <ChevronRight className="size-4 text-apagado" />
            </Tarjeta>
          </Link>
        </div>

        {/* Gastos por método de pago y fijos frente a variables */}
        <ResumenGastos titulo="Gastos por método de pago" grupos={resumen.porMetodo} moneda={moneda} className="lg:col-span-2" />
        <ResumenGastos titulo="Gastos fijos y variables" grupos={resumen.fijosYVariables} moneda={moneda} />

        {/* Últimos movimientos */}
        <Tarjeta className="p-0 lg:col-span-3 lg:p-0">
          <div className="px-4 pt-4 lg:px-5 lg:pt-5">
            <TituloSeccion
              accion={
                <Link href={`/movimientos?p=${periodo}`} className="text-xs font-semibold text-marca-600 hover:underline">
                  Ver todos
                </Link>
              }
            >
              Últimos movimientos
            </TituloSeccion>
          </div>
          {movs.length === 0 ? (
            <div className="px-4 pb-4">
              <Vacio>Registra tu primer gasto o ingreso.</Vacio>
            </div>
          ) : (
            <div className="divide-y divide-borde">
              {movs.slice(0, 6).map((m) => (
                <FilaMovimiento
                  key={m.id}
                  m={m}
                  hoy={hoy}
                  categoria={catPorId.get(m.categoria_id)}
                  metodo={m.metodo_pago_id ? metPorId.get(m.metodo_pago_id) : undefined}
                />
              ))}
            </div>
          )}
        </Tarjeta>
      </div>
    </>
  );
}
