import { esFechaValida, type FechaISO } from "./fechas";

/** Error de validación con mensaje apto para mostrar al usuario. */
export class ErrorValidacion extends Error {}

export function texto(fd: FormData, campo: string, { requerido = false, max = 120, etiqueta = campo } = {}): string {
  const v = String(fd.get(campo) ?? "").trim();
  if (requerido && !v) throw new ErrorValidacion(`${etiqueta} es obligatorio.`);
  if (v.length > max) throw new ErrorValidacion(`${etiqueta} admite como máximo ${max} caracteres.`);
  return v;
}

/** Máximo de nombres y apellidos, en caracteres (puntos de código), igual que el CHECK de la BD (PA-4). */
export const MAX_NOMBRE = 60;
const ESPACIOS = /[\p{Zs}\t]+/gu;
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u;
const INVISIBLES = /\p{Default_Ignorable_Code_Point}/gu;
const PERMITIDOS = /^[\p{L}\p{M} '’.-]+$/u;
const LETRA = /\p{L}/u;

/**
 * Nombres y apellidos de persona (HU02 · CA-02.5 a CA-02.8, CA-02.15 y CA-02.16; PA-3 y PA-4).
 * Normaliza a NFC (la tilde escrita aparte se une a su letra), deja un solo espacio entre palabras y
 * quita los de los extremos. Admite letras de cualquier alfabeto con sus marcas, espacio, apóstrofo
 * (' o el ’ del teclado del iPhone), guion y punto. Lo que solo tiene caracteres invisibles cuenta
 * como vacío; si los trae entre letras se rechaza, porque el usuario no los ve.
 */
export function nombrePersona(fd: FormData, campo: string, { requerido = false, etiqueta = campo } = {}): string {
  const v = String(fd.get(campo) ?? "").normalize("NFC").replace(ESPACIOS, " ").trim();
  if (!v.replace(INVISIBLES, "").trim()) {
    if (requerido) throw new ErrorValidacion(`${etiqueta} es obligatorio.`);
    return "";
  }
  if (INVISIBLE.test(v)) throw new ErrorValidacion(`${etiqueta} tiene caracteres invisibles. Bórralo y escríbelo de nuevo.`);
  if (!PERMITIDOS.test(v)) throw new ErrorValidacion(`${etiqueta} solo puede tener letras, espacios, apóstrofos, guiones y puntos.`);
  if (!LETRA.test(v)) throw new ErrorValidacion(`${etiqueta} debe tener al menos una letra.`);
  if ([...v].length > MAX_NOMBRE) throw new ErrorValidacion(`${etiqueta} admite como máximo ${MAX_NOMBRE} caracteres.`);
  return v;
}

export function numero(
  fd: FormData,
  campo: string,
  { min = -Infinity, max = Infinity, entero = false, etiqueta = campo, opcional = false, mayorQue }: {
    min?: number; max?: number; entero?: boolean; etiqueta?: string; opcional?: boolean; mayorQue?: number;
  } = {},
): number | null {
  const crudo = String(fd.get(campo) ?? "").trim().replace(",", ".");
  if (!crudo) {
    if (opcional) return null;
    throw new ErrorValidacion(`${etiqueta} es obligatorio.`);
  }
  const n = Number(crudo);
  if (!Number.isFinite(n)) throw new ErrorValidacion(`${etiqueta} debe ser un número.`);
  if (entero && !Number.isInteger(n)) throw new ErrorValidacion(`${etiqueta} debe ser un número entero.`);
  if (mayorQue !== undefined && !(n > mayorQue)) throw new ErrorValidacion(`${etiqueta} debe ser mayor a ${mayorQue}.`);
  if (n < min || n > max) throw new ErrorValidacion(`${etiqueta} debe estar entre ${min} y ${max}.`);
  return n;
}

export function numeroReq(fd: FormData, campo: string, opts: Parameters<typeof numero>[2] = {}): number {
  return numero(fd, campo, { ...opts, opcional: false }) as number;
}

/** Montos en soles: positivos y con a lo más 2 decimales. */
export function monto(fd: FormData, campo: string, etiqueta = "El monto"): number {
  const n = numeroReq(fd, campo, { etiqueta, mayorQue: 0, max: 9_999_999_999 });
  if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
    throw new ErrorValidacion(`${etiqueta} admite como máximo 2 decimales.`);
  }
  return Math.round(n * 100) / 100;
}

export function fecha(fd: FormData, campo: string, etiqueta = "La fecha"): FechaISO {
  const v = String(fd.get(campo) ?? "").trim();
  if (!esFechaValida(v)) throw new ErrorValidacion(`${etiqueta} no es válida.`);
  return v;
}

export const esFechaValidaCampo = esFechaValida;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuid(fd: FormData, campo: string, { opcional = false, etiqueta = campo } = {}): string | null {
  const v = String(fd.get(campo) ?? "").trim();
  if (!v) {
    if (opcional) return null;
    throw new ErrorValidacion(`Selecciona ${etiqueta}.`);
  }
  if (!RE_UUID.test(v)) throw new ErrorValidacion(`${etiqueta} no es válido.`);
  return v;
}

export function esUuid(v: string): boolean {
  return RE_UUID.test(v);
}

export function opcion<T extends string>(fd: FormData, campo: string, opciones: readonly T[], etiqueta = campo): T {
  const v = String(fd.get(campo) ?? "") as T;
  if (!opciones.includes(v)) throw new ErrorValidacion(`${etiqueta} no es válido.`);
  return v;
}

/** Traduce errores de Postgres/Supabase a mensajes entendibles. */
export function mensajeError(e: unknown): string {
  if (e instanceof ErrorValidacion) return e.message;
  const err = e as { code?: string; message?: string } | null;
  switch (err?.code) {
    case "23505":
      return "Ya existe un registro con ese nombre.";
    case "23503":
      return "No se puede completar: el registro está en uso o referencia datos inexistentes.";
    case "23514":
      return "Algún dato no cumple las reglas (revisa montos, días y fechas).";
    case "42501":
      return "No tienes permiso para realizar esta acción.";
  }
  console.error(e);
  return "Ocurrió un error inesperado. Intenta nuevamente.";
}
