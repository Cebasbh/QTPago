import type { Metadata } from "next";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { SelectorPeriodo } from "@/components/selector-periodo";
import { Encabezado, Punto, Tarjeta, Vacio, cx } from "@/components/ui";
import { alertasPresupuesto, nivelPresupuesto, UMBRAL_ALERTA, type NivelPresupuesto } from "@/lib/alertas-presupuesto";
import { obtenerCategorias, obtenerMonedaCuenta } from "@/lib/datos";
import { hoyLima, periodoDe } from "@/lib/fechas";
import { dinero, porcentaje } from "@/lib/formato";
import { avancePresupuesto, esPeriodoPresupuesto, obtenerPresupuestos } from "@/lib/presupuestos";
import { AvisoPresupuestos, detalleAlerta } from "../aviso-presupuestos";
import { FormPresupuesto } from "./form-presupuesto";

/** RF17 · Cómo se ve cada tarjeta según su nivel: borde, barra e insignia. */
const NIVEL: Record<NivelPresupuesto, { borde: string; barra: string; insignia?: { texto: string; clase: string } }> = {
  normal: { borde: "", barra: "[&::-webkit-progress-value]:bg-marca-600 [&::-moz-progress-bar]:bg-marca-600" },
  cerca: {
    borde: "border-amber-500/30",
    barra: "[&::-webkit-progress-value]:bg-amber-400 [&::-moz-progress-bar]:bg-amber-400",
    insignia: { texto: "Cerca del límite", clase: "bg-amber-500/15 text-amber-400" },
  },
  superado: {
    borde: "border-red-500/30",
    barra: "[&::-webkit-progress-value]:bg-red-500 [&::-moz-progress-bar]:bg-red-500",
    insignia: { texto: "Superado", clase: "bg-red-500/15 text-red-400" },
  },
};

export const metadata: Metadata = { title: "Presupuestos" };

export default async function PaginaPresupuestos({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const periodo = esPeriodoPresupuesto(p) ? p : periodoDe(hoyLima());
  const [categorias, moneda, presupuestos] = await Promise.all([
    obtenerCategorias(),
    obtenerMonedaCuenta(),
    obtenerPresupuestos(periodo),
  ]);
  const porCategoria = new Map(presupuestos.map((presupuesto) => [presupuesto.categoria_id, presupuesto]));
  const alertas = alertasPresupuesto(presupuestos);
  const alertaPorCategoria = new Map(alertas.map((a) => [a.categoria_id, a]));
  const disponibles = categorias.filter((categoria) =>
    categoria.tipo === "gasto" && categoria.activo && !porCategoria.has(categoria.id),
  );

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Encabezado
        titulo="Presupuestos"
        subtitulo={`Te avisamos cuando una categoría llega al ${UMBRAL_ALERTA} % de su límite y cuando lo supera.`}
      />
      <SelectorPeriodo periodo={periodo} ruta="/presupuestos" />
      <div className="entrada space-y-4">
      <AvisoPresupuestos alertas={alertas} categorias={categorias} moneda={moneda} periodo={periodo} />

      {presupuestos.length === 0 && (
        <Tarjeta>
          <Vacio>Aún no tienes presupuestos para este mes.</Vacio>
        </Tarjeta>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {categorias.map((categoria) => {
          const presupuesto = porCategoria.get(categoria.id);
          if (!presupuesto) return null;
          const avance = avancePresupuesto(presupuesto);
          const nivel = NIVEL[nivelPresupuesto(presupuesto)];
          const alerta = alertaPorCategoria.get(categoria.id);
          return (
            <Tarjeta key={categoria.id} className={nivel.borde}>
              <h2 className="flex items-center gap-2 font-semibold">
                <Punto color={categoria.color} /> <span className="min-w-0 flex-1 truncate">{categoria.nombre}</span>
                {nivel.insignia && (
                  <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", nivel.insignia.clase)}>{nivel.insignia.texto}</span>
                )}
              </h2>
              <p className="mt-3 text-sm text-tenue">
                Gastado <span className="font-semibold text-texto num">{dinero(presupuesto.gastado, moneda)}</span>{" "}
                de <span className="num">{dinero(presupuesto.limite, moneda)}</span>
              </p>
              <progress
                value={Math.min(avance.porcentaje, 100)}
                max={100}
                aria-label={`Avance de ${categoria.nombre}`}
                aria-valuetext={porcentaje(avance.porcentaje, 1)}
                className={cx("mt-2 h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-superficie-3", nivel.barra)}
              />
              <p className="mt-1 flex justify-between gap-2 text-sm text-tenue">
                <span>{avance.disponible < 0 ? "Exceso" : "Disponible"} <span className="num">{dinero(Math.abs(avance.disponible), moneda)}</span></span>
                <span className="num">{porcentaje(avance.porcentaje, 1)}</span>
              </p>
              {alerta && (
                <p className={cx("mt-2 flex items-start gap-1.5 text-xs", alerta.nivel === "superado" ? "text-red-400" : "text-amber-400")}>
                  {alerta.nivel === "superado" ? <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> : <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />}
                  {detalleAlerta(alerta, moneda)}.
                </p>
              )}
              <details className="mt-4 border-t border-borde pt-3">
                <summary className="cursor-pointer text-sm font-semibold text-marca-600">Editar límite</summary>
                <div className="mt-3">
                  <FormPresupuesto key={periodo} periodo={periodo} moneda={moneda} presupuesto={presupuesto} />
                </div>
              </details>
            </Tarjeta>
          );
        })}
      </div>

      {disponibles.length > 0 && (
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Nuevo presupuesto</h2>
          <FormPresupuesto key={periodo} periodo={periodo} moneda={moneda} categorias={disponibles} />
        </Tarjeta>
      )}
      {presupuestos.length === 0 && disponibles.length === 0 && (
        <p className="text-sm text-tenue">Activa o crea una categoría de gasto en Ajustes para establecer un límite.</p>
      )}
      </div>
    </div>
  );
}
