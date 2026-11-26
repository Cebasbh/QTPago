import type { Metadata } from "next";
import { FormRegistro } from "../formularios";
import { TituloAcceso } from "../titulo";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function PaginaRegistro() {
  return (
    <div className="entrada">
      <TituloAcceso>Crear cuenta</TituloAcceso>
      {/* El formulario se vuelve a montar cuando el servidor responde con un error; este bloque no, así que no vuelve a entrar. */}
      <div>
        <FormRegistro />
      </div>
    </div>
  );
}
