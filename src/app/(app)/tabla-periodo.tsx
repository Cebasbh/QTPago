import Link from "next/link";
import { BarraCarga } from "@/components/cliente";
import { Tarjeta, TituloSeccion, cx } from "@/components/ui";
import { dinero } from "@/lib/formato";
import type { TablaPeriodo as Tabla } from "@/lib/resumen-mensual";

/**
 * Tabla mes a mes (un año o un rango) o año a año (todo el historial o un rango largo): ingresos, gastos y saldo al
 * cierre de cada fila. Cada mes o año abre su propio resumen y lo avisa mientras carga. En el celular la letra y los
 * márgenes se ajustan para que las cuatro columnas quepan desde 360 px; si un monto largo no cabe, la tabla se
 * desplaza dentro de la tarjeta, sin ensanchar la pantalla, y una sombra en el borde avisa de que hay más («desliza»,
 * en globals.css).
 */
export function TablaPeriodo({ tabla, moneda }: { tabla: Tabla; moneda: string }) {
  const porMes = tabla.agrupacion === "mes";
  const titulo = "py-2 pl-2 text-right align-bottom font-medium sm:pl-3";
  const celda = "py-2 pl-2 text-right whitespace-nowrap num sm:pl-3";
  return (
    <Tarjeta className="lg:col-span-3">
      <TituloSeccion>{porMes ? "Mes a mes" : "Año a año"}</TituloSeccion>
      <div className="desliza">
        <table className="w-full text-xs min-[390px]:text-[13px] sm:text-sm">
          <thead>
            <tr className="border-b border-borde text-xs text-tenue">
              <th scope="col" className="py-2 pr-2 text-left align-bottom font-medium sm:pr-3">
                {porMes ? "Mes" : "Año"}
              </th>
              <th scope="col" className={titulo}>
                Ingresos
              </th>
              <th scope="col" className={titulo}>
                Gastos
              </th>
              <th scope="col" className={titulo}>
                Saldo al cierre
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {tabla.filas.map((f) => (
              <tr key={f.clave}>
                <th scope="row" className="py-2 pr-2 text-left font-normal sm:pr-3">
                  {/* El relleno vertical agranda el área táctil del enlace sin separar más las filas. */}
                  <Link href={f.href} className="relative -my-1.5 inline-block py-1.5 font-medium text-marca-600 hover:underline">
                    {f.nombre}
                    <BarraCarga className="inset-x-0 bottom-0.5" />
                  </Link>
                  {f.detalle && <span className="block text-xs text-tenue">{f.detalle}</span>}
                </th>
                <td className={cx(celda, f.ingresos ? "text-emerald-400" : "text-tenue")}>{f.ingresos ? dinero(f.ingresos, moneda) : "—"}</td>
                <td className={cx(celda, !f.gastos && "text-tenue")}>{f.gastos ? dinero(f.gastos, moneda) : "—"}</td>
                <td className={cx(celda, "font-medium", f.saldoCierre < 0 && "text-red-400")}>{dinero(f.saldoCierre, moneda)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}
