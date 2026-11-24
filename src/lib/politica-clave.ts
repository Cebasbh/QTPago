// Reglas de la contraseña que el navegador revisa mientras se escribe.
// No incluye la lista de contraseñas comunes: pesa 67 KB y solo se consulta en el servidor (credenciales.ts).
// Marco: NIST SP 800-63B-4 y OWASP ASVS 5.0.
export const MIN_CLAVE = 15;
export const MAX_CLAVE_BYTES = 72;

/** Longitud según NIST: cada punto de código Unicode cuenta como un carácter. */
export function largoClave(clave: string): number {
  return [...clave].length;
}

/** Bytes en UTF-8. Supabase Auth guarda la contraseña con bcrypt, que admite como máximo 72. */
export function bytesClave(clave: string): number {
  return new TextEncoder().encode(clave).length;
}

/**
 * Estado de la repetición de la contraseña:
 * - vacia: todavía no se escribe.
 * - escribiendo: lo escrito coincide con el inicio de la contraseña (aún no es un error).
 * - coinciden: es igual.
 * - distintas: ya no puede coincidir sin borrar.
 */
export type Coincidencia = "vacia" | "escribiendo" | "coinciden" | "distintas";

export interface EstadoRequisitos {
  /** Caracteres escritos, contados igual que en el servidor. */
  largo: number;
  /** Llega al mínimo de MIN_CLAVE caracteres. */
  minimo: boolean;
  /** No pasa de MAX_CLAVE_BYTES bytes. */
  dentroDelMaximo: boolean;
  coincidencia: Coincidencia;
}

/** Requisitos que se pueden mostrar en vivo. La lista de contraseñas comunes se revisa al enviar. */
export function requisitosClave(clave: string, repetida: string): EstadoRequisitos {
  const largo = largoClave(clave);
  let coincidencia: Coincidencia = "vacia";
  if (repetida) coincidencia = repetida === clave ? "coinciden" : clave.startsWith(repetida) ? "escribiendo" : "distintas";
  return { largo, minimo: largo >= MIN_CLAVE, dentroDelMaximo: bytesClave(clave) <= MAX_CLAVE_BYTES, coincidencia };
}
