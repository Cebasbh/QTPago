import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, Banknote, ChevronRight, CreditCard, Smartphone, type LucideIcon } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, IndicadorEditar, Insignia, Seccion, cx } from "@/components/ui";
import { obtenerMetodos } from "@/lib/datos";
import { NOMBRE_TIPO_METODO, type MetodoPago, type TipoMetodo } from "@/lib/tipos";
import { alternarMetodo } from "../acciones";
import { FormEliminar } from "../eliminar";
import { FormMetodo } from "../formularios";
import { obtenerUso, sinUso, UsoDe } from "../uso";

export const metadata: Metadata = { title: "Métodos de pago" };

const ICONOS: Record<TipoMetodo, LucideIcon> = {
  efectivo: Banknote,
  debito: CreditCard,
  credito: CreditCard,
  billetera: Smartphone,
  transferencia: ArrowLeftRight,
};

function Nombre({ metodo }: { metodo: MetodoPago }) {
  const Icono = ICONOS[metodo.tipo];
  return (
    <>
      <span
        className={cx(
          "grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-borde",
          metodo.activo ? "bg-superficie-2 text-texto-2" : "text-apagado",
        )}
      >
        <Icono className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cx("truncate font-medium", metodo.activo ? "text-texto" : "text-apagado")}>{metodo.nombre}</p>
        {/* El estado va en la segunda línea: en el celular el nombre conserva todo el ancho. */}
        <p className="mt-0.5 flex items-center gap-2 text-xs text-tenue">
          {NOMBRE_TIPO_METODO[metodo.tipo]}
          {!metodo.activo && <Insignia>Desactivado</Insignia>}
        </p>
      </div>
    </>
  );
}

export default async function PaginaMetodos() {
  const [metodos, uso] = await Promise.all([obtenerMetodos(), obtenerUso("metodos_pago")]);
  return (
    <div className="mx-auto w-full max-w-2xl xl:max-w-5xl">
      <Encabezado
        titulo="Métodos de pago"
        volver="/ajustes"
        subtitulo="Los desactivados no aparecen al registrar, pero se conservan en tu historial."
      />
      <div className="entrada grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:gap-6">
        <Seccion
          titulo="Tus métodos"
          accion={<span className="pt-0.5 text-sm text-apagado num">{metodos.length === 1 ? "1 método" : `${metodos.length} métodos`}</span>}
        >
          <ul className="-mx-2 divide-y divide-borde">
            {metodos.map((m) => (
              <li key={m.id}>
                {m.tipo === "credito" ? (
                  // El método de una tarjeta se renombra y se desactiva desde su tarjeta.
                  <div className="my-1 flex min-h-14 items-center gap-3 px-2">
                    <Nombre metodo={m} />
                    <Link
                      href={m.tarjeta_id ? `/ajustes/tarjetas/${m.tarjeta_id}` : "/ajustes/tarjetas"}
                      className="flex min-h-11 shrink-0 items-center gap-0.5 rounded-lg pl-2 text-xs font-medium text-tenue transition-colors hover:text-texto"
                    >
                      Desde su tarjeta
                      <ChevronRight className="size-4" aria-hidden />
                    </Link>
                  </div>
                ) : (
                  <details className="plegable group">
                    <summary className="my-1 flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl px-2 transition-colors hover:bg-superficie-2/60">
                      <Nombre metodo={m} />
                      <IndicadorEditar />
                    </summary>
                    <div className="mx-2 mb-3 space-y-4 rounded-xl border border-borde bg-fondo/50 p-4">
                      <FormMetodo metodo={m} />
                      <UsoDe uso={uso.get(m.id)} genero="o" />
                      <div className="grid gap-2 border-t border-borde pt-4 sm:grid-cols-2 sm:items-start">
                        <form action={alternarMetodo}>
                          <input type="hidden" name="id" value={m.id} />
                          <input type="hidden" name="activo" value={String(!m.activo)} />
                          <BotonEnviar variante={m.activo ? "peligro" : "secundario"} className="w-full min-h-11" pendiente="…">
                            {m.activo ? "Desactivar" : "Reactivar"}
                          </BotonEnviar>
                        </form>
                        {sinUso(uso.get(m.id)) && <FormEliminar que="metodo" id={m.id} nombre={m.nombre} />}
                      </div>
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Seccion>
        <Seccion titulo="Agregar método" className="xl:sticky xl:top-10">
          <FormMetodo />
        </Seccion>
      </div>
    </div>
  );
}
