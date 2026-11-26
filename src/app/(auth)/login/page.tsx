import type { Metadata } from "next";
import { Alerta } from "@/components/ui";
import { FormLogin } from "../formularios";
import { TituloAcceso } from "../titulo";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="entrada">
      <TituloAcceso>Iniciar sesión</TituloAcceso>
      {error === "confirmacion" && (
        <div className="mb-5">
          <Alerta>El enlace de confirmación no es válido o expiró.</Alerta>
        </div>
      )}
      {/* El formulario se vuelve a montar cuando el servidor responde con un error; este bloque no, así que no vuelve a entrar. */}
      <div>
        <FormLogin />
      </div>
    </div>
  );
}
