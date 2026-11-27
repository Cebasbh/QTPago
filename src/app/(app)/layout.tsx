import Link from "next/link";
import { LogOut, X } from "lucide-react";
import { MenuLateral, NavLateral } from "@/components/cliente";
import { LogoHorizontal } from "@/components/marca";
import { obtenerPerfil } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import { cerrarSesion } from "../(auth)/acciones";
import { Avatar } from "./ajustes/cuenta/avatar";

/** Identificador del menú: lo usan los botones que lo abren y lo cierran. */
const MENU = "menu-principal";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const [{ email }, perfil] = await Promise.all([requerirUsuario(), obtenerPerfil()]);
  const nombre = `${perfil.nombres} ${perfil.apellidos}`.trim() || email;
  return (
    <div className="min-h-dvh">
      {/* El menú con todas las pantallas: barra lateral fija en pantallas grandes; en el celular se esconde a la
          izquierda y entra deslizándose sobre la pantalla. Un «popover» nace centrado, del tamaño de su contenido y con
          los colores del sistema: por eso van escritos el lado (right-auto), el alto (h-auto: de arriba abajo) y el
          color del texto. En el celular respeta las zonas del sistema de arriba y de abajo. */}
      <MenuLateral
        id={MENU}
        className="fixed inset-y-0 right-auto left-0 z-20 h-auto w-72 max-w-[85vw] flex-col overflow-y-auto overscroll-contain border-r border-borde bg-superficie px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-texto backdrop:bg-black/60 open:flex lg:flex lg:w-60 lg:max-w-none lg:pt-6 lg:pb-3"
      >
        <div className="mb-6 flex items-center justify-between lg:mb-8">
          <Link href="/" className="flex h-10 items-center rounded-lg px-3">
            <LogoHorizontal alto={30} />
          </Link>
          <button
            type="button"
            popoverTarget={MENU}
            popoverTargetAction="hide"
            aria-label="Cerrar menú"
            className="grid size-11 shrink-0 place-items-center rounded-full text-texto-2 transition-colors hover:bg-superficie-2 hover:text-texto lg:hidden"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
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
      </MenuLateral>

      {/* Celular: la foto abre el menú y el logo va al centro; la columna de la derecha, del ancho de la foto, queda
          vacía para que el logo no se corra. */}
      <header className="sticky top-0 z-10 border-b border-borde bg-fondo/90 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
        <div className="grid h-14 grid-cols-[2.75rem_1fr_2.75rem] items-center px-2">
          {/* 44 × 44 px de área táctil alrededor de la foto de 32 px */}
          <button type="button" popoverTarget={MENU} aria-label="Abrir menú" className="grid size-11 place-items-center rounded-full transition-colors hover:bg-superficie-2">
            <Avatar nombre={nombre} foto={perfil.foto_ruta} tamano={32} />
          </button>
          <Link href="/" className="flex h-11 items-center justify-self-center rounded-lg px-2">
            <LogoHorizontal alto={26} />
          </Link>
        </div>
      </header>

      {/* Con la app instalada, la pantalla llega hasta el borde de abajo: el margen inferior suma la zona de gestos del celular. */}
      <main className="px-4 pt-6 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:ml-60 lg:px-10 lg:pt-10">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
