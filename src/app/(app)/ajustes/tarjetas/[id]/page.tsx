import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Insignia, Seccion } from "@/components/ui";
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
      <div className="entrada space-y-4">
        <div className="rounded-2xl border border-borde bg-superficie p-4 sm:p-6">
          <FormTarjeta tarjeta={tarjeta} />
        </div>
        <Seccion
          titulo="Estado de la tarjeta"
          descripcion="Una tarjeta desactivada no aparece al registrar gastos; su deuda e historial se conservan."
          accion={<Insignia>{tarjeta.activo ? "Activa" : "Desactivada"}</Insignia>}
        >
          <form action={alternarTarjeta}>
            <input type="hidden" name="id" value={tarjeta.id} />
            <input type="hidden" name="activo" value={String(!tarjeta.activo)} />
            <BotonEnviar variante={tarjeta.activo ? "peligro" : "secundario"} className="w-full min-h-11 sm:w-auto" pendiente="…">
              {tarjeta.activo ? "Desactivar tarjeta" : "Reactivar tarjeta"}
            </BotonEnviar>
          </form>
        </Seccion>
      </div>
    </div>
  );
}
