import "server-only";
import Link from "next/link";
import { Alerta } from "@/components/ui";
import { requerirUsuario } from "@/lib/supabase/server";

/** Dónde se usa una categoría o un método de pago: decide si se puede eliminar o solo desactivar. */
export interface Uso {
  movimientos: number;
  gastosFijos: number;
  presupuestos?: number;
  /** Los gastos fijos activos siguen registrando gastos aunque se desactive la categoría o el método que usan. */
  gastosFijosActivos: string[];
}

type Fila = {
  id: string;
  movimientos: { count: number }[];
  gastos_fijos: { descripcion: string; activo: boolean }[];
  presupuestos?: { count: number }[];
};

/** Cuenta las referencias visibles de cada categoría o método de pago. */
export async function obtenerUso(tabla: "categorias" | "metodos_pago"): Promise<Map<string, Uso>> {
  const { supabase } = await requerirUsuario();
  const campos = "id, movimientos(count), gastos_fijos(descripcion, activo)";
  let { data, error } = await supabase.from(tabla).select(tabla === "categorias" ? `${campos}, presupuestos(count)` : campos);
  // El despliegue de la app puede adelantarse a la migración de Presupuestos.
  if (tabla === "categorias" && error?.code === "PGRST200" && error.message.includes("presupuestos")) {
    ({ data, error } = await supabase.from(tabla).select(campos));
  }
  if (error) throw error;
  return new Map(
    (data as unknown as Fila[]).map((f) => [
      f.id,
      {
        movimientos: f.movimientos?.[0]?.count ?? 0,
        gastosFijos: f.gastos_fijos?.length ?? 0,
        presupuestos: f.presupuestos?.[0]?.count,
        gastosFijosActivos: (f.gastos_fijos ?? []).filter((g) => g.activo).map((g) => g.descripcion),
      },
    ]),
  );
}

/** Solo se elimina lo que nunca se usó; si no se sabe su uso, no se ofrece. */
export const sinUso = (uso?: Uso) => !!uso && uso.movimientos === 0 && uso.gastosFijos === 0 && !uso.presupuestos;

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const enLista = (nombres: string[]) => new Intl.ListFormat("es").format(nombres.map((n) => `«${n}»`));

/** Dónde se usa, y un aviso si un gasto fijo activo la sigue usando. Género: «a» para categoría, «o» para método. */
export function UsoDe({ uso, genero }: { uso?: Uso; genero: "a" | "o" }) {
  if (!uso) return null;
  const partes = [
    uso.movimientos > 0 && cuantos(uso.movimientos, "movimiento", "movimientos"),
    uso.gastosFijos > 0 && cuantos(uso.gastosFijos, "gasto fijo", "gastos fijos"),
    !!uso.presupuestos && cuantos(uso.presupuestos, "presupuesto", "presupuestos"),
  ].filter((parte) => parte !== false);
  const texto = partes.length
    ? `Usad${genero} en ${new Intl.ListFormat("es").format(partes)}. Puedes desactivarl${genero}, pero no eliminarl${genero}.`
    : `Sin movimientos ni gastos fijos: puedes eliminarl${genero}.`;
  const activos = uso.gastosFijosActivos;
  const aviso =
    activos.length === 1
      ? `Sigue activ${genero} en el gasto fijo ${enLista(activos)}: desactivarl${genero} no lo detiene.`
      : `Sigue activ${genero} en los gastos fijos ${enLista(activos)}: desactivarl${genero} no los detiene.`;
  return (
    <>
      <p className="text-xs text-tenue">{texto}</p>
      {activos.length > 0 && (
        <Alerta tipo="info">
          {aviso}{" "}
          <Link href="/gastos-fijos" className="font-semibold underline">
            Ver gastos fijos
          </Link>
        </Alerta>
      )}
    </>
  );
}
