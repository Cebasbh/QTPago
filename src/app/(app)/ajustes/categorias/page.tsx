import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, IndicadorEditar, Insignia, Seccion, cx } from "@/components/ui";
import { obtenerCategorias } from "@/lib/datos";
import type { Categoria } from "@/lib/tipos";
import { alternarCategoria } from "../acciones";
import { FormEliminar } from "../eliminar";
import { FormCategoria } from "../formularios";
import { obtenerUso, sinUso, UsoDe, type Uso } from "../uso";

export const metadata: Metadata = { title: "Categorías" };

function Lista({ categorias, uso }: { categorias: Categoria[]; uso: Map<string, Uso> }) {
  return (
    <ul className="-mx-2 divide-y divide-borde">
      {categorias.map((c) => (
        <li key={c.id}>
          <details className="plegable group">
            <summary className="my-1 flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl px-2 transition-colors hover:bg-superficie-2/60">
              <span className="size-3 shrink-0 rounded-full ring-2 ring-white/5" style={{ backgroundColor: c.color }} aria-hidden />
              <span className={cx("min-w-0 flex-1 truncate", c.activo ? "text-texto" : "text-apagado")}>{c.nombre}</span>
              {!c.activo && <Insignia>Desactivada</Insignia>}
              <IndicadorEditar />
            </summary>
            <div className="mx-2 mb-3 space-y-4 rounded-xl border border-borde bg-fondo/50 p-4">
              <FormCategoria categoria={c} />
              <UsoDe uso={uso.get(c.id)} genero="a" />
              <div className="grid gap-2 border-t border-borde pt-4 sm:grid-cols-2 sm:items-start">
                <form action={alternarCategoria}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="activo" value={String(!c.activo)} />
                  <BotonEnviar variante={c.activo ? "peligro" : "secundario"} className="w-full min-h-11" pendiente="…">
                    {c.activo ? "Desactivar" : "Reactivar"}
                  </BotonEnviar>
                </form>
                {sinUso(uso.get(c.id)) && <FormEliminar que="categoria" id={c.id} nombre={c.nombre} />}
              </div>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

export default async function PaginaCategorias() {
  const [categorias, uso] = await Promise.all([obtenerCategorias(), obtenerUso("categorias")]);
  return (
    <div className="mx-auto w-full max-w-2xl xl:max-w-5xl">
      <Encabezado
        titulo="Categorías"
        volver="/ajustes"
        subtitulo="Las desactivadas no aparecen al registrar, pero se conservan en tu historial."
      />
      <div className="entrada grid grid-cols-1 items-start gap-4 xl:grid-cols-2 xl:gap-6">
        {(["gasto", "ingreso"] as const).map((tipo) => {
          const lista = categorias.filter((c) => c.tipo === tipo);
          return (
            <Seccion
              key={tipo}
              titulo={tipo === "gasto" ? "Gastos" : "Ingresos"}
              accion={<span className="pt-0.5 text-sm text-apagado num">{lista.length === 1 ? "1 categoría" : `${lista.length} categorías`}</span>}
            >
              <Lista categorias={lista} uso={uso} />
              <div className="mt-3 border-t border-borde pt-5">
                <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-texto-2">
                  <Plus className="size-4 text-marca-600" aria-hidden /> Nueva categoría de {tipo === "gasto" ? "gastos" : "ingresos"}
                </p>
                <FormCategoria tipo={tipo} />
              </div>
            </Seccion>
          );
        })}
      </div>
    </div>
  );
}
