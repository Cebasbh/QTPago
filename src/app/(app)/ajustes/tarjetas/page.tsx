import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Encabezado, EnlaceBoton, Tarjeta, Vacio } from "@/components/ui";
import { obtenerTarjetas } from "@/lib/datos";
import { porcentaje } from "@/lib/formato";

export const metadata: Metadata = { title: "Tarjetas de crédito" };

export default async function PaginaConfigTarjetas() {
  const tarjetas = await obtenerTarjetas();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado
        titulo="Tarjetas de crédito"
        volver="/ajustes"
        accion={
          <EnlaceBoton href="/ajustes/tarjetas/nueva" className="min-h-11 px-3 py-2">
            <Plus className="size-4" /> Nueva
          </EnlaceBoton>
        }
      />
      {tarjetas.length === 0 ? (
        <Vacio>Aún no registras tarjetas. Agrega una para registrar compras en cuotas.</Vacio>
      ) : (
        <Tarjeta className="divide-y divide-borde p-0">
          {tarjetas.map((t) => (
            <Link key={t.id} href={`/ajustes/tarjetas/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-superficie-2">
              <div className="flex-1">
                <p className={t.activo ? "font-medium" : "font-medium text-apagado line-through"}>
                  {t.alias} {t.ultimos_digitos && <span className="text-apagado">•••• {t.ultimos_digitos}</span>}
                </p>
                <p className="text-xs text-tenue">
                  {t.entidad_bancaria} · Corte {t.dia_corte} · Pago {t.dia_pago} · TEA {porcentaje(t.tea_pct)}
                </p>
              </div>
              <ChevronRight className="size-4 text-apagado" />
            </Link>
          ))}
        </Tarjeta>
      )}
    </div>
  );
}
