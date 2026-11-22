import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Atributos de las cookies de sesión de Supabase (HU01, CA-01.28).
 * - httpOnly: el navegador no las expone a JavaScript; ningún componente cliente usa Supabase.
 * - secure: en producción solo viajan por HTTPS.
 * - sameSite lax: no viajan en peticiones iniciadas por otros sitios, salvo la navegación directa.
 */
export const OPCIONES_COOKIE_SESION: CookieOptionsWithName = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
};
