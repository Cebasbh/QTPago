import type { Metadata } from "next";
import { Encabezado, Tarjeta } from "@/components/ui";
import { obtenerCategorias, obtenerMetodos } from "@/lib/datos";
import { FormGastoFijo } from "../form-gasto-fijo";

export const metadata: Metadata = { title: "Nuevo gasto fijo" };

export default async function PaginaNuevoGastoFijo() {
  const [categorias, metodos] = await Promise.all([obtenerCategorias(), obtenerMetodos()]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Nuevo gasto fijo" volver="/gastos-fijos" />
      <Tarjeta>
        <FormGastoFijo categorias={categorias} metodos={metodos} />
      </Tarjeta>
    </div>
  );
}
