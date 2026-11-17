import type { Metadata } from "next";
import { Encabezado, Tarjeta } from "@/components/ui";
import { obtenerMonedas, obtenerPerfil } from "@/lib/datos";
import { FormPerfil } from "../formularios";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function PaginaCuenta() {
  const [perfil, monedas] = await Promise.all([obtenerPerfil(), obtenerMonedas()]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Mi cuenta" volver="/ajustes" />
      <Tarjeta>
        <FormPerfil perfil={perfil} monedas={monedas} />
      </Tarjeta>
    </div>
  );
}
