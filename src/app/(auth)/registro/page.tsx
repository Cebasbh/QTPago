import type { Metadata } from "next";
import { FormRegistro } from "../formularios";
import { TituloAcceso } from "../titulo";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function PaginaRegistro() {
  return (
    <>
      <TituloAcceso>Crear cuenta</TituloAcceso>
      <FormRegistro />
    </>
  );
}
