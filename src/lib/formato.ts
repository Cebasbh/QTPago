import type { Moneda } from "./tipos";

const cacheFormatos = new Map<string, Intl.NumberFormat>();

/** Monto con su moneda. La moneda es obligatoria: cada pantalla pasa la de la cuenta y ninguna supone soles (HU02, CA-02.30). */
export function dinero(monto: number | string, moneda: string): string {
  let f = cacheFormatos.get(moneda);
  if (!f) {
    f = new Intl.NumberFormat("es-PE", { style: "currency", currency: moneda, minimumFractionDigits: 2 });
    cacheFormatos.set(moneda, f);
  }
  return f.format(Number(monto));
}

/** La moneda del catálogo con ese código; si no está, una que usa el código como nombre y como símbolo. */
export function buscarMoneda(monedas: Moneda[], codigo: string): Moneda {
  return monedas.find((m) => m.codigo === codigo) ?? { codigo, nombre: codigo, simbolo: codigo };
}

export function porcentaje(valor: number, decimales = 2): string {
  return `${valor.toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: decimales })}%`;
}
