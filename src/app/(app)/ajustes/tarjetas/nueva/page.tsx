import type { Metadata } from "next";
import { Encabezado, Tarjeta } from "@/components/ui";
import { FormTarjeta } from "../../formularios";

export const metadata: Metadata = { title: "Nueva tarjeta" };

export default function PaginaNuevaTarjeta() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Nueva tarjeta" volver="/ajustes/tarjetas" />
      <Tarjeta>
        <FormTarjeta />
      </Tarjeta>
    </div>
  );
}
