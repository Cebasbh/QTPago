import type { Metadata } from "next";
import { Encabezado, Seccion } from "@/components/ui";
import { obtenerMonedas, obtenerPerfil } from "@/lib/datos";
import { ZONA } from "@/lib/fechas";
import { requerirUsuario } from "@/lib/supabase/server";
import { FormPerfil } from "../formularios";
import { Avatar } from "./avatar";
import { FormClave, FormEliminarCuenta, FormFoto } from "./formularios";

export const metadata: Metadata = { title: "Mi cuenta" };

/** Día del alta en Lima, en palabras («16 de noviembre de 2026»); de madrugada en Lima, en UTC ya es el día siguiente. */
const FECHA_DE_ALTA = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: ZONA });

export default async function PaginaCuenta() {
  const [{ email }, perfil, monedas] = await Promise.all([requerirUsuario(), obtenerPerfil(), obtenerMonedas()]);
  const nombre = `${perfil.nombres} ${perfil.apellidos}`.trim() || email;
  return (
    <div className="mx-auto w-full max-w-2xl xl:max-w-5xl">
      <Encabezado titulo="Mi cuenta" volver="/ajustes" />
      <div className="entrada grid grid-cols-1 gap-4 xl:grid-cols-[18rem_minmax(0,1fr)] xl:items-start xl:gap-6">
        {/* En pantallas grandes, la foto queda fija a la izquierda mientras se recorren los formularios. */}
        <Seccion titulo="Foto de perfil" className="xl:sticky xl:top-10">
          <FormFoto tieneFoto={!!perfil.foto_ruta} nombre={nombre} avatar={<Avatar nombre={nombre} foto={perfil.foto_ruta} tamano={96} />} />
        </Seccion>
        <div className="space-y-4 xl:space-y-6">
          <Seccion titulo="Datos personales">
            {/* El correo y la fecha de alta se muestran, pero no se editan en esta pantalla. */}
            <dl className="mb-5 grid gap-4 rounded-xl border border-borde bg-superficie-2/40 px-4 py-3.5 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-medium text-tenue">Correo</dt>
                <dd className="mt-1 text-sm break-all text-texto">{email}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-tenue">Miembro desde</dt>
                <dd className="mt-1 text-sm text-texto">{FECHA_DE_ALTA.format(new Date(perfil.creado_en))}</dd>
              </div>
            </dl>
            <FormPerfil perfil={perfil} monedas={monedas} />
          </Seccion>
          {/* Foto y datos personales siempre a la vista; contraseña y eliminar cuenta van plegadas. */}
          <FormClave />
          <FormEliminarCuenta correo={email} />
        </div>
      </div>
    </div>
  );
}
