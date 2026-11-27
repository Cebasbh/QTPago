import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aplicarPrepago } from "./acciones";
import { generarCronograma, simularPrepago } from "@/lib/finanzas";
import { requerirUsuario } from "@/lib/supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: vi.fn() }));
vi.mock("@/lib/datos", () => ({ obtenerMonedaCuenta: async () => "PEN" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const id = "11111111-1111-1111-1111-111111111111";
const cuotas = generarCronograma({ capital: 1200, teaPct: 45, numeroCuotas: 12, fechaPrimera: "2027-01-05" }).slice(2);
let estado = "activa";
let fallo = "";
const llamadas: Record<string, unknown>[] = [];
beforeEach(() => {
  estado = "activa"; fallo = ""; llamadas.length = 0;
  const supabase = createClient("https://qtpago.invalid", "local-test", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      const tabla = url.pathname.split("/").at(-1);
      if (tabla === fallo) return Response.json({ message: "Fallo de lectura", code: "42501" }, { status: 403 });
      if (tabla === "compras_cuotas") return Response.json({ id, tea_pct: "45", estado });
      if (tabla === "cuotas") return Response.json(cuotas);
      if (tabla === "aplicar_prepago") { llamadas.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); }
      throw new Error(`Consulta inesperada: ${tabla}`);
    } },
  });
  vi.mocked(requerirUsuario).mockResolvedValue({ supabase, userId: "usuario", email: "" });
});

function fd(monto: string) {
  const data = new FormData(); data.set("compra_id", id); data.set("monto", monto);
  data.set("p_interes_ahorrado", "999999"); data.set("p_nuevas", "[]");
  return data;
}

describe("RF10 · registrar prepagos", () => {
  it("recalcula en servidor el prepago parcial e ignora el ahorro y cronograma enviados por el cliente", async () => {
    const r = simularPrepago(cuotas, 45, 400);
    expect((await aplicarPrepago(undefined, fd("400")))?.ok).toContain("Prepago aplicado");
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ p_compra_id: id, p_monto: 400, p_interes_ahorrado: r.interesAhorrado, p_nuevas: r.nuevasCuotas });
  });

  it("un prepago total usa solo el capital pendiente y elimina las cuotas futuras", async () => {
    expect((await aplicarPrepago(undefined, fd("99999")))?.ok).toContain("Compra cancelada por completo");
    expect(llamadas[0].p_nuevas).toEqual([]);
    expect(llamadas[0].p_monto).toBe(simularPrepago(cuotas, 45, 99999).montoAplicado);
  });

  it.each(["0", "-1", "1.001", "NaN"])("rechaza el importe inválido %s sin escribir", async (monto) => {
    expect((await aplicarPrepago(undefined, fd(monto)))?.error).toBeTruthy();
    expect(llamadas).toEqual([]);
  });

  it("no permite prepagos sobre una compra cancelada", async () => {
    estado = "prepagada";
    expect((await aplicarPrepago(undefined, fd("400")))?.error).toContain("no tiene cuotas pendientes");
    expect(llamadas).toEqual([]);
  });

  it.each(["compras_cuotas", "cuotas", "aplicar_prepago"])("no informa éxito cuando falla %s", async (tabla) => {
    fallo = tabla;
    expect((await aplicarPrepago(undefined, fd("400")))?.error).toBe("No tienes permiso para realizar esta acción.");
    expect(llamadas).toEqual([]);
  });
});
