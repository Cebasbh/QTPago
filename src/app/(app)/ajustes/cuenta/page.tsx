import type { Metadata } from "next";
import { Encabezado, Tarjeta, TituloSeccion } from "@/components/ui";
import { obtenerMonedas, obtenerPerfil } from "@/lib/datos";
import { ZONA } from "@/lib/fechas";
import { requerirUsuario } from "@/lib/supabase/server";
import { FormPerfil } from "../formularios";
import { FormClave } from "./formularios";

export const metadata: Metadata = { title: "Mi cuenta" };

/** Día del alta en Lima, en palabras («16 de noviembre de 2026»); de madrugada en Lima, en UTC ya es el día siguiente. */
const FECHA_DE_ALTA = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: ZONA });

export default async function PaginaCuenta() {
  const [{ email }, perfil, monedas] = await Promise.all([requerirUsuario(), obtenerPerfil(), obtenerMonedas()]);
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Encabezado titulo="Mi cuenta" volver="/ajustes" />
      <Tarjeta>
        <TituloSeccion>Datos personales</TituloSeccion>
        {/* El correo y la fecha de alta se muestran, pero no se editan en esta pantalla. */}
        <dl className="mb-4 grid gap-3 border-b border-borde pb-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-medium text-texto-2">Correo</dt>
            <dd className="mt-1 break-all text-texto">{email}</dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-texto-2">Miembro desde</dt>
            <dd className="mt-1 text-texto">{FECHA_DE_ALTA.format(new Date(perfil.creado_en))}</dd>
          </div>
        </dl>
        <FormPerfil perfil={perfil} monedas={monedas} />
      </Tarjeta>
      <Tarjeta>
        <TituloSeccion>Contraseña</TituloSeccion>
        <FormClave />
      </Tarjeta>
    </div>
  );
}
