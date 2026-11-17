import type { Metadata } from "next";
import Link from "next/link";
import { FilaMovimiento } from "@/components/fila-movimiento";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, Tarjeta, Vacio, cx } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos, obtenerPerfil } from "@/lib/datos";
import { esPeriodoValido, fechaCorta, hoyLima, periodoDe, rangoPeriodo } from "@/lib/fechas";
import { dinero } from "@/lib/formato";
import { requerirUsuario } from "@/lib/supabase/server";
import type { Movimiento } from "@/lib/tipos";

export const metadata: Metadata = { title: "Movimientos" };

const FILTROS = [
  ["todos", "Todos"],
  ["gasto", "Gastos"],
  ["ingreso", "Ingresos"],
] as const;

export default async function PaginaMovimientos({ searchParams }: { searchParams: Promise<{ p?: string; tipo?: string }> }) {
  const sp = await searchParams;
  const hoy = hoyLima();
  const periodo = esPeriodoValido(sp.p) ? sp.p : periodoDe(hoy);
  const filtro = sp.tipo === "gasto" || sp.tipo === "ingreso" ? sp.tipo : "todos";
  const { desde, hasta } = rangoPeriodo(periodo);

  const { supabase } = await requerirUsuario();
  let consulta = supabase
    .from("movimientos")
    .select("*, compras_cuotas(numero_cuotas)")
    .gte("fecha", desde)
    .lte("fecha", hasta)
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false });
  if (filtro !== "todos") consulta = consulta.eq("tipo", filtro);

  const [{ data, error }, categorias, metodos, perfil] = await Promise.all([
    consulta,
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerPerfil(),
  ]);
  if (error) throw error;

  const movimientos = (data ?? []).map((d) => {
    const cc = (d as { compras_cuotas: unknown }).compras_cuotas as { numero_cuotas: number } | { numero_cuotas: number }[] | null;
    const compra = Array.isArray(cc) ? cc[0] : cc;
    return { m: num(d as Movimiento, ["monto"]), cuotas: compra?.numero_cuotas };
  });
  const catPorId = new Map(categorias.map((c) => [c.id, c]));
  const metPorId = new Map(metodos.map((m) => [m.id, m]));

  // Totales solo en la moneda de referencia (no hay conversión automática).
  const enMoneda = movimientos.filter(({ m }) => m.moneda_codigo === perfil.moneda_codigo);
  const ingresos = enMoneda.filter(({ m }) => m.tipo === "ingreso").reduce((s, { m }) => s + m.monto, 0);
  const gastos = enMoneda.filter(({ m }) => m.tipo === "gasto").reduce((s, { m }) => s + m.monto, 0);

  const porDia = new Map<string, typeof movimientos>();
  for (const x of movimientos) porDia.set(x.m.fecha, [...(porDia.get(x.m.fecha) ?? []), x]);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado titulo="Movimientos" />
      <SelectorPeriodo periodo={periodo} ruta="/movimientos" extra={{ tipo: filtro === "todos" ? undefined : filtro }} />
      <div className="mb-3 flex gap-2">
        {FILTROS.map(([v, t]) => (
          <Link
            key={v}
            href={`/movimientos?p=${periodo}${v === "todos" ? "" : `&tipo=${v}`}`}
            className={cx(
              "rounded-full px-3 py-1 text-sm font-medium",
              filtro === v ? "bg-marca-700 text-zinc-950" : "bg-superficie text-tenue ring-1 ring-borde",
            )}
          >
            {t}
          </Link>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-superficie p-3 ring-1 ring-borde">
          <p className="text-tenue">Ingresos</p>
          <p className="font-semibold text-emerald-400 num">{dinero(ingresos, perfil.moneda_codigo)}</p>
        </div>
        <div className="rounded-xl bg-superficie p-3 ring-1 ring-borde">
          <p className="text-tenue">Gastos</p>
          <p className="font-semibold num">{dinero(gastos, perfil.moneda_codigo)}</p>
        </div>
      </div>
      {movimientos.length === 0 ? (
        <Vacio>No hay movimientos en este mes.</Vacio>
      ) : (
        <div className="space-y-4">
          {[...porDia.entries()].map(([dia, lista]) => (
            <div key={dia}>
              <p className="mb-1 px-1 text-xs font-semibold tracking-wide text-tenue uppercase">
                {dia === hoy ? "Hoy" : fechaCorta(dia)}
              </p>
              <Tarjeta className="divide-y divide-borde p-0">
                {lista.map(({ m, cuotas }) => (
                  <FilaMovimiento
                    key={m.id}
                    m={m}
                    hoy={hoy}
                    cuotas={cuotas}
                    categoria={catPorId.get(m.categoria_id)}
                    metodo={m.metodo_pago_id ? metPorId.get(m.metodo_pago_id) : undefined}
                  />
                ))}
              </Tarjeta>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
