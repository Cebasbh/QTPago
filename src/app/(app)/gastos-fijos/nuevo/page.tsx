import type { Metadata } from "next";
import { Encabezado, Tarjeta } from "@/components/ui";
import { obtenerCategorias, obtenerMetodos, obtenerMonedaCuenta } from "@/lib/datos";
import { hoyLima } from "@/lib/fechas";
import { FormGastoFijo } from "../form-gasto-fijo";

export const metadata: Metadata = { title: "Nuevo gasto fijo" };

export default async function PaginaNuevoGastoFijo() {
  const [categorias, metodos, moneda] = await Promise.all([
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerMonedaCuenta(),
  ]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Nuevo gasto fijo" volver="/gastos-fijos" />
      <Tarjeta>
        <FormGastoFijo categorias={categorias} metodos={metodos} moneda={moneda} hoy={hoyLima()} />
      </Tarjeta>
    </div>
  );
}
