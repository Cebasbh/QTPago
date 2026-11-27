import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { claseBoton, cx } from "@/components/ui";
import { fechaCorta, periodoDe, type FechaISO } from "@/lib/fechas";
import { ANIO_MAXIMO, ANIO_MINIMO, DIA_MAXIMO, DIA_MINIMO, hrefAnio, type EnlacesPeriodo, type PeriodoResumen } from "@/lib/periodo-resumen";
import { CalendarioMeses } from "./calendario-meses";

const PESTANAS = [
  ["mes", "Mes"],
  ["anio", "Año"],
  ["rango", "Rango"],
  ["todo", "Todo"],
] as const;

// Las mismas medidas que las flechas del selector de mes (src/components/selector-periodo.tsx): 44 × 44 px.
const FLECHA = "-my-1 flex size-11 shrink-0 items-center justify-center rounded-full text-tenue hover:bg-superficie-2";

/**
 * Selector del periodo de la pantalla de inicio: pestañas Mes, Año, Rango y Todo; las flechas y el calendario de meses
 * en la vista de mes, las flechas del año, las fechas del rango (con el calendario del sistema) y el botón Hoy, que
 * aparece solo cuando el periodo no incluye el día de hoy.
 */
export function SelectorResumen({
  periodo,
  enlaces,
  hoy,
  historial,
}: {
  periodo: PeriodoResumen;
  enlaces: EnlacesPeriodo;
  hoy: FechaISO;
  historial: { desde: FechaISO; hasta: FechaISO } | null;
}) {
  return (
    <div className="mb-5 space-y-3">
      <nav aria-label="Periodo del resumen" className="flex rounded-xl bg-superficie p-1 ring-1 ring-borde sm:inline-flex">
        {PESTANAS.map(([vista, nombre]) => (
          <Link
            key={vista}
            href={enlaces[vista]}
            aria-current={periodo.vista === vista ? "page" : undefined}
            className={cx(
              "flex min-h-11 flex-1 items-center justify-center rounded-lg px-4 text-sm transition-colors sm:flex-none",
              periodo.vista === vista ? "bg-superficie-3 font-semibold text-texto" : "text-tenue hover:text-texto",
            )}
          >
            {nombre}
          </Link>
        ))}
      </nav>
      <div className="relative flex flex-wrap items-center gap-2">
        <Control periodo={periodo} hoy={hoy} historial={historial} />
        {enlaces.hoy && (
          <Link href={enlaces.hoy} className={claseBoton("secundario", "min-h-11")}>
            Hoy
          </Link>
        )}
      </div>
    </div>
  );
}

function Control({ periodo, hoy, historial }: { periodo: PeriodoResumen; hoy: FechaISO; historial: { desde: FechaISO; hasta: FechaISO } | null }) {
  if (periodo.vista === "mes" && periodo.mes) {
    return (
      <>
        <div className="min-w-0 flex-1 sm:w-64 sm:flex-none [&>div]:mb-0">
          <SelectorPeriodo periodo={periodo.mes} ruta="/" />
        </div>
        <CalendarioMeses mes={periodo.mes} mesHoy={periodoDe(hoy)} />
      </>
    );
  }
  if (periodo.vista === "anio" && periodo.anio) {
    const anio = periodo.anio;
    return (
      <div className="flex min-w-0 flex-1 items-center justify-between rounded-2xl bg-superficie px-2 py-1.5 ring-1 ring-borde sm:w-64 sm:flex-none">
        {anio > ANIO_MINIMO ? (
          <Link href={hrefAnio(anio - 1)} aria-label="Año anterior" className={FLECHA}>
            <ChevronLeft className="size-5" />
          </Link>
        ) : (
          <span className="size-11" aria-hidden />
        )}
        <span className="font-semibold text-texto">{periodo.titulo}</span>
        {anio < ANIO_MAXIMO ? (
          <Link href={hrefAnio(anio + 1)} aria-label="Año siguiente" className={FLECHA}>
            <ChevronRight className="size-5" />
          </Link>
        ) : (
          <span className="size-11" aria-hidden />
        )}
      </div>
    );
  }
  if (periodo.vista === "rango" && periodo.desde && periodo.hasta) {
    // Formulario GET sin JavaScript: el navegador abre su calendario en cada fecha y la dirección queda guardable.
    return (
      <form action="/" method="get" className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
        <label className="grid min-w-36 flex-1 gap-1 text-xs text-tenue sm:flex-none">
          Desde
          <input type="date" name="desde" required min={DIA_MINIMO} max={DIA_MAXIMO} defaultValue={periodo.desde} className="campo" />
        </label>
        <label className="grid min-w-36 flex-1 gap-1 text-xs text-tenue sm:flex-none">
          Hasta
          <input type="date" name="hasta" required min={DIA_MINIMO} max={DIA_MAXIMO} defaultValue={periodo.hasta} className="campo" />
        </label>
        <button type="submit" className={claseBoton("primario", "min-h-12")}>
          Ver
        </button>
      </form>
    );
  }
  return (
    <p className="text-sm text-tenue">
      {historial ? `Del ${fechaCorta(historial.desde)} al ${fechaCorta(historial.hasta)}: desde tu primer movimiento hasta el último.` : "Todavía no tienes movimientos."}
    </p>
  );
}
