import type { Metadata } from "next";
import { Encabezado } from "@/components/ui";
import { FormTarjeta } from "../../formularios";

export const metadata: Metadata = { title: "Nueva tarjeta" };

export default function PaginaNuevaTarjeta() {
  return (
    <div className="entrada mx-auto w-full max-w-2xl">
      <Encabezado
        titulo="Nueva tarjeta"
        volver="/ajustes/tarjetas"
        subtitulo="De la tarjeta solo se guardan el banco y los últimos 4 dígitos."
      />
      <div className="rounded-2xl border border-borde bg-superficie p-4 sm:p-6">
        <FormTarjeta />
      </div>
    </div>
  );
}
