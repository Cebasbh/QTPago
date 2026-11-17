const cacheFormatos = new Map<string, Intl.NumberFormat>();

export function dinero(monto: number | string, moneda = "PEN"): string {
  let f = cacheFormatos.get(moneda);
  if (!f) {
    f = new Intl.NumberFormat("es-PE", { style: "currency", currency: moneda, minimumFractionDigits: 2 });
    cacheFormatos.set(moneda, f);
  }
  return f.format(Number(monto));
}

export function porcentaje(valor: number, decimales = 2): string {
  return `${valor.toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: decimales })}%`;
}
