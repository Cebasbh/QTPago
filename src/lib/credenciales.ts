import { CLAVES_COMUNES } from "./claves-comunes";

// Política de credenciales de QTPago (HU01). Marco: NIST SP 800-63B-4 y OWASP ASVS 5.0.
// - Correo: formato básico y longitudes de RFC 5321 (254 en total, 64 antes de la @).
// - Contraseña: al menos 15 caracteres contados por punto de código Unicode (NIST 3.1.1.2,
//   la contraseña es el único factor), sin reglas de composición (ASVS 6.2.5), sin recortar
//   ni cambiar mayúsculas (ASVS 6.2.8) y fuera de las más usadas (ASVS 6.2.4).
// - Máximo de 72 bytes: Supabase Auth guarda la contraseña con bcrypt, que no admite más.
export const MAX_CORREO = 254;
export const MAX_PARTE_LOCAL = 64;
export const MIN_CLAVE = 15;
export const MAX_CLAVE_BYTES = 72;

const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Quita los espacios de los extremos y pasa a minúsculas: el correo no distingue mayúsculas. */
export function normalizarCorreo(valor: FormDataEntryValue | null): string {
  return String(valor ?? "").trim().toLowerCase();
}

/** Mensaje de error del correo ya normalizado, o null si es válido. */
export function errorCorreo(correo: string): string | null {
  if (!correo) return "Ingresa tu correo.";
  if (correo.length > MAX_CORREO) return `El correo admite como máximo ${MAX_CORREO} caracteres.`;
  if (!RE_CORREO.test(correo) || correo.split("@")[0].length > MAX_PARTE_LOCAL) return "Ingresa un correo válido.";
  return null;
}

/** Longitud según NIST: cada punto de código Unicode cuenta como un carácter. */
export function largoClave(clave: string): number {
  return [...clave].length;
}

/** Mensaje de error de la contraseña nueva del registro, o null si cumple la política. */
export function errorClaveNueva(clave: string, repetida: string): string | null {
  if (largoClave(clave) < MIN_CLAVE) return `La contraseña debe tener al menos ${MIN_CLAVE} caracteres.`;
  if (new TextEncoder().encode(clave).length > MAX_CLAVE_BYTES) {
    return "La contraseña admite como máximo 72 caracteres (las letras con tilde y la ñ cuentan doble).";
  }
  if (CLAVES_COMUNES.has(clave.toLowerCase())) return "Esa contraseña aparece en listas de contraseñas filtradas. Elige otra.";
  if (clave !== repetida) return "Las contraseñas no coinciden.";
  return null;
}
