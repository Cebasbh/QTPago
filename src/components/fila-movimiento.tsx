import Link from "next/link";
import { CreditCard, Repeat } from "lucide-react";
import { fechaDiaMes, type FechaISO } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { estadoEfectivo, type Categoria, type MetodoPago, type Movimiento } from "@/lib/tipos";
import { InsigniaEstado, Punto, cx } from "./ui";

export function FilaMovimiento({
  m,
  categoria,
  metodo,
  hoy,
  cuotas,
}: {
  m: Movimiento;
  categoria?: Categoria;
  metodo?: MetodoPago;
  hoy: FechaISO;
  cuotas?: number;
}) {
  const est = estadoEfectivo(m, hoy);
  return (
    <Link
      href={`/movimientos/${m.id}`}
      className={cx(
        "flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-superficie-2",
        est === "vencido" && "bg-red-500/[0.04] shadow-[inset_3px_0_0_var(--color-red-500)]",
      )}
    >
      <Punto color={categoria?.color ?? "#94a3b8"} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{m.descripcion || categoria?.nombre || "Movimiento"}</p>
        <p className="flex items-center gap-1 truncate text-xs text-tenue">
          {cuotas ? <CreditCard className="size-3" aria-hidden /> : m.gasto_fijo_id ? <Repeat className="size-3" aria-hidden /> : null}
          {[fechaDiaMes(m.fecha), categoria?.nombre, metodo?.nombre, cuotas ? `${cuotas} cuota${cuotas > 1 ? "s" : ""}` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className={cx("font-semibold num", m.tipo === "ingreso" ? "text-emerald-400" : "text-texto")}>
          {m.tipo === "ingreso" ? "+" : "−"}
          {dinero(m.monto, m.moneda_codigo)}
        </span>
        {m.tipo === "gasto" && est !== "pagado" && <InsigniaEstado estado={est} />}
      </div>
    </Link>
  );
}
