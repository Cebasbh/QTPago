import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { obtenerPanelPagos } from "./pagos";
import { requerirUsuario } from "./supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("./supabase/server", () => ({ requerirUsuario: vi.fn() }));

describe("panel de pagos", () => {
  it("incluye gastos directos, conserva vencidos y separa la compra del pago de sus cuotas", async () => {
    const origen = { moneda_codigo: "PEN", gasto_fijo_id: null, fecha_vencimiento: null };
    const cuota = {
      id: "cuota",
      fecha_vencimiento: "2026-12-03",
      fecha_pago: "2026-12-02",
      monto: "25",
      compras_cuotas: { tarjeta_id: "visa" },
    };
    const consultas: URL[] = [];
    const supabase = createClient("https://qtpago.invalid", "local-test", {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        fetch: async (input) => {
          const url = new URL(String(input));
          consultas.push(url);
          switch (url.pathname.split("/").at(-1)) {
            case "movimientos":
              return Response.json(url.searchParams.get("estado") === "eq.pendiente" ? [
                { ...origen, id: "vence", monto: "10", fecha_vencimiento: "2026-12-03" },
                { ...origen, id: "atrasado", monto: "5", fecha_vencimiento: "2026-11-10" },
              ] : [
                { ...origen, id: "directo", monto: "20", fecha: "2026-12-01", fecha_pago: null },
                { ...origen, id: "fijo", monto: "30", fecha: "2026-12-01", fecha_pago: "2026-12-05", estado: "auto", gasto_fijo_id: "alquiler" },
              ]);
            case "cuotas":
              return Response.json(url.searchParams.get("estado") === "eq.pagada" ? [cuota] : []);
            case "tarjetas":
              return Response.json([{ id: "visa", alias: "Visa" }]);
            case "perfiles":
              return Response.json({ moneda_codigo: "PEN" });
          }
          throw new Error(`Consulta inesperada: ${url.pathname}`);
        },
      },
    });
    vi.mocked(requerirUsuario).mockResolvedValue({ supabase, userId: "usuario", email: "" });

    const panel = await obtenerPanelPagos("2026-12", "2026-11-28");
    const pagados = consultas.find((url) => url.searchParams.has("compras_cuotas"));
    expect(pagados?.searchParams.get("compras_cuotas")).toBe("is.null");
    expect(pagados?.searchParams.get("tipo")).toBe("eq.gasto");
    expect(pagados?.searchParams.get("or")).toBe(
      "(and(fecha_pago.gte.2026-12-01,fecha_pago.lte.2026-12-31),and(fecha_pago.is.null,fecha.gte.2026-12-01,fecha.lte.2026-12-31))",
    );
    const pendientes = consultas.filter((url) => url.searchParams.get("estado") === "eq.pendiente");
    expect(pendientes).toHaveLength(2);
    for (const consulta of pendientes) {
      expect(consulta.searchParams.get("or")).toBe("(fecha_vencimiento.gte.2026-12-01,fecha_vencimiento.lt.2026-11-28)");
    }
    expect(panel.porPagar.map((item) => [item.id, item.urgencia])).toEqual([["atrasado", "vencido"], ["vence", "proximo"]]);
    expect(panel.pagados.map((item) => [item.id, item.fechaPago])).toEqual([
      ["fijo", "2026-12-05"],
      ["visa", "2026-12-02"],
      ["directo", "2026-12-01"],
    ]);
    expect(panel.totales).toEqual({ porPagar: 15, vencido: 5, proximo: 10, pagado: 75, nVencidos: 1 });
  });
});
