// Capa única de fechas (acta, riesgo 4). Todas las fechas de negocio son
// strings ISO 'YYYY-MM-DD' interpretadas en America/Lima (UTC-5, sin horario de verano).
// Nunca se usa `new Date('YYYY-MM-DD')` para lógica: se opera sobre año/mes/día.

export const ZONA = "America/Lima";

export type FechaISO = string; // 'YYYY-MM-DD'
export type Periodo = string; // 'YYYY-MM'

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function partes(fecha: FechaISO): { y: number; m: number; d: number } {
  const r = RE_FECHA.exec(fecha);
  if (!r) throw new Error(`Fecha inválida: ${fecha}`);
  return { y: Number(r[1]), m: Number(r[2]), d: Number(r[3]) };
}

const p2 = (n: number) => String(n).padStart(2, "0");

export function aISO(y: number, m: number, d: number): FechaISO {
  return `${y}-${p2(m)}-${p2(d)}`;
}

export function esFechaValida(fecha: string): boolean {
  const r = RE_FECHA.exec(fecha);
  if (!r) return false;
  const { y, m, d } = partes(fecha);
  return m >= 1 && m <= 12 && d >= 1 && d <= diasDelMes(y, m);
}

export function diasDelMes(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Hoy en Lima, independiente de la zona del servidor o del navegador. */
export function hoyLima(ahora: Date = new Date()): FechaISO {
  // en-CA formatea como YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

export function periodoDe(fecha: FechaISO): Periodo {
  return fecha.slice(0, 7);
}

/** Fecha del día `dia` en el mes (y, m), recortada al último día del mes. */
export function fechaEnMes(y: number, m: number, dia: number): FechaISO {
  return aISO(y, m, Math.min(dia, diasDelMes(y, m)));
}

export function fechaEnPeriodo(periodo: Periodo, dia: number): FechaISO {
  const [y, m] = periodo.split("-").map(Number);
  return fechaEnMes(y, m, dia);
}

/** Suma meses a (y, m) y devuelve el nuevo (y, m). */
export function sumarMesesYM(y: number, m: number, k: number): { y: number; m: number } {
  const total = y * 12 + (m - 1) + k;
  return { y: Math.floor(total / 12), m: (total % 12) + 1 };
}

/** Suma `k` meses manteniendo el día `dia` (recortado a fin de mes). */
export function sumarMeses(fecha: FechaISO, k: number, dia?: number): FechaISO {
  const { y, m, d } = partes(fecha);
  const n = sumarMesesYM(y, m, k);
  return fechaEnMes(n.y, n.m, dia ?? d);
}

export function sumarDias(fecha: FechaISO, k: number): FechaISO {
  const { y, m, d } = partes(fecha);
  const t = new Date(Date.UTC(y, m - 1, d + k));
  return aISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function diferenciaDias(desde: FechaISO, hasta: FechaISO): number {
  const a = partes(desde);
  const b = partes(hasta);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export function sumarPeriodo(periodo: Periodo, k: number): Periodo {
  const [y, m] = periodo.split("-").map(Number);
  const n = sumarMesesYM(y, m, k);
  return `${n.y}-${p2(n.m)}`;
}

export function rangoPeriodo(periodo: Periodo): { desde: FechaISO; hasta: FechaISO } {
  const [y, m] = periodo.split("-").map(Number);
  return { desde: aISO(y, m, 1), hasta: aISO(y, m, diasDelMes(y, m)) };
}

/**
 * Mes 'YYYY-MM' con un año de cuatro cifras (1000 a 9999). Un año menor no es una fecha que Postgres lea igual que
 * la app: '0000-01' termina en un error del servidor y '0001-01' se consultaría como 2001.
 */
export function esPeriodoValido(p: string | undefined | null): p is Periodo {
  return !!p && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(p);
}

/**
 * Fecha de pago de la primera cuota de una compra con tarjeta.
 * La compra entra al estado de cuenta del próximo corte (inclusive el día de corte);
 * se paga en el primer `diaPago` posterior a ese corte.
 */
export function primeraFechaPago(fechaCompra: FechaISO, diaCorte: number, diaPago: number): FechaISO {
  const { y, m } = partes(fechaCompra);
  let corte = fechaEnMes(y, m, diaCorte);
  if (fechaCompra > corte) {
    const n = sumarMesesYM(y, m, 1);
    corte = fechaEnMes(n.y, n.m, diaCorte);
  }
  const c = partes(corte);
  let pago = fechaEnMes(c.y, c.m, diaPago);
  if (pago <= corte) {
    const n = sumarMesesYM(c.y, c.m, 1);
    pago = fechaEnMes(n.y, n.m, diaPago);
  }
  return pago;
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre",
];

export function nombrePeriodo(periodo: Periodo): string {
  const [y, m] = periodo.split("-").map(Number);
  const nombre = MESES[m - 1];
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${y}`;
}

export function fechaCorta(fecha: FechaISO): string {
  const { y, m, d } = partes(fecha);
  return `${p2(d)}/${p2(m)}/${y}`;
}

export function fechaDiaMes(fecha: FechaISO): string {
  const { m, d } = partes(fecha);
  return `${d} ${MESES[m - 1].slice(0, 3)}`;
}

/** «15 de octubre de 2026»: la fecha como se lee en voz alta. */
export function fechaLarga(fecha: FechaISO): string {
  const { y, m, d } = partes(fecha);
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

/**
 * Fecha escrita a mano como «día/mes/año». El día y el mes pueden ir con una o dos cifras, separados por barra, guion,
 * punto o espacio; también valen las ocho cifras seguidas («15102026»). El año va siempre con cuatro cifras.
 * Devuelve null si lo escrito no es un día del calendario.
 */
export function leerFechaTecleada(texto: string): FechaISO | null {
  const limpio = texto.trim();
  const r = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})$/.exec(limpio) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(limpio);
  if (!r) return null;
  const fecha = aISO(Number(r[3]), Number(r[2]), Number(r[1]));
  return esFechaValida(fecha) ? fecha : null;
}

/**
 * Da forma de fecha a lo que se va tecleando: deja solo las cifras y pone las barras («15102026» → «15/10/2026»),
 * para escribir con el teclado numérico del celular, que no trae la barra. Un separador escrito tras una sola cifra
 * completa el día o el mes con un cero («1/7/2026» → «01/07/2026»).
 */
export function formatearFechaTecleada(texto: string): string {
  const grupos = [""];
  for (const c of texto) {
    const ultimo = grupos.length - 1;
    if (c >= "0" && c <= "9") {
      if (grupos[ultimo].length < (ultimo < 2 ? 2 : 4)) grupos[ultimo] += c;
      else if (ultimo < 2) grupos.push(c);
    } else if (ultimo < 2 && grupos[ultimo]) {
      grupos[ultimo] = grupos[ultimo].padStart(2, "0");
      grupos.push("");
    }
  }
  // Con el día o el mes completos, la barra que sigue se pone sola.
  if (grupos.length < 3 && grupos[grupos.length - 1].length === 2) grupos.push("");
  return grupos.join("/");
}

/** Día de la semana de una fecha: 0 es domingo y 6 es sábado. */
export function diaSemana(fecha: FechaISO): number {
  const { y, m, d } = partes(fecha);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Las semanas de un mes para pintar un calendario: filas de 7 casillas, de domingo a sábado (como los calendarios
 * de Perú). Las casillas de antes del día 1 y de después del último día van vacías (null).
 */
export function semanasDelMes(periodo: Periodo): (FechaISO | null)[][] {
  const [y, m] = periodo.split("-").map(Number);
  const casillas: (FechaISO | null)[] = [
    ...Array.from({ length: diaSemana(aISO(y, m, 1)) }, () => null),
    ...Array.from({ length: diasDelMes(y, m) }, (_, i) => aISO(y, m, i + 1)),
  ];
  while (casillas.length % 7) casillas.push(null);
  return Array.from({ length: casillas.length / 7 }, (_, i) => casillas.slice(i * 7, i * 7 + 7));
}
