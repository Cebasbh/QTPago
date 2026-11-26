import type { Metadata } from "next";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, Punto, Tarjeta, Vacio } from "@/components/ui";
import { obtenerCategorias, obtenerMonedaCuenta } from "@/lib/datos";
import { hoyLima, periodoDe } from "@/lib/fechas";
import { dinero, porcentaje } from "@/lib/formato";
import { avancePresupuesto, esPeriodoPresupuesto, obtenerPresupuestos } from "@/lib/presupuestos";
import { FormPresupuesto } from "./form-presupuesto";

export const metadata: Metadata = { title: "Presupuestos" };

export default async function PaginaPresupuestos({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const periodo = esPeriodoPresupuesto(p) ? p : periodoDe(hoyLima());
  const [categorias, moneda, presupuestos] = await Promise.all([
    obtenerCategorias(),
    obtenerMonedaCuenta(),
    obtenerPresupuestos(periodo),
  ]);
  const porCategoria = new Map(presupuestos.map((presupuesto) => [presupuesto.categoria_id, presupuesto]));
  const disponibles = categorias.filter((categoria) =>
    categoria.tipo === "gasto" && categoria.activo && !porCategoria.has(categoria.id),
  );

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado titulo="Presupuestos" />
      <SelectorPeriodo periodo={periodo} ruta="/presupuestos" />

      {presupuestos.length === 0 && (
        <Tarjeta className="mb-4">
          <Vacio>Aún no tienes presupuestos para este mes.</Vacio>
        </Tarjeta>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {categorias.map((categoria) => {
          const presupuesto = porCategoria.get(categoria.id);
          if (!presupuesto) return null;
          const avance = avancePresupuesto(presupuesto);
          return (
            <Tarjeta key={categoria.id}>
              <h2 className="flex items-center gap-2 font-semibold">
                <Punto color={categoria.color} /> {categoria.nombre}
              </h2>
              <p className="mt-3 text-sm text-tenue">
                Gastado <span className="font-semibold text-texto num">{dinero(presupuesto.gastado, moneda)}</span>{" "}
                de <span className="num">{dinero(presupuesto.limite, moneda)}</span>
              </p>
              <progress
                value={Math.min(avance.porcentaje, 100)}
                max={100}
                aria-label={`Avance de ${categoria.nombre}`}
                aria-valuetext={porcentaje(avance.porcentaje, 1)}
                className="mt-2 h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-superficie-3 [&::-webkit-progress-value]:bg-marca-600 [&::-moz-progress-bar]:bg-marca-600"
              />
              <p className="mt-1 flex justify-between gap-2 text-sm text-tenue">
                <span>{avance.disponible < 0 ? "Exceso" : "Disponible"} <span className="num">{dinero(Math.abs(avance.disponible), moneda)}</span></span>
                <span className="num">{porcentaje(avance.porcentaje, 1)}</span>
              </p>
              <details className="mt-4 border-t border-borde pt-3">
                <summary className="cursor-pointer text-sm font-semibold text-marca-600">Editar límite</summary>
                <div className="mt-3">
                  <FormPresupuesto key={periodo} periodo={periodo} moneda={moneda} presupuesto={presupuesto} />
                </div>
              </details>
            </Tarjeta>
          );
        })}
      </div>

      {disponibles.length > 0 && (
        <Tarjeta className="mt-4">
          <h2 className="mb-3 font-semibold">Nuevo presupuesto</h2>
          <FormPresupuesto key={periodo} periodo={periodo} moneda={moneda} categorias={disponibles} />
        </Tarjeta>
      )}
      {presupuestos.length === 0 && disponibles.length === 0 && (
        <p className="text-sm text-tenue">Activa o crea una categoría de gasto en Ajustes para establecer un límite.</p>
      )}
    </div>
  );
}
