"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { LogOut, RotateCw } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { claseBoton } from "@/components/ui";
import { cerrarSesion } from "./(auth)/acciones";

const RUTAS_SIN_SESION = ["/login", "/registro"];

/**
 * Pantalla de error de la app (HU01, CA-01.26). Atrapa los fallos de las páginas y de los layouts de
 * (app) y (auth): por ejemplo, que no exista el perfil del usuario (`(app)/layout.tsx`) o que Supabase
 * no responda. Va en la raíz porque un error.tsx no atrapa el layout de su mismo segmento.
 * Siempre deja una salida: con sesión, /login redirige a /, así que sin «Cerrar sesión» el usuario
 * quedaría atrapado en el error.
 */
export default function PantallaError({ error, retry }: { error: unknown; retry: () => void }) {
  const ruta = usePathname();
  const titulo = useRef<HTMLHeadingElement>(null);
  // En producción, Next.js no envía el detalle del error del servidor: solo un código para buscarlo en el log.
  const codigo = error instanceof Error && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    console.error(error);
    titulo.current?.focus();
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="space-y-4 rounded-2xl border border-borde bg-superficie p-5">
        <h1 ref={titulo} tabIndex={-1} className="text-lg font-bold tracking-tight outline-none">
          No pudimos cargar esta pantalla
        </h1>
        <p className="text-sm text-tenue">
          Puede ser un problema de conexión. Intenta de nuevo; si sigue pasando, cierra sesión y vuelve a entrar.
        </p>
        {codigo && <p className="text-xs text-apagado">Código para soporte: {codigo}</p>}
        <button type="button" onClick={() => retry()} className={claseBoton("primario", "w-full min-h-11")}>
          <RotateCw className="size-4" aria-hidden /> Reintentar
        </button>
        {!RUTAS_SIN_SESION.includes(ruta) && (
          <form action={cerrarSesion}>
            <BotonEnviar variante="peligro" className="w-full min-h-11" pendiente="Cerrando…">
              <LogOut className="size-4" aria-hidden /> Cerrar sesión
            </BotonEnviar>
          </form>
        )}
      </div>
    </main>
  );
}
