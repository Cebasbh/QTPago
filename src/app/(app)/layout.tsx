import Link from "next/link";
import { LogOut } from "lucide-react";
import { NavLateral, NavPestanas } from "@/components/cliente";
import { LogoHorizontal } from "@/components/marca";
import { obtenerPerfil } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import { cerrarSesion } from "../(auth)/acciones";
import { Avatar } from "./ajustes/cuenta/avatar";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const [{ email }, perfil] = await Promise.all([requerirUsuario(), obtenerPerfil()]);
  const nombre = `${perfil.nombres} ${perfil.apellidos}`.trim() || email;
  return (
    <div className="min-h-dvh">
      {/* Escritorio: barra lateral fija */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-borde bg-superficie px-3 pt-6 pb-3 lg:flex">
        <Link href="/" className="mb-8 flex h-10 items-center self-start rounded-lg px-3">
          <LogoHorizontal alto={30} />
        </Link>
        <NavLateral />
        <div className="mt-auto space-y-1 border-t border-borde pt-3">
          {/* La persona de la sesión, con su foto; lleva a Mi cuenta. */}
          <Link href="/ajustes/cuenta" className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-superficie-2">
            <Avatar nombre={nombre} foto={perfil.foto_ruta} tamano={36} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-texto">{nombre}</span>
              <span className="block truncate text-xs text-apagado">{email}</span>
            </span>
          </Link>
          <form action={cerrarSesion}>
            {/* Área táctil de 44 px */}
            <button
              type="submit"
              className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-tenue transition-colors hover:bg-superficie-2 hover:text-red-400"
            >
              <LogOut className="size-4" aria-hidden /> Cerrar sesión
            </button>
          </form>
        </div>
      </aside>

      {/* Móvil: cabecera con el logo y la foto (lleva a Ajustes) y las pestañas del prototipo */}
      <header className="sticky top-0 z-10 border-b border-borde bg-fondo/90 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/" className="-ml-1 flex h-11 items-center rounded-lg px-1">
            <LogoHorizontal alto={26} />
          </Link>
          {/* 44 × 44 px de área táctil alrededor de la foto de 32 px */}
          <Link href="/ajustes" aria-label="Ajustes" className="-mr-1.5 grid size-11 place-items-center rounded-full">
            <Avatar nombre={nombre} foto={perfil.foto_ruta} tamano={32} />
          </Link>
        </div>
        <NavPestanas />
      </header>

      {/* Con la app instalada, la pantalla llega hasta el borde de abajo: el margen inferior suma la zona de gestos del celular. */}
      <main className="px-4 pt-6 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:ml-60 lg:px-10 lg:pt-10">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
