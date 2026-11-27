"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { cx } from "@/components/ui";
import { nombrePeriodo, type Periodo } from "@/lib/fechas";
import { ANIO_MAXIMO, ANIO_MINIMO, hrefMes } from "@/lib/periodo-resumen";

const p2 = (n: number) => String(n).padStart(2, "0");

/** Abreviatura del mes; mientras llega su resumen gira un indicador en su lugar (la casilla mide lo mismo). */
function TextoMes({ texto }: { texto: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 data-cargando className="size-4 animate-spin" aria-hidden /> : texto;
}

/**
 * Los 12 meses de un año como enlaces a su resumen; marca el mes que se está viendo y el de hoy.
 * `alElegir` recibe el mes que se tocó.
 */
export function PanelMeses({ anio, mes, mesHoy, alElegir }: { anio: number; mes: Periodo; mesHoy: Periodo; alElegir?: (elegido: Periodo) => void }) {
  return (
    <ul className="grid grid-cols-4 gap-1.5">
      {Array.from({ length: 12 }, (_, i) => {
        const periodo = `${anio}-${p2(i + 1)}`;
        const nombre = nombrePeriodo(periodo);
        const elegido = periodo === mes;
        const actual = periodo === mesHoy;
        return (
          <li key={periodo}>
            <Link
              href={hrefMes(periodo)}
              prefetch={false}
              onClick={alElegir && (() => alElegir(periodo))}
              aria-label={actual ? `${nombre}, mes actual` : nombre}
              aria-current={elegido ? "page" : undefined}
              className={cx(
                "flex h-11 items-center justify-center rounded-xl text-sm transition-colors",
                elegido ? "bg-marca-700 font-semibold text-zinc-950" : "bg-superficie-2 text-texto-2 hover:bg-superficie-3 hover:text-texto",
                actual && !elegido && "ring-1 ring-marca-600 ring-inset",
              )}
            >
              <TextoMes texto={nombre.slice(0, 3)} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Botón con un calendario de meses para saltar a cualquier mes sin pasar mes por mes. Abre los meses del año que se
 * está viendo y con las flechas se cambia de año. Se cierra con Escape, al pulsar fuera o cuando llega el resumen del
 * mes elegido: mientras tanto sigue abierto, con el mes que se tocó avisando de la carga.
 * El panel se ubica respecto del contenedor con `relative` más cercano (la fila del selector).
 */
export function CalendarioMeses({ mes, mesHoy }: { mes: Periodo; mesHoy: Periodo }) {
  // Se guarda para qué mes se abrió: cuando llega otro mes deja de coincidir y el calendario queda cerrado.
  const [abiertoEn, setAbiertoEn] = useState<Periodo | null>(null);
  const abierto = abiertoEn === mes;
  const [anio, setAnio] = useState(() => Number(mes.slice(0, 4)));
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return;
    const alPulsarFuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbiertoEn(null);
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbiertoEn(null);
    };
    document.addEventListener("pointerdown", alPulsarFuera);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", alPulsarFuera);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  const flecha = "flex size-11 shrink-0 items-center justify-center rounded-full text-tenue hover:bg-superficie-3 disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div ref={caja}>
      <button
        type="button"
        aria-label="Elegir mes en el calendario"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => {
          setAnio(Number(mes.slice(0, 4)));
          setAbiertoEn(abierto ? null : mes);
        }}
        className={cx(
          "flex size-11 shrink-0 items-center justify-center rounded-xl bg-superficie text-tenue ring-1 ring-borde transition-colors hover:text-texto",
          abierto && "text-texto ring-marca-600",
        )}
      >
        <CalendarDays className="size-5" aria-hidden />
      </button>
      {abierto && (
        <div
          id={id}
          role="group"
          aria-label="Calendario de meses"
          className="emergente absolute inset-x-0 top-full z-20 mt-2 rounded-2xl border border-borde-2 bg-superficie p-3 shadow-emergente sm:right-auto sm:w-80"
        >
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Año anterior" disabled={anio <= ANIO_MINIMO} onClick={() => setAnio((a) => a - 1)} className={flecha}>
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <span className="font-semibold text-texto num">{anio}</span>
            <button type="button" aria-label="Año siguiente" disabled={anio >= ANIO_MAXIMO} onClick={() => setAnio((a) => a + 1)} className={flecha}>
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
          {/* El mes que ya se está viendo no trae pantalla nueva que esperar: el calendario se cierra al tocarlo. */}
          <PanelMeses anio={anio} mes={mes} mesHoy={mesHoy} alElegir={(elegido) => elegido === mes && setAbiertoEn(null)} />
        </div>
      )}
    </div>
  );
}
