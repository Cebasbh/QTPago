import "server-only";
import { num } from "./datos";
import { esPeriodoValido, type Periodo } from "./fechas";
import { redondear } from "./finanzas";
import { requerirUsuario } from "./supabase/server";

export interface Presupuesto {
  categoria_id: string;
  limite: number;
  gastado: number;
}

export function esPeriodoPresupuesto(periodo: string | null | undefined): periodo is Periodo {
  return esPeriodoValido(periodo) && !periodo.startsWith("0000");
}

export async function obtenerPresupuestos(periodo: Periodo): Promise<Presupuesto[]> {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.rpc("consultar_presupuestos", { p_periodo: `${periodo}-01` });
  if (error) throw error;
  return (data ?? []).map((fila: Presupuesto) => num(fila, ["limite", "gastado"]));
}

export function avancePresupuesto({ gastado, limite }: Presupuesto) {
  return {
    disponible: redondear(limite - gastado),
    porcentaje: (gastado / limite) * 100,
  };
}
