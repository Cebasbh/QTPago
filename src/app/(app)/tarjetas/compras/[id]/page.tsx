import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Encabezado, InsigniaEstado, Tarjeta, TituloSeccion } from "@/components/ui";
import { num, obtenerMonedaCuenta, obtenerTarjetas } from "@/lib/datos";
import { fechaCorta, hoyLima } from "@/lib/fechas";
import { diferenciaConBanco, resumirDeuda, teaATem } from "@/lib/finanzas";
import { dinero, porcentaje } from "@/lib/formato";
import { requerirUsuario } from "@/lib/supabase/server";
import { estadoEfectivo, type CompraCuotas, type Cuota, type Prepago } from "@/lib/tipos";
import { esUuid } from "@/lib/validacion";
import { FormPrepago } from "./form-prepago";

export const metadata: Metadata = { title: "Compra en cuotas" };

export default async function PaginaCompra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) notFound();
  const { supabase } = await requerirUsuario();
  const [{ data: c }, { data: cuotasData }, { data: prepagosData }, tarjetas, moneda] = await Promise.all([
    supabase.from("compras_cuotas").select("*").eq("id", id).maybeSingle(),
    supabase.from("cuotas").select("*").eq("compra_id", id).order("numero"),
    supabase.from("prepagos").select("*").eq("compra_id", id).order("creado_en"),
    obtenerTarjetas(),
    obtenerMonedaCuenta(),
  ]);
  if (!c) notFound();
  const compra = num(c as CompraCuotas, ["monto_total", "tea_pct", "cuota_mensual", "cuota_banco"]);
  const cuotas = (cuotasData ?? []).map((x) => num(x as Cuota, ["capital", "interes", "monto", "saldo_final"]));
  const prepagos = (prepagosData ?? []).map((x) => num(x as Prepago, ["monto", "interes_ahorrado"]));
  const tarjeta = tarjetas.find((t) => t.id === compra.tarjeta_id);
  const hoy = hoyLima();
  const pendientes = cuotas.filter((x) => x.estado === "pendiente");
  const deuda = resumirDeuda(pendientes);
  const interesTotal = cuotas.reduce((s, x) => s + x.interes, 0);
  const ahorrado = prepagos.reduce((s, x) => s + x.interes_ahorrado, 0);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo={compra.descripcion || "Compra en cuotas"}
        subtitulo={`${tarjeta?.alias ?? "Tarjeta"} · ${fechaCorta(compra.fecha_compra)}`}
        volver={`/tarjetas/${compra.tarjeta_id}`}
      />

      <Tarjeta className="mb-4">
        <dl className="grid grid-cols-2 gap-y-2 text-sm">
          <dt className="text-tenue">Monto de la compra</dt>
          <dd className="text-right font-semibold num">{dinero(compra.monto_total, moneda)}</dd>
          <dt className="text-tenue">Cuotas</dt>
          <dd className="text-right num">
            {compra.numero_cuotas} × {dinero(compra.cuota_mensual, moneda)}
          </dd>
          <dt className="text-tenue">TEA / TEM</dt>
          <dd className="text-right num">
            {porcentaje(compra.tea_pct)} / {porcentaje(teaATem(compra.tea_pct) * 100, 4)}
          </dd>
          {compra.cuota_banco != null && (
            <>
              <dt className="text-tenue">Cuota del banco</dt>
              <dd className="text-right num">
                {dinero(compra.cuota_banco, moneda)}{" "}
                <span className="text-xs text-tenue">({porcentaje(diferenciaConBanco(compra.cuota_mensual, compra.cuota_banco))})</span>
              </dd>
            </>
          )}
          <dt className="text-tenue">Interés del cronograma</dt>
          <dd className="text-right text-red-400 num">{dinero(interesTotal, moneda)}</dd>
          <dt className="text-tenue">Deuda pendiente</dt>
          <dd className="text-right font-bold num">{dinero(deuda.deudaTotal, moneda)}</dd>
          {ahorrado > 0 && (
            <>
              <dt className="text-tenue">Interés ahorrado por prepagos</dt>
              <dd className="text-right font-semibold text-emerald-400 num">{dinero(ahorrado, moneda)}</dd>
            </>
          )}
        </dl>
        <Link href={`/movimientos/${compra.movimiento_id}`} className="mt-3 block text-sm font-medium text-marca-700 hover:underline">
          Ver / editar movimiento
        </Link>
      </Tarjeta>

      {pendientes.length > 0 && (
        <Tarjeta className="mb-4">
          <TituloSeccion>Prepagar cuotas</TituloSeccion>
          <FormPrepago
            compraId={compra.id}
            moneda={moneda}
            teaPct={compra.tea_pct}
            pendientes={pendientes.map(({ numero, fecha_vencimiento, capital, interes, monto }) => ({
              numero,
              fecha_vencimiento,
              capital,
              interes,
              monto,
            }))}
          />
        </Tarjeta>
      )}

      <Tarjeta className="mb-4 overflow-x-auto">
        <TituloSeccion>Cronograma</TituloSeccion>
        <table className="w-full text-sm num">
          <thead className="text-xs text-tenue">
            <tr>
              <th className="py-1 text-left font-medium">N.º</th>
              <th className="py-1 text-left font-medium">Vence</th>
              <th className="py-1 text-right font-medium">Capital</th>
              <th className="py-1 text-right font-medium">Interés</th>
              <th className="py-1 text-right font-medium">Cuota</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {cuotas.map((x) => {
              const est = estadoEfectivo(x, hoy);
              return (
                <tr key={x.id} className={x.estado === "pagada" ? "text-apagado" : ""}>
                  <td className="py-1.5">{x.numero}</td>
                  <td className="py-1.5">
                    {fechaCorta(x.fecha_vencimiento)}
                    {est === "vencido" && (
                      <span className="ml-1">
                        <InsigniaEstado estado="vencido" />
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 text-right">{x.capital.toFixed(2)}</td>
                  <td className="py-1.5 text-right">{x.interes.toFixed(2)}</td>
                  <td className="py-1.5 text-right font-medium">{x.monto.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Tarjeta>

      {prepagos.length > 0 && (
        <Tarjeta>
          <TituloSeccion>Prepagos registrados</TituloSeccion>
          <ul className="divide-y divide-borde text-sm">
            {prepagos.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>
                  {fechaCorta(p.fecha)} · {p.cuotas_antes} → {p.cuotas_despues} cuotas
                </span>
                <span className="text-right num">
                  {dinero(p.monto, moneda)}
                  <br />
                  <span className="text-xs text-emerald-400">ahorro {dinero(p.interes_ahorrado, moneda)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}
