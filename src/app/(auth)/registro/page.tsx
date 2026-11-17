import type { Metadata } from "next";
import { FormRegistro } from "../formularios";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function PaginaRegistro() {
  return (
    <>
      <h2 className="mb-4 text-lg font-semibold">Crear cuenta</h2>
      <FormRegistro />
    </>
  );
}
