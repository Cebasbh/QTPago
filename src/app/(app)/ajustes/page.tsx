import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CreditCard, LogOut, Repeat, Tags, Users, Wallet, type LucideIcon } from "lucide-react";
import { Encabezado } from "@/components/ui";
import { BotonEnviar } from "@/components/cliente";
import { obtenerPerfil } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import { cerrarSesion } from "../../(auth)/acciones";
import { Avatar } from "./cuenta/avatar";

export const metadata: Metadata = { title: "Ajustes" };

const FINANZAS: { href: string; titulo: string; detalle: string; Icono: LucideIcon }[] = [
  { href: "/ajustes/categorias", titulo: "Categorías", detalle: "De gastos e ingresos", Icono: Tags },
  { href: "/ajustes/metodos", titulo: "Métodos de pago", detalle: "Efectivo, débito, billeteras", Icono: Wallet },
  { href: "/ajustes/tarjetas", titulo: "Tarjetas de crédito", detalle: "Corte, pago y TEA", Icono: CreditCard },
  { href: "/gastos-fijos", titulo: "Gastos fijos", detalle: "Pagos que se repiten cada mes", Icono: Repeat },
];

/** Título de un grupo de opciones. */
function Grupo({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 px-1 text-xs font-semibold tracking-wider text-apagado uppercase">{children}</h2>;
}

export default async function PaginaAjustes() {
  const [{ email }, perfil] = await Promise.all([requerirUsuario(), obtenerPerfil()]);
  const nombre = `${perfil.nombres} ${perfil.apellidos}`.trim() || email;
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Ajustes" subtitulo={`${perfil.nombres} ${perfil.apellidos} · ${email}`} />

      {/* La cuenta, con la foto de perfil */}
      <Link
        href="/ajustes/cuenta"
        className="group mb-8 flex items-center gap-4 rounded-2xl border border-borde bg-superficie p-4 transition-colors hover:border-borde-2 hover:bg-superficie-2/60 sm:p-5"
      >
        <Avatar nombre={nombre} foto={perfil.foto_ruta} tamano={56} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-texto">Mi cuenta</p>
          <p className="text-sm text-tenue">Foto, datos personales, contraseña y eliminar cuenta</p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-apagado transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>

      <Grupo>Finanzas</Grupo>
      <ul className="mb-8 divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-superficie">
        {FINANZAS.map(({ href, titulo, detalle, Icono }) => (
          <li key={href}>
            <Link href={href} className="group flex min-h-16 items-center gap-4 px-4 py-3 transition-colors hover:bg-superficie-2/60 sm:px-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-superficie-2 text-texto-2 ring-1 ring-borde">
                <Icono className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-texto">{titulo}</p>
                <p className="text-sm text-tenue">{detalle}</p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-apagado transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>

      <Grupo>Próximamente</Grupo>
      <div className="mb-8 flex min-h-16 items-center gap-4 rounded-2xl border border-dashed border-borde-2 px-4 py-3 text-apagado sm:px-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-borde">
          <Users className="size-5" aria-hidden />
        </span>
        <div className="flex-1">
          <p className="font-medium">Hogar y gastos compartidos</p>
          <p className="text-sm">Disponible en el Release 2</p>
        </div>
      </div>

      <form action={cerrarSesion}>
        <BotonEnviar variante="peligro" className="w-full min-h-11 sm:w-auto" pendiente="Cerrando…">
          <LogOut className="size-4" aria-hidden /> Cerrar sesión
        </BotonEnviar>
      </form>
    </div>
  );
}
