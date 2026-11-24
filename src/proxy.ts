import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hoyLima } from "@/lib/fechas";
import { OPCIONES_COOKIE_SESION } from "@/lib/supabase/cookies";

const RUTAS_PUBLICAS = ["/login", "/registro", "/auth"];

/** Refresca la sesión de Supabase y redirige según el estado de autenticación. */
export async function proxy(request: NextRequest) {
  const t0 = performance.now();
  let rpc = "no";
  let respuesta = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: OPCIONES_COOKIE_SESION,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(lista, headers) {
          lista.forEach(({ name, value }) => request.cookies.set(name, value));
          respuesta = NextResponse.next({ request });
          lista.forEach(({ name, value, options }) => respuesta.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([k, v]) => respuesta.headers.set(k, v));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const tClaims = performance.now() - t0;
  const autenticado = !!data?.claims?.sub;
  const ruta = request.nextUrl.pathname;
  const publica = RUTAS_PUBLICAS.some((r) => ruta === r || ruta.startsWith(r + "/"));

  if (!autenticado && !publica) {
    // Una llamada a una Server Action (cabecera Next-Action) no puede seguir un 307: el cliente de Next espera
    // una respuesta RSC y mostraría la pantalla de error. Se responde como Next cuando una acción llama a
    // redirect(), con x-action-redirect, y el cliente navega a /login (HU02, CA-02.12; ver
    // next/dist/client/components/router-reducer/reducers/server-action-reducer.js).
    if (request.headers.has("next-action")) {
      return new NextResponse(null, { headers: { "x-action-redirect": "/login;replace" } });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (autenticado && (ruta === "/login" || ruta === "/registro")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // RF12: generar los gastos fijos del mes como máximo una vez al día por usuario
  // (respaldo de pg_cron). La generación es idempotente, así que repetirla es seguro.
  if (autenticado && !publica && request.method === "GET") {
    const marca = `${data!.claims.sub}:${hoyLima()}`;
    if (request.cookies.get(COOKIE_GF)?.value !== marca) {
      const tr = performance.now();
      const { error } = await supabase.rpc("generar_gastos_fijos");
      rpc = `${(performance.now() - tr).toFixed(0)}ms${error ? ` ERROR ${error.message}` : ""}`;
      if (!error) {
        respuesta.cookies.set(COOKIE_GF, marca, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 });
      }
    }
  }
  if (process.env.QTPAGO_TIMING === "1") {
    console.log(
      `[proxy] ${request.nextUrl.pathname}${request.nextUrl.search.slice(0, 40)} total=${(performance.now() - t0).toFixed(0)}ms claims=${tClaims.toFixed(0)}ms rpc=${rpc}`,
    );
  }
  return respuesta;
}

const COOKIE_GF = "qtp_gf";

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|icons/|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
