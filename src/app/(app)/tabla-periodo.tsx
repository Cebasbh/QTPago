import Link from "next/link";
import { Tarjeta, TituloSeccion, cx } from "@/components/ui";
import { dinero } from "@/lib/formato";
import type { TablaPeriodo as Tabla } from "@/lib/resumen-mensual";

/**
 * Tabla mes a mes (un año o un rango) o año a año (todo el historial o un rango largo): ingresos, gastos y saldo al
 * cierre de cada fila. Cada mes o año abre su propio resumen. En el celular la tabla se desplaza dentro de la tarjeta,
 * sin ensanchar la pantalla.
 */
export function TablaPeriodo({ tabla, moneda }: { tabla: Tabla; moneda: string }) {
  const porMes = tabla.agrupacion === "mes";
  const celda = "py-2 pl-3 text-right whitespace-nowrap num";
  return (
    <Tarjeta className="lg:col-span-3">
      <TituloSeccion>{porMes ? "Mes a mes" : "Año a año"}</TituloSeccion>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-borde text-xs text-tenue">
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                {porMes ? "Mes" : "Año"}
              </th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">
                Ingresos
              </th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">
                Gastos
              </th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">
                Saldo al cierre
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {tabla.filas.map((f) => (
              <tr key={f.clave}>
                <th scope="row" className="py-2 pr-3 text-left font-normal">
                  <Link href={f.href} className="font-medium text-marca-600 hover:underline">
                    {f.nombre}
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
