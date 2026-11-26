"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hoyLima, periodoDe, primeraFechaPago } from "@/lib/fechas";
import { ErrorCronograma, generarCronograma } from "@/lib/finanzas";
import { obtenerMonedaCuenta } from "@/lib/datos";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion, MetodoPago, Tarjeta } from "@/lib/tipos";
import {
  ErrorValidacion,
  esUuid,
  fecha,
  mensajeError,
  monto,
  numero,
  numeroReq,
  opcion,
  texto,
  uuid,
} from "@/lib/validacion";

function refrescar() {
  revalidatePath("/", "layout");
}

/** RF4 + RF7/RF8: registra un gasto/ingreso; con tarjeta de crédito genera el cronograma de cuotas. */
export async function crearMovimiento(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  let periodo: string;
  try {
    const { supabase } = await requerirUsuario();
    const tipo = opcion(fd, "tipo", ["gasto", "ingreso"] as const, "El tipo");
    const base = {
      tipo,
      monto: monto(fd, "monto"),
      fecha: fecha(fd, "fecha"),
      categoria_id: uuid(fd, "categoria_id", { etiqueta: "una categoría" })!,
      descripcion: texto(fd, "descripcion", { max: 120, etiqueta: "La descripción" }),
      // Una sola moneda por cuenta: se guarda la de la cuenta y la que llegue en la petición se ignora (HU02, CA-02.31).
      moneda_codigo: await obtenerMonedaCuenta(),
      metodo_pago_id: uuid(fd, "metodo_pago_id", { opcional: tipo === "ingreso", etiqueta: "un método de pago" }),
    };
    periodo = periodoDe(base.fecha);

    let metodo: MetodoPago | null = null;
    if (base.metodo_pago_id) {
      const { data, error } = await supabase.from("metodos_pago").select("*").eq("id", base.metodo_pago_id).single();
      if (error || !data) throw new ErrorValidacion("Método de pago inválido.");
      metodo = data as MetodoPago;
    }

    if (tipo === "gasto" && metodo?.tipo === "credito") {
      // ---- Compra con tarjeta de crédito (en 1 o más cuotas) ----
      const { data: t, error: et } = await supabase.from("tarjetas").select("*").eq("id", metodo.tarjeta_id!).single();
      if (et || !t) throw new ErrorValidacion("Tarjeta inválida.");
      const tarjeta = t as Tarjeta;
      const n = numeroReq(fd, "numero_cuotas", { min: 1, max: 60, entero: true, etiqueta: "El número de cuotas" });
      const tea = numeroReq(fd, "tea_pct", { min: 0, max: 999, etiqueta: "La TEA" });
      const cuotaBanco = numero(fd, "cuota_banco", { opcional: true, mayorQue: 0, etiqueta: "La cuota del banco" });

      const cronograma = generarCronograma({
        capital: base.monto,
        teaPct: tea,
        numeroCuotas: n,
        fechaPrimera: primeraFechaPago(base.fecha, tarjeta.dia_corte, tarjeta.dia_pago),
        diaPago: tarjeta.dia_pago,
      });
      const { error } = await supabase.rpc("registrar_compra_cuotas", {
        p_mov: base,
        p_compra: {
          tarjeta_id: tarjeta.id,
          numero_cuotas: n,
          tea_pct: tea,
          cuota_mensual: cronograma[0].monto,
          cuota_banco: cuotaBanco ?? "",
        },
        p_cuotas: cronograma,
      });
      if (error) throw error;
    } else {
      // ---- Movimiento simple (RF6: pagado o pendiente con vencimiento) ----
      const estado = tipo === "ingreso" ? "pagado" : opcion(fd, "estado", ["pagado", "pendiente"] as const, "El estado");
      const fila: Record<string, unknown> =
        estado === "pendiente"
          ? { ...base, estado, fecha_vencimiento: fecha(fd, "fecha_vencimiento", "La fecha de vencimiento"), fecha_pago: null }
          : { ...base, estado, fecha_vencimiento: null, fecha_pago: base.fecha };
      const { error } = await supabase.from("movimientos").insert(fila);
      if (error) throw error;
    }
  } catch (e) {
    if (e instanceof ErrorCronograma) return { error: e.message };
    return { error: mensajeError(e) };
  }
  refrescar();
  redirect(`/movimientos?p=${periodo}`);
}

/** RF5: edita un movimiento. Las compras en cuotas solo permiten cambiar descripción y categoría. */
export async function actualizarMovimiento(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  let periodo: string;
  try {
    const { supabase } = await requerirUsuario();
    const id = uuid(fd, "id", { etiqueta: "el movimiento" })!;
    const { data: actual, error: ea } = await supabase
      .from("movimientos")
      .select("id, tipo, fecha, compras_cuotas(id)")
      .eq("id", id)
      .single();
    if (ea || !actual) throw new ErrorValidacion("El movimiento no existe.");
    const cc = actual.compras_cuotas as unknown;
    const esCompra = Array.isArray(cc) ? cc.length > 0 : !!cc;

    const comunes = {
      descripcion: texto(fd, "descripcion", { max: 120, etiqueta: "La descripción" }),
      categoria_id: uuid(fd, "categoria_id", { etiqueta: "una categoría" })!,
    };

    if (esCompra) {
      const { error } = await supabase.from("movimientos").update(comunes).eq("id", id);
      if (error) throw error;
      await supabase.from("compras_cuotas").update({ descripcion: comunes.descripcion }).eq("movimiento_id", id);
      periodo = periodoDe(actual.fecha);
    } else {
      const tipo = actual.tipo as "gasto" | "ingreso";
      const f = fecha(fd, "fecha");
      const metodoId = uuid(fd, "metodo_pago_id", { opcional: tipo === "ingreso", etiqueta: "un método de pago" });
      if (metodoId) {
        const { data: m } = await supabase.from("metodos_pago").select("tipo").eq("id", metodoId).single();
        if (m?.tipo === "credito") {
          throw new ErrorValidacion(
            "Para pasar un gasto a tarjeta de crédito, elimínalo y regístralo de nuevo (así se generan sus cuotas).",
          );
        }
      }
      const estado = tipo === "ingreso" ? "pagado" : opcion(fd, "estado", ["pagado", "pendiente", "auto"] as const, "El estado");
      const venc = String(fd.get("fecha_vencimiento") ?? "") ? fecha(fd, "fecha_vencimiento", "La fecha de vencimiento") : null;
      if (estado === "pendiente" && !venc) throw new ErrorValidacion("Indica la fecha de vencimiento.");
      const { error } = await supabase
        .from("movimientos")
        .update({
          ...comunes,
          monto: monto(fd, "monto"),
          fecha: f,
          metodo_pago_id: metodoId,
          moneda_codigo: await obtenerMonedaCuenta(), // HU02, CA-02.31: siempre la de la cuenta
          estado,
          fecha_vencimiento: venc,
          fecha_pago: estado === "pendiente" ? null : String(fd.get("fecha_pago") ?? "") ? fecha(fd, "fecha_pago") : f,
        })
        .eq("id", id);
      if (error) throw error;
      periodo = periodoDe(f);
    }
  } catch (e) {
    return { error: mensajeError(e) };
  }
  refrescar();
  redirect(`/movimientos?p=${periodo}`);
}

export async function eliminarMovimiento(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  const { data } = await supabase.from("movimientos").select("fecha").eq("id", id).single();
  await supabase.from("movimientos").delete().eq("id", id);
  refrescar();
  redirect(`/movimientos${data ? `?p=${periodoDe(data.fecha)}` : ""}`);
}

/** RF6/RF13: marca un pago pendiente como pagado (hoy, hora Lima) o lo revierte. */
export async function cambiarEstadoPago(fd: FormData) {
  const { supabase } = await requerirUsuario();
  const id = String(fd.get("id") ?? "");
  if (!esUuid(id)) return;
  if (fd.get("accion") === "deshacer") {
    await supabase
      .from("movimientos")
      .update({ estado: "pendiente", fecha_pago: null })
      .eq("id", id)
      .not("fecha_vencimiento", "is", null);
  } else {
    await supabase.from("movimientos").update({ estado: "pagado", fecha_pago: hoyLima() }).eq("id", id).eq("estado", "pendiente");
  }
  refrescar();
}
