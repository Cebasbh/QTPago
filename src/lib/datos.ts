import "server-only";
import { cache } from "react";
import { requerirUsuario } from "./supabase/server";
import type { Categoria, MetodoPago, Moneda, Perfil, Tarjeta } from "./tipos";

// Lecturas compartidas entre páginas. RLS garantiza que solo vuelven filas del usuario.

/** Convierte columnas numeric (llegan como string) a number. */
export function num<T extends object>(fila: T, campos: (keyof T)[]): T {
  const copia = { ...fila };
  for (const c of campos) {
    const v = copia[c];
    if (v !== null && v !== undefined) (copia as Record<keyof T, unknown>)[c] = Number(v);
  }
  return copia;
}

export const obtenerPerfil = cache(async (): Promise<Perfil> => {
  const { supabase, userId } = await requerirUsuario();
  const { data, error } = await supabase.from("perfiles").select("*").eq("id", userId).single();
  if (error) throw error;
  return data as Perfil;
});

export const obtenerMonedas = cache(async (): Promise<Moneda[]> => {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.from("monedas").select("*").order("codigo");
  if (error) throw error;
  return data as Moneda[];
});

/** Moneda de la cuenta (HU02): la única con la que se guardan y se muestran los montos. */
export const obtenerMonedaCuenta = cache(async (): Promise<string> => (await obtenerPerfil()).moneda_codigo);

export const obtenerCategorias = cache(async (): Promise<Categoria[]> => {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.from("categorias").select("*").order("nombre");
  if (error) throw error;
  return data as Categoria[];
});

export const obtenerMetodos = cache(async (): Promise<MetodoPago[]> => {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.from("metodos_pago").select("*").order("tipo").order("nombre");
  if (error) throw error;
  return data as MetodoPago[];
});

export const obtenerTarjetas = cache(async (): Promise<Tarjeta[]> => {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.from("tarjetas").select("*").order("alias");
  if (error) throw error;
  return (data as Tarjeta[]).map((t) => num(t, ["linea_credito", "tea_pct"]));
});

// RF12: la generación diaria de gastos fijos corre en pg_cron y, como respaldo,
// una vez al día por usuario desde src/proxy.ts.
