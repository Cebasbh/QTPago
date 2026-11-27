"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hoyLima, periodoDe, primeraFechaPago } from "@/lib/fechas";
import { ErrorCronograma, generarCronograma } from "@/lib/finanzas";
import { obtenerMonedaCuenta } from "@/lib/datos";
import { datosDePago, validarFechaMovimiento } from "@/lib/movimientos";
import { requerirUsuario } from "@/lib/supabase/server";
import type { EstadoAccion, MetodoPago, Tarjeta } from "@/lib/tipos";
import {
  ErrorValidacion,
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

/** La fecha de vencimiento del formulario, o null si se dejó vacía. */
function vencimientoDe(fd: FormData) {
  return String(fd.get("fecha_vencimiento") ?? "").trim() ? fecha(fd, "fecha_vencimiento", "La fecha de vencimiento") : null;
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
      fecha: validarFechaMovimiento(fecha(fd, "fecha")),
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
      const fila: Record<string, unknown> = {
        ...base,
        ...datosDePago({
          tipo,
          estado,
          fecha: base.fecha,
          // Solo un gasto por pagar lleva vencimiento al registrarse.
          fechaVencimiento: estado === "pendiente" ? vencimientoDe(fd) : null,
        }),
      };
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
      .select("id, tipo, fecha, estado, fecha_pago, gasto_fijo_id, compras_cuotas(id)")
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
      // La descripción de la compra es la que se ve en el cronograma y en las tarjetas: se guarda en los dos sitios.
      const { error: ec } = await supabase.from("compras_cuotas").update({ descripcion: comunes.descripcion }).eq("movimiento_id", id);
      if (ec) throw ec;
      periodo = periodoDe(actual.fecha);
    } else {
      const tipo = actual.tipo as "gasto" | "ingreso";
      const f = validarFechaMovimiento(fecha(fd, "fecha"));
      const metodoId = uuid(fd, "metodo_pago_id", { opcional: tipo === "ingreso", etiqueta: "un método de pago" });
      if (metodoId) {
        const { data: m, error: em } = await supabase.from("metodos_pago").select("tipo").eq("id", metodoId).single();
        if (em || !m) throw new ErrorValidacion("Método de pago inválido.");
        if (m.tipo === "credito") {
          throw new ErrorValidacion(
            "Para pasar un gasto a tarjeta de crédito, elimínalo y regístralo de nuevo (así se generan sus cuotas).",
          );
        }
      }
      const yaPagado = actual.estado === "pagado" || actual.estado === "auto";
      const pago = datosDePago({
        tipo,
        estado: tipo === "ingreso" ? "pagado" : opcion(fd, "estado", ["pagado", "pendiente", "auto"] as const, "El estado"),
        fecha: f,
        fechaVencimiento: vencimientoDe(fd),
        // La fecha de pago la conserva la base de datos; no se toma de la petición.
        fechaPagoAnterior: yaPagado ? (actual.fecha_pago as string | null) : null,
        admiteAuto: actual.estado === "auto" || !!actual.gasto_fijo_id,
      });
      const { error } = await supabase
        .from("movimientos")
        .update({
          ...comunes,
          ...pago,
          monto: monto(fd, "monto"),
          fecha: f,
          metodo_pago_id: metodoId,
          moneda_codigo: await obtenerMonedaCuenta(), // HU02, CA-02.31: siempre la de la cuenta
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

/** RF5: elimina un movimiento (una compra en cuotas se lleva sus cuotas y prepagos). Si no se puede, lo dice. */
export async function eliminarMovimiento(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  let destino = "/movimientos";
  try {
    const { supabase } = await requerirUsuario();
    const id = uuid(fd, "id", { etiqueta: "el movimiento" })!;
    const { data, error } = await supabase.from("movimientos").delete().eq("id", id).select("fecha").maybeSingle();
    if (error) throw error;
    if (!data) throw new ErrorValidacion("Ese movimiento ya no existe: puede que lo hayas eliminado en otra pestaña.");
    destino = `/movimientos?p=${periodoDe(data.fecha)}`;
  } catch (e) {
    return { error: mensajeError(e) };
  }
  refrescar();
  redirect(destino);
}

/**
 * RF6/RF13: marca un gasto por pagar (o vencido) como pagado hoy, en hora de Lima, o deshace ese pago y vuelve a
 * quedar pendiente. Un cobro automático de un gasto fijo no se deshace desde aquí.
 */
export async function cambiarEstadoPago(_: EstadoAccion, fd: FormData): Promise<EstadoAccion> {
  try {
    const { supabase } = await requerirUsuario();
    const id = uuid(fd, "id", { etiqueta: "el pago" })!;
    const deshacer = fd.get("accion") === "deshacer";
    const consulta = deshacer
      ? supabase
          .from("movimientos")
          .update({ estado: "pendiente", fecha_pago: null })
          .eq("id", id)
          .eq("estado", "pagado")
          .not("fecha_vencimiento", "is", null)
      : supabase.from("movimientos").update({ estado: "pagado", fecha_pago: hoyLima() }).eq("id", id).eq("estado", "pendiente");
    const { data, error } = await consulta.select("id").maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new ErrorValidacion(
        deshacer ? "Ese pago ya no se puede deshacer: vuelve a cargar la pantalla." : "Ese pago ya estaba registrado: vuelve a cargar la pantalla.",
      );
    }
  } catch (e) {
    return { error: mensajeError(e) };
  }
  refrescar();
  return undefined;
}
