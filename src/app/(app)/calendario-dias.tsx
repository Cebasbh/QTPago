"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cx } from "@/components/ui";
import { casillasCalendario, pasarPagina, tituloCalendario, VISTAS, type CasillaCalendario, type VistaCalendario } from "@/lib/calendario";
import { diaSemana, esFechaValida, fechaEnPeriodo, fechaLarga, periodoDe, semanasDelMes, sumarDias, sumarMeses, type FechaISO, type Periodo } from "@/lib/fechas";
import { DIA_MAXIMO, DIA_MINIMO } from "@/lib/periodo-resumen";

export type Extremo = "desde" | "hasta";
export interface Rango {
  desde: FechaISO;
  hasta: FechaISO;
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/** Días que avanza o retrocede cada flecha del teclado en la vista de días. */
const PASOS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
/** Casillas que avanza o retrocede cada flecha del teclado en las vistas de meses, años y décadas (tres por fila). */
const PASOS_CASILLA: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
/** Alto de una casilla de día: 44 px; 40 px en los celulares más angostos, para que entren las siete columnas. */
const ALTO = "h-10 min-[360px]:h-11";
/**
 * Alto de la rejilla de días (la fila de iniciales, seis semanas y sus separaciones). Las vistas de meses, años y
 * décadas miden lo mismo, así que el calendario no cambia de tamaño al pasar de una a otra.
 */
const ALTO_REJILLA = "h-73 min-[360px]:h-79";
/** Lo que hay que deslizar, en px, para pasar de página; un gesto más corto pero rápido también pasa. */
const DESLIZAR = 48;
/** Lo que hace el título en cada vista, para quien lo oye en vez de verlo. */
const SUBIR: Record<VistaCalendario, string> = { dias: "elegir otro mes", meses: "elegir otro año", anios: "elegir otra década", decadas: "" };

const CASILLA = "grid w-full place-items-center rounded-xl transition-colors num";
const ELEGIDA = "bg-marca-700 font-semibold text-zinc-950";
const DE_HOY = "ring-1 ring-marca-600 ring-inset";

/**
 * Calendario para elegir un día. Abre en el mes de la fecha y marca los dos extremos del rango, los días que quedan
 * entre ellos y el día de hoy.
 * Para llegar lejos sin pasar mes por mes, el título sube de vista: de los días a los meses del año, de ahí a los
 * años de la década y a las décadas del siglo; elegir una casilla vuelve a bajar. En cualquier vista se pasa de
 * página con las flechas o deslizando la rejilla hacia un lado.
 * Con el teclado, en los días: las flechas mueven de día en día y de semana en semana, Inicio y Fin van a los
 * extremos de la semana, y RePág y AvPág cambian de mes. En las otras vistas, las flechas mueven entre casillas.
 */
export function CalendarioDias({
  id,
  extremo,
  rango,
  hoy,
  alElegir,
  etiqueta,
}: {
  id: string;
  extremo: Extremo;
  rango: Rango;
  hoy: FechaISO;
  alElegir: (dia: FechaISO) => void;
  /** Nombre del diálogo para quien lo oye; por defecto dice qué extremo del rango se elige. */
  etiqueta?: string;
}) {
  const valor = rango[extremo];
  const [vista, setVista] = useState<VistaCalendario>("dias");
  // El mes que se ve; en las otras vistas dice además en qué año, década o siglo está la página.
  const [mes, setMes] = useState<Periodo>(() => periodoDe(valor));
  const [foco, setFoco] = useState<FechaISO>(valor);
  // Por dónde entra la página recién pintada: desde un lado al pasar de página, o acercándose al cambiar de vista.
  const [desde, setDesde] = useState<"izquierda" | "derecha" | "vista" | null>(null);
  const pagina = useRef<HTMLDivElement>(null);
  const gesto = useRef<{ id: number; x: number; y: number; t: number; activo: boolean } | null>(null);
  // El día al que llega el tabulador: el del foco o, si se pasó de mes sin el teclado, el día 1 del que se ve.
  const tabulable = periodoDe(foco) === mes ? foco : `${mes}-01`;

  // Al abrir y al cambiar de vista, el foco entra en la casilla elegida; en la vista de días sigue además al teclado.
  useEffect(() => {
    pagina.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [foco, vista]);

  /** Pasa `k` páginas en la vista actual. Devuelve false si no hay más páginas hacia ese lado. */
  const pasar = (k: number) => {
    const destino = pasarPagina(vista, mes, k);
    if (!destino) return false;
    setMes(destino);
    setDesde(k > 0 ? "derecha" : "izquierda");
    return true;
  };
  const cambiarVista = (nueva: VistaCalendario, destino: Periodo) => {
    // Al volver a los días, el foco queda en el mismo día del mes elegido (o en el último, si ese mes es más corto).
    if (nueva === "dias") setFoco(fechaEnPeriodo(destino, Number(foco.slice(8))));
    setVista(nueva);
    setMes(destino);
    setDesde("vista");
  };

  const alTeclearDias = (e: React.KeyboardEvent) => {
    let dia: FechaISO | null = null;
    if (PASOS[e.key]) dia = sumarDias(tabulable, PASOS[e.key]);
    else if (e.key === "PageUp" || e.key === "PageDown") dia = sumarMeses(tabulable, e.key === "PageUp" ? -1 : 1);
    else if (e.key === "Home") dia = sumarDias(tabulable, -diaSemana(tabulable));
    else if (e.key === "End") dia = sumarDias(tabulable, 6 - diaSemana(tabulable));
    if (!dia) return;
    e.preventDefault();
    if (!esFechaValida(dia) || dia < DIA_MINIMO || dia > DIA_MAXIMO) return;
    if (periodoDe(dia) !== mes) setDesde(dia > tabulable ? "derecha" : "izquierda");
    setFoco(dia);
    setMes(periodoDe(dia));
  };

  // Deslizar la rejilla hacia un lado pasa de página. Mientras tanto la página sigue al dedo, salvo que el sistema
  // haya pedido menos movimiento. Solo cambian `translate` y `opacity`.
  const alBajar = (e: React.PointerEvent) => {
    gesto.current = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, activo: false } : null;
  };
  const alMover = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.activo) {
      const apretado = (e.buttons & 1) === 1;
      if (apretado && Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      // Sin el botón apretado no hay arrastre (el ratón se soltó fuera de la rejilla), y un gesto vertical es
      // desplazar la pantalla: se suelta.
      if (!apretado || Math.abs(dy) > Math.abs(dx)) {
        gesto.current = null;
        return;
      }
      g.activo = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const hoja = pagina.current;
    if (!hoja || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    hoja.style.transition = "none";
    hoja.style.translate = `${dx}px`;
    hoja.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / hoja.offsetWidth));
  };
  const alSoltar = (e: React.PointerEvent) => {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.activo || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const rapido = Math.abs(dx) / Math.max(1, e.timeStamp - g.t) > 0.5;
    // Hacia la izquierda se avanza, como al pasar la hoja de un calendario; la página nueva entra por ese lado.
    if (e.type === "pointerup" && (Math.abs(dx) >= DESLIZAR || rapido) && pasar(dx < 0 ? 1 : -1)) return;
    // No llegó a pasar de página, o no hay más hacia ese lado: la que estaba vuelve a su sitio.
    const hoja = pagina.current;
    if (!hoja) return;
    hoja.style.transition = "translate 0.2s, opacity 0.2s";
    hoja.style.translate = "";
    hoja.style.opacity = "";
  };

  const { sube, baja, pagina: nombrePagina } = VISTAS[vista];
  const titulo = tituloCalendario(vista, mes);
  const flecha = "grid size-11 shrink-0 place-items-center rounded-full text-tenue hover:bg-superficie-3 hover:text-texto disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div
      id={id}
      role="dialog"
      aria-label={etiqueta ?? (extremo === "desde" ? "Elegir la fecha inicial" : "Elegir la fecha final")}
      className="emergente absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-borde-2 bg-superficie p-3 text-sm text-texto shadow-emergente sm:right-auto sm:w-80"
    >
      <div className="mb-1 flex items-center justify-between">
        <button type="button" aria-label={`${nombrePagina} anterior`} disabled={!pasarPagina(vista, mes, -1)} onClick={() => pasar(-1)} className={flecha}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          disabled={!sube}
          aria-label={sube ? `${titulo}, ${SUBIR[vista]}` : undefined}
          onClick={() => sube && cambiarVista(sube, mes)}
          className="flex min-h-11 items-center gap-1 rounded-lg px-3 font-semibold transition-colors hover:bg-superficie-3 disabled:hover:bg-transparent"
        >
          <span id={`${id}-mes`} aria-live="polite" className="num">
            {titulo}
          </span>
          {sube && <ChevronDown className="size-4 text-tenue" aria-hidden />}
        </button>
        <button type="button" aria-label={`${nombrePagina} siguiente`} disabled={!pasarPagina(vista, mes, 1)} onClick={() => pasar(1)} className={flecha}>
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>
      {/* `data-deslizable` avisa al menú lateral de que aquí un arrastre desde el borde no lo saca: pasa de página. */}
      <div data-deslizable className="touch-pan-y select-none" onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar}>
        {/* La clave vuelve a montar la página al cambiar: así entra con su movimiento y no arrastra el del dedo. */}
        <div key={`${vista} ${mes}`} ref={pagina} data-desde={desde ?? undefined} className="pagina-calendario">
          {vista === "dias" ? (
            <RejillaDias id={id} mes={mes} rango={rango} valor={valor} hoy={hoy} tabulable={tabulable} alTeclear={alTeclearDias} alElegir={alElegir} />
          ) : (
            <RejillaCasillas id={id} casillas={casillasCalendario(vista, mes, valor, hoy)} alElegir={(destino) => baja && cambiarVista(baja, destino)} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Los días del mes, en semanas de domingo a sábado. */
function RejillaDias({
  id,
  mes,
  rango,
  valor,
  hoy,
  tabulable,
  alTeclear,
  alElegir,
}: {
  id: string;
  mes: Periodo;
  rango: Rango;
  valor: FechaISO;
  hoy: FechaISO;
  tabulable: FechaISO;
  alTeclear: (e: React.KeyboardEvent) => void;
  alElegir: (dia: FechaISO) => void;
}) {
  const semanas = semanasDelMes(mes);
  return (
    <table role="grid" aria-labelledby={`${id}-mes`} className="w-full table-fixed border-separate border-spacing-1">
      <thead>
        <tr>
          {DIAS.map((nombre) => (
            <th key={nombre} scope="col" abbr={nombre} className="pb-1 text-xs font-medium text-apagado">
              {nombre[0].toUpperCase()}
            </th>
          ))}
        </tr>
      </thead>
      <tbody onKeyDown={alTeclear}>
        {semanas.map((semana, i) => (
          <tr key={i}>
            {semana.map((dia, j) => {
              if (!dia) return <td key={j} />;
              const extremoDelRango = dia === rango.desde || dia === rango.hasta;
              const dentroDelRango = dia > rango.desde && dia < rango.hasta;
              return (
                <td key={j} className="p-0">
                  <button
                    type="button"
                    data-dia={dia}
                    tabIndex={dia === tabulable ? 0 : -1}
                    aria-label={`${DIAS[j]} ${fechaLarga(dia)}${dia === hoy ? ", hoy" : ""}`}
                    aria-pressed={dia === valor}
                    aria-current={dia === hoy ? "date" : undefined}
                    onClick={() => alElegir(dia)}
                    className={cx(
                      CASILLA,
                      ALTO,
                      extremoDelRango ? ELEGIDA : dentroDelRango ? "bg-marca-50 text-texto" : "text-texto-2 hover:bg-superficie-3 hover:text-texto",
                      dia === hoy && !extremoDelRango && DE_HOY,
                    )}
                  >
                    {Number(dia.slice(8))}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
        {/* Los meses de cuatro o cinco semanas ocupan lo mismo que los de seis: el calendario no cambia de alto al pasar de mes. */}
        {Array.from({ length: 6 - semanas.length }, (_, i) => (
          <tr key={`hueco-${i}`} aria-hidden>
            <td colSpan={7} className={ALTO} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Las doce casillas de una vista de meses, años o décadas, en cuatro filas de tres. */
function RejillaCasillas({ id, casillas, alElegir }: { id: string; casillas: CasillaCalendario[]; alElegir: (destino: Periodo) => void }) {
  // Al tabulador le toca la casilla elegida o, si no está en esta página, la primera que se puede elegir.
  const elegida = casillas.findIndex((c) => c.elegida && !c.fuera);
  const tabulable = elegida >= 0 ? elegida : casillas.findIndex((c) => !c.fuera && !c.vecina);
  const alTeclear = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const paso = PASOS_CASILLA[e.key];
    if (!paso) return;
    e.preventDefault();
    const botones = [...e.currentTarget.querySelectorAll("button")];
    const destino = botones[botones.indexOf(document.activeElement as HTMLButtonElement) + paso];
    if (destino && !destino.disabled) destino.focus();
  };
  return (
    <div role="group" aria-labelledby={`${id}-mes`} onKeyDown={alTeclear} className={cx("grid grid-cols-3 grid-rows-4 gap-1 p-1", ALTO_REJILLA)}>
      {casillas.map((casilla, i) => (
        <button
          key={i}
          type="button"
          disabled={casilla.fuera}
          tabIndex={i === tabulable ? 0 : -1}
          aria-label={casilla.nombre}
          aria-pressed={casilla.elegida}
          aria-current={casilla.actual ? "date" : undefined}
          onClick={() => alElegir(casilla.destino)}
          className={cx(
            CASILLA,
            "disabled:opacity-40",
            casilla.elegida ? ELEGIDA : cx(casilla.vecina ? "text-apagado" : "text-texto-2", "hover:bg-superficie-3 hover:text-texto"),
            casilla.actual && !casilla.elegida && DE_HOY,
          )}
        >
          {casilla.texto}
        </button>
      ))}
    </div>
  );
}
