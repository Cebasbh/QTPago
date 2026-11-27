import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, Plus } from "lucide-react";
import { FilaMovimiento } from "@/components/fila-movimiento";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, EnlaceBoton, Tarjeta, Vacio, cx } from "@/components/ui";
import { AvisoPresupuestos } from "../aviso-presupuestos";
import { num, obtenerCategorias, obtenerMetodos, obtenerPerfil } from "@/lib/datos";
import { esPeriodoValido, fechaCorta, hoyLima, periodoDe, rangoPeriodo } from "@/lib/fechas";
import { alertasPresupuesto } from "@/lib/alertas-presupuesto";
import { dinero } from "@/lib/formato";
import { esPeriodoPresupuesto, obtenerPresupuestos } from "@/lib/presupuestos";
import { requerirUsuario } from "@/lib/supabase/server";
import { estadoEfectivo, type Movimiento } from "@/lib/tipos";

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

  const [{ data, error }, categorias, metodos, perfil, presupuestos] = await Promise.all([
    consulta,
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerPerfil(),
    esPeriodoPresupuesto(periodo) ? obtenerPresupuestos(periodo) : [],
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
  const vencidos = movimientos.filter(({ m }) => estadoEfectivo(m, hoy) === "vencido").length;

  const porDia = new Map<string, typeof movimientos>();
  for (const x of movimientos) porDia.set(x.m.fecha, [...(porDia.get(x.m.fecha) ?? []), x]);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo="Movimientos"
        subtitulo="Toca un movimiento para editarlo o eliminarlo; los totales se actualizan al guardar."
        accion={
          <EnlaceBoton href="/movimientos/nuevo" className="min-h-11 px-3 max-sm:hidden">
            <Plus className="size-4" aria-hidden /> Nuevo
          </EnlaceBoton>
        }
      />
      <SelectorPeriodo periodo={periodo} ruta="/movimientos" extra={{ tipo: filtro === "todos" ? undefined : filtro }} />
      <div className="entrada space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {FILTROS.map(([v, t]) => (
            <Link
              key={v}
              href={`/movimientos?p=${periodo}${v === "todos" ? "" : `&tipo=${v}`}`}
              aria-current={filtro === v ? "page" : undefined}
              className={cx(
                "flex min-h-9 items-center rounded-full px-3.5 text-sm font-medium transition-colors",
                filtro === v ? "bg-marca-700 text-zinc-950" : "bg-superficie text-tenue ring-1 ring-borde hover:text-texto-2",
              )}
            >
              {t}
            </Link>
          ))}
          <EnlaceBoton href="/movimientos/nuevo" className="ml-auto min-h-9 px-3 py-1 sm:hidden">
            <Plus className="size-4" aria-hidden /> Nuevo
          </EnlaceBoton>
        </div>
        <div className="grid grid-cols-3 gap-2 text-sm sm:gap-3">
          {(
            [
              ["Ingresos", ingresos, "text-emerald-400"],
              ["Gastos", gastos, "text-texto"],
              ["Balance", ingresos - gastos, ingresos - gastos < 0 ? "text-red-400" : "text-texto"],
            ] as const
          ).map(([titulo, valor, clase]) => (
            <div key={titulo} className="min-w-0 rounded-xl border border-borde bg-superficie px-3 py-2.5">
              <p className="text-xs text-tenue">{titulo}</p>
              <p className={cx("truncate font-semibold num", clase)}>{dinero(valor, perfil.moneda_codigo)}</p>
            </div>
          ))}
        </div>
        <AvisoPresupuestos alertas={alertasPresupuesto(presupuestos)} categorias={categorias} moneda={perfil.moneda_codigo} periodo={periodo} />
        {vencidos > 0 && (
          <Link
            href={`/pagos?p=${periodo}`}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-sm text-red-300 transition-colors hover:bg-red-500/15"
          >
            <CircleAlert className="size-4 shrink-0 text-red-400" aria-hidden />
            <span className="flex-1">
              {vencidos === 1 ? "1 gasto vencido" : `${vencidos} gastos vencidos`} en este mes. Regístralos en Pagos.
            </span>
          </Link>
        )}
        {movimientos.length === 0 ? (
          <Vacio>No hay movimientos en este mes.</Vacio>
        ) : (
          <div className="space-y-4">
            {[...porDia.entries()].map(([dia, lista]) => (
              <section key={dia} aria-label={dia === hoy ? "Hoy" : fechaCorta(dia)}>
                <h2 className="mb-1.5 px-1 text-xs font-semibold tracking-wide text-tenue uppercase">{dia === hoy ? "Hoy" : fechaCorta(dia)}</h2>
                <Tarjeta className="divide-y divide-borde overflow-hidden p-0 lg:p-0">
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
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
