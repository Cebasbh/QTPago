import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { OPCIONES_COOKIE_SESION } from "./cookies";

/** Con QTPAGO_TIMING=1 cada llamada a Supabase se registra: [inicio relativo] duración método ruta. */
function fetchMedido(): typeof fetch | undefined {
  if (process.env.QTPAGO_TIMING !== "1") return undefined;
  const t0 = performance.now();
  return async (input, init) => {
    const inicio = performance.now();
    const res = await fetch(input, init);
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    console.log(
      `[sb] +${(inicio - t0).toFixed(0).padStart(4)}ms  ${(performance.now() - inicio).toFixed(0).padStart(4)}ms  ${init?.method ?? "GET"} ${url.pathname}${url.search.slice(0, 60)}`,
    );
    return res;
  };
}

export async function crearClienteServidor() {
  const almacen = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { fetch: fetchMedido() },
      cookieOptions: OPCIONES_COOKIE_SESION,
      cookies: {
        getAll: () => almacen.getAll(),
        setAll(lista) {
          try {
            lista.forEach(({ name, value, options }) => almacen.set(name, value, options));
          } catch {
            // Llamado desde un Server Component: el proxy ya refresca la sesión.
          }
        },
      },
    },
  );
}

/** Cliente + id del usuario autenticado; redirige a /login si no hay sesión. */
export const requerirUsuario = cache(async () => {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");
  return { supabase, userId: id as string, email: (data.claims.email as string | undefined) ?? "" };
});
