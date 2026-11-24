import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ErrorAuth } from "@/lib/mensajes-auth";

export type SesionVerificada = { cliente: SupabaseClient; cerrar: () => Promise<void> } | { error: ErrorAuth };

/**
 * Comprueba la contraseña abriendo una sesión aparte, sin cookies: la sesión del navegador no cambia.
 * Esa sesión acredita que la contraseña se acaba de escribir (la base de datos lo exige para eliminar la cuenta),
 * así que las operaciones delicadas se hacen con ella. `cerrar` termina solo esa sesión.
 */
export async function abrirSesionVerificada(correo: string, clave: string): Promise<SesionVerificada> {
  const cliente = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await cliente.auth.signInWithPassword({ email: correo, password: clave });
  if (error) return { error: { code: error.code, message: error.message } };
  return {
    cliente,
    cerrar: async () => {
      try {
        await cliente.auth.signOut({ scope: "local" });
      } catch {
        // Si no se puede cerrar, la sesión vence sola; la operación ya terminó.
      }
    },
  };
}
