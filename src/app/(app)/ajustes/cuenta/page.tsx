import type { Metadata } from "next";
import { Encabezado, Tarjeta } from "@/components/ui";
import { obtenerMonedas, obtenerPerfil } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import { FormPerfil } from "../formularios";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function PaginaCuenta() {
  const [{ email }, perfil, monedas] = await Promise.all([requerirUsuario(), obtenerPerfil(), obtenerMonedas()]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Mi cuenta" volver="/ajustes" />
      <Tarjeta>
        {/* HU02 (PA-2): el correo se muestra, pero no se edita en esta pantalla. */}
        <dl className="mb-4 border-b border-borde pb-4">
          <dt className="text-sm font-medium text-texto-2">Correo</dt>
          <dd className="mt-1 break-all text-texto">{email}</dd>
        </dl>
        <FormPerfil perfil={perfil} monedas={monedas} />
      </Tarjeta>
    </div>
  );
}
