import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dinero } from "@/lib/formato";
import PaginaResumen from "./page";

// Pantalla de inicio (resumen) con dobles de la sesión, de los catálogos y de Supabase. El doble de la función
// resumen_periodo suma como la base de datos (supabase/migrations/0005_resumen_periodo.sql, probada contra Postgres en
// supabase/tests/bd.test.mjs); el de la tabla devuelve los montos como texto, como PostgREST con numeric.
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
    tipo: string;
    monto: string;
    categoria_id: string;
    metodo_pago_id: string | null;
    moneda_codigo: string;
    gasto_fijo_id: string | null;
    periodo: string | null;
    [columna: string]: unknown;
  }
  interface Argumentos {
    p_desde: string | null;
    p_hasta: string | null;
    p_hoy: string;
  }
  const filas: Fila[] = [];
  const api = { resumenes: [] as Argumentos[], consultas: [] as { desde?: string; hasta?: string; limite?: number }[], paneles: [] as string[] };
  const cts = (f: Fila) => Math.round(Number(f.monto) * 100);
  const sumar = (lista: Fila[]) => lista.reduce((t, f) => t + cts(f), 0) / 100;
  const saldo = (lista: Fila[]) => lista.reduce((t, f) => t + (f.tipo === "ingreso" ? cts(f) : -cts(f)), 0) / 100;
  function agrupar(lista: Fila[], clave: (f: Fila) => string | null) {
    const totales = new Map<string | null, number>();
    for (const f of lista) totales.set(clave(f), (totales.get(clave(f)) ?? 0) + cts(f));
    return [...totales].map(([id, total]) => ({ id, total: total / 100 }));
  }
  function resumenPeriodo({ p_desde, p_hasta, p_hoy }: Argumentos) {
    const dentro = (f: Fila) => (p_desde === null || f.fecha >= p_desde) && (p_hasta === null || f.fecha <= p_hasta);
    const enMoneda = filas.filter((f) => f.moneda_codigo === "PEN");
    const periodo = enMoneda.filter(dentro);
    const gastos = periodo.filter((f) => f.tipo === "gasto");
    const fechas = enMoneda.map((f) => f.fecha).sort();
    const meses = [...new Set(periodo.map((f) => f.fecha.slice(0, 7)))].sort();
    return {
      saldo_anterior: p_desde === null ? 0 : saldo(enMoneda.filter((f) => f.fecha < p_desde)),
      saldo_hoy: saldo(enMoneda.filter((f) => f.fecha <= p_hoy)),
      ingresos: sumar(periodo.filter((f) => f.tipo === "ingreso")),
      gastos: sumar(gastos),
      gastos_fijos: sumar(gastos.filter((f) => f.periodo !== null || f.gasto_fijo_id !== null)),
      primera_fecha: fechas[0] ?? null,
      ultima_fecha: fechas.at(-1) ?? null,
      en_otra_moneda: filas.filter(dentro).length - periodo.length,
      por_categoria: agrupar(gastos, (f) => f.categoria_id),
      por_metodo: agrupar(gastos, (f) => f.metodo_pago_id),
      por_mes: meses.map((mes) => {
        const delMes = periodo.filter((f) => f.fecha.startsWith(mes));
        return { mes, ingresos: sumar(delMes.filter((f) => f.tipo === "ingreso")), gastos: sumar(delMes.filter((f) => f.tipo === "gasto")) };
      }),
    };
  }
  const supabase = {
    rpc: async (nombre: string, argumentos: Argumentos) => {
      api.resumenes.push(argumentos);
      return nombre === "resumen_periodo" ? { data: resumenPeriodo(argumentos), error: null } : { data: null, error: { message: `función desconocida: ${nombre}` } };
    },
    from: () => {
      const f: { desde?: string; hasta?: string; limite?: number } = {};
      const q = {
        select: () => q,
        gte: (_columna: string, v: string) => ((f.desde = v), q),
        lte: (_columna: string, v: string) => ((f.hasta = v), q),
        order: () => q,
        limit: (n: number) => ((f.limite = n), q),
        then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => {
          api.consultas.push({ ...f });
          const todas = filas
            .filter((x) => x.fecha >= (f.desde ?? "") && x.fecha <= (f.hasta ?? "9999-12-31"))
            .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
          return Promise.resolve({ data: todas.slice(0, f.limite ?? 1000), error: null }).then(ok, mal);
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
  obtenerPanelPagos: async (periodo: string) => {
    h.api.paneles.push(periodo);
    return { porPagar: [], pagados: [], moneda: "PEN", totales: { porPagar: 0, vencido: 0, proximo: 0, pagado: 0, nVencidos: 0 } };
  },
}));
// RF17: los presupuestos del mes que pide el resumen y lo que responde la base de datos.
const pres = vi.hoisted(() => ({ lista: [] as { categoria_id: string; limite: number; gastado: number }[], meses: [] as string[] }));
vi.mock("@/lib/presupuestos", () => ({
  obtenerPresupuestos: async (mes: string) => {
    pres.meses.push(mes);
    return pres.lista;
  },
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, className, children, ...resto }: { href: string; className?: string; children: ReactNode; "aria-label"?: string; "aria-current"?: string }) =>
    createElement("a", { href, className, "aria-label": resto["aria-label"], "aria-current": resto["aria-current"] }, children),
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

type Parametros = Record<string, string>;
const pintar = async (p?: string | Parametros) =>
  renderToStaticMarkup(await PaginaResumen({ searchParams: Promise.resolve(p === undefined ? {} : typeof p === "string" ? { p } : p) }));
/** La tarjeta (section) cuyo título es `titulo`. */
function tarjeta(html: string, titulo: string) {
  const i = html.indexOf(`>${titulo}</h2>`);
  return i < 0 ? "" : html.slice(html.lastIndexOf("<section", i), html.indexOf("</section>", i));
}
// Junta los espacios del HTML, pero no el espacio fijo de los montos («S/\u00a01,234.50»).
const texto = (fragmento: string) => fragmento.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/[ \t\r\n]+/g, " ").trim();
/** Cada renglón de un resumen como «nombre monto porcentaje». */
const grupos = (html: string, titulo: string) =>
  [...tarjeta(html, titulo).matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((li) => [...li[1].matchAll(/<span\b[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]).join(" "));
/** Filas de la tabla mes a mes o año a año como [enlace, texto de cada celda...]. */
const filasTabla = (html: string, titulo: string) =>
  [...tarjeta(html, titulo).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .slice(1)
    .map((tr) => [tr[1].match(/href="([^"]*)"/)?.[1] ?? "", ...[...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => texto(c[1]))]);
const valor = (html: string, etiqueta: string) => html.match(new RegExp(`>${etiqueta}</p><p\\b[^>]*>([^<]*)</p>`))?.[1] ?? null;
const mesMostrado = (html: string) => html.match(/aria-label="Mes anterior"[^>]*>[\s\S]*?<\/a><span\b[^>]*>([^<]+)<\/span>/)?.[1] ?? null;
const enlace = (html: string, atributo: string) => html.match(new RegExp(`<a\\b[^>]*${atributo}[^>]*>`))?.[0].match(/href="([^"]*)"/)?.[1]?.replace(/&amp;/g, "&") ?? null;
const flecha = (html: string, etiqueta: string) => enlace(html, `aria-label="${etiqueta}"`);
/** Las pestañas del periodo: nombre, dirección y si es la que se está viendo. */
const pestanas = (html: string) =>
  [...(html.match(/<nav\b[^>]*aria-label="Periodo del resumen"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "").matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((a) => [
    a[2],
    a[1].match(/href="([^"]*)"/)?.[1].replace(/&amp;/g, "&"),
    /aria-current="page"/.test(a[1]),
  ]);
const botonHoy = (html: string) => html.match(/<a\b[^>]*href="([^"]*)"[^>]*>Hoy<\/a>/)?.[1] ?? null;
const s = (monto: number) => dinero(monto, "PEN");
const enCurso = (instante: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instante));
};

beforeEach(() => {
  h.filas.splice(0, h.filas.length, ...DATOS.map((d) => fila(d)));
  h.api.resumenes = [];
  h.api.consultas = [];
  h.api.paneles = [];
  pres.lista = [];
  pres.meses = [];
  enCurso("2026-11-26T15:00:00Z"); // 26 de noviembre de 2026, 10:00 en Lima
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Resumen de un mes en la pantalla de inicio", () => {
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

  it("muestra el saldo anterior y el saldo al cierre del mes, y el del cierre de un mes es el anterior del siguiente", async () => {
    const [octubre, noviembre, diciembre] = [await pintar("2026-10"), await pintar("2026-11"), await pintar("2026-12")];
    expect([valor(octubre, "Saldo anterior"), valor(octubre, "Saldo al cierre")]).toEqual([s(0), s(2319.6)]);
    expect([valor(noviembre, "Saldo anterior"), valor(noviembre, "Saldo al cierre")]).toEqual([s(2319.6), s(1169.4)]);
    expect([valor(diciembre, "Saldo anterior"), valor(diciembre, "Saldo al cierre")]).toEqual([s(1169.4), s(1069.41)]);
  });

  it("el saldo actual suma todo lo registrado hasta hoy y es el mismo en cualquier periodo", async () => {
    const paginas = [await pintar("2026-10"), await pintar("2026-12"), await pintar("2026"), await pintar("todo")];
    expect(paginas.map((html) => valor(html, "Saldo actual"))).toEqual(Array(4).fill(s(1309.4)));
    expect(h.api.resumenes.every((a) => a.p_hoy === "2026-11-26")).toBe(true);
  });

  it("los gastos del primer y del último día de un mes cuentan solo en ese mes", async () => {
    const [octubre, noviembre, diciembre] = [await pintar("2026-10"), await pintar("2026-11"), await pintar("2026-12")];
    expect(grupos(octubre, "Gastos por categoría")).toContain(`Salud ${s(80)} 7%`);
    expect(grupos(noviembre, "Gastos por categoría").some((g) => g.startsWith("Salud"))).toBe(false);
    expect(grupos(noviembre, "Gastos por categoría")).toContain(`Educación ${s(140)} 10%`);
    expect(valor(diciembre, "Gastos")).toBe(s(99.99));
    expect(h.api.resumenes.map((a) => `${a.p_desde} a ${a.p_hasta}`)).toEqual(["2026-10-01 a 2026-10-31", "2026-11-01 a 2026-11-30", "2026-12-01 a 2026-12-31"]);
  });

  it("sin periodo en la dirección abre el mes en curso en Lima, también a las 22:00 del último día", async () => {
    enCurso("2026-12-01T03:00:00Z"); // 30 de noviembre, 22:00 en Lima
    const html = await pintar();
    expect(mesMostrado(html)).toBe("Noviembre 2026");
    expect(valor(html, "Gastos")).toBe(s(1400.2));
    expect(h.api.resumenes.at(-1)?.p_hoy).toBe("2026-11-30");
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
    const diciembre = await pintar("2026-12");
    expect(mesMostrado(diciembre)).toBe("Diciembre 2026");
    expect(grupos(diciembre, "Gastos fijos y variables")).toEqual([`Gastos fijos ${s(0)} 0%`, `Gastos variables ${s(99.99)} 100%`]);
    const enero = await pintar("2027-01");
    expect(enero.match(/Sin gastos registrados este mes\./g)).toHaveLength(3);
    expect(valor(enero, "Gastos")).toBe(s(0));
    expect(enero).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("un periodo inválido en la dirección abre el mes en curso, sin error", async () => {
    const invalidos: Parametros[] = [{ p: "0000-01" }, { p: "0001-01" }, { p: "0999-12" }, { p: "2026-13" }, { p: "abc" }, { p: "0999" }, { desde: "2026-11-20", hasta: "2026-11-01" }];
    for (const p of invalidos) {
      const html = await pintar(p);
      expect(mesMostrado(html), JSON.stringify(p)).toBe("Noviembre 2026");
      expect(h.api.resumenes.at(-1), JSON.stringify(p)).toMatchObject({ p_desde: "2026-11-01", p_hasta: "2026-11-30" });
    }
  });

  it("cada carga pide el resumen una sola vez y lee solo los 6 últimos movimientos, aunque el mes tenga miles", async () => {
    const dia = (i: number) => String(1 + (i % 28)).padStart(2, "0");
    h.filas.push(...Array.from({ length: 1500 }, (_, i) => fila([`X${String(i).padStart(4, "0")}`, `2025-03-${dia(i)}`, "gasto", "Alimentación", "Efectivo", null, "pagado", "1.00"])));
    const html = await pintar("2025-03");
    expect(valor(html, "Gastos")).toBe(s(1500));
    expect(grupos(html, "Gastos por método de pago")).toEqual([`Efectivo ${s(1500)} 100%`]);
    expect(h.api.resumenes).toHaveLength(1);
    expect(h.api.consultas).toEqual([{ desde: "2025-03-01", hasta: "2025-03-31", limite: 6 }]);
    expect(tarjeta(html, "Últimos movimientos").match(/<p class="truncate font-medium">/g)).toHaveLength(6);
  });

  it("un movimiento en otra moneda no se suma a los totales y la pantalla lo avisa", async () => {
    h.filas.push(fila(["U1", "2026-11-20", "gasto", "Salud", "Efectivo", null, "pagado", "500.00"], "USD"));
    const html = await pintar("2026-11");
    expect(valor(html, "Gastos")).toBe(s(1400.2));
    expect(html).toContain("1 movimiento en otra moneda no se suma a los totales.");
  });
});

describe("Resumen de un año, de un rango y de todo el historial", () => {
  it("un año suma sus meses, muestra los tres resúmenes del año y una tabla de 12 meses que abre cada mes", async () => {
    const html = await pintar("2026");
    expect([valor(html, "Ingresos"), valor(html, "Gastos"), valor(html, "Balance del año")]).toEqual([s(3750), s(2680.59), s(1069.41)]);
    expect([valor(html, "Saldo anterior"), valor(html, "Saldo al cierre")]).toEqual([s(0), s(1069.41)]);
    expect(grupos(html, "Gastos por categoría")).toEqual([
      `Vivienda ${s(1800)} 67%`,
      `Alimentación ${s(475.79)} 18%`,
      `Educación ${s(140)} 5%`,
      `Transporte ${s(95)} 4%`,
      `Entretenimiento ${s(89.8)} 3%`,
      `Salud ${s(80)} 3%`,
    ]);
    const tabla = filasTabla(html, "Mes a mes");
    expect(tabla).toHaveLength(12);
    expect(tabla[0]).toEqual(["/?p=2026-01", "Enero", "—", "—", s(0)]);
    expect(tabla.slice(9)).toEqual([
      ["/?p=2026-10", "Octubre", s(3500), s(1180.4), s(2319.6)],
      ["/?p=2026-11", "Noviembre", s(250), s(1400.2), s(1169.4)],
      ["/?p=2026-12", "Diciembre", "—", s(99.99), s(1069.41)],
    ]);
    expect(h.api.resumenes.at(-1)).toEqual({ p_desde: "2026-01-01", p_hasta: "2026-12-31", p_hoy: "2026-11-26" });
    expect([flecha(html, "Año anterior"), flecha(html, "Año siguiente")]).toEqual(["/?p=2025", "/?p=2027"]);
    expect(html).toContain(">Año 2026<");
  });

  it("un año sin gastos muestra el aviso del año en los tres resúmenes", async () => {
    const html = await pintar("2025");
    expect(html.match(/Sin gastos registrados este año\./g)).toHaveLength(3);
    expect(filasTabla(html, "Mes a mes").every((f) => f[4] === s(0))).toBe(true);
  });

  it("un rango de fechas incluye sus dos días, parte del saldo anterior a su primer día y se puede cambiar con el calendario", async () => {
    const html = await pintar({ desde: "2026-10-15", hasta: "2026-11-18" });
    expect(h.api.resumenes.at(-1)).toMatchObject({ p_desde: "2026-10-15", p_hasta: "2026-11-18" });
    expect([valor(html, "Saldo anterior"), valor(html, "Ingresos"), valor(html, "Gastos"), valor(html, "Saldo al cierre")]).toEqual([s(-1020.5), s(3750), s(1420.1), s(1309.4)]);
    expect(valor(html, "Balance del periodo")).toBe(s(2329.9));
    expect(html).toMatch(/<input\b[^>]*type="date"[^>]*name="desde"[^>]*value="2026-10-15"/);
    expect(html).toMatch(/<input\b[^>]*type="date"[^>]*name="hasta"[^>]*value="2026-11-18"/);
    expect(filasTabla(html, "Mes a mes")).toEqual([
      ["/?p=2026-10", "Octubre 2026 del 15 al 31", s(3500), s(159.9), s(2319.6)],
      ["/?p=2026-11", "Noviembre 2026 del 1 al 18", s(250), s(1260.2), s(1309.4)],
    ]);
  });

  it("todo el historial va del primer movimiento al último, sin saldo anterior, con una tabla año a año", async () => {
    const html = await pintar("todo");
    expect(h.api.resumenes.at(-1)).toMatchObject({ p_desde: null, p_hasta: null });
    expect(texto(html)).toContain("Del 01/10/2026 al 01/12/2026");
    expect([valor(html, "Saldo anterior"), valor(html, "Gastos"), valor(html, "Saldo al cierre")]).toEqual([s(0), s(2680.59), s(1069.41)]);
    expect(filasTabla(html, "Año a año")).toEqual([["/?p=2026", "2026", s(3750), s(2680.59), s(1069.41)]]);
    expect(h.api.consultas.at(-1)).toEqual({ limite: 6 });
  });
});

describe("Selector de periodo", () => {
  it("las pestañas Mes, Año, Rango y Todo marcan la que se está viendo y conservan el periodo", async () => {
    expect(pestanas(await pintar("2025-03"))).toEqual([
      ["Mes", "/?p=2025-03", true],
      ["Año", "/?p=2025", false],
      ["Rango", "/?desde=2025-03-01&hasta=2025-03-31", false],
      ["Todo", "/?p=todo", false],
    ]);
    expect(pestanas(await pintar("todo"))).toEqual([
      ["Mes", "/?p=2026-11", false],
      ["Año", "/?p=2026", false],
      ["Rango", "/?desde=2026-10-01&hasta=2026-12-01", false],
      ["Todo", "/?p=todo", true],
    ]);
  });

  it("el botón Hoy aparece solo fuera del periodo actual y vuelve a él", async () => {
    expect(botonHoy(await pintar("2026-11"))).toBeNull();
    expect(botonHoy(await pintar())).toBeNull();
    expect(botonHoy(await pintar("2025-03"))).toBe("/");
    expect(botonHoy(await pintar("2026"))).toBeNull();
    expect(botonHoy(await pintar("2025"))).toBe("/?p=2026");
    expect(botonHoy(await pintar({ desde: "2025-10-15", hasta: "2025-11-18" }))).toBe("/");
    expect(botonHoy(await pintar("todo"))).toBeNull();
  });

  it("el calendario de meses solo está en la vista de mes", async () => {
    const calendario = /<button\b[^>]*aria-label="Elegir mes en el calendario"/;
    expect(await pintar("2026-11")).toMatch(calendario);
    for (const p of ["2026", "todo"]) expect(await pintar(p)).not.toMatch(calendario);
  });

  it("fuera de la vista de mes, «Por pagar este mes» usa el mes actual y «Ver todos» abre el mes del último movimiento", async () => {
    const html = await pintar("2026");
    expect(h.api.paneles.at(-1)).toBe("2026-11");
    expect(enlace(html, 'href="/pagos')).toBe("/pagos?p=2026-11");
    expect(enlace(html, 'href="/movimientos\\?p=')).toBe("/movimientos?p=2026-12");
    await pintar("2025-03");
    expect(h.api.paneles.at(-1)).toBe("2025-03");
  });
});

describe("Presentación del resumen", () => {
  const clases = (etiqueta: string) => etiqueta.match(/class="([^"]*)"/)?.[1].split(" ") ?? [];

  it("las tarjetas entran al llegar y la pantalla puede atenuarse mientras carga otro periodo", async () => {
    const html = await pintar("2026-11");
    expect(html).toMatch(/^<div class="animada /);
    expect(html).toMatch(/<div class="entrada grid /);
  });

  it("el saldo actual dice hasta qué día llega en una sola línea, sea cual sea el periodo", async () => {
    for (const p of ["2026-11", "2025", "todo"]) {
      const html = await pintar(p);
      expect(html.match(/>Saldo actual<\/p><p\b[^>]*>[^<]*<\/p><p\b[^>]*>([^<]*)<\/p><\/section>/)?.[1]).toBe("Hasta hoy, 26/11/2026");
    }
  });

  it("cada barra de gastos se desliza dentro de su riel, sin cambiar de ancho: la del grupo mayor queda llena y las demás en proporción", async () => {
    const barras = [...tarjeta(await pintar("2026-11"), "Gastos por categoría").matchAll(/<div class="barra [^"]*" style="([^"]*)"/g)].map((b) => b[1]);
    // Vivienda 900 (la mayor), Alimentación 255.30, Educación 140, Transporte 60 y Entretenimiento 44.90.
    expect(barras.map((estilo) => estilo.match(/transform:translateX\(([-\d.]+)%\)/)?.[1])).toEqual(["0", "-71.63", "-84.44", "-93.33", "-95.01"]);
    for (const estilo of barras) expect(estilo).not.toContain("width");
  });

  it("registrar un movimiento está siempre a mano: junto al título en pantallas grandes y en un botón flotante con nombre en el celular", async () => {
    const html = await pintar("2026-11");
    const enlaces = html.match(/<a\b[^>]*href="\/movimientos\/nuevo"[^>]*>/g) ?? [];
    expect(enlaces).toHaveLength(2);
    const [arriba = "", flotante = ""] = enlaces;
    expect(clases(arriba)).toContain("max-lg:hidden");
    expect(flotante).toContain('aria-label="Nuevo movimiento"');
    expect(clases(flotante)).toEqual(expect.arrayContaining(["fixed", "lg:hidden", "size-14"]));
    // Queda por encima de la zona de gestos del celular.
    expect(flotante).toContain("env(safe-area-inset-bottom)");
  });

  it("en el rango, Hoy comparte fila con Ver dentro del formulario; sin Hoy, Ver ocupa toda la fila en el celular", async () => {
    const boton = (html: string) => html.match(/<button\b[^>]*>(?=Ver<\/button>)/)?.[0] ?? "";
    const ocupaLaFila = (html: string) => clases(boton(html)).some((c) => c.endsWith(":col-span-2"));
    const pasado = await pintar({ desde: "2025-10-15", hasta: "2025-11-18" });
    expect(pasado).toMatch(/>Ver<\/button><a\b[^>]*href="\/"[^>]*>Hoy<\/a><\/form>/);
    expect(ocupaLaFila(pasado)).toBe(false);
    const incluyeHoy = await pintar({ desde: "2026-10-15", hasta: "2026-11-30" });
    expect(incluyeHoy).toContain(">Ver</button></form>");
    expect(ocupaLaFila(incluyeHoy)).toBe(true);
  });

  it("cada mes o año de la tabla se toca en un área de 44 × 44 px que cubre toda su celda, también las fechas de un rango", async () => {
    const celdas = (html: string, titulo: string) =>
      [...tarjeta(html, titulo).matchAll(/<th\b[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1]);
    const todas = [
      ...celdas(await pintar("2026"), "Mes a mes"),
      ...celdas(await pintar({ desde: "2026-10-15", hasta: "2026-11-18" }), "Mes a mes"),
      ...celdas(await pintar("todo"), "Año a año"),
    ];
    expect(todas).toHaveLength(15);
    for (const celda of todas) {
      // La celda es un bloque de al menos 44 × 44 px y el enlace lo cubre entero.
      expect(celda).toMatch(/^<div\b[^>]*>[\s\S]*<\/div>$/);
      expect(clases(celda)).toEqual(expect.arrayContaining(["relative", "min-h-11", "min-w-11"]));
      expect(clases(celda.match(/<a\b[^>]*>/)?.[0] ?? "")).toEqual(expect.arrayContaining(["after:absolute", "after:inset-0"]));
    }
    expect(todas[12]).toMatch(/>Octubre 2026<\/span><\/a><span\b[^>]*>del 15 al 31<\/span><\/div>$/);
  });

  it("en un celular de 320 px caben las cuatro columnas de la tabla: hasta los 360 px, letra de 11 px y 4 px entre columnas", async () => {
    const tabla = tarjeta(await pintar("2026"), "Mes a mes");
    expect(clases(tabla.match(/<table\b[^>]*>/)?.[0] ?? "")).toEqual(expect.arrayContaining(["text-[11px]", "min-[360px]:text-xs"]));
    expect(clases(tabla.match(/<thead><tr\b[^>]*>/)?.[0] ?? "")).toEqual(expect.arrayContaining(["text-[11px]", "min-[360px]:text-xs"]));
    const filas = [...tabla.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((tr) => tr[1].match(/<t[hd]\b[^>]*>/g) ?? []);
    expect(filas).toHaveLength(13);
    for (const [primera = "", ...montos] of filas) {
      expect(clases(primera)).toEqual(expect.arrayContaining(["pr-1", "min-[360px]:pr-2"]));
      expect(montos).toHaveLength(3);
      for (const celda of montos) expect(clases(celda)).toEqual(expect.arrayContaining(["pl-1", "min-[360px]:pl-2"]));
    }
  });
});

describe("RF17 · alertas de presupuesto en el resumen", () => {
  it("sin categorías cerca del límite no hay aviso", async () => {
    pres.lista = [{ categoria_id: "c-Alimentación", limite: 1000, gastado: 255.3 }];
    expect(await pintar("2026-11")).not.toContain("/presupuestos?p=");
  });

  it("avisa de las superadas y de las que pasan el 80 %, con enlace a Presupuestos del mismo mes", async () => {
    pres.lista = [
      { categoria_id: "c-Alimentación", limite: 300, gastado: 255.3 },
      { categoria_id: "c-Transporte", limite: 50, gastado: 60 },
      { categoria_id: "c-Salud", limite: 500, gastado: 10 },
    ];
    const html = await pintar("2026-10");
    expect(pres.meses).toEqual(["2026-10"]);
    const inicio = html.indexOf('href="/presupuestos?p=2026-10"');
    expect(inicio).toBeGreaterThan(-1);
    const aviso = html.slice(inicio, html.indexOf("</a>", inicio));
    expect(texto(aviso)).toContain("1 presupuesto superado · 1 cerca del límite");
    expect(texto(aviso)).toMatch(/Transporte Superaste el límite por S\/\s10\.00 \(120%\).*Alimentación Usaste el 85%: quedan S\/\s44\.70/);
    expect(texto(aviso)).not.toContain("Salud");
  });

  it("en las vistas de año, rango o todo, las alertas son del mes en curso", async () => {
    await pintar("2026");
    expect(pres.meses).toEqual(["2026-11"]);
  });
});
