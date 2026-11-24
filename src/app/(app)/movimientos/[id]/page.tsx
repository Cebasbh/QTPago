import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Encabezado, Tarjeta } from "@/components/ui";
import { num, obtenerCategorias, obtenerMetodos, obtenerMonedas, obtenerPerfil, obtenerTarjetas } from "@/lib/datos";
import { hoyLima, periodoDe } from "@/lib/fechas";
import { buscarMoneda } from "@/lib/formato";
import { requerirUsuario } from "@/lib/supabase/server";
import type { Movimiento } from "@/lib/tipos";
import { esUuid } from "@/lib/validacion";
import { eliminarMovimiento } from "../acciones";
import { FormMovimiento } from "../form-movimiento";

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

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo={movimiento.tipo === "gasto" ? "Editar gasto" : "Editar ingreso"} volver={`/movimientos?p=${periodoDe(movimiento.fecha)}`} />
      {compra && (
        <Link
          href={`/tarjetas/compras/${compra.id}`}
          className="mb-3 block rounded-xl border border-marca-100 bg-marca-50 px-3 py-2 text-sm font-medium text-marca-600 hover:bg-marca-100/60"
        >
          Compra en {compra.numero_cuotas} cuota{compra.numero_cuotas > 1 ? "s" : ""} · Ver cronograma y prepago →
        </Link>
      )}
      {movimiento.gasto_fijo_id && (
        <p className="mb-3 rounded-xl bg-sky-500/10 px-3 py-2 text-sm text-sky-400">
          Generado automáticamente por un gasto fijo ({movimiento.periodo}). Los cambios aplican solo a este mes.
        </p>
      )}
      <Tarjeta className="mb-4">
        <FormMovimiento
          movimiento={movimiento}
          esCompraCuotas={!!compra}
          categorias={categorias}
          metodos={metodos}
          tarjetas={tarjetas}
          moneda={buscarMoneda(monedas, perfil.moneda_codigo)}
          hoy={hoyLima()}
        />
      </Tarjeta>
      <form action={eliminarMovimiento}>
        <input type="hidden" name="id" value={movimiento.id} />
        <BotonEnviar
          variante="peligro"
          className="w-full"
          pendiente="Eliminando…"
          confirmar={compra ? "Se eliminará la compra y todas sus cuotas. ¿Continuar?" : "¿Eliminar este movimiento?"}
        >
          <Trash2 className="size-4" /> Eliminar
        </BotonEnviar>
      </form>
    </div>
  );
}
