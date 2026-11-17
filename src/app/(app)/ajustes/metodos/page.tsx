import type { Metadata } from "next";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Tarjeta, TituloSeccion } from "@/components/ui";
import { obtenerMetodos } from "@/lib/datos";
import { NOMBRE_TIPO_METODO } from "@/lib/tipos";
import { alternarMetodo } from "../acciones";
import { FormMetodo } from "../formularios";

export const metadata: Metadata = { title: "Métodos de pago" };

export default async function PaginaMetodos() {
  const metodos = await obtenerMetodos();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Métodos de pago" volver="/ajustes" />
      <Tarjeta className="mb-4">
        <TituloSeccion>Tus métodos</TituloSeccion>
        <ul className="divide-y divide-borde">
          {metodos.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <div className="flex-1">
                <p className={m.activo ? "font-medium" : "font-medium text-apagado line-through"}>{m.nombre}</p>
                <p className="text-xs text-tenue">{NOMBRE_TIPO_METODO[m.tipo]}</p>
              </div>
              {m.tipo === "credito" ? (
                <span className="text-xs text-apagado">Desde su tarjeta</span>
              ) : (
                <form action={alternarMetodo}>
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="activo" value={String(!m.activo)} />
                  <BotonEnviar variante="fantasma" className="px-2 py-1" pendiente="…">
                    {m.activo ? "Desactivar" : "Reactivar"}
                  </BotonEnviar>
                </form>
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
