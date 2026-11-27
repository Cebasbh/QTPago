import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dinero } from "@/lib/formato";
import PaginaResumen from "./page";

// Pantalla de inicio (resumen mensual) con dobles de la sesión, de los catálogos y de Supabase. El doble de la API
// filtra por fecha como la base de datos, devuelve los montos como texto (como PostgREST con numeric) y entrega
// como máximo `tope` filas por consulta, como Supabase.
const h = vi.hoisted(() => {
  const CATEGORIAS = (
    [
      ["Alimentación", "gasto", "#f97316"],
      ["Transporte", "gasto", "#0ea5e9"],
      ["Vivienda", "gasto", "#8b5cf6"],
      ["Salud", "gasto", "#ef4444"],
      ["Entretenimiento", "gasto", "#ec4899"],
      ["Educación", "gasto", "#6366f1"],
      ["Sueldo", "ingreso", "#16a34a"],
      ["Otros ingresos", "ingreso", "#65a30d"],
    ] as const
  ).map(([nombre, tipo, color]) => ({ id: `c-${nombre}`, nombre, tipo, color, activo: true }));
  const METODOS = (
    [
      ["Efectivo", "efectivo"],
      ["Tarjeta de débito", "debito"],
      ["Yape / Plin", "billetera"],
    ] as const
  ).map(([nombre, tipo]) => ({ id: `m-${nombre}`, nombre, tipo, tarjeta_id: null, activo: true }));
  interface Fila {
    id: string;
    fecha: string;
    monto: string;
    [columna: string]: unknown;
  }
  const filas: Fila[] = [];
  const api = { tope: 1000, consultas: [] as { desde?: string; hasta?: string; rango?: [number, number] }[] };
  const supabase = {
    from: () => {
      const f: { desde?: string; hasta?: string; rango?: [number, number]; contar?: boolean } = {};
      const q = {
        select: (_columnas: string, opciones?: { count?: string }) => ((f.contar = opciones?.count === "exact"), q),
        gte: (_columna: string, v: string) => ((f.desde = v), q),
        lte: (_columna: string, v: string) => ((f.hasta = v), q),
        order: () => q,
        range: (desde: number, hasta: number) => ((f.rango = [desde, hasta]), q),
        then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => {
          api.consultas.push({ desde: f.desde, hasta: f.hasta, rango: f.rango });
          const todas = filas
            .filter((x) => x.fecha >= (f.desde ?? "") && x.fecha <= (f.hasta ?? ""))
            .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
          const [desde, hasta] = f.rango ?? [0, todas.length - 1];
          const pagina = todas.slice(desde, Math.min(hasta + 1, desde + api.tope));
          return Promise.resolve({ data: pagina, error: null, count: f.contar ? todas.length : null }).then(ok, mal);
        },
      };
      return q;
    },
  };
  return { CATEGORIAS, METODOS, filas, api, supabase };
});

vi.mock("@/lib/supabase/server", () => ({ requerirUsuario: async () => ({ supabase: h.supabase, userId: "uid-1", email: "ana@ejemplo.com" }) }));
vi.mock("@/lib/datos", () => ({
  num: <T extends object>(fila: T, campos: (keyof T)[]): T => {
    const copia = { ...fila } as Record<keyof T, unknown>;
    for (const c of campos) if (copia[c] != null) copia[c] = Number(copia[c]);
    return copia as T;
  },
  obtenerCategorias: async () => h.CATEGORIAS,
  obtenerMetodos: async () => h.METODOS,
  obtenerPerfil: async () => ({ id: "uid-1", nombres: "Ana", apellidos: "Quispe", moneda_codigo: "PEN", rol: "principal", creado_en: "2026-11-17T00:00:00Z" }),
}));
vi.mock("@/lib/deuda", () => ({ obtenerCuotas: async () => [], deudaPorTarjeta: () => new Map() }));
vi.mock("@/lib/pagos", () => ({
  obtenerPanelPagos: async () => ({ porPagar: [], pagados: [], moneda: "PEN", totales: { porPagar: 0, vencido: 0, proximo: 0, pagado: 0, nVencidos: 0 } }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, className, children, ...resto }: { href: string; className?: string; children: ReactNode; "aria-label"?: string }) =>
    createElement("a", { href, className, "aria-label": resto["aria-label"] }, children),
  useLinkStatus: () => ({ pending: false }),
}));

// Conjunto de prueba: id, fecha, tipo, categoría, método, gasto fijo que lo generó, estado y monto.
type Dato = [string, string, "gasto" | "ingreso", string, string | null, string | null, string, string];
const DATOS: Dato[] = [
  ["M01", "2026-10-01", "gasto", "Vivienda", "Tarjeta de débito", "Alquiler", "pagado", "900.00"],
  ["M02", "2026-10-15", "gasto", "Entretenimiento", null, "Netflix", "auto", "44.90"],
  ["M03", "2026-10-05", "gasto", "Alimentación", "Efectivo", null, "pagado", "120.50"],
  ["M04", "2026-10-20", "gasto", "Transporte", "Yape / Plin", null, "pagado", "35.00"],
  ["M05", "2026-10-31", "gasto", "Salud", "Tarjeta de débito", null, "pagado", "80.00"],
  ["M06", "2026-10-30", "ingreso", "Sueldo", null, null, "pagado", "3500.00"],
  ["M07", "2026-11-10", "ingreso", "Otros ingresos", "Efectivo", null, "pagado", "250.00"],
  ["M08", "2026-11-01", "gasto", "Vivienda", "Tarjeta de débito", "Alquiler", "pendiente", "900.00"],
  ["M09", "2026-11-15", "gasto", "Entretenimiento", null, "Netflix", "auto", "44.90"],
  ["M10", "2026-11-01", "gasto", "Alimentación", "Efectivo", null, "pagado", "45.10"],
  ["M11", "2026-11-12", "gasto", "Alimentación", "Tarjeta de débito", null, "pagado", "210.20"],
  ["M12", "2026-11-18", "gasto", "Transporte", "Yape / Plin", null, "pagado", "60.00"],
  ["M13", "2026-11-30", "gasto", "Educación", "Yape / Plin", null, "pendiente", "140.00"],
  ["M14", "2026-12-01", "gasto", "Alimentación", "Efectivo", null, "pagado", "99.99"],
];
const fila = ([id, fecha, tipo, categoria, metodo, fijo, estado, monto]: Dato, moneda = "PEN") => ({
  id,
  fecha,
  tipo,
  descripcion: id,
  monto,
  categoria_id: `c-${categoria}`,
  metodo_pago_id: metodo ? `m-${metodo}` : null,
  moneda_codigo: moneda,
  estado,
  fecha_vencimiento: estado === "pendiente" ? fecha : null,
  fecha_pago: estado === "pendiente" ? null : fecha,
  gasto_fijo_id: fijo ? `gf-${fijo}` : null,
  periodo: fijo ? fecha.slice(0, 7) : null,
  creado_en: `${fecha}T12:00:00Z`,
});

const pintar = async (p?: string) =>
  renderToStaticMarkup(await PaginaResumen({ searchParams: Promise.resolve(p === undefined ? {} : { p }) }));
/** La tarjeta (section) cuyo título es `titulo`. */
function tarjeta(html: string, titulo: string) {
  const i = html.indexOf(`>${titulo}</h2>`);
  return i < 0 ? "" : html.slice(html.lastIndexOf("<section", i), html.indexOf("</section>", i));
}
/** Cada renglón de un resumen como «nombre monto porcentaje». */
const grupos = (html: string, titulo: string) =>
  [...tarjeta(html, titulo).matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((li) => [...li[1].matchAll(/<span\b[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]).join(" "));
const valor = (html: string, etiqueta: string) => html.match(new RegExp(`>${etiqueta}</p><p\\b[^>]*>([^<]*)</p>`))?.[1] ?? null;
const mesMostrado = (html: string) => html.match(/aria-label="Mes anterior"[^>]*>[\s\S]*?<\/a><span\b[^>]*>([^<]+)<\/span>/)?.[1] ?? null;
const flecha = (html: string, etiqueta: string) => html.match(new RegExp(`<a\\b[^>]*aria-label="${etiqueta}"[^>]*>`))?.[0].match(/href="([^"]*)"/)?.[1] ?? null;
const s = (monto: number) => dinero(monto, "PEN");
const enCurso = (instante: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instante));
};

beforeEach(() => {
  h.filas.splice(0, h.filas.length, ...DATOS.map((d) => fila(d)));
  h.api.tope = 1000;
  h.api.consultas = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Resumen mensual en la pantalla de inicio", () => {
  it("muestra los gastos del mes por categoría, por método de pago y fijos frente a variables, con porcentajes que suman 100", async () => {
    const html = await pintar("2026-11");
    expect(valor(html, "Gastos")).toBe(s(1400.2));
    expect(grupos(html, "Gastos por categoría")).toEqual([
      `Vivienda ${s(900)} 64%`,
      `Alimentación ${s(255.3)} 18%`,
      `Educación ${s(140)} 10%`,
      `Transporte ${s(60)} 5%`,
      `Entretenimiento ${s(44.9)} 3%`,
    ]);
    expect(grupos(html, "Gastos por método de pago")).toEqual([
      `Tarjeta de débito ${s(1110.2)} 80%`,
      `Yape / Plin ${s(200)} 14%`,
      `Efectivo ${s(45.1)} 3%`,
      `Sin método de pago ${s(44.9)} 3%`,
    ]);
    expect(grupos(html, "Gastos fijos y variables")).toEqual([`Gastos fijos ${s(944.9)} 67%`, `Gastos variables ${s(455.3)} 33%`]);
  });

  it("los ingresos no se cuentan como gasto aunque tengan método de pago", async () => {
    const html = await pintar("2026-11");
    expect(valor(html, "Ingresos")).toBe(s(250));
    expect(valor(html, "Balance del mes")).toBe(s(-1150.2));
    expect(grupos(html, "Gastos por método de pago")).toContain(`Efectivo ${s(45.1)} 3%`);
    expect(grupos(html, "Gastos por categoría").some((g) => g.startsWith("Otros ingresos"))).toBe(false);
  });

  it("los gastos del primer y del último día de un mes cuentan solo en ese mes", async () => {
    const [octubre, noviembre, diciembre] = [await pintar("2026-10"), await pintar("2026-11"), await pintar("2026-12")];
    expect(grupos(octubre, "Gastos por categoría")).toContain(`Salud ${s(80)} 7%`);
    expect(grupos(noviembre, "Gastos por categoría").some((g) => g.startsWith("Salud"))).toBe(false);
    expect(grupos(noviembre, "Gastos por categoría")).toContain(`Educación ${s(140)} 10%`);
    expect(valor(diciembre, "Gastos")).toBe(s(99.99));
    expect(h.api.consultas.map((c) => `${c.desde} a ${c.hasta}`)).toEqual([
      "2026-10-01 a 2026-10-31",
      "2026-11-01 a 2026-11-30",
      "2026-12-01 a 2026-12-31",
    ]);
  });

  it("sin mes en la dirección abre el mes en curso en Lima, también a las 22:00 del último día", async () => {
    enCurso("2026-12-01T03:00:00Z"); // 30 de noviembre, 22:00 en Lima
    const html = await pintar();
    expect(mesMostrado(html)).toBe("Noviembre 2026");
    expect(valor(html, "Gastos")).toBe(s(1400.2));
    vi.setSystemTime(new Date("2026-12-01T05:00:00Z")); // 1 de diciembre, 00:00 en Lima
    expect(mesMostrado(await pintar())).toBe("Diciembre 2026");
  });

  it("las flechas llevan al mes anterior y al siguiente, también de diciembre a enero y de enero a diciembre", async () => {
    const noviembre = await pintar("2026-11");
    expect([flecha(noviembre, "Mes anterior"), flecha(noviembre, "Mes siguiente")]).toEqual(["/?p=2026-10", "/?p=2026-12"]);
    expect(flecha(await pintar("2026-12"), "Mes siguiente")).toBe("/?p=2027-01");
    expect(flecha(await pintar("2027-01"), "Mes anterior")).toBe("/?p=2026-12");
  });

  it("un mes posterior al actual muestra sus gastos y un mes sin movimientos muestra el aviso, sin valores inválidos", async () => {
    enCurso("2026-11-24T15:00:00Z");
    const diciembre = await pintar("2026-12");
    expect(mesMostrado(diciembre)).toBe("Diciembre 2026");
    expect(grupos(diciembre, "Gastos fijos y variables")).toEqual([`Gastos fijos ${s(0)} 0%`, `Gastos variables ${s(99.99)} 100%`]);
    const enero = await pintar("2027-01");
    expect(enero.match(/Sin gastos registrados este mes\./g)).toHaveLength(3);
    expect(valor(enero, "Gastos")).toBe(s(0));
    expect(enero).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("un mes inválido en la dirección abre el mes en curso, sin error", async () => {
    enCurso("2026-11-24T15:00:00Z");
    for (const p of ["0000-01", "0001-01", "0999-12", "2026-13", "abc"]) {
      const html = await pintar(p);
      expect(mesMostrado(html), p).toBe("Noviembre 2026");
      expect(h.api.consultas.at(-1), p).toMatchObject({ desde: "2026-11-01", hasta: "2026-11-30" });
    }
  });

  it("con más movimientos de los que Supabase entrega en una consulta, el resumen los cuenta todos", async () => {
    const dia = (i: number) => String(1 + (i % 28)).padStart(2, "0");
    h.filas.push(...Array.from({ length: 1500 }, (_, i) => fila([`X${i}`, `2025-03-${dia(i)}`, "gasto", "Alimentación", "Efectivo", null, "pagado", "1.00"])));
    const html = await pintar("2025-03");
    expect(valor(html, "Gastos")).toBe(s(1500));
    expect(grupos(html, "Gastos por método de pago")).toEqual([`Efectivo ${s(1500)} 100%`]);
    expect(h.api.consultas.filter((c) => c.desde === "2025-03-01")).toHaveLength(2);
  });

  it("un movimiento en otra moneda no se suma a los totales y la pantalla lo avisa", async () => {
    h.filas.push(fila(["U1", "2026-11-20", "gasto", "Salud", "Efectivo", null, "pagado", "500.00"], "USD"));
    const html = await pintar("2026-11");
    expect(valor(html, "Gastos")).toBe(s(1400.2));
    expect(html).toContain("1 movimiento en otra moneda no se suma a los totales.");
  });
});
