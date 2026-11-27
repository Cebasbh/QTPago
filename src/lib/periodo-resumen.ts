// Periodo que muestra la pantalla de inicio, leído de la dirección: un mes (?p=2026-11), un año (?p=2026), un rango de
// fechas (?desde=2026-10-15&hasta=2026-11-18) o todo el historial (?p=todo). Sin periodo, o con uno inválido, abre el
// mes actual. Si la dirección trae `p` y además fechas, manda `p`. Son funciones puras: reciben el día de hoy en Lima.
import { esFechaValida, esPeriodoValido, fechaCorta, nombrePeriodo, periodoDe, rangoPeriodo, type FechaISO, type Periodo } from "./fechas";

export type VistaResumen = "mes" | "anio" | "rango" | "todo";

export interface PeriodoResumen {
  vista: VistaResumen;
  /** El mes, solo en la vista de mes. */
  mes: Periodo | null;
  /** El año, solo en la vista de año. */
  anio: number | null;
  /** Primer y último día que entran; nulos en todo el historial. */
  desde: FechaISO | null;
  hasta: FechaISO | null;
  titulo: string;
  /** Si el periodo incluye el día de hoy; todo el historial siempre lo incluye. */
  contieneHoy: boolean;
}

type Parametro = string | string[] | undefined;
export interface ParametrosResumen {
  p?: Parametro;
  desde?: Parametro;
  hasta?: Parametro;
}

/** Años de cuatro cifras, como los meses (src/lib/fechas.ts, esPeriodoValido). */
export const ANIO_MINIMO = 1000;
export const ANIO_MAXIMO = 9999;
export const DIA_MINIMO: FechaISO = "1000-01-01";
export const DIA_MAXIMO: FechaISO = "9999-12-31";

export const hrefMes = (mes: Periodo) => `/?p=${mes}`;
export const hrefAnio = (anio: number) => `/?p=${anio}`;
export const hrefRango = (desde: FechaISO, hasta: FechaISO) => `/?desde=${desde}&hasta=${hasta}`;
export const HREF_TODO = "/?p=todo";

const texto = (v: Parametro) => (typeof v === "string" ? v : undefined);
const esAnio = (p: string) => /^[1-9]\d{3}$/.test(p);
/** Un día que existe, con un año de 1000 a 9999. */
const esDia = (f: string | undefined): f is FechaISO => !!f && esFechaValida(f) && f >= DIA_MINIMO;

function delMes(mes: Periodo, hoy: FechaISO): PeriodoResumen {
  const { desde, hasta } = rangoPeriodo(mes);
  return { vista: "mes", mes, anio: null, desde, hasta, titulo: nombrePeriodo(mes), contieneHoy: periodoDe(hoy) === mes };
}

function delAnio(anio: number, hoy: FechaISO): PeriodoResumen {
  return { vista: "anio", mes: null, anio, desde: `${anio}-01-01`, hasta: `${anio}-12-31`, titulo: `Año ${anio}`, contieneHoy: hoy.startsWith(`${anio}-`) };
}

function delRango(desde: FechaISO, hasta: FechaISO, hoy: FechaISO): PeriodoResumen {
  const titulo = desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`;
  return { vista: "rango", mes: null, anio: null, desde, hasta, titulo, contieneHoy: desde <= hoy && hoy <= hasta };
}

export function leerPeriodoResumen(parametros: ParametrosResumen, hoy: FechaISO): PeriodoResumen {
  const mesActual = delMes(periodoDe(hoy), hoy);
  if (parametros.p !== undefined) {
    const p = texto(parametros.p);
    if (p === "todo") return { vista: "todo", mes: null, anio: null, desde: null, hasta: null, titulo: "Todo el historial", contieneHoy: true };
    if (p !== undefined && esAnio(p)) return delAnio(Number(p), hoy);
    if (esPeriodoValido(p)) return delMes(p, hoy);
    return mesActual;
  }
  const desde = texto(parametros.desde);
  const hasta = texto(parametros.hasta);
  return esDia(desde) && esDia(hasta) && desde <= hasta ? delRango(desde, hasta, hoy) : mesActual;
}

export interface EnlacesPeriodo {
  mes: string;
  anio: string;
  rango: string;
  todo: string;
  /** Vuelve al periodo actual; nulo si ya se está en él. */
  hoy: string | null;
}

/**
 * Enlaces de las pestañas y del botón Hoy. Al cambiar de vista se conserva el periodo: si incluye el día de hoy, se abre
 * el mes o el año de hoy; si no, el de su primer día. Desde todo el historial, Rango propone del primer al último
 * movimiento (`historial`) o, sin movimientos, el mes actual.
 */
export function enlacesPeriodo(periodo: PeriodoResumen, hoy: FechaISO, historial?: { desde: FechaISO; hasta: FechaISO } | null): EnlacesPeriodo {
  const referencia = periodo.contieneHoy || !periodo.desde ? hoy : periodo.desde;
  const rango = periodo.desde && periodo.hasta ? { desde: periodo.desde, hasta: periodo.hasta } : (historial ?? rangoPeriodo(periodoDe(hoy)));
  return {
    mes: hrefMes(periodo.mes ?? periodoDe(referencia)),
    anio: hrefAnio(periodo.anio ?? Number(referencia.slice(0, 4))),
    rango: hrefRango(rango.desde, rango.hasta),
    todo: HREF_TODO,
    hoy: periodo.contieneHoy ? null : periodo.vista === "anio" ? hrefAnio(Number(hoy.slice(0, 4))) : "/",
  };
}
