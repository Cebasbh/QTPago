import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Tarjeta } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import type { GastoFijo } from "@/lib/tipos";
import { esUuid } from "@/lib/validacion";
import { alternarGastoFijo } from "../acciones";
import { FormGastoFijo } from "../form-gasto-fijo";

export const metadata: Metadata = { title: "Editar gasto fijo" };

export default async function PaginaEditarGastoFijo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const { supabase } = await requerirUsuario();
  const [{ data }, categorias, metodos] = await Promise.all([
    supabase.from("gastos_fijos").select("*").eq("id", id).maybeSingle(),
    obtenerCategorias(),
    obtenerMetodos(),
  ]);
  if (!data) notFound();
  const gasto = num(data as GastoFijo, ["monto"]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Editar gasto fijo" volver="/gastos-fijos" />
      <Tarjeta className="mb-4">
        <FormGastoFijo gasto={gasto} categorias={categorias} metodos={metodos} />
      </Tarjeta>
      <form action={alternarGastoFijo}>
        <input type="hidden" name="id" value={gasto.id} />
        <input type="hidden" name="activo" value={String(!gasto.activo)} />
        <BotonEnviar variante={gasto.activo ? "peligro" : "secundario"} className="w-full" pendiente="…">
          {gasto.activo ? "Desactivar (ya no aplica)" : "Reactivar"}
        </BotonEnviar>
      </form>
      <p className="mt-2 text-center text-xs text-tenue">Al desactivarlo deja de generarse desde el próximo mes; el historial se conserva.</p>
    </div>
  );
}
