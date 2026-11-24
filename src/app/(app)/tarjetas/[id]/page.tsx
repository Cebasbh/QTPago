import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Pencil } from "lucide-react";
import { Encabezado, Tarjeta, TituloSeccion, Vacio } from "@/components/ui";
import { num, obtenerMonedaCuenta, obtenerTarjetas } from "@/lib/datos";
import { agruparPorVencimiento, obtenerCuotas } from "@/lib/deuda";
import { fechaCorta } from "@/lib/fechas";
import { resumirDeuda } from "@/lib/finanzas";
import { dinero, porcentaje } from "@/lib/formato";
import { requerirUsuario } from "@/lib/supabase/server";
import type { CompraCuotas } from "@/lib/tipos";

export const metadata: Metadata = { title: "Tarjeta" };

export default async function PaginaTarjeta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tarjeta = (await obtenerTarjetas()).find((t) => t.id === id);
  if (!tarjeta) notFound();
  const { supabase } = await requerirUsuario();
  const [pendientes, { data: comprasData }, moneda] = await Promise.all([
    obtenerCuotas({ estado: "pendiente", tarjetaId: id }),
    supabase.from("compras_cuotas").select("*").eq("tarjeta_id", id).order("fecha_compra", { ascending: false }).limit(50),
    obtenerMonedaCuenta(),
  ]);
  const compras = (comprasData ?? []).map((c) => num(c as CompraCuotas, ["monto_total", "tea_pct", "cuota_mensual", "cuota_banco"]));
  const deuda = resumirDeuda(pendientes);
  const vencimientos = agruparPorVencimiento(pendientes);
  const pendientesPorCompra = new Map<string, number>();
  for (const c of pendientes) pendientesPorCompra.set(c.compra_id, (pendientesPorCompra.get(c.compra_id) ?? 0) + 1);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo={tarjeta.alias}
        subtitulo={`${tarjeta.entidad_bancaria} · Corte día ${tarjeta.dia_corte} · Pago día ${tarjeta.dia_pago} · TEA ${porcentaje(tarjeta.tea_pct)}`}
        volver="/tarjetas"
        accion={
          <Link href={`/ajustes/tarjetas/${id}`} aria-label="Editar tarjeta" className="rounded-full p-2 text-tenue hover:bg-superficie-3">
            <Pencil className="size-4" />
          </Link>
        }
      />

      <Tarjeta className="mb-4">
        <TituloSeccion>Deuda real</TituloSeccion>
        <p className="text-3xl font-bold num">{dinero(deuda.deudaTotal, moneda)}</p>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-xs text-tenue">
          <div>
            <dt>Capital</dt>
            <dd className="text-sm font-semibold text-texto num">{dinero(deuda.capitalPendiente, moneda)}</dd>
          </div>
          <div>
            <dt>Intereses por pagar</dt>
            <dd className="text-sm font-semibold text-red-400 num">{dinero(deuda.interesPendiente, moneda)}</dd>
          </div>
          <div>
            <dt>Cuotas pendientes</dt>
            <dd className="text-sm font-semibold text-texto num">{deuda.cuotasPendientes}</dd>
          </div>
        </dl>
      </Tarjeta>

      <Tarjeta className="mb-4">
        <TituloSeccion>Cuotas por venir</TituloSeccion>
        {vencimientos.length === 0 ? (
          <Vacio>No tienes cuotas pendientes en esta tarjeta.</Vacio>
        ) : (
          <ul className="divide-y divide-borde text-sm">
            {vencimientos.map((v) => (
              <li key={v.fecha_vencimiento} className="py-2">
                <div className="flex justify-between font-medium">
                  <span>{fechaCorta(v.fecha_vencimiento)}</span>
                  <span className="num">{dinero(v.monto, moneda)}</span>
                </div>
                <ul className="mt-0.5 space-y-0.5 text-xs text-tenue">
                  {v.cuotas.map((c) => (
                    <li key={c.id} className="flex justify-between">
                      <span className="truncate">
                        {c.descripcion || "Compra"} · {c.numero}/{c.numero_cuotas}
                      </span>
                      <span className="num">{dinero(c.monto, moneda)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta className="p-0">
        <div className="px-4 pt-4">
          <TituloSeccion>Compras</TituloSeccion>
        </div>
        {compras.length === 0 ? (
          <div className="px-4 pb-4">
            <Vacio>Registra un gasto con esta tarjeta para verlo aquí.</Vacio>
          </div>
        ) : (
          <ul className="divide-y divide-borde">
            {compras.map((c) => (
              <li key={c.id}>
                <Link href={`/tarjetas/compras/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-superficie-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.descripcion || "Compra"}</p>
                    <p className="text-xs text-tenue">
                      {fechaCorta(c.fecha_compra)} · {c.numero_cuotas} cuota{c.numero_cuotas > 1 ? "s" : ""} de {dinero(c.cuota_mensual, moneda)}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="text-sm font-semibold num">{dinero(c.monto_total, moneda)}</p>
                    <p className={c.estado === "activa" ? "text-amber-400" : "text-emerald-400"}>
                      {c.estado === "activa"
                        ? `${pendientesPorCompra.get(c.id) ?? 0} por pagar`
                        : c.estado === "prepagada"
                          ? "Prepagada"
                          : "Pagada"}
                    </p>
                  </div>
                  <ChevronRight className="size-4 text-apagado" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  );
}
