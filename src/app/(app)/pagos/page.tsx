import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, CircleCheck, Clock, CreditCard, Repeat, Receipt } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, InsigniaEstado, Tarjeta, Vacio, cx } from "@/components/ui";
import { esPeriodoValido, fechaCorta, hoyLima, nombrePeriodo, periodoDe, type FechaISO } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { textoVencimiento } from "@/lib/movimientos";
import { DIAS_PROXIMO, obtenerPanelPagos, type ItemPago } from "@/lib/pagos";
import { FormEstadoPago } from "../movimientos/formularios-estado";
import { pagarTarjeta } from "../tarjetas/acciones";

export const metadata: Metadata = { title: "Pagos" };

const SECCIONES = [
  { urgencia: "vencido", titulo: "Vencidos", clase: "text-red-400", borde: "border-red-500/30" },
  { urgencia: "proximo", titulo: `Vencen en los próximos ${DIAS_PROXIMO} días`, clase: "text-amber-400", borde: "border-amber-500/25" },
  { urgencia: "pendiente", titulo: "Más adelante en el mes", clase: "text-texto-2", borde: "border-borde" },
] as const;

/** Color del ícono de cada fila según su estado (RF6): los vencidos resaltan en rojo. */
const ICONO_URGENCIA = {
  vencido: "bg-red-500/15 text-red-400",
  proximo: "bg-amber-500/15 text-amber-400",
  pendiente: "bg-superficie-3 text-tenue",
  pagado: "bg-emerald-500/15 text-emerald-400",
} as const;

function Icono({ item }: { item: ItemPago }) {
  const I = item.origen === "tarjeta" ? CreditCard : item.esGastoFijo ? Repeat : Receipt;
  return (
    <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-xl", ICONO_URGENCIA[item.urgencia])}>
      <I className="size-4" aria-hidden />
    </span>
  );
}

function Fila({ item, hoy }: { item: ItemPago; hoy: FechaISO }) {
  const enlace = item.origen === "tarjeta" ? `/tarjetas/${item.id}` : `/movimientos/${item.id}`;
  return (
    <li className="flex min-h-16 items-center gap-3 px-4 py-3">
      <Icono item={item} />
      <Link href={enlace} className="min-w-0 flex-1">
        <p className="truncate font-medium">{item.titulo}</p>
        <p className="truncate text-xs text-tenue">
          {item.detalle}
          {item.urgencia === "pagado"
            ? ` · pagado ${item.fechaPago ? fechaCorta(item.fechaPago) : ""}`
            : item.vencimiento
              ? ` · vence ${fechaCorta(item.vencimiento)}`
              : ""}
        </p>
        {item.urgencia !== "pagado" && item.vencimiento && (
          <p className={cx("text-xs font-medium", item.urgencia === "vencido" ? "text-red-400" : item.urgencia === "proximo" ? "text-amber-400" : "text-apagado")}>
            {textoVencimiento(item.vencimiento, hoy)}
          </p>
        )}
      </Link>
      <div className="flex flex-col items-end gap-1">
        <span className="font-semibold num">{dinero(item.monto, item.moneda)}</span>
        {item.urgencia === "pagado" ? (
          item.automatico ? (
            <InsigniaEstado estado="auto" />
          ) : item.origen === "movimiento" && item.vencimiento ? (
            <FormEstadoPago id={item.id} deshacer variante="fantasma" className="min-h-9 px-2 py-1 text-xs">
              Deshacer
            </FormEstadoPago>
          ) : (
            <InsigniaEstado estado="pagado" />
          )
        ) : item.origen === "movimiento" ? (
          <FormEstadoPago id={item.id} variante={item.urgencia === "vencido" ? "primario" : "secundario"} className="min-h-9 px-3 py-1 text-xs">
            Registrar pago
          </FormEstadoPago>
        ) : (
          <form action={pagarTarjeta}>
            <input type="hidden" name="tarjeta_id" value={item.id} />
            <input type="hidden" name="vencimiento" value={item.vencimiento ?? ""} />
            <BotonEnviar
              variante="secundario"
              className="min-h-9 px-3 py-1 text-xs"
              pendiente="…"
              confirmar={`¿Registrar el pago de ${dinero(item.monto, item.moneda)} de ${item.titulo}?`}
            >
              Registrar pago
            </BotonEnviar>
          </form>
        )}
      </div>
    </li>
  );
}

export default async function PaginaPagos({ searchParams }: { searchParams: Promise<{ p?: string; ver?: string }> }) {
  const sp = await searchParams;
  const hoy = hoyLima();
  const periodo = esPeriodoValido(sp.p) ? sp.p : periodoDe(hoy);
  const ver = sp.ver === "pagados" ? "pagados" : "por-pagar";
  const { porPagar, pagados, totales, moneda } = await obtenerPanelPagos(periodo, hoy);

  const resumen = [
    {
      titulo: "Vencido",
      valor: totales.vencido,
      detalle: totales.nVencidos === 0 ? "Nada vencido" : `${totales.nVencidos} pago${totales.nVencidos > 1 ? "s" : ""}`,
      Icono: CircleAlert,
      clase: totales.vencido > 0 ? "border-red-500/30 text-red-400" : "border-borde text-apagado",
    },
    {
      titulo: `Próximos ${DIAS_PROXIMO} días`,
      valor: totales.proximo,
      detalle: "Por vencer",
      Icono: Clock,
      clase: totales.proximo > 0 ? "border-amber-500/25 text-amber-400" : "border-borde text-apagado",
    },
    { titulo: "Pagado", valor: totales.pagado, detalle: `${pagados.length} en el mes`, Icono: CircleCheck, clase: "border-borde text-emerald-400" },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo={`Pagos de ${nombrePeriodo(periodo).split(" ")[0].toLowerCase()}`}
        subtitulo="Un pago por pagar se vence cuando pasa su fecha sin registrarse como pagado."
      />
      <SelectorPeriodo periodo={periodo} ruta="/pagos" extra={{ ver: ver === "pagados" ? "pagados" : undefined }} />

      <div className="entrada space-y-4">
        <Tarjeta className={cx(totales.vencido > 0 && "border-red-500/30 bg-gradient-to-br from-red-500/10 via-superficie to-superficie")}>
          <p className="text-sm text-tenue">Por pagar</p>
          <p className="text-3xl font-bold tracking-tight num">{dinero(totales.porPagar, moneda)}</p>
          <ul className="mt-4 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
            {resumen.map(({ titulo, valor, detalle, Icono: I, clase }) => (
              <li key={titulo} className={cx("rounded-xl border bg-superficie-2/60 px-3 py-2.5", clase)}>
                <p className="flex items-center gap-1.5 text-xs font-medium">
                  <I className="size-3.5" aria-hidden /> {titulo}
                </p>
                <p className="mt-0.5 font-semibold text-texto num">{dinero(valor, moneda)}</p>
                <p className="text-xs text-tenue">{detalle}</p>
              </li>
            ))}
          </ul>
        </Tarjeta>

        <div className="grid grid-cols-2 rounded-xl bg-superficie-2 p-1 text-sm font-semibold">
          {(
            [
              ["por-pagar", "Por pagar", porPagar.length],
              ["pagados", "Pagados", pagados.length],
            ] as const
          ).map(([v, t, n]) => (
            <Link
              key={v}
              href={`/pagos?p=${periodo}${v === "pagados" ? "&ver=pagados" : ""}`}
              aria-current={ver === v ? "page" : undefined}
              className={cx(
                "flex min-h-10 items-center justify-center rounded-lg transition-colors",
                ver === v ? "bg-superficie text-texto" : "text-tenue hover:text-texto-2",
              )}
            >
              {t} ({n})
            </Link>
          ))}
        </div>

        {ver === "por-pagar" ? (
          porPagar.length === 0 ? (
            <Vacio>¡Nada pendiente! No tienes pagos por hacer en este mes.</Vacio>
          ) : (
            <div className="space-y-4">
              {SECCIONES.map((s) => {
                const items = porPagar.filter((i) => i.urgencia === s.urgencia);
                if (items.length === 0) return null;
                return (
                  <section key={s.urgencia} aria-label={s.titulo}>
                    <h2 className={cx("mb-1.5 flex items-center justify-between gap-2 px-1 text-xs font-semibold tracking-wide uppercase", s.clase)}>
                      <span>{s.titulo}</span>
                      <span className="num">{dinero(items.reduce((t, i) => t + i.monto, 0), moneda)}</span>
                    </h2>
                    <Tarjeta className={cx("p-0 lg:p-0", s.borde)}>
                      <ul className="divide-y divide-borde">
                        {items.map((i) => (
                          <Fila key={i.clave} item={i} hoy={hoy} />
                        ))}
                      </ul>
                    </Tarjeta>
                  </section>
                );
              })}
            </div>
          )
        ) : pagados.length === 0 ? (
          <Vacio>Aún no registras pagos en este mes.</Vacio>
        ) : (
          <Tarjeta className="p-0 lg:p-0">
            <ul className="divide-y divide-borde">
              {pagados.map((i) => (
                <Fila key={i.clave} item={i} hoy={hoy} />
              ))}
            </ul>
          </Tarjeta>
        )}
      </div>
    </div>
  );
}
