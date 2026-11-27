import { Punto, Tarjeta, TituloSeccion, Vacio, cx } from "@/components/ui";
import { dinero } from "@/lib/formato";
import type { GrupoGasto } from "@/lib/resumen-mensual";

/**
 * Tarjeta de un resumen de gastos del periodo. Cada grupo muestra su nombre, su monto y su porcentaje escritos; la
 * barra y el color solo acompañan, así que la información no depende del color.
 */
export function ResumenGastos({
  titulo,
  grupos,
  moneda,
  vacio = "Sin gastos registrados este mes.",
  dosColumnas = false,
  className,
  children,
}: {
  titulo: string;
  grupos: GrupoGasto[];
  moneda: string;
  /** Aviso cuando el periodo no tiene gastos. */
  vacio?: string;
  dosColumnas?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const mayor = Math.max(0, ...grupos.map((g) => g.total));
  return (
    <Tarjeta className={className}>
      <TituloSeccion>{titulo}</TituloSeccion>
      {grupos.length === 0 ? (
        <Vacio>{vacio}</Vacio>
      ) : (
        <ul className={cx("grid gap-x-8 gap-y-3", dosColumnas && "sm:grid-cols-2")}>
          {grupos.map((g) => (
            <li key={g.clave}>
              <div className="flex items-center gap-2 text-sm">
                <Punto color={g.color} />
                <span className="min-w-0 flex-1 break-words">{g.nombre}</span>
                <span className="font-medium whitespace-nowrap num">{dinero(g.total, moneda)}</span>
                <span className="w-9 shrink-0 text-right text-xs text-tenue num">{`${g.porcentaje}%`}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-superficie-3" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${mayor ? (g.total / mayor) * 100 : 0}%`, backgroundColor: g.color }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {children}
    </Tarjeta>
  );
}
