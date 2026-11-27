import Link from "next/link";
import { BarraCarga } from "@/components/cliente";
import { Tarjeta, TituloSeccion, cx } from "@/components/ui";
import { dinero } from "@/lib/formato";
import type { TablaPeriodo as Tabla } from "@/lib/resumen-mensual";

/**
 * Tabla mes a mes (un año o un rango) o año a año (todo el historial o un rango largo): ingresos, gastos y saldo al
 * cierre de cada fila. Cada mes o año abre su propio resumen y lo avisa mientras carga; se toca en un área de 44 px,
 * como los demás botones. La letra y los márgenes crecen con la pantalla: con 11 px y 4 px entre columnas, las cuatro
 * caben desde 320 px. Si un monto largo no cabe, la tabla se desplaza dentro de la tarjeta, sin ensanchar la pantalla,
 * y una sombra en el borde avisa de que hay más («desliza», en globals.css).
 */
export function TablaPeriodo({ tabla, moneda }: { tabla: Tabla; moneda: string }) {
  const porMes = tabla.agrupacion === "mes";
  const titulo = "py-2 pl-1 text-right align-bottom font-medium min-[360px]:pl-2 sm:pl-3";
  const celda = "py-2 pl-1 text-right whitespace-nowrap num min-[360px]:pl-2 sm:pl-3";
  return (
    <Tarjeta className="lg:col-span-3">
      <TituloSeccion>{porMes ? "Mes a mes" : "Año a año"}</TituloSeccion>
      <div className="desliza">
        <table className="w-full text-[11px] min-[360px]:text-xs min-[390px]:text-[13px] sm:text-sm">
          <thead>
            <tr className="border-b border-borde text-[11px] text-tenue min-[360px]:text-xs">
              <th scope="col" className="py-2 pr-1 text-left align-bottom font-medium min-[360px]:pr-2 sm:pr-3">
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
                <th scope="row" className="pr-1 text-left font-normal min-[360px]:pr-2 sm:pr-3">
                  {/* Área de al menos 44 × 44 px: el enlace la cubre entera con su ::after, también las fechas de un rango. */}
                  <div className="relative flex min-h-11 min-w-11 flex-col justify-center py-1.5">
                    <Link href={f.href} className="font-medium text-marca-600 after:absolute after:inset-0 hover:underline">
                      <span className="relative">
                        {f.nombre}
                        <BarraCarga className="inset-x-0 -bottom-1" />
                      </span>
                    </Link>
                    {f.detalle && <span className="text-[11px] text-tenue min-[360px]:text-xs">{f.detalle}</span>}
                  </div>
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
