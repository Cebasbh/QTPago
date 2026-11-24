import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Tarjeta } from "@/components/ui";
import { obtenerTarjetas } from "@/lib/datos";
import { alternarTarjeta } from "../../acciones";
import { FormTarjeta } from "../../formularios";

export const metadata: Metadata = { title: "Editar tarjeta" };

export default async function PaginaEditarTarjeta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tarjeta = (await obtenerTarjetas()).find((t) => t.id === id);
  if (!tarjeta) notFound();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo={`Editar ${tarjeta.alias}`} volver="/ajustes/tarjetas" />
      <Tarjeta className="mb-4">
        <FormTarjeta tarjeta={tarjeta} />
      </Tarjeta>
      <form action={alternarTarjeta}>
        <input type="hidden" name="id" value={tarjeta.id} />
        <input type="hidden" name="activo" value={String(!tarjeta.activo)} />
        <BotonEnviar variante={tarjeta.activo ? "peligro" : "secundario"} className="w-full min-h-11" pendiente="…">
          {tarjeta.activo ? "Desactivar tarjeta" : "Reactivar tarjeta"}
        </BotonEnviar>
      </form>
      <p className="mt-2 text-center text-xs text-tenue">
        Una tarjeta desactivada no aparece al registrar gastos; su deuda e historial se conservan.
      </p>
    </div>
  );
}
