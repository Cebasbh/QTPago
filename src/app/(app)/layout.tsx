import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { NavLateral, NavPestanas } from "@/components/cliente";
import { obtenerPerfil } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import { cerrarSesion } from "../(auth)/acciones";

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-texto">
      <span className="flex size-8 items-center justify-center rounded-lg bg-marca-700 text-xs font-black text-zinc-950 shadow-lg shadow-marca-700/20">
        QT
      </span>
      QTPago
    </Link>
  );
}

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const [{ email }, perfil] = await Promise.all([requerirUsuario(), obtenerPerfil()]);
  const nombre = `${perfil.nombres} ${perfil.apellidos}`.trim() || email;
  return (
    <div className="min-h-dvh">
      {/* Escritorio: barra lateral fija */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-borde bg-superficie px-3 py-5 lg:flex">
        <div className="mb-8 px-3">
          <Logo />
        </div>
        <NavLateral />
        <div className="mt-auto border-t border-borde px-3 pt-4">
          <p className="truncate text-sm font-medium text-texto-2">{nombre}</p>
          <p className="truncate text-xs text-apagado">{email}</p>
          <form action={cerrarSesion}>
            {/* Área táctil de 44 px (PA-7) */}
            <button type="submit" className="-mx-2 mt-1 flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs font-medium text-tenue hover:bg-superficie-2 hover:text-red-400">
              <LogOut className="size-3.5" aria-hidden /> Cerrar sesión
            </button>
          </form>
        </div>
      </aside>

      {/* Móvil: cabecera + pestañas del prototipo */}
      <div className="sticky top-0 z-10 border-b border-borde bg-fondo/85 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <div className="flex items-center justify-between px-4 pt-2.5">
          <Logo />
          {/* 44 × 44 px de área táctil (PA-7) sin cambiar el alto de la cabecera: el margen negativo compensa el relleno */}
          <Link href="/ajustes" aria-label="Ajustes" className="-m-1 rounded-full p-3 text-tenue hover:bg-superficie-2">
            <Settings className="size-5" />
          </Link>
        </div>
        <NavPestanas />
      </div>

      <main className="px-4 pt-5 pb-12 lg:ml-60 lg:px-10 lg:pt-10">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
