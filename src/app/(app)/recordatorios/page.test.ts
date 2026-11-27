import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaginaRecordatorios from "./page";
import { obtenerRecordatorios, obtenerResumenRecordatorios } from "@/lib/recordatorios-datos";

vi.mock("@/lib/recordatorios-datos", () => ({ obtenerRecordatorios: vi.fn(), obtenerResumenRecordatorios: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => createElement("a", { href, ...props }, children), useLinkStatus: () => ({ pending: false }) }));

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2027-01-01T03:00:00Z")); // todavía 31/12 en Lima
  vi.mocked(obtenerRecordatorios).mockResolvedValue({ vencidos: [], proximos: [], hasta: "2027-01-07" });
  vi.mocked(obtenerResumenRecordatorios).mockResolvedValue({
    moneda: "PEN", resumen: { ingresos: 1000, gastos: 200, balance: 800, porCategoria: [], enOtraMoneda: 0 } as never,
  });
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });
const pintar = async (p?: string | string[]) => renderToStaticMarkup(await PaginaRecordatorios({ searchParams: Promise.resolve({ p }) }));

describe("RF19 · pantalla de recordatorios y resumen periódico", () => {
  it("abre el último mes terminado según Lima; al llegar enero abre diciembre del año anterior", async () => {
    let html = await pintar();
    expect(obtenerResumenRecordatorios).toHaveBeenLastCalledWith("2026-11", "2026-12-31");
    expect(html).toContain("Noviembre 2026");
    vi.setSystemTime(new Date("2027-01-01T05:00:00Z"));
    html = await pintar();
    expect(obtenerResumenRecordatorios).toHaveBeenLastCalledWith("2026-12", "2027-01-01");
    expect(html).toContain("Diciembre 2026");
  });

  it("permite consultar otro mes sin desplazar los recordatorios de hoy", async () => {
    const html = await pintar("2025-02");
    expect(obtenerRecordatorios).toHaveBeenLastCalledWith("2026-12-31");
    expect(obtenerResumenRecordatorios).toHaveBeenLastCalledWith("2025-02", "2026-12-31");
    expect(html).toContain('href="/recordatorios?p=2025-01"');
    expect(html).toContain('href="/recordatorios?p=2025-03"');
    expect(html).toContain('href="/?p=2025-02"');
  });

  it.each(["abc", "2026-13", "0000-01", ["2026-11", "2026-12"]])("un mes inválido vuelve al último mes terminado: %s", async (p) => {
    await pintar(p);
    expect(obtenerResumenRecordatorios).toHaveBeenLastCalledWith("2026-11", "2026-12-31");
  });

  it("muestra el estado al día y un resumen vacío sin errores numéricos", async () => {
    const html = await pintar();
    expect(html).toContain('role="status"');
    expect(html).toContain("Estás al día");
    expect(html).toContain("No tienes pagos vencidos.");
    expect(html).toContain("Sin gastos registrados este mes.");
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("muestra vencidos y próximos con su importe y enlace al pago o a la tarjeta", async () => {
    const base = { detalle: "Pago registrado", monto: 10, moneda: "PEN", fechaPago: null, urgencia: "pendiente" as const };
    vi.mocked(obtenerRecordatorios).mockResolvedValue({ hasta: "2027-01-07", vencidos: [{ ...base, id: "m1", clave: "m1", origen: "movimiento", titulo: "Alquiler", vencimiento: "2026-12-30" }],
      proximos: [{ ...base, id: "t1", clave: "t1", origen: "tarjeta", titulo: "Visa", vencimiento: "2026-12-31" }] });
    const html = (await pintar()).replace(/<!-- -->/g, "");
    expect(html).toContain("Pagos vencidos: 1. Pagos próximos, incluido hoy: 1.");
    expect(html).toContain("Vencido hace 1 día");
    expect(html).toContain("Vence hoy");
    expect(html).toContain('href="/movimientos/m1"');
    expect(html).toContain('href="/tarjetas/t1"');
    expect(html).toContain('href="/pagos"');
    expect(html.replace(/\u00a0/g, " ")).toContain("S/ 10.00");
  });
});
