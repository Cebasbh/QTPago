// Motor de cálculo financiero (RF8, RF9, RF10). Funciones puras, cubiertas por tests.
//
// Modelo: la TEA informada por el banco se convierte a TEM = (1 + TEA)^(1/12) − 1 y
// se aplica el método francés (cuota fija). Montos redondeados a céntimos; la última
// cuota absorbe la diferencia de redondeo para que el capital sume exactamente el total.

import { sumarMeses, type FechaISO } from "./fechas";

export const redondear = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

const suma = (xs: number[]) => redondear(xs.reduce((a, b) => a + b, 0));

/** TEA en porcentaje (ej. 45.5) → TEM como fracción (ej. 0.0317). */
export function teaATem(teaPct: number): number {
  if (!(teaPct >= 0)) throw new Error("La TEA debe ser mayor o igual a 0");
  return Math.pow(1 + teaPct / 100, 1 / 12) - 1;
}

/** Cuota fija del método francés (sin redondear). */
export function cuotaFrancesa(capital: number, tem: number, n: number): number {
  if (!(capital > 0)) throw new Error("El capital debe ser mayor a 0");
  if (!Number.isInteger(n) || n < 1) throw new Error("El número de cuotas debe ser un entero ≥ 1");
  if (tem === 0) return capital / n;
  return (capital * tem) / (1 - Math.pow(1 + tem, -n));
}

export interface FilaCuota {
  numero: number;
  fecha_vencimiento: FechaISO;
  capital: number;
  interes: number;
  monto: number;
  saldo_final: number;
}

export interface ParametrosCronograma {
  capital: number;
  teaPct: number;
  /** Número de cuotas. Se ignora si se pasa `cuotaFija` (el plazo sale de la cuota). */
  numeroCuotas?: number;
  /** Cuota a mantener (prepago con reducción de plazo). */
  cuotaFija?: number;
  /** Fechas de vencimiento: si faltan, se generan mensualmente desde la última dada. */
  fechaPrimera: FechaISO;
  diaPago?: number;
  numeroInicial?: number;
}

/** Genera el cronograma de cuotas por método francés. */
export function generarCronograma(p: ParametrosCronograma): FilaCuota[] {
  const tem = teaATem(p.teaPct);
  const inicio = p.numeroInicial ?? 1;
  let saldo = redondear(p.capital);
  if (!(saldo > 0)) throw new Error("El capital debe ser mayor a 0");

  let cuota: number;
  let n: number;
  if (p.cuotaFija !== undefined) {
    cuota = redondear(p.cuotaFija);
    if (cuota <= redondear(saldo * tem)) {
      throw new Error("La cuota no alcanza a cubrir el interés del periodo");
    }
    n = Number.POSITIVE_INFINITY;
  } else {
    n = p.numeroCuotas ?? 1;
    cuota = redondear(cuotaFrancesa(saldo, tem, n));
  }

  const filas: FilaCuota[] = [];
  for (let i = 0; saldo > 0 && i < 600; i++) {
    const interes = redondear(saldo * tem);
    const ultima =
      p.cuotaFija !== undefined ? redondear(saldo + interes) <= cuota : i === n - 1;
    const capital = ultima ? saldo : redondear(cuota - interes);
    const saldoFinal = redondear(saldo - capital);
    filas.push({
      numero: inicio + i,
      fecha_vencimiento: sumarMeses(p.fechaPrimera, i, p.diaPago),
      capital,
      interes,
      monto: redondear(capital + interes),
      saldo_final: saldoFinal,
    });
    saldo = saldoFinal;
  }
  return filas;
}

export interface ResumenCronograma {
  cuota: number;
  totalPagar: number;
  totalInteres: number;
  tem: number;
}

export function resumirCronograma(filas: FilaCuota[], teaPct: number): ResumenCronograma {
  return {
    cuota: filas[0]?.monto ?? 0,
    totalPagar: suma(filas.map((f) => f.monto)),
    totalInteres: suma(filas.map((f) => f.interes)),
    tem: teaATem(teaPct),
  };
}

/** Diferencia porcentual entre la cuota calculada y la que informa el banco. */
export function diferenciaConBanco(cuotaCalculada: number, cuotaBanco: number): number {
  return ((cuotaCalculada - cuotaBanco) / cuotaBanco) * 100;
}

export interface CuotaPendiente {
  numero: number;
  fecha_vencimiento: FechaISO;
  capital: number;
  interes: number;
  monto: number;
}

export interface ResultadoPrepago {
  /** Monto efectivamente aplicado (si se pidió más que el saldo, se usa el saldo). */
  montoAplicado: number;
  saldoCapitalAntes: number;
  saldoCapitalDespues: number;
  /** Cuotas pendientes que reemplazan a las actuales (vacío si es prepago total). */
  nuevasCuotas: FilaCuota[];
  interesAhorrado: number;
  totalAntes: number;
  totalDespues: number;
  esTotal: boolean;
}

/**
 * Simula un prepago sobre las cuotas pendientes de una compra (RF10).
 * El monto se abona a capital antes del próximo vencimiento; se mantiene la cuota
 * y se reduce el plazo. Interés ahorrado = (lo que se iba a pagar) − (prepago + lo que queda por pagar).
 */
export function simularPrepago(pendientes: CuotaPendiente[], teaPct: number, monto: number): ResultadoPrepago {
  if (pendientes.length === 0) throw new Error("No hay cuotas pendientes");
  if (!(monto > 0)) throw new Error("El monto del prepago debe ser mayor a 0");

  const ordenadas = [...pendientes].sort((a, b) => a.numero - b.numero);
  const saldoAntes = suma(ordenadas.map((c) => c.capital));
  const totalAntes = suma(ordenadas.map((c) => c.monto));
  const aplicado = redondear(Math.min(monto, saldoAntes));
  const saldoDespues = redondear(saldoAntes - aplicado);

  let nuevas: FilaCuota[] = [];
  if (saldoDespues > 0) {
    const primera = ordenadas[0];
    nuevas = generarCronograma({
      capital: saldoDespues,
      teaPct,
      cuotaFija: primera.monto,
      fechaPrimera: primera.fecha_vencimiento,
      numeroInicial: primera.numero,
    });
    // Mantener las fechas originales del cronograma (mismo día de pago)
    nuevas = nuevas.map((f, i) => ({
      ...f,
      fecha_vencimiento: ordenadas[i]?.fecha_vencimiento ?? f.fecha_vencimiento,
    }));
  }

  const totalDespues = suma(nuevas.map((f) => f.monto));
  return {
    montoAplicado: aplicado,
    saldoCapitalAntes: saldoAntes,
    saldoCapitalDespues: saldoDespues,
    nuevasCuotas: nuevas,
    interesAhorrado: Math.max(0, redondear(totalAntes - (aplicado + totalDespues))),
    totalAntes,
    totalDespues,
    esTotal: saldoDespues === 0,
  };
}

export interface ResumenDeuda {
  capitalPendiente: number;
  interesPendiente: number;
  deudaTotal: number;
  cuotasPendientes: number;
}

/** Deuda de una tarjeta o compra a partir de sus cuotas pendientes (RF9). */
export function resumirDeuda(cuotas: { capital: number; interes: number; monto: number }[]): ResumenDeuda {
  return {
    capitalPendiente: suma(cuotas.map((c) => Number(c.capital))),
    interesPendiente: suma(cuotas.map((c) => Number(c.interes))),
    deudaTotal: suma(cuotas.map((c) => Number(c.monto))),
    cuotasPendientes: cuotas.length,
  };
}
