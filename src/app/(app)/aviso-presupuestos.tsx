import Link from "next/link";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { FlechaFila } from "@/components/cliente";
import { cx, Punto } from "@/components/ui";
import type { AlertaPresupuesto } from "@/lib/alertas-presupuesto";
import type { Periodo } from "@/lib/fechas";
import { dinero, porcentaje } from "@/lib/formato";
import type { Categoria } from "@/lib/tipos";

/** Frase de una alerta: cuánto se usó y cuánto queda o se pasó. */
export function detalleAlerta(a: AlertaPresupuesto, moneda: string): string {
  return a.nivel === "superado"
    ? `Superaste el límite por ${dinero(-a.disponible, moneda)} (${porcentaje(a.porcentaje, 0)})`
    : a.disponible === 0
      ? "Llegaste al límite"
      : `Usaste el ${porcentaje(a.porcentaje, 0)}: quedan ${dinero(a.disponible, moneda)}`;
}

/**
 * RF17 · Aviso de las categorías cerca del límite (80 %) o por encima. Lleva a Presupuestos del mismo mes. Rojo si
 * alguna se pasó; ámbar si solo hay categorías cerca. Sin alertas no se pinta nada.
 */
export function AvisoPresupuestos({
  alertas,
  categorias,
  moneda,
  periodo,
  className,
}: {
  alertas: AlertaPresupuesto[];
  categorias: Categoria[];
  moneda: string;
  periodo: Periodo;
  className?: string;
}) {
  if (alertas.length === 0) return null;
  const porId = new Map(categorias.map((c) => [c.id, c]));
  const superadas = alertas.filter((a) => a.nivel === "superado").length;
  const cerca = alertas.length - superadas;
  const Icono = superadas > 0 ? CircleAlert : TriangleAlert;
  const titulo = [
    superadas > 0 && `${superadas} presupuesto${superadas > 1 ? "s" : ""} superado${superadas > 1 ? "s" : ""}`,
    cerca > 0 && `${cerca} cerca del límite`,
  ]
    .filter(Boolean)
    .join(" · ");
  const visibles = alertas.slice(0, 3);

  return (
    <Link
      href={`/presupuestos?p=${periodo}`}
      className={cx(
        "group block rounded-2xl border px-4 py-3.5 transition-colors",
        superadas > 0 ? "border-red-500/30 bg-red-500/10 hover:bg-red-500/15" : "border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15",
        className,
      )}
    >
      <span className="flex items-center gap-2">
        <Icono className={cx("size-4 shrink-0", superadas > 0 ? "text-red-400" : "text-amber-400")} aria-hidden />
        <span className={cx("flex-1 text-sm font-semibold", superadas > 0 ? "text-red-300" : "text-amber-200")}>{titulo}</span>
        <FlechaFila />
      </span>
      <ul className="mt-2 space-y-1 text-sm">
        {visibles.map((a) => {
          const c = porId.get(a.categoria_id);
          return (
            <li key={a.categoria_id} className="flex items-center gap-2">
              <Punto color={c?.color ?? "#94a3b8"} />
              <span className="min-w-0 truncate font-medium text-texto">{c?.nombre ?? "Categoría"}</span>
              <span className={cx("ml-auto shrink-0 text-xs num", a.nivel === "superado" ? "text-red-300" : "text-amber-200")}>
                {detalleAlerta(a, moneda)}
              </span>
            </li>
          );
        })}
        {alertas.length > visibles.length && <li className="text-xs text-tenue">y {alertas.length - visibles.length} más</li>}
      </ul>
    </Link>
  );
}
