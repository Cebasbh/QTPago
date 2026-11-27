import type { FechaISO } from "./fechas";

export type TipoMovimiento = "gasto" | "ingreso";
export type EstadoMovimiento = "pendiente" | "pagado" | "auto";
export type EstadoEfectivo = EstadoMovimiento | "vencido";
export type TipoMetodo = "efectivo" | "debito" | "credito" | "billetera" | "transferencia";
export type FrecuenciaGastoFijo = "mensual" | "bimestral" | "trimestral" | "semestral" | "anual";
export type RolIntegranteHogar = "administrador" | "consulta";
export type EstadoIntegranteHogar = "activo" | "pendiente" | "inactivo";
export type ModoDivisionGasto = "monto" | "porcentaje";

export interface Perfil {
  id: string;
  nombres: string;
  apellidos: string;
  moneda_codigo: string;
  rol: "principal" | "miembro";
  creado_en: string;
  /** Ruta de la foto en Storage (`<id>/<milisegundos>.jpg|png|webp`); la pone el servidor al subirla. */
  foto_ruta?: string | null;
}

export interface Moneda {
  codigo: string;
  nombre: string;
  simbolo: string;
}

export interface Categoria {
  id: string;
  nombre: string;
  tipo: TipoMovimiento;
  color: string;
  activo: boolean;
}

export interface Tarjeta {
  id: string;
  alias: string;
  entidad_bancaria: string;
  ultimos_digitos: string | null;
  linea_credito: number | null;
  tea_pct: number;
  dia_corte: number;
  dia_pago: number;
  activo: boolean;
}

export interface MetodoPago {
  id: string;
  nombre: string;
  tipo: TipoMetodo;
  tarjeta_id: string | null;
  activo: boolean;
}

export interface Movimiento {
  id: string;
  tipo: TipoMovimiento;
  descripcion: string;
  monto: number;
  fecha: FechaISO;
  categoria_id: string;
  metodo_pago_id: string | null;
  moneda_codigo: string;
  estado: EstadoMovimiento;
  fecha_vencimiento: FechaISO | null;
  fecha_pago: FechaISO | null;
  gasto_fijo_id: string | null;
  periodo: string | null;
}

export interface CompraCuotas {
  id: string;
  movimiento_id: string;
  tarjeta_id: string;
  descripcion: string;
  monto_total: number;
  numero_cuotas: number;
  tea_pct: number;
  cuota_mensual: number;
  cuota_banco: number | null;
  fecha_compra: FechaISO;
  estado: "activa" | "pagada" | "prepagada";
}

export interface Cuota {
  id: string;
  compra_id: string;
  numero: number;
  fecha_vencimiento: FechaISO;
  capital: number;
  interes: number;
  monto: number;
  saldo_final: number;
  estado: "pendiente" | "pagada";
  fecha_pago: FechaISO | null;
}

export interface GastoFijo {
  id: string;
  descripcion: string;
  monto: number;
  categoria_id: string;
  metodo_pago_id: string | null;
  dia_vencimiento: number;
  frecuencia: FrecuenciaGastoFijo;
  cobro_automatico: boolean;
  activo: boolean;
  fecha_inicio: FechaISO;
}

export interface Prepago {
  id: string;
  compra_id: string;
  fecha: FechaISO;
  monto: number;
  interes_ahorrado: number;
  cuotas_antes: number;
  cuotas_despues: number;
}

export interface Hogar {
  id: string;
  owner_id: string;
  nombre: string;
  creado_en: string;
}

export interface IntegranteHogar {
  id: string;
  owner_id: string;
  hogar_id: string;
  nombre: string;
  correo: string | null;
  rol: RolIntegranteHogar;
  estado: EstadoIntegranteHogar;
  usuario_id: string | null;
  codigo_invitacion: string;
  creado_en: string;
}

export interface GastoCompartido {
  id: string;
  owner_id: string;
  hogar_id: string;
  movimiento_id: string | null;
  descripcion: string;
  monto_total: number;
  fecha: FechaISO;
  moneda_codigo: string;
  modo_division: ModoDivisionGasto;
  creado_en: string;
}

export interface DivisionGastoCompartido {
  id: string;
  owner_id: string;
  gasto_compartido_id: string;
  integrante_id: string;
  monto: number;
  porcentaje: number;
}

/** Resultado estándar de una Server Action usada con useActionState. `info`: no hubo nada que hacer. */
export type EstadoAccion =
  | { error?: string; ok?: string; info?: string; valores?: Record<string, string>; cambioMoneda?: { de: string; a: string } }
  | undefined;

/** RF6: "vencido" se deriva, no se almacena. */
export function estadoEfectivo(
  m: { estado: EstadoMovimiento | "pagada"; fecha_vencimiento: FechaISO | null },
  hoy: FechaISO,
): EstadoEfectivo {
  if (m.estado === "pendiente" && m.fecha_vencimiento && m.fecha_vencimiento < hoy) return "vencido";
  return m.estado === "pagada" ? "pagado" : m.estado;
}

export const NOMBRE_TIPO_METODO: Record<TipoMetodo, string> = {
  efectivo: "Efectivo",
  debito: "Débito",
  credito: "Crédito",
  billetera: "Billetera digital",
  transferencia: "Transferencia",
};
