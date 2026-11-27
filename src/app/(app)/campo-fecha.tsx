"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays } from "lucide-react";
import { fechaCorta, formatearFechaTecleada, leerFechaTecleada, type FechaISO } from "@/lib/fechas";
import { FECHA_MAXIMA_MOVIMIENTO, FECHA_MINIMA_MOVIMIENTO } from "@/lib/movimientos";
import { CalendarioDias } from "./calendario-dias";

const sinCambios = () => () => {};
/** `false` en el servidor y en el primer pintado; `true` cuando el JavaScript de la página ya corre en el navegador. */
const useConJavaScript = () =>
  useSyncExternalStore(
    sinCambios,
    () => true,
    () => false,
  );

/** El día que dice lo tecleado, si existe y está dentro de los que admite un movimiento. */
function diaTecleado(texto: string): FechaISO | null {
  const dia = leerFechaTecleada(texto);
  return dia && dia >= FECHA_MINIMA_MOVIMIENTO && dia <= FECHA_MAXIMA_MOVIMIENTO ? dia : null;
}

/**
 * Una fecha de un formulario con el calendario de la app (el mismo del resumen). Se teclea con números (las barras
 * se ponen solas) o se elige en el calendario, que se cierra con Escape o al pulsar fuera. Lo tecleado vale al salir
 * del campo o con Intro; si quedó a medias, vuelve la última fecha buena y Intro no envía el formulario.
 * La fecha viaja en un campo oculto con `name`, así que el servidor recibe siempre AAAA-MM-DD. Sin JavaScript es el
 * campo de fecha del navegador, con el mismo nombre.
 */
export function CampoFecha({
  name,
  etiqueta,
  valor,
  alCambiar,
  hoy,
  required,
  disabled,
}: {
  name: string;
  etiqueta: string;
  valor: FechaISO;
  alCambiar: (dia: FechaISO) => void;
  hoy: FechaISO;
  required?: boolean;
  disabled?: boolean;
}) {
  const conJavaScript = useConJavaScript();
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState<string | null>(null);
  const [rechazada, setRechazada] = useState(false);
  const tecleado = borrador === null ? null : diaTecleado(borrador);
  const sinFecha = borrador !== null && !tecleado;

  useEffect(() => {
    if (!abierto) return;
    const alPulsarFuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener("pointerdown", alPulsarFuera);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", alPulsarFuera);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  if (!conJavaScript) {
    return (
      <div className="space-y-1.5">
        <label htmlFor={`${id}-fecha`} className="block text-sm font-medium text-texto-2">
          {etiqueta}
        </label>
        <input
          id={`${id}-fecha`}
          type="date"
          name={name}
          required={required}
          disabled={disabled}
          min={FECHA_MINIMA_MOVIMIENTO}
          max={FECHA_MAXIMA_MOVIMIENTO}
          defaultValue={valor}
          className="campo"
        />
      </div>
    );
  }

  const confirmar = () => {
    if (tecleado) alCambiar(tecleado);
    setBorrador(null);
    setRechazada(false);
  };

  return (
    <div ref={caja} className="relative space-y-1.5">
      <label htmlFor={`${id}-fecha`} className="block text-sm font-medium text-texto-2">
        {etiqueta}
      </label>
      {!disabled && <input type="hidden" name={name} value={valor} />}
      <div className="relative">
        <input
          id={`${id}-fecha`}
          type="text"
          inputMode="numeric"
          enterKeyHint="next"
          autoComplete="off"
          placeholder="dd/mm/aaaa"
          maxLength={10}
          required={required}
          disabled={disabled}
          value={borrador ?? fechaCorta(valor)}
          aria-invalid={rechazada || (sinFecha && borrador?.length === 10) || undefined}
          data-abierto={abierto || undefined}
          onFocus={(e) => {
            e.target.select();
            setAbierto(false);
          }}
          onChange={(e) => {
            const crudo = e.target.value;
            const borrando = (e.nativeEvent as InputEvent).inputType?.startsWith("delete");
            setBorrador(
              !borrando && e.target.selectionStart === crudo.length ? formatearFechaTecleada(crudo) : crudo.replace(/[^\d/\-. ]/g, "").slice(0, 10),
            );
            setRechazada(false);
          }}
          onBlur={confirmar}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (!sinFecha) return confirmar();
            e.preventDefault();
            setRechazada(true);
          }}
          className="campo num pr-11!"
        />
        <button
          ref={boton}
          type="button"
          disabled={disabled}
          aria-label={`Abrir el calendario: ${etiqueta.toLowerCase()}`}
          aria-haspopup="dialog"
          aria-expanded={abierto}
          aria-controls={abierto ? `${id}-calendario` : undefined}
          onClick={() => setAbierto(!abierto)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-tenue transition-colors hover:text-texto disabled:opacity-50"
        >
          <CalendarDays className="size-4" aria-hidden />
        </button>
      </div>
      {abierto && (
        <CalendarioDias
          id={`${id}-calendario`}
          extremo="desde"
          rango={{ desde: valor, hasta: valor }}
          hoy={hoy}
          etiqueta={`Elegir ${etiqueta.toLowerCase()}`}
          alElegir={(dia) => {
            if (dia >= FECHA_MINIMA_MOVIMIENTO && dia <= FECHA_MAXIMA_MOVIMIENTO) alCambiar(dia);
            setAbierto(false);
            boton.current?.focus();
          }}
        />
      )}
    </div>
  );
}
