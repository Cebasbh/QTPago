import Link from "next/link";
import { BarraCarga } from "@/components/cliente";
import { Flecha, SelectorPeriodo } from "@/components/selector-periodo";
import { claseBoton, cx } from "@/components/ui";
import { fechaCorta, periodoDe, type FechaISO } from "@/lib/fechas";
import { ANIO_MAXIMO, ANIO_MINIMO, hrefAnio, type EnlacesPeriodo, type PeriodoResumen } from "@/lib/periodo-resumen";
import { CalendarioMeses } from "./calendario-meses";
import { RangoFechas } from "./rango-fechas";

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
 * en la vista de mes, las flechas del año, las fechas del rango (con su calendario de días) y el botón Hoy, que
 * aparece solo cuando el periodo no incluye el día de hoy.
 * Cada cambio de periodo va al servidor: la pestaña o el botón que se tocó lo avisa mientras llega la respuesta.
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
  const rango = periodo.vista === "rango";
  // Mide lo mismo que los controles que tiene al lado: 44 px, o 48 px junto a los campos de fecha.
  const botonHoy = enlaces.hoy && (
    <Link href={enlaces.hoy} className={claseBoton("secundario", cx("relative", rango ? "min-h-12" : "min-h-11"))}>
      Hoy
      <BarraCarga />
    </Link>
  );
  return (
    <div className="mb-5 space-y-3">
      <nav aria-label="Periodo del resumen" className="flex rounded-xl bg-superficie p-1 ring-1 ring-borde sm:inline-flex">
        {PESTANAS.map(([vista, nombre]) => (
          <Link
            key={vista}
            href={enlaces[vista]}
            aria-current={periodo.vista === vista ? "page" : undefined}
            className={cx(
              "relative flex min-h-11 flex-1 items-center justify-center rounded-lg px-4 text-sm transition-colors has-[[data-cargando]]:text-texto sm:flex-none",
              periodo.vista === vista ? "bg-superficie-3 font-semibold text-texto" : "text-tenue hover:text-texto",
            )}
          >
            {nombre}
            <BarraCarga />
          </Link>
        ))}
      </nav>
      <div className="relative flex flex-wrap items-center gap-2">
        {/* En el rango, Hoy va dentro del formulario para compartir fila con «Ver». */}
        <Control periodo={periodo} hoy={hoy} historial={historial} botonHoy={rango ? botonHoy : null} />
        {!rango && botonHoy}
      </div>
    </div>
  );
}

// py-1 (y no el py-1.5 del selector de mes de las otras pantallas): la barra mide 44 px, como el botón del calendario
// y el botón Hoy que tiene al lado.
const BARRA = "flex min-w-0 flex-1 items-center justify-between rounded-2xl bg-superficie px-2 py-1 ring-1 ring-borde sm:w-64 sm:flex-none";

function Control({
  periodo,
  hoy,
  historial,
  botonHoy,
}: {
  periodo: PeriodoResumen;
  hoy: FechaISO;
  historial: { desde: FechaISO; hasta: FechaISO } | null;
  botonHoy: React.ReactNode;
}) {
  if (periodo.vista === "mes" && periodo.mes) {
    return (
      <>
        {/* min-w-58 (232 px): el título más largo («Noviembre 2026») cabe en una línea entre las dos flechas. En un
            celular angosto, si además está el botón Hoy, este baja a la fila siguiente en lugar de partir el título. */}
        <div className="min-w-58 flex-1 sm:w-64 sm:flex-none [&>div]:mb-0 [&>div]:py-1">
          <SelectorPeriodo periodo={periodo.mes} ruta="/" />
        </div>
        <CalendarioMeses mes={periodo.mes} mesHoy={periodoDe(hoy)} />
      </>
    );
  }
  if (periodo.vista === "anio" && periodo.anio) {
    const anio = periodo.anio;
    return (
      <div className={BARRA}>
        {anio > ANIO_MINIMO ? (
          <Link href={hrefAnio(anio - 1)} aria-label="Año anterior" className={FLECHA}>
            <Flecha direccion="anterior" />
          </Link>
        ) : (
          <span className="size-11" aria-hidden />
        )}
        <span className="font-semibold text-texto">{periodo.titulo}</span>
        {anio < ANIO_MAXIMO ? (
          <Link href={hrefAnio(anio + 1)} aria-label="Año siguiente" className={FLECHA}>
            <Flecha direccion="siguiente" />
          </Link>
        ) : (
          <span className="size-11" aria-hidden />
        )}
      </div>
    );
  }
  if (periodo.vista === "rango" && periodo.desde && periodo.hasta) {
    // Formulario GET: la dirección queda guardable y funciona sin JavaScript, con el calendario del navegador; con
    // JavaScript, cada fecha abre el calendario de la app (rango-fechas.tsx).
    // En el celular es una rejilla de dos columnas: las fechas arriba y los botones debajo, de lado a lado. Bajo 360 px
    // las dos fechas no caben en una fila y todo va en una columna.
    return (
      <form action="/" method="get" className="grid w-full grid-cols-1 items-end gap-2 min-[360px]:grid-cols-2 sm:flex sm:w-auto">
        {/* La clave hace que, al llegar otro rango, las fechas elegidas a medias no se queden en pantalla. */}
        <RangoFechas key={`${periodo.desde} ${periodo.hasta}`} desde={periodo.desde} hasta={periodo.hasta} hoy={hoy} />
        <button type="submit" className={claseBoton("primario", cx("min-h-12", !botonHoy && "min-[360px]:max-sm:col-span-2"))}>
          Ver
        </button>
        {botonHoy}
      </form>
    );
  }
  return (
    <p className="text-sm text-tenue">
      {historial ? `Del ${fechaCorta(historial.desde)} al ${fechaCorta(historial.hasta)}: desde tu primer movimiento hasta el último.` : "Todavía no tienes movimientos."}
    </p>
  );
}
