import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, Tarjeta, TituloSeccion, Vacio } from "@/components/ui";
import { esPeriodoValido, fechaCorta, hoyLima, periodoDe, sumarPeriodo } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import type { ItemPago } from "@/lib/pagos";
import { DIAS_RECORDATORIO, mensajeVencimiento } from "@/lib/recordatorios";
import { obtenerRecordatorios, obtenerResumenRecordatorios } from "@/lib/recordatorios-datos";

export const metadata: Metadata = { title: "Recordatorios" };

function ListaAvisos({ items, hoy, titulo, vencidos = false }: { items: ItemPago[]; hoy: string; titulo: string; vencidos?: boolean }) {
  return (
    <Tarjeta>
      <TituloSeccion>{titulo} ({items.length})</TituloSeccion>
      {items.length === 0 ? <Vacio>{vencidos ? "No tienes pagos vencidos." : "No tienes pagos próximos en estos días."}</Vacio> : (
        <ul className="divide-y divide-borde">
          {items.map((item) => (
            <li key={item.clave}>
              <Link href={item.origen === "tarjeta" ? `/tarjetas/${item.id}` : `/movimientos/${item.id}`}
                className="flex min-h-11 items-center gap-3 py-3 transition-colors hover:bg-superficie-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.titulo}</p>
                  <p className={vencidos ? "text-xs text-red-400" : "text-xs text-amber-400"}>{mensajeVencimiento(item.vencimiento!, hoy)}</p>
                  <p className="text-xs text-tenue">{item.detalle} · {fechaCorta(item.vencimiento!)}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold num">{dinero(item.monto, item.moneda)}</span>
                <ChevronRight className="size-4 shrink-0 text-tenue" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

export default async function PaginaRecordatorios({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  const hoy = hoyLima();
  const sp = await searchParams;
  const ultimoMes = sumarPeriodo(periodoDe(hoy), -1);
  const periodo = typeof sp.p === "string" && esPeriodoValido(sp.p) ? sp.p : ultimoMes;
  const [avisos, { resumen, moneda }] = await Promise.all([
    obtenerRecordatorios(hoy), obtenerResumenRecordatorios(periodo, hoy),
  ]);
  return (
    <div className="animada mx-auto w-full max-w-4xl space-y-4">
      <Encabezado titulo="Recordatorios" subtitulo={`Actualizados al ${fechaCorta(hoy)} · hora de Lima`} />
      <div role="status" className="flex items-start gap-3 rounded-2xl border border-borde bg-superficie p-4">
        <Bell className="mt-0.5 size-5 shrink-0 text-marca-600" aria-hidden />
        <p className="text-sm">{avisos.vencidos.length + avisos.proximos.length === 0
          ? "Estás al día: no tienes pagos vencidos ni próximos en los siguientes siete días."
          : `Pagos vencidos: ${avisos.vencidos.length}. Pagos próximos, incluido hoy: ${avisos.proximos.length}.`}
          <span className="mt-1 block text-xs text-tenue">Los avisos se actualizan al abrir esta pantalla. Al registrar un pago o un prepago, se recalculan automáticamente.</span>
        </p>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        <ListaAvisos items={avisos.vencidos} hoy={hoy} titulo="Vencidos" vencidos />
        <ListaAvisos items={avisos.proximos} hoy={hoy} titulo={`Próximos ${DIAS_RECORDATORIO} días`} />
      </div>
      <Link href="/pagos" className="inline-flex min-h-11 items-center text-sm font-medium text-marca-700 hover:underline">Ver todos los pagos y registrar un pago <ChevronRight className="size-4" aria-hidden /></Link>
      <Tarjeta>
        <TituloSeccion>Resumen mensual</TituloSeccion>
        <p className="mb-3 text-xs text-tenue">Cada mes se muestra el resumen del último mes terminado. También puedes consultar otros meses.</p>
        <SelectorPeriodo periodo={periodo} ruta="/recordatorios" />
        <dl className="grid gap-3 sm:grid-cols-3">
          <div><dt className="text-sm text-tenue">Ingresos</dt><dd className="font-semibold text-emerald-400 num">{dinero(resumen.ingresos, moneda)}</dd></div>
          <div><dt className="text-sm text-tenue">Gastos</dt><dd className="font-semibold num">{dinero(resumen.gastos, moneda)}</dd></div>
          <div><dt className="text-sm text-tenue">Balance del mes</dt><dd className="font-semibold num">{dinero(resumen.balance, moneda)}</dd></div>
        </dl>
        {resumen.porCategoria.length > 0 ? (
          <ul aria-label="Gastos por categoría" className="mt-4 divide-y divide-borde text-sm">
            {resumen.porCategoria.map((g) => <li key={g.clave} className="flex justify-between gap-3 py-2"><span>{g.nombre}</span><span className="shrink-0 num">{dinero(g.total, moneda)}</span></li>)}
          </ul>
        ) : <p className="mt-4 text-sm text-tenue">Sin gastos registrados este mes.</p>}
        {resumen.enOtraMoneda > 0 && <p className="mt-3 text-xs text-amber-400">{resumen.enOtraMoneda} movimiento(s) en otra moneda no se suman a los totales.</p>}
        <Link href={`/?p=${periodo}`} className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-marca-700 hover:underline">Ver resumen completo <ChevronRight className="size-4" aria-hidden /></Link>
      </Tarjeta>
    </div>
  );
}
