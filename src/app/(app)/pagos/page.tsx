import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, Repeat, Receipt } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, InsigniaEstado, Tarjeta, Vacio, cx } from "@/components/ui";
import { esPeriodoValido, fechaCorta, hoyLima, nombrePeriodo, periodoDe } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { DIAS_PROXIMO, obtenerPanelPagos, type ItemPago } from "@/lib/pagos";
import { cambiarEstadoPago } from "../movimientos/acciones";
import { pagarTarjeta } from "../tarjetas/acciones";

export const metadata: Metadata = { title: "Pagos" };

const SECCIONES = [
  { urgencia: "vencido", titulo: "Vencidos", clase: "text-red-400" },
  { urgencia: "proximo", titulo: `Vencen en los próximos ${DIAS_PROXIMO} días`, clase: "text-amber-400" },
  { urgencia: "pendiente", titulo: "Más adelante en el mes", clase: "text-texto-2" },
] as const;

function Icono({ item }: { item: ItemPago }) {
  const I = item.origen === "tarjeta" ? CreditCard : item.esGastoFijo ? Repeat : Receipt;
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-superficie-3 text-tenue">
      <I className="size-4" aria-hidden />
    </span>
  );
}

function Fila({ item }: { item: ItemPago }) {
  const enlace = item.origen === "tarjeta" ? `/tarjetas/${item.id}` : `/movimientos/${item.id}`;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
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
      </Link>
      <div className="flex flex-col items-end gap-1">
        <span className="font-semibold num">{dinero(item.monto, item.moneda)}</span>
        {item.urgencia === "pagado" ? (
          item.automatico ? (
            <InsigniaEstado estado="auto" />
          ) : item.origen === "movimiento" && item.vencimiento ? (
            <form action={cambiarEstadoPago}>
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="accion" value="deshacer" />
              <BotonEnviar variante="fantasma" className="px-1.5 py-0.5 text-xs" pendiente="…">
                Deshacer
              </BotonEnviar>
            </form>
          ) : (
            <InsigniaEstado estado="pagado" />
          )
        ) : item.origen === "movimiento" ? (
          <form action={cambiarEstadoPago}>
            <input type="hidden" name="id" value={item.id} />
            <BotonEnviar variante="secundario" className="px-2.5 py-1 text-xs" pendiente="…">
              Registrar pago
            </BotonEnviar>
          </form>
        ) : (
          <form action={pagarTarjeta}>
            <input type="hidden" name="tarjeta_id" value={item.id} />
            <input type="hidden" name="vencimiento" value={item.vencimiento ?? ""} />
            <BotonEnviar
              variante="secundario"
              className="px-2.5 py-1 text-xs"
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

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado titulo={`Pagos de ${nombrePeriodo(periodo).split(" ")[0].toLowerCase()}`} />
      <SelectorPeriodo periodo={periodo} ruta="/pagos" extra={{ ver: ver === "pagados" ? "pagados" : undefined }} />

      <Tarjeta className={cx("mb-4", totales.vencido > 0 && "border-red-500/30")}>
        <p className="text-sm text-tenue">Por pagar</p>
        <p className="text-3xl font-bold num">{dinero(totales.porPagar, moneda)}</p>
        <p className="mt-1 text-xs text-tenue">
          {totales.vencido > 0 ? (
            <span className="font-medium text-red-400">Vencido: {dinero(totales.vencido, moneda)}</span>
          ) : (
            "Nada vencido"
          )}{" "}
          · Pagado: <span className="font-medium text-emerald-400">{dinero(totales.pagado, moneda)}</span>
        </p>
      </Tarjeta>

      <div className="mb-4 grid grid-cols-2 rounded-xl bg-superficie-2 p-1 text-sm font-semibold">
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
            className={cx("rounded-lg py-2 text-center", ver === v ? "bg-superficie shadow-none" : "text-tenue")}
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
                <div key={s.urgencia}>
                  <p className={cx("mb-1 px-1 text-xs font-semibold tracking-wide uppercase", s.clase)}>{s.titulo}</p>
                  <Tarjeta className="p-0">
                    <ul className="divide-y divide-borde">
                      {items.map((i) => (
                        <Fila key={i.clave} item={i} />
                      ))}
                    </ul>
                  </Tarjeta>
                </div>
              );
            })}
          </div>
        )
      ) : pagados.length === 0 ? (
        <Vacio>Aún no registras pagos en este mes.</Vacio>
      ) : (
        <Tarjeta className="p-0">
          <ul className="divide-y divide-borde">
            {pagados.map((i) => (
              <Fila key={i.clave} item={i} />
            ))}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}
