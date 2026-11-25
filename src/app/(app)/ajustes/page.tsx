import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CreditCard, LogOut, Repeat, Tags, Users, Wallet } from "lucide-react";
import { Encabezado, Tarjeta } from "@/components/ui";
import { BotonEnviar } from "@/components/cliente";
import { obtenerPerfil } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import { cerrarSesion } from "../../(auth)/acciones";
import { Avatar } from "./cuenta/avatar";

export const metadata: Metadata = { title: "Ajustes" };

const OPCIONES = [
  { href: "/ajustes/categorias", titulo: "Categorías", detalle: "De gastos e ingresos", Icono: Tags },
  { href: "/ajustes/metodos", titulo: "Métodos de pago", detalle: "Efectivo, débito, billeteras", Icono: Wallet },
  { href: "/ajustes/tarjetas", titulo: "Tarjetas de crédito", detalle: "Corte, pago y TEA", Icono: CreditCard },
  { href: "/gastos-fijos", titulo: "Gastos fijos", detalle: "Pagos que se repiten cada mes", Icono: Repeat },
];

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

      <Tarjeta className="divide-y divide-borde p-0">
        {OPCIONES.map(({ href, titulo, detalle, Icono }) => (
          <Link key={href} href={href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-superficie-2">
            <Icono className="size-5 text-marca-700" aria-hidden />
            <div className="flex-1">
              <p className="font-medium">{titulo}</p>
              <p className="text-xs text-tenue">{detalle}</p>
            </div>
            <ChevronRight className="size-4 text-apagado" aria-hidden />
          </Link>
        ))}
        <div className="flex items-center gap-3 px-4 py-3.5 text-apagado">
          <Users className="size-5" aria-hidden />
          <div className="flex-1">
            <p className="font-medium">Hogar y gastos compartidos</p>
            <p className="text-xs">Disponible en el Release 2</p>
          </div>
        </div>
      </Tarjeta>
      <form action={cerrarSesion} className="mt-6">
        <BotonEnviar variante="peligro" className="w-full min-h-11" pendiente="Cerrando…">
          <LogOut className="size-4" /> Cerrar sesión
        </BotonEnviar>
      </form>
    </div>
  );
}
