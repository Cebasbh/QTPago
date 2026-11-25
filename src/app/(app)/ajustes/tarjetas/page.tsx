import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Encabezado, EnlaceBoton, Insignia, cx } from "@/components/ui";
import { obtenerTarjetas } from "@/lib/datos";
import { porcentaje } from "@/lib/formato";

export const metadata: Metadata = { title: "Tarjetas de crédito" };

/** Silueta de una tarjeta con el chip en el verde de la marca (apagada si la tarjeta está desactivada). */
function Silueta({ activa }: { activa: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "relative h-10 w-16 shrink-0 overflow-hidden rounded-lg border bg-linear-to-br",
        activa ? "border-borde-2 from-superficie-3 to-superficie-2" : "border-borde from-superficie-2 to-superficie opacity-60",
      )}
    >
      <span className={cx("absolute top-2 left-2.5 h-2.5 w-3.5 rounded-[3px]", activa ? "bg-marca-600/80" : "bg-zinc-600")} />
      <span className="absolute bottom-2 left-2.5 h-1 w-8 rounded-full bg-white/15" />
    </span>
  );
}

export default async function PaginaConfigTarjetas() {
  const tarjetas = await obtenerTarjetas();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado
        titulo="Tarjetas de crédito"
        volver="/ajustes"
        accion={
          <EnlaceBoton href="/ajustes/tarjetas/nueva" className="min-h-11 px-3.5">
            <Plus className="size-4" aria-hidden /> Nueva<span className="hidden sm:inline"> tarjeta</span>
          </EnlaceBoton>
        }
      />
      {tarjetas.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-borde-2 px-6 py-12 text-center">
          <Silueta activa />
          <p className="mt-5 max-w-xs text-sm text-tenue">Aún no registras tarjetas. Agrega una para registrar compras en cuotas.</p>
          <EnlaceBoton href="/ajustes/tarjetas/nueva" className="mt-5 min-h-11">
            <Plus className="size-4" aria-hidden /> Agregar tarjeta
          </EnlaceBoton>
        </div>
      ) : (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-superficie">
          {tarjetas.map((t) => (
            <li key={t.id}>
              <Link
                href={`/ajustes/tarjetas/${t.id}`}
                className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-superficie-2/60 sm:px-5"
              >
                <Silueta activa={t.activo} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className={cx("truncate font-medium", t.activo ? "text-texto" : "text-apagado")}>{t.alias}</p>
                    {!t.activo && <Insignia>Desactivada</Insignia>}
                  </div>
                  <p className="truncate text-sm text-tenue">
                    {t.entidad_bancaria}
                    {t.ultimos_digitos && (
                      <>
                        {" · "}
                        <span className="font-mono tracking-wider">•••• {t.ultimos_digitos}</span>
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-apagado num">
                    Corte día {t.dia_corte} · Pago día {t.dia_pago} · TEA {porcentaje(t.tea_pct)}
                  </p>
                </div>
                <ChevronRight className="size-5 shrink-0 text-apagado transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
