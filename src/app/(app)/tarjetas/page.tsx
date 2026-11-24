import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, Plus } from "lucide-react";
import { Encabezado, EnlaceBoton, Tarjeta, Vacio } from "@/components/ui";
import { obtenerMonedaCuenta, obtenerTarjetas } from "@/lib/datos";
import { agruparPorVencimiento, deudaPorTarjeta, obtenerCuotas } from "@/lib/deuda";
import { fechaCorta } from "@/lib/fechas";
import { dinero } from "@/lib/formato";

export const metadata: Metadata = { title: "Tarjetas" };

export default async function PaginaTarjetas() {
  const [tarjetas, pendientes, moneda] = await Promise.all([obtenerTarjetas(), obtenerCuotas({ estado: "pendiente" }), obtenerMonedaCuenta()]);
  const deudas = deudaPorTarjeta(pendientes);
  const proximos = agruparPorVencimiento(pendientes);
  const deudaTotal = [...deudas.values()].reduce((s, d) => s + d.deudaTotal, 0);
  const visibles = tarjetas.filter((t) => t.activo || deudas.has(t.id));

  return (
    <>
      <Encabezado
        titulo="Tarjetas de crédito"
        accion={
          <EnlaceBoton href="/ajustes/tarjetas/nueva" variante="secundario" className="px-3 py-2">
            <Plus className="size-4" /> Nueva
          </EnlaceBoton>
        }
      />
      {visibles.length === 0 ? (
        <Vacio>
          Registra tu primera tarjeta para controlar tus compras en cuotas.{" "}
          <Link href="/ajustes/tarjetas/nueva" className="font-semibold text-marca-700">
            Agregar tarjeta
          </Link>
        </Vacio>
      ) : (
        <>
          <Tarjeta className="mb-4 border-marca-100 bg-gradient-to-br from-marca-50 via-superficie to-superficie">
            <p className="text-sm text-tenue">Deuda total en tarjetas</p>
            <p className="text-3xl font-bold num">{dinero(deudaTotal, moneda)}</p>
            <p className="mt-1 text-xs text-tenue">Incluye capital e intereses de todas las cuotas por vencer.</p>
          </Tarjeta>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibles.map((t) => {
              const d = deudas.get(t.id);
              const prox = proximos.find((p) => p.tarjeta_id === t.id);
              const disponible = t.linea_credito != null ? t.linea_credito - (d?.capitalPendiente ?? 0) : null;
              return (
                <Link key={t.id} href={`/tarjetas/${t.id}`} className="block">
                  <Tarjeta className="transition-shadow hover:shadow-md">
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 items-center justify-center rounded-xl bg-marca-700 text-zinc-950">
                        <CreditCard className="size-5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">
                          {t.alias} {t.ultimos_digitos && <span className="font-normal text-apagado">•••• {t.ultimos_digitos}</span>}
                        </p>
                        <p className="text-xs text-tenue">{t.entidad_bancaria}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold num">{dinero(d?.deudaTotal ?? 0, moneda)}</p>
                        <p className="text-xs text-tenue">deuda total</p>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-borde pt-3 text-xs text-tenue">
                      <p>
                        Próximo pago
                        <br />
                        <span className="text-sm font-semibold text-texto num">
                          {prox ? `${dinero(prox.monto, moneda)} · ${fechaCorta(prox.fecha_vencimiento)}` : "—"}
                        </span>
                      </p>
                      <p className="text-right">
                        Línea disponible
                        <br />
                        <span className="text-sm font-semibold text-texto num">{disponible != null ? dinero(disponible, moneda) : "—"}</span>
                      </p>
                    </div>
                  </Tarjeta>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
