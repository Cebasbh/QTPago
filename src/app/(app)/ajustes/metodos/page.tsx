import type { Metadata } from "next";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Tarjeta, TituloSeccion } from "@/components/ui";
import { obtenerMetodos } from "@/lib/datos";
import { NOMBRE_TIPO_METODO, type MetodoPago } from "@/lib/tipos";
import { alternarMetodo } from "../acciones";
import { FormEliminar } from "../eliminar";
import { FormMetodo } from "../formularios";
import { obtenerUso, sinUso, UsoDe } from "../uso";

export const metadata: Metadata = { title: "Métodos de pago" };

function Nombre({ metodo }: { metodo: MetodoPago }) {
  return (
    <div className="flex-1">
      <p className={metodo.activo ? "font-medium" : "font-medium text-apagado line-through"}>{metodo.nombre}</p>
      <p className="text-xs text-tenue">{NOMBRE_TIPO_METODO[metodo.tipo]}</p>
    </div>
  );
}

export default async function PaginaMetodos() {
  const [metodos, uso] = await Promise.all([obtenerMetodos(), obtenerUso("metodos_pago")]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado
        titulo="Métodos de pago"
        volver="/ajustes"
        subtitulo="Los desactivados no aparecen al registrar, pero se conservan en tu historial."
      />
      <Tarjeta className="mb-4">
        <TituloSeccion>Tus métodos</TituloSeccion>
        <ul className="divide-y divide-borde">
          {metodos.map((m) => (
            <li key={m.id} className="py-1.5">
              {m.tipo === "credito" ? (
                // El método de una tarjeta se renombra y se desactiva desde su tarjeta.
                <div className="flex min-h-11 items-center gap-3">
                  <Nombre metodo={m} />
                  <span className="text-xs text-apagado">Desde su tarjeta</span>
                </div>
              ) : (
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3">
                    <Nombre metodo={m} />
                    <span className="text-xs text-marca-700 group-open:hidden">Editar</span>
                  </summary>
                  <div className="mt-2 mb-1 space-y-2 rounded-xl bg-superficie-2 p-3">
                    <FormMetodo metodo={m} />
                    <UsoDe uso={uso.get(m.id)} genero="o" />
                    <form action={alternarMetodo}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="activo" value={String(!m.activo)} />
                      <BotonEnviar variante={m.activo ? "peligro" : "secundario"} className="w-full min-h-11" pendiente="…">
                        {m.activo ? "Desactivar" : "Reactivar"}
                      </BotonEnviar>
                    </form>
                    {sinUso(uso.get(m.id)) && <FormEliminar que="metodo" id={m.id} nombre={m.nombre} />}
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Tarjeta>
      <Tarjeta>
        <TituloSeccion>Agregar método</TituloSeccion>
        <FormMetodo />
      </Tarjeta>
    </div>
  );
}
