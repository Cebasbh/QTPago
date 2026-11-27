import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { obtenerCuotas, deudaPorTarjeta } from "./deuda";
import { obtenerRecordatorios, obtenerResumenRecordatorios } from "./recordatorios-datos";
import { requerirUsuario } from "./supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("./supabase/server", () => ({ requerirUsuario: vi.fn() }));
vi.mock("./datos", () => ({
  obtenerPerfil: async () => ({ moneda_codigo: "PEN" }),
  obtenerTarjetas: async () => [{ id: "visa", alias: "Visa", activo: false }],
  obtenerCategorias: async () => [{ id: "cat", nombre: "Vivienda", color: "#fff", tipo: "gasto" }],
  obtenerMetodos: async () => [],
}));

const consultas: URL[] = [];
let fallo = "";
let muchas = false;
beforeEach(() => {
  consultas.length = 0; fallo = ""; muchas = false;
  const supabase = createClient("https://qtpago.invalid", "local-test", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: async (input) => {
      const url = new URL(String(input)); consultas.push(url);
      const tabla = url.pathname.split("/").at(-1);
      if (tabla === fallo) return Response.json({ message: "BD no disponible" }, { status: 500 });
      if (tabla === "resumen_periodo") return Response.json({ ingresos: 1000, gastos: 300, por_categoria: [{ id: "cat", total: 300 }], en_otra_moneda: 1 });
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const filas = tabla === "movimientos" ? (muchas ? Array.from({length: 1001}, (_, i) => ({
        id: `m${i}`, descripcion: "Servicio", monto: 1, moneda_codigo: "PEN", fecha_vencimiento: "2026-12-30", gasto_fijo_id: null,
      })) : [
        { id: "viejo", descripcion: "Alquiler", monto: "900", moneda_codigo: "PEN", fecha_vencimiento: "2026-10-01", gasto_fijo_id: "fijo" },
        { id: "hoy", descripcion: "Otro pago", monto: "25", moneda_codigo: "USD", fecha_vencimiento: "2026-12-30", gasto_fijo_id: null },
      ]) : Array.from({ length: muchas ? 1001 : 2 }, (_, i) => ({
        id: `c${i}`, compra_id: `compra${i}`, numero: 1, capital: "20", interes: "5", monto: "25", estado: "pendiente",
        fecha_vencimiento: "2027-01-05", fecha_pago: null,
        compras_cuotas: { tarjeta_id: "visa", descripcion: "Compra", numero_cuotas: 3 },
      }));
      return Response.json(filas.slice(offset, offset + 500));
    } },
  });
  vi.mocked(requerirUsuario).mockResolvedValue({ supabase, userId: "usuario", email: "" });
});

describe("RF9 y RF19 · lecturas de deuda y recordatorios", () => {
  it("consulta solo gastos y cuotas pendientes hasta siete días, sin cortar al fin de mes", async () => {
    const r = await obtenerRecordatorios("2026-12-30");
    expect(r.vencidos.map((p) => p.id)).toEqual(["viejo"]);
    expect(r.proximos.map((p) => [p.id, p.monto, p.moneda])).toEqual([["hoy", 25, "USD"], ["visa", 50, "PEN"]]);
    expect(r.proximos[1].detalle).toContain("2 cuotas");
    for (const url of consultas) {
      expect(url.searchParams.get("estado")).toBe("eq.pendiente");
      expect(url.searchParams.get("fecha_vencimiento")).toBe("lte.2027-01-06");
      expect(url.searchParams.has("or")).toBe(false);
      if (url.pathname.endsWith("movimientos")) expect(url.searchParams.get("tipo")).toBe("eq.gasto");
    }
  });

  it("RF9: suma todas las cuotas de una tarjeta con más de mil filas", async () => {
    muchas = true;
    const filas = await obtenerCuotas({ estado: "pendiente", tarjetaId: "visa" });
    expect(filas).toHaveLength(1001);
    expect(deudaPorTarjeta(filas).get("visa")).toEqual({ capitalPendiente: 20020, interesPendiente: 5005, deudaTotal: 25025, cuotasPendientes: 1001 });
    expect(consultas.map((u) => u.searchParams.get("offset"))).toEqual(["0", "500", "1000"]);
    expect(consultas.every((u) => u.searchParams.get("compras_cuotas.tarjeta_id") === "eq.visa")).toBe(true);
  });

  it("no pierde movimientos pendientes después de mil filas", async () => {
    muchas = true;
    const r = await obtenerRecordatorios("2026-12-30");
    expect(r.proximos).toHaveLength(1002);
    expect(r.proximos.find((p) => p.id === "visa")?.monto).toBe(25025);
  });

  it.each(["movimientos", "cuotas"])("propaga un error de %s sin mostrar un falso estado al día", async (tabla) => {
    fallo = tabla;
    await expect(obtenerRecordatorios("2026-12-30")).rejects.toMatchObject({ message: "BD no disponible" });
  });

  it("reutiliza el resumen mensual con límites inclusivos y categorías", async () => {
    const r = await obtenerResumenRecordatorios("2026-11", "2026-12-30");
    expect(r.moneda).toBe("PEN");
    expect(r.resumen).toMatchObject({ ingresos: 1000, gastos: 300, balance: 700, enOtraMoneda: 1 });
    expect(r.resumen.porCategoria[0]).toMatchObject({ nombre: "Vivienda", total: 300 });
    expect(consultas[0].pathname).toMatch(/rpc\/resumen_periodo$/);
  });

  it("propaga errores del resumen", async () => {
    fallo = "resumen_periodo";
    await expect(obtenerResumenRecordatorios("2026-11", "2026-12-30")).rejects.toMatchObject({ message: "BD no disponible" });
  });
});
