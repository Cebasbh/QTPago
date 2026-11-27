import { describe, expect, it } from "vitest";
import type { ItemPago } from "./pagos";
import { agruparRecordatorios } from "./recordatorios";
import { generarCronograma, simularPrepago } from "./finanzas";

// Semilla fija para reproducir cualquier fallo. Oráculo de fechas independiente de fechas.ts.
function aleatorio(semilla: number) {
  let estado = semilla >>> 0;
  return (maximo: number) => { estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0; return estado % maximo; };
}
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const centimos = (n: number) => Math.round(n * 100);

describe("Fuzzing reproducible de RF19 y regresión de RF10", () => {
  it("5.000 ventanas aleatorias no pierden vencidos, no incluyen pagados ni exceden siete días", () => {
    const azar = aleatorio(190919);
    const inicio = Date.UTC(2020, 0, 1);
    const dia = 86400000;
    for (let caso = 0; caso < 5000; caso++) {
      const ms = inicio + azar(5000) * dia;
      const hoy = iso(ms);
      const pagos: ItemPago[] = Array.from({ length: azar(25) }, (_, i) => ({
        clave: `${i}`, id: `${i}`, titulo: `Pago ${i}`, detalle: "", origen: azar(2) ? "tarjeta" : "movimiento",
        monto: azar(100000) / 100, moneda: "PEN", fechaPago: null,
        vencimiento: azar(12) === 0 ? null : iso(ms + (azar(120) - 90) * dia),
        urgencia: azar(4) === 0 ? "pagado" : "pendiente",
      }));
      const antes = JSON.stringify(pagos);
      const resultado = agruparRecordatorios(pagos, hoy);
      const limite = iso(ms + 7 * dia);
      const esperados = pagos.filter((p) => p.urgencia !== "pagado" && p.vencimiento && p.vencimiento <= limite);
      expect(resultado.hasta).toBe(limite);
      expect(resultado.vencidos.map((p) => p.id).sort()).toEqual(esperados.filter((p) => p.vencimiento! < hoy).map((p) => p.id).sort());
      expect(resultado.proximos.map((p) => p.id).sort()).toEqual(esperados.filter((p) => p.vencimiento! >= hoy).map((p) => p.id).sort());
      expect(JSON.stringify(pagos)).toBe(antes);
    }
  });

  it("2.000 prepagos aleatorios conservan el capital, las fechas y el ahorro", () => {
    const azar = aleatorio(101919);
    for (let caso = 0; caso < 2000; caso++) {
      const capital = (10000 + azar(1000000)) / 100;
      const tasa = azar(10000) / 100;
      const filas = generarCronograma({ capital, teaPct: tasa, numeroCuotas: 1 + azar(60), fechaPrimera: "2026-12-31", diaPago: 31 });
      const pendientes = filas.slice(azar(filas.length));
      const saldo = pendientes.reduce((s, c) => s + centimos(c.capital), 0);
      const monto = (1 + azar(saldo + 10000)) / 100;
      const r = simularPrepago(pendientes, tasa, monto);
      expect(centimos(r.montoAplicado) + r.nuevasCuotas.reduce((s, c) => s + centimos(c.capital), 0)).toBe(saldo);
      expect(centimos(r.totalAntes)).toBe(centimos(r.montoAplicado) + centimos(r.totalDespues) + centimos(r.interesAhorrado));
      expect(r.nuevasCuotas.length).toBeLessThanOrEqual(pendientes.length);
      expect(r.nuevasCuotas.every((c, i) => c.fecha_vencimiento === pendientes[i]?.fecha_vencimiento)).toBe(true);
      expect(r.nuevasCuotas.at(-1)?.saldo_final ?? 0).toBe(0);
    }
  });
});
