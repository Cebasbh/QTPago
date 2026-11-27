import Link from "next/link";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import { FilaMovimiento } from "@/components/fila-movimiento";
import { EnlaceBoton, Tarjeta, TituloSeccion, Vacio, cx } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos, obtenerPerfil } from "@/lib/datos";
import { deudaPorTarjeta, obtenerCuotas } from "@/lib/deuda";
import { fechaCorta, hoyLima, periodoDe, sumarDias, type FechaISO } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { obtenerPanelPagos } from "@/lib/pagos";
import { DIA_MINIMO, enlacesPeriodo, leerPeriodoResumen, type ParametrosResumen, type PeriodoResumen } from "@/lib/periodo-resumen";
import { armarResumen, leerSumas, tablaDelPeriodo } from "@/lib/resumen-mensual";
import { requerirUsuario } from "@/lib/supabase/server";
import type { Movimiento } from "@/lib/tipos";
import { ResumenGastos } from "./resumen-gastos";
import { SelectorResumen } from "./selector-resumen";
import { TablaPeriodo } from "./tabla-periodo";

/**
 * Sumas del periodo calculadas en la base de datos en una sola consulta (supabase/migrations/0005_resumen_periodo.sql):
 * la pantalla no lee los movimientos fila por fila, así que tarda lo mismo con un mes que con años de datos.
 */
async function sumasDelPeriodo(periodo: PeriodoResumen, hoy: FechaISO) {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.rpc("resumen_periodo", { p_desde: periodo.desde, p_hasta: periodo.hasta, p_hoy: hoy });
  if (error) throw error;
  return leerSumas(data);
}

/** Los 6 movimientos más recientes del periodo, en cualquier moneda. */
async function ultimosMovimientos(periodo: PeriodoResumen): Promise<Movimiento[]> {
  const { supabase } = await requerirUsuario();
  let consulta = supabase.from("movimientos").select("*");
  if (periodo.desde) consulta = consulta.gte("fecha", periodo.desde);
  if (periodo.hasta) consulta = consulta.lte("fecha", periodo.hasta);
  const { data, error } = await consulta.order("fecha", { ascending: false }).order("creado_en", { ascending: false }).order("id").limit(6);
  if (error) throw error;
  return (data ?? []).map((d) => num(d as Movimiento, ["monto"]));
}

const BALANCE = { mes: "Balance del mes", anio: "Balance del año", rango: "Balance del periodo", todo: "Balance del periodo" } as const;
const SIN_GASTOS = {
  mes: "Sin gastos registrados este mes.",
  anio: "Sin gastos registrados este año.",
  rango: "Sin gastos registrados en este periodo.",
  todo: "Sin gastos registrados en este periodo.",
} as const;

/** Una cifra del balance: su nombre, el monto y, debajo, a qué día corresponde. El monto no se parte: un negativo se
 *  cortaba después del signo en una tarjeta de 320 px; bajo 360 px va en 14 px para que quepa. */
function Cifra({ etiqueta, monto, moneda, nota, className }: { etiqueta: string; monto: number; moneda: string; nota?: string | null; className?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-borde bg-superficie-2/70 p-3">
      <p className="text-xs text-tenue">{etiqueta}</p>
      <p className={cx("text-sm font-semibold whitespace-nowrap num min-[360px]:text-base sm:text-lg", className)}>{dinero(monto, moneda)}</p>
      {nota && <p className="mt-0.5 text-xs text-tenue">{nota}</p>}
    </div>
  );
}

export default async function PaginaResumen({ searchParams }: { searchParams: Promise<ParametrosResumen> }) {
  const hoy = hoyLima();
  const periodo = leerPeriodoResumen(await searchParams, hoy);
  // «Por pagar este mes» usa el mes elegido; en las vistas de año, rango y todo, el mes actual.
  const mesPanel = periodo.mes ?? periodoDe(hoy);

  const [sumas, categorias, metodos, panel, cuotasPend, perfil, ultimos] = await Promise.all([
    sumasDelPeriodo(periodo, hoy),
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerPanelPagos(mesPanel, hoy),
    obtenerCuotas({ estado: "pendiente" }),
    obtenerPerfil(),
    ultimosMovimientos(periodo),
  ]);

  // Una sola moneda: los totales van en la de la cuenta, sin conversión.
  const moneda = perfil.moneda_codigo;
  const resumen = armarResumen(sumas, categorias, metodos);
  const { ingresos, gastos, balance } = resumen;
  const historial = resumen.primeraFecha && resumen.ultimaFecha ? { desde: resumen.primeraFecha, hasta: resumen.ultimaFecha } : null;
  const enlaces = enlacesPeriodo(periodo, hoy, historial);
  const tabla = tablaDelPeriodo(periodo, resumen);
  const sinGastos = SIN_GASTOS[periodo.vista];

  // Días de los saldos. El 01/01/1000 no tiene día anterior que mostrar.
  const notaAnterior = periodo.desde ? (periodo.desde > DIA_MINIMO ? `al ${fechaCorta(sumarDias(periodo.desde, -1))}` : null) : "antes del primer movimiento";
  const finPeriodo = periodo.hasta ?? historial?.hasta ?? null;
  const notaCierre = finPeriodo ? `al ${fechaCorta(finPeriodo)}` : null;

  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  const metPorId = new Map(metodos.map((m) => [m.id, m]));
  const deudaTarjetas = [...deudaPorTarjeta(cuotasPend).values()].reduce((s, d) => s + d.deudaTotal, 0);
  const otrasMonedas = resumen.enOtraMoneda;
  const nVencidos = panel.totales.nVencidos;
  // «Ver todos» abre en Movimientos el mes elegido o, en las demás vistas, el del movimiento más reciente.
  const mesMovimientos = periodo.mes ?? (ultimos[0] ? periodoDe(ultimos[0].fecha) : periodoDe(hoy));

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight lg:text-2xl">Resumen</h1>
          <p className="text-sm text-tenue">Hola, {perfil.nombres || "bienvenido"}</p>
        </div>
        {/* max-lg:hidden y no «hidden lg:inline-flex»: el inline-flex del botón va después de hidden en el CSS y lo dejaba
            visible en el celular. */}
        <EnlaceBoton href="/movimientos/nuevo" className="max-lg:hidden">
          <Plus className="size-4" /> Nuevo movimiento
        </EnlaceBoton>
      </div>

      <SelectorResumen periodo={periodo} enlaces={enlaces} hoy={hoy} historial={historial} />

      {/* grid-cols-1 (minmax(0, 1fr)): una tarjeta con texto largo, como los últimos movimientos, ya no ensancha la columna
          más allá de la pantalla en el celular. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Balance del periodo, con su saldo anterior y su saldo al cierre */}
        <Tarjeta className="relative overflow-hidden border-marca-100 bg-gradient-to-br from-marca-50 via-superficie to-superficie lg:col-span-2">
          <div className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-marca-700/10 blur-3xl" aria-hidden />
          <p className="text-sm text-tenue">{BALANCE[periodo.vista]}</p>
          <p className={cx("mt-1 text-3xl font-bold tracking-tight num sm:text-4xl", balance < 0 && "text-red-400")}>{dinero(balance, moneda)}</p>
          <p className="mt-1 text-xs text-tenue">{periodo.titulo}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Cifra etiqueta="Saldo anterior" monto={resumen.saldoAnterior} moneda={moneda} nota={notaAnterior} className={cx(resumen.saldoAnterior < 0 && "text-red-400")} />
            <Cifra etiqueta="Ingresos" monto={ingresos} moneda={moneda} className="text-emerald-400" />
            <Cifra etiqueta="Gastos" monto={gastos} moneda={moneda} />
            <Cifra etiqueta="Saldo al cierre" monto={resumen.saldoCierre} moneda={moneda} nota={notaCierre} className={cx(resumen.saldoCierre < 0 && "text-red-400")} />
          </div>
        </Tarjeta>

        {/* Saldo actual: todo lo registrado hasta hoy, sea cual sea el periodo */}
        <Tarjeta className="flex flex-col">
          <p className="text-sm text-tenue">Saldo actual</p>
          <p className={cx("mt-1 text-3xl font-bold tracking-tight num", resumen.saldoActual < 0 && "text-red-400")}>{dinero(resumen.saldoActual, moneda)}</p>
          <p className="mt-3 text-xs leading-relaxed text-tenue">
            {`Todo lo que entró menos todo lo que salió, desde tu primer movimiento hasta hoy (${fechaCorta(hoy)}). No cambia al cambiar el periodo.`}
          </p>
        </Tarjeta>

        {tabla && <TablaPeriodo tabla={tabla} moneda={moneda} />}

        {/* Gastos por categoría */}
        <ResumenGastos titulo="Gastos por categoría" grupos={resumen.porCategoria} moneda={moneda} vacio={sinGastos} dosColumnas className="lg:col-span-2">
          {otrasMonedas > 0 && (
            <p className="mt-3 text-xs text-tenue">
              {otrasMonedas} movimiento{otrasMonedas > 1 ? "s" : ""} en otra moneda no se suma{otrasMonedas > 1 ? "n" : ""} a los totales.
            </p>
          )}
        </ResumenGastos>

        {/* Acciones, pagos y tarjetas */}
        <div className="flex flex-col gap-4">
          <EnlaceBoton href="/movimientos/nuevo" className="w-full py-3 lg:hidden">
            <Plus className="size-4" /> Nuevo movimiento
          </EnlaceBoton>
          <Link href={`/pagos?p=${mesPanel}`} className="group block">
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
        <ResumenGastos titulo="Gastos por método de pago" grupos={resumen.porMetodo} moneda={moneda} vacio={sinGastos} className="lg:col-span-2" />
        <ResumenGastos titulo="Gastos fijos y variables" grupos={resumen.fijosYVariables} moneda={moneda} vacio={sinGastos} />

        {/* Últimos movimientos */}
        <Tarjeta className="p-0 lg:col-span-3 lg:p-0">
          <div className="px-4 pt-4 lg:px-5 lg:pt-5">
            <TituloSeccion
              accion={
                <Link href={`/movimientos?p=${mesMovimientos}`} className="text-xs font-semibold text-marca-600 hover:underline">
                  Ver todos
                </Link>
              }
            >
              Últimos movimientos
            </TituloSeccion>
          </div>
          {ultimos.length === 0 ? (
            <div className="px-4 pb-4">
              <Vacio>{historial ? "No hay movimientos en este periodo." : "Registra tu primer gasto o ingreso."}</Vacio>
            </div>
          ) : (
            <div className="divide-y divide-borde">
              {ultimos.map((m) => (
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
