import { diferenciaDias, type FechaISO } from "./fechas";
import type { EstadoMovimiento, TipoMovimiento } from "./tipos";
import { ErrorValidacion } from "./validacion";

/** Fechas que admite un gasto o ingreso (RF4): evitan años tecleados a medias, como 0202 o 20255. */
export const FECHA_MINIMA_MOVIMIENTO: FechaISO = "2000-01-01";
export const FECHA_MAXIMA_MOVIMIENTO: FechaISO = "2099-12-31";

export function validarFechaMovimiento(fecha: FechaISO, etiqueta = "La fecha"): FechaISO {
  if (fecha < FECHA_MINIMA_MOVIMIENTO || fecha > FECHA_MAXIMA_MOVIMIENTO) {
    throw new ErrorValidacion(`${etiqueta} debe estar entre el año 2000 y el 2099.`);
  }
  return fecha;
}

export interface EntradaPago {
  tipo: TipoMovimiento;
  estado: EstadoMovimiento;
  fecha: FechaISO;
  fechaVencimiento: FechaISO | null;
  /** Fecha en que ya se había pagado, si el movimiento existía y estaba pagado. */
  fechaPagoAnterior?: FechaISO | null;
  /** El cobro automático solo lo pone un gasto fijo: al editar se conserva, pero no se elige. */
  admiteAuto?: boolean;
}

export interface DatosPago {
  estado: EstadoMovimiento;
  fecha_vencimiento: FechaISO | null;
  fecha_pago: FechaISO | null;
}

/**
 * RF6 · Las columnas de estado que se guardan, coherentes entre sí:
 * - un ingreso siempre está cobrado, en su fecha y sin vencimiento;
 * - un pendiente lleva vencimiento y no tiene fecha de pago («vencido» no se guarda: es un pendiente cuyo
 *   vencimiento ya pasó, en hora de Lima);
 * - un pagado o con cobro automático tiene fecha de pago (la que tenía o, si no, la del gasto) y puede conservar
 *   su vencimiento, para seguir apareciendo en los pagos de ese mes.
 * El vencimiento no puede ser anterior a la fecha del gasto.
 */
export function datosDePago(e: EntradaPago): DatosPago {
  if (e.tipo === "ingreso") return { estado: "pagado", fecha_vencimiento: null, fecha_pago: e.fecha };
  if (e.estado === "auto" && !e.admiteAuto) {
    throw new ErrorValidacion("El cobro automático solo lo asignan los gastos fijos.");
  }
  if (e.fechaVencimiento) {
    validarFechaMovimiento(e.fechaVencimiento, "La fecha de vencimiento");
    if (e.fechaVencimiento < e.fecha) throw new ErrorValidacion("El vencimiento no puede ser anterior a la fecha del gasto.");
  }
  if (e.estado === "pendiente") {
    if (!e.fechaVencimiento) throw new ErrorValidacion("Indica la fecha de vencimiento.");
    return { estado: "pendiente", fecha_vencimiento: e.fechaVencimiento, fecha_pago: null };
  }
  return { estado: e.estado, fecha_vencimiento: e.fechaVencimiento, fecha_pago: e.fechaPagoAnterior ?? e.fecha };
}

/** RF6 · Cuánto falta para un vencimiento o cuánto hace que pasó, contado en días de Lima. */
export function textoVencimiento(vencimiento: FechaISO, hoy: FechaISO): string {
  const dias = diferenciaDias(hoy, vencimiento);
  if (dias < -1) return `Venció hace ${-dias} días`;
  if (dias === -1) return "Venció ayer";
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Vence mañana";
  return `Vence en ${dias} días`;
}
