"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays } from "lucide-react";
import { fechaCorta, formatearFechaTecleada, leerFechaTecleada, type FechaISO } from "@/lib/fechas";
import { DIA_MAXIMO, DIA_MINIMO } from "@/lib/periodo-resumen";
import { CalendarioDias, type Extremo, type Rango } from "./calendario-dias";

const ROTULO = { desde: "Desde", hasta: "Hasta" } as const;
const CALENDARIO = { desde: "Abrir el calendario de la fecha inicial", hasta: "Abrir el calendario de la fecha final" } as const;

/** El día que dice lo tecleado, si es uno que el resumen admite. */
function diaTecleado(texto: string): FechaISO | null {
  const dia = leerFechaTecleada(texto);
  return dia && dia >= DIA_MINIMO && dia <= DIA_MAXIMO ? dia : null;
}

const sinCambios = () => () => {};
/** `false` en el servidor y en el primer pintado; `true` cuando el JavaScript de la página ya corre en el navegador. */
const useConJavaScript = () =>
  useSyncExternalStore(
    sinCambios,
    () => true,
    () => false,
  );

/**
 * Las dos fechas del rango del resumen, dentro de su formulario GET.
 * Sin JavaScript son los campos de fecha del navegador, que abre su propio calendario. Con JavaScript cada fecha se
 * puede teclear con números (día, mes y año; las barras se ponen solas) o elegir en un calendario con el estilo de la
 * app, igual en el celular y en la computadora. La fecha viaja en un campo oculto con el mismo nombre, así que el
 * formulario envía lo mismo en los dos casos.
 */
export function RangoFechas({ desde, hasta, hoy }: Rango & { hoy: FechaISO }) {
  const conJavaScript = useConJavaScript();
  const [rango, setRango] = useState<Rango>({ desde, hasta });
  const [abierto, setAbierto] = useState<Extremo | null>(null);
  const elegir = (extremo: Extremo, dia: FechaISO) => {
    // El rango nunca queda al revés: si la fecha elegida cruza a la otra, la otra la acompaña.
    setRango((r) => (extremo === "desde" ? { desde: dia, hasta: dia > r.hasta ? dia : r.hasta } : { desde: dia < r.desde ? dia : r.desde, hasta: dia }));
    setAbierto(null);
  };
  return (["desde", "hasta"] as const).map((extremo) =>
    conJavaScript ? (
      <CampoFecha key={extremo} extremo={extremo} rango={rango} hoy={hoy} abierto={abierto === extremo} fijarAbierto={setAbierto} alElegir={elegir} />
    ) : (
      <label key={extremo} className="grid min-w-0 gap-1 text-xs text-tenue sm:w-40">
        {ROTULO[extremo]}
        <input type="date" name={extremo} required min={DIA_MINIMO} max={DIA_MAXIMO} defaultValue={rango[extremo]} className="campo min-w-0" />
      </label>
    ),
  );
}

/**
 * Una fecha del rango: el campo donde se teclea y el botón que abre su calendario (se cierra con Escape, al pulsar
 * fuera o al volver al campo para escribir). Lo tecleado vale al salir del campo o al pulsar Intro, no a cada tecla:
 * así una fecha a medio corregir no mueve la otra. Si quedó a medias o no existe, al salir vuelve la última fecha
 * buena, y con Intro no se envía el formulario.
 */
function CampoFecha({
  extremo,
  rango,
  hoy,
  abierto,
  fijarAbierto,
  alElegir,
}: {
  extremo: Extremo;
  rango: Rango;
  hoy: FechaISO;
  abierto: boolean;
  fijarAbierto: (extremo: Extremo | null) => void;
  alElegir: (extremo: Extremo, dia: FechaISO) => void;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();
  // Lo que se está tecleando. Mientras no se escribe es null y el campo muestra la fecha del rango.
  const [borrador, setBorrador] = useState<string | null>(null);
  // Se pulsó Intro con una fecha a medias o que no existe.
  const [rechazada, setRechazada] = useState(false);
  const tecleado = borrador === null ? null : diaTecleado(borrador);
  const sinFecha = borrador !== null && !tecleado;

  useEffect(() => {
    if (!abierto) return;
    const alPulsarFuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) fijarAbierto(null);
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      fijarAbierto(null);
      boton.current?.focus();
    };
    document.addEventListener("pointerdown", alPulsarFuera);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", alPulsarFuera);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto, fijarAbierto]);

  const alEscribir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const crudo = e.target.value;
    const borrando = (e.nativeEvent as InputEvent).inputType?.startsWith("delete");
    // Las barras se ponen solas al escribir al final; al borrar o al corregir en medio, el texto queda como se dejó.
    setBorrador(!borrando && e.target.selectionStart === crudo.length ? formatearFechaTecleada(crudo) : crudo.replace(/[^\d/\-. ]/g, "").slice(0, 10));
    setRechazada(false);
  };
  /** Da por buena la fecha tecleada, si lo es, y el campo vuelve a mostrar la del rango. */
  const confirmar = () => {
    if (tecleado) alElegir(extremo, tecleado);
    setBorrador(null);
    setRechazada(false);
  };

  return (
    // En el celular el calendario se ubica respecto de la fila del selector y ocupa su ancho; desde `sm`, bajo su fecha.
    <div ref={caja} className="grid min-w-0 gap-1 text-xs text-tenue sm:relative sm:w-40">
      <label htmlFor={`${id}-fecha`}>{ROTULO[extremo]}</label>
      <input type="hidden" name={extremo} value={rango[extremo]} />
      <div className="relative">
        {/* Teclado de números en el celular. Al entrar se selecciona la fecha entera: lo que se teclea la reemplaza. */}
        <input
          id={`${id}-fecha`}
          type="text"
          inputMode="numeric"
          enterKeyHint="go"
          autoComplete="off"
          placeholder="dd/mm/aaaa"
          maxLength={10}
          value={borrador ?? fechaCorta(rango[extremo])}
          aria-invalid={rechazada || (sinFecha && borrador?.length === 10) || undefined}
          data-abierto={abierto || undefined}
          onFocus={(e) => {
            e.target.select();
            if (abierto) fijarAbierto(null);
          }}
          onChange={alEscribir}
          onBlur={confirmar}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Con una fecha buena, Intro la confirma y el formulario se envía con ella; si no, no se envía.
            if (!sinFecha) return confirmar();
            e.preventDefault();
            setRechazada(true);
          }}
          className="campo num min-w-0 pr-11!"
        />
        <button
          ref={boton}
          type="button"
          aria-label={CALENDARIO[extremo]}
          aria-haspopup="dialog"
          aria-expanded={abierto}
          aria-controls={abierto ? `${id}-calendario` : undefined}
          onClick={() => fijarAbierto(abierto ? null : extremo)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-tenue transition-colors hover:text-texto"
        >
          <CalendarDays className="size-4" aria-hidden />
        </button>
      </div>
      {abierto && (
        <CalendarioDias
          id={`${id}-calendario`}
          extremo={extremo}
          rango={rango}
          hoy={hoy}
          alElegir={(dia) => {
            alElegir(extremo, dia);
            boton.current?.focus();
          }}
        />
      )}
    </div>
  );
}
