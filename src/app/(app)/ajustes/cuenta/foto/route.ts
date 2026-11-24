import { requerirUsuario } from "@/lib/supabase/server";
import { tipoPorRuta } from "../imagen";

// Entrega la foto de perfil de la sesión. La ruta sale del perfil (nunca de la URL) y Storage solo deja leer la
// carpeta propia, así que cada cuenta solo puede ver su foto. El navegador puede guardarla, pero debe preguntar
// antes de usarla (no-cache + ETag): si cambia la cuenta en el mismo equipo, no ve la foto de la anterior; si la foto
// no cambió, la respuesta es un 304 sin descargarla de nuevo.

const CUBETA = "avatares";
const SIN_FOTO = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(peticion: Request) {
  const { supabase, userId } = await requerirUsuario();
  const { data } = await supabase.from("perfiles").select("foto_ruta").eq("id", userId).single();
  const ruta = (data?.foto_ruta as string | null | undefined) ?? null;
  const tipo = ruta ? tipoPorRuta(ruta) : null;
  if (!ruta || !tipo) return SIN_FOTO();

  const etiqueta = `"${ruta}"`;
  const cabeceras = { "Cache-Control": "private, no-cache", ETag: etiqueta, "X-Content-Type-Options": "nosniff" };
  if (peticion.headers.get("if-none-match") === etiqueta) return new Response(null, { status: 304, headers: cabeceras });

  const { data: archivo, error } = await supabase.storage.from(CUBETA).download(ruta);
  if (error || !archivo) {
    console.error("[cuenta] entregar foto:", error?.message ?? "sin archivo");
    return SIN_FOTO();
  }
  return new Response(archivo, { headers: { ...cabeceras, "Content-Type": tipo } });
}
