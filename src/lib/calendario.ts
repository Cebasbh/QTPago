// Calendario para elegir un día. Además de los días de un mes deja saltar por meses, años y décadas, para llegar a
// una fecha lejana sin pasar mes por mes. Aquí va lo que no depende de la pantalla: qué muestra cada vista, a dónde
// lleva pasar de página y qué casillas tiene.

import { aISO, nombrePeriodo, periodoDe, sumarMesesYM, type FechaISO, type Periodo } from "./fechas";
import { ANIO_MAXIMO, ANIO_MINIMO } from "./periodo-resumen";

/** Lo que se ve: los días de un mes, los meses de un año, los años de una década o las décadas de un siglo. */
export type VistaCalendario = "dias" | "meses" | "anios" | "decadas";

/**
 * Por vista: cuántos años abarca una página (la de días abarca un mes), a qué vista se sube al tocar el título, a
 * cuál se baja al elegir una casilla y cómo se llama la página, para nombrar las flechas («Década anterior»).
 */
export const VISTAS: Record<VistaCalendario, { anios: number; sube: VistaCalendario | null; baja: VistaCalendario | null; pagina: string }> = {
  dias: { anios: 0, sube: "meses", baja: null, pagina: "Mes" },
  meses: { anios: 1, sube: "anios", baja: "dias", pagina: "Año" },
  anios: { anios: 10, sube: "decadas", baja: "meses", pagina: "Década" },
  decadas: { anios: 100, sube: null, baja: "anios", pagina: "Siglo" },
};

const anioDe = (fecha: string) => Number(fecha.slice(0, 4));
const acotar = (anio: number) => Math.min(ANIO_MAXIMO, Math.max(ANIO_MINIMO, anio));
/** Primer año de la página de `tramo` años en la que cae `anio`: la década de 2026 empieza en 2020, y su siglo, en 2000. */
const inicioDe = (anio: number, tramo: number) => Math.floor(anio / tramo) * tramo;

/** Título de la página: «Noviembre 2026», «2026», «2020 – 2029» o «2000 – 2099». */
export function tituloCalendario(vista: VistaCalendario, mes: Periodo): string {
  const { anios } = VISTAS[vista];
  if (!anios) return nombrePeriodo(mes);
  const inicio = inicioDe(anioDe(mes), anios);
  return anios === 1 ? String(inicio) : `${inicio} – ${inicio + anios - 1}`;
}

/** El mes en el que queda el calendario al pasar `k` páginas, o null si esa página se sale de los años admitidos. */
export function pasarPagina(vista: VistaCalendario, mes: Periodo, k: number): Periodo | null {
  const { anios } = VISTAS[vista];
  if (!anios) {
    const { y, m } = sumarMesesYM(anioDe(mes), Number(mes.slice(5)), k);
    return y < ANIO_MINIMO || y > ANIO_MAXIMO ? null : periodoDe(aISO(y, m, 1));
  }
  const anio = anioDe(mes) + k * anios;
  const inicio = inicioDe(anio, anios);
  if (inicio + anios - 1 < ANIO_MINIMO || inicio > ANIO_MAXIMO) return null;
  return `${acotar(anio)}-${mes.slice(5)}`;
}

export interface CasillaCalendario {
  /** El mes en el que queda el calendario al elegirla. */
  destino: Periodo;
  texto: string;
  /** Cómo se lee en voz alta. */
  nombre: string;
  /** Contiene la fecha elegida. */
  elegida: boolean;
  /** Contiene el día de hoy. */
  actual: boolean;
  /** Es de la página de al lado (el año anterior a la década, la década siguiente al siglo): se ve atenuada. */
  vecina: boolean;
  /** Queda fuera de los años admitidos: no se puede elegir. */
  fuera: boolean;
}

/**
 * Las doce casillas de las vistas de meses, años y décadas. En las de años y décadas, la primera y la última son de
 * las páginas de al lado, como en los calendarios de escritorio.
 */
export function casillasCalendario(vista: Exclude<VistaCalendario, "dias">, mes: Periodo, elegido: FechaISO, hoy: FechaISO): CasillaCalendario[] {
  const anio = anioDe(mes);
  if (vista === "meses") {
    return Array.from({ length: 12 }, (_, i) => {
      const destino = periodoDe(aISO(anio, i + 1, 1));
      const actual = destino === periodoDe(hoy);
      const nombre = nombrePeriodo(destino);
      return { destino, texto: nombre.slice(0, 3), nombre: actual ? `${nombre}, mes actual` : nombre, elegida: destino === periodoDe(elegido), actual, vecina: false, fuera: false };
    });
  }
  // Los años de una década van de uno en uno; las décadas de un siglo, de diez en diez.
  const paso = VISTAS[vista].anios / 10;
  const inicio = inicioDe(anio, VISTAS[vista].anios);
  return Array.from({ length: 12 }, (_, i) => {
    const primero = inicio + (i - 1) * paso;
    const ultimo = primero + paso - 1;
    const contiene = (fecha: FechaISO) => anioDe(fecha) >= primero && anioDe(fecha) <= ultimo;
    const actual = contiene(hoy);
    const nombre = paso === 1 ? `Año ${primero}` : `Años ${primero} a ${ultimo}`;
    return {
      // Al elegir una década se conserva la última cifra del año que se veía: de 2026 a los noventa se llega a 1996.
      destino: `${acotar(primero + (anio % paso))}-${mes.slice(5)}`,
      texto: paso === 1 ? String(primero) : `${primero}–${ultimo}`,
      nombre: actual ? `${nombre}, ${paso === 1 ? "año actual" : "década actual"}` : nombre,
      elegida: contiene(elegido),
      actual,
      vecina: i === 0 || i === 11,
      fuera: ultimo < ANIO_MINIMO || primero > ANIO_MAXIMO,
    };
  });
}
