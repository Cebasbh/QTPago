import type { Metadata } from "next";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Punto, Tarjeta, TituloSeccion } from "@/components/ui";
import { obtenerCategorias } from "@/lib/datos";
import type { Categoria } from "@/lib/tipos";
import { alternarCategoria } from "../acciones";
import { FormEliminar } from "../eliminar";
import { FormCategoria } from "../formularios";
import { obtenerUso, sinUso, UsoDe, type Uso } from "../uso";

export const metadata: Metadata = { title: "Categorías" };

function Lista({ categorias, uso }: { categorias: Categoria[]; uso: Map<string, Uso> }) {
  return (
    <ul className="divide-y divide-borde">
      {categorias.map((c) => (
        <li key={c.id} className="py-2">
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2">
              <Punto color={c.color} />
              <span className={c.activo ? "flex-1" : "flex-1 text-apagado line-through"}>{c.nombre}</span>
              <span className="text-xs text-marca-700 group-open:hidden">Editar</span>
            </summary>
            <div className="mt-3 space-y-2 rounded-xl bg-superficie-2 p-3">
              <FormCategoria categoria={c} />
              <UsoDe uso={uso.get(c.id)} genero="a" />
              <form action={alternarCategoria}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="activo" value={String(!c.activo)} />
                <BotonEnviar variante={c.activo ? "peligro" : "secundario"} className="w-full min-h-11" pendiente="…">
                  {c.activo ? "Desactivar" : "Reactivar"}
                </BotonEnviar>
              </form>
              {sinUso(uso.get(c.id)) && <FormEliminar que="categoria" id={c.id} nombre={c.nombre} />}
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
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado
        titulo="Categorías"
        volver="/ajustes"
        subtitulo="Las desactivadas no aparecen al registrar, pero se conservan en tu historial."
      />
      {(["gasto", "ingreso"] as const).map((tipo) => (
        <Tarjeta key={tipo} className="mb-4">
          <TituloSeccion>{tipo === "gasto" ? "Gastos" : "Ingresos"}</TituloSeccion>
          <Lista categorias={categorias.filter((c) => c.tipo === tipo)} uso={uso} />
          <div className="mt-3 border-t border-borde pt-3">
            <FormCategoria tipo={tipo} />
          </div>
        </Tarjeta>
      ))}
    </div>
  );
}
