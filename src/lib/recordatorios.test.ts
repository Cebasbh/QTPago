import { describe, expect, it } from "vitest";
import type { ItemPago } from "./pagos";
import { agruparRecordatorios, mensajeVencimiento } from "./recordatorios";

const pago = (id: string, vencimiento: string | null, urgencia: ItemPago["urgencia"] = "pendiente"): ItemPago => ({
  clave: id, id, origen: "movimiento", titulo: id, detalle: "", monto: 10, moneda: "PEN", vencimiento, fechaPago: null, urgencia,
});

describe("RF19 · recordatorios de pagos", () => {
  it("conserva vencidos anteriores, hoy y los siete días inclusive, también al cambiar de año", () => {
    const entrada = [pago("despues", "2027-01-07"), pago("limite", "2027-01-06"), pago("viejo", "2026-01-01"),
      pago("hoy", "2026-12-30"), pago("mañana", "2026-12-31"), pago("pagado", "2026-12-29", "pagado"), pago("sin-fecha", null)];
    const r = agruparRecordatorios(entrada, "2026-12-30");
    expect(r.vencidos.map((p) => p.id)).toEqual(["viejo"]);
    expect(r.proximos.map((p) => p.id)).toEqual(["hoy", "mañana", "limite"]);
    expect(r.hasta).toBe("2027-01-06");
    expect(entrada[0].id).toBe("despues");
  });

  it("un pago desaparece al pagarse y los avisos cambian al pasar el día", () => {
    const pendiente = pago("alquiler", "2026-11-27");
    expect(agruparRecordatorios([pendiente], "2026-11-27").proximos).toHaveLength(1);
    expect(agruparRecordatorios([pendiente], "2026-11-28").vencidos).toHaveLength(1);
    expect(agruparRecordatorios([{ ...pendiente, urgencia: "pagado" }], "2026-11-28").vencidos).toEqual([]);
  });

  it.each([
    ["2026-11-27", "Vence hoy"], ["2026-11-28", "Vence mañana"], ["2026-12-01", "Vence en 4 días"],
    ["2026-11-26", "Vencido hace 1 día"], ["2026-11-20", "Vencido hace 7 días"],
  ])("explica el vencimiento %s", (fecha, texto) => expect(mensajeVencimiento(fecha, "2026-11-27")).toBe(texto));
});
