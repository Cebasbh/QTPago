import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Tarjeta } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos, obtenerMonedaCuenta } from "@/lib/datos";
import { hoyLima } from "@/lib/fechas";
import { normalizarFrecuencia } from "@/lib/gastos-fijos";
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
  const [{ data }, categorias, metodos, moneda] = await Promise.all([
    supabase.from("gastos_fijos").select("*").eq("id", id).maybeSingle(),
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerMonedaCuenta(),
  ]);
  if (!data) notFound();
  const bruto = num(data as GastoFijo, ["monto"]);
  const gasto: GastoFijo = { ...bruto, frecuencia: normalizarFrecuencia(bruto.frecuencia) };
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Editar gasto fijo" volver="/gastos-fijos" />
      <Tarjeta className="mb-4">
        <FormGastoFijo gasto={gasto} categorias={categorias} metodos={metodos} moneda={moneda} hoy={hoyLima()} />
      </Tarjeta>
      <form action={alternarGastoFijo}>
        <input type="hidden" name="id" value={gasto.id} />
        <input type="hidden" name="activo" value={String(!gasto.activo)} />
        <BotonEnviar variante={gasto.activo ? "peligro" : "secundario"} className="w-full" pendiente="…">
          {gasto.activo ? "Desactivar (ya no aplica)" : "Reactivar"}
        </BotonEnviar>
      </form>
      <p className="mt-2 text-center text-xs text-tenue">
        Al desactivarlo deja de generarse en próximos periodos; el historial ya registrado se conserva.
      </p>
    </div>
  );
}
