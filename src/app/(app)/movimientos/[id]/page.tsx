import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, CreditCard, Repeat } from "lucide-react";
import { Alerta, Encabezado, InsigniaEstado, Seccion } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos, obtenerMonedas, obtenerPerfil, obtenerTarjetas } from "@/lib/datos";
import { hoyLima, nombrePeriodo, periodoDe, type Periodo } from "@/lib/fechas";
import { buscarMoneda } from "@/lib/formato";
import { esPeriodoPresupuesto, obtenerPresupuestos } from "@/lib/presupuestos";
import { requerirUsuario } from "@/lib/supabase/server";
import { estadoEfectivo, type Movimiento } from "@/lib/tipos";
import { esUuid } from "@/lib/validacion";
import { FormMovimiento } from "../form-movimiento";
import { FormEliminarMovimiento } from "../formularios-estado";

export const metadata: Metadata = { title: "Editar movimiento" };

export default async function PaginaEditarMovimiento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const { supabase } = await requerirUsuario();
  const [{ data }, categorias, metodos, tarjetas, monedas, perfil] = await Promise.all([
    supabase.from("movimientos").select("*, compras_cuotas(id, numero_cuotas)").eq("id", id).maybeSingle(),
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerTarjetas(),
    obtenerMonedas(),
    obtenerPerfil(),
  ]);
  if (!data) notFound();
  const { compras_cuotas: cc, ...resto } = data as Movimiento & { compras_cuotas: { id: string; numero_cuotas: number } | null };
  const movimiento = num(resto as Movimiento, ["monto"]);
  const compra = Array.isArray(cc) ? cc[0] : cc;

  const hoy = hoyLima();
  const estado = estadoEfectivo(movimiento, hoy);
  // RF17: con los presupuestos del mes del gasto, el formulario avisa si el cambio lo acerca al límite o lo pasa.
  const periodo = periodoDe(movimiento.fecha);
  const presupuestos = movimiento.tipo === "gasto" && esPeriodoPresupuesto(periodo) ? await obtenerPresupuestos(periodo) : [];

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado
        titulo={movimiento.tipo === "gasto" ? "Editar gasto" : "Editar ingreso"}
        volver={`/movimientos?p=${periodoDe(movimiento.fecha)}`}
        accion={movimiento.tipo === "gasto" && estado !== "pagado" ? <InsigniaEstado estado={estado} /> : undefined}
      />
      <div className="entrada space-y-4">
        {compra && (
          <Link
            href={`/tarjetas/compras/${compra.id}`}
            className="flex min-h-12 items-center gap-3 rounded-2xl border border-marca-100 bg-marca-50 px-4 py-3 text-sm font-medium text-marca-600 transition-colors hover:bg-marca-100/60"
          >
            <CreditCard className="size-4 shrink-0" aria-hidden />
            <span className="flex-1">
              Compra en {compra.numero_cuotas} cuota{compra.numero_cuotas > 1 ? "s" : ""} · Ver cronograma y prepago
            </span>
            <ChevronRight className="size-4 shrink-0" aria-hidden />
          </Link>
        )}
        {movimiento.gasto_fijo_id && (
          <Alerta tipo="info">
            <span className="inline-flex items-center gap-1.5">
              <Repeat className="size-3.5" aria-hidden /> Lo generó un gasto fijo ({movimiento.periodo ? nombrePeriodo(movimiento.periodo.slice(0, 7) as Periodo) : "este mes"}).
            </span>{" "}
            Los cambios aplican solo a este mes.
          </Alerta>
        )}
        <Seccion titulo="Datos del movimiento" descripcion="Al guardar, los totales del resumen, los pagos y los presupuestos se actualizan.">
          <FormMovimiento
            movimiento={movimiento}
            esCompraCuotas={!!compra}
            categorias={categorias}
            metodos={metodos}
            tarjetas={tarjetas}
            moneda={buscarMoneda(monedas, perfil.moneda_codigo)}
            hoy={hoy}
            presupuestos={{ periodo, lista: presupuestos }}
          />
        </Seccion>
        <Seccion titulo="Eliminar" peligro descripcion={compra ? "Borra la compra, sus cuotas y sus prepagos." : "Borra el movimiento de tu historial."}>
          <FormEliminarMovimiento id={movimiento.id} esCompra={!!compra} />
        </Seccion>
      </div>
    </div>
  );
}
