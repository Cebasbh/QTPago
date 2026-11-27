import { redondear } from "./finanzas";

/**
 * RF17 · Alertas de presupuesto. Una categoría está «cerca» del límite desde el 80 % de lo presupuestado (llegar
 * justo al 100 % también es «cerca»: aún no lo superó) y «superada» cuando lo gastado pasa del límite.
 * Son funciones puras: las usan el servidor (Presupuestos, Resumen, Movimientos) y el formulario de registro,
 * que avisa antes de guardar un gasto.
 */
export const UMBRAL_ALERTA = 80;

export type NivelPresupuesto = "normal" | "cerca" | "superado";

export interface DatosPresupuesto {
  categoria_id: string;
  limite: number;
  gastado: number;
}

export interface AlertaPresupuesto extends DatosPresupuesto {
  nivel: Exclude<NivelPresupuesto, "normal">;
  porcentaje: number;
  /** Lo que queda (positivo) o lo que se pasó (negativo). */
  disponible: number;
}

export function porcentajeUsado({ gastado, limite }: { gastado: number; limite: number }): number {
  return limite > 0 ? (gastado / limite) * 100 : 0;
}

export function nivelPresupuesto(p: { gastado: number; limite: number }): NivelPresupuesto {
  // Se compara en céntimos: 0.1 + 0.2 no debe pasar de un límite de 0.3.
  const gastado = Math.round(p.gastado * 100);
  const limite = Math.round(p.limite * 100);
  if (gastado > limite) return "superado";
  if (gastado * 100 >= limite * UMBRAL_ALERTA) return "cerca";
  return "normal";
}

/** Las categorías que necesitan aviso: primero las superadas y, dentro de cada nivel, las más usadas. */
export function alertasPresupuesto(presupuestos: DatosPresupuesto[]): AlertaPresupuesto[] {
  const alertas: AlertaPresupuesto[] = [];
  for (const p of presupuestos) {
    const nivel = nivelPresupuesto(p);
    if (nivel === "normal") continue;
    alertas.push({ ...p, nivel, porcentaje: porcentajeUsado(p), disponible: redondear(p.limite - p.gastado) });
  }
  return alertas.sort((a, b) => (a.nivel === b.nivel ? b.porcentaje - a.porcentaje : a.nivel === "superado" ? -1 : 1));
}

/**
 * Lo que pasaría con el presupuesto de una categoría al sumar un gasto nuevo. Devuelve null si el gasto no la
 * deja ni cerca ni por encima del límite; si ya estaba así antes, también avisa.
 */
export function alertaAlGastar(p: DatosPresupuesto, monto: number): AlertaPresupuesto | null {
  if (!(monto > 0)) return null;
  const [alerta] = alertasPresupuesto([{ ...p, gastado: redondear(p.gastado + monto) }]);
  return alerta ?? null;
}
