/** Error de Supabase Auth: se usa su código estable, no el texto en inglés. */
export interface ErrorAuth {
  code?: string;
  message: string;
}

/**
 * Registro con un correo que ya tiene cuenta (PA-4). Siguiendo OWASP, el mensaje no
 * confirma que la cuenta exista; solo orienta a quien ya se registró.
 */
export const MENSAJE_REGISTRO_NO_COMPLETADO = "No se pudo crear la cuenta con esos datos. Si ya te registraste, inicia sesión.";

const MENSAJE_GENERICO = "No se pudo completar la operación. Intenta nuevamente.";
const DEMASIADOS_INTENTOS = "Demasiados intentos. Espera unos minutos e intenta de nuevo.";
const REGISTRO_DESHABILITADO = "El registro de nuevas cuentas está deshabilitado por ahora.";

const MENSAJES = new Map<string, string>([
  ["invalid_credentials", "Correo o contraseña incorrectos."],
  ["email_not_confirmed", "Debes confirmar tu correo antes de iniciar sesión."],
  ["user_already_exists", MENSAJE_REGISTRO_NO_COMPLETADO],
  ["email_exists", MENSAJE_REGISTRO_NO_COMPLETADO],
  ["over_request_rate_limit", DEMASIADOS_INTENTOS],
  ["over_email_send_rate_limit", DEMASIADOS_INTENTOS],
  ["weak_password", "La contraseña no cumple los requisitos de seguridad."],
  ["signup_disabled", REGISTRO_DESHABILITADO],
  ["email_provider_disabled", REGISTRO_DESHABILITADO],
  ["email_address_invalid", "Ese correo no es válido. Usa una dirección real."],
]);

/** Mensaje en español para un error de Supabase Auth; los errores sin código reciben uno genérico. */
export function mensajeAuth(error: ErrorAuth): string {
  return MENSAJES.get(error.code ?? "") ?? MENSAJE_GENERICO;
}
