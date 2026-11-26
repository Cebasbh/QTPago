import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EstadoAccion } from "@/lib/tipos";
import { eliminarCategoria, eliminarMetodo, guardarCategoria, guardarMetodo, guardarTarjeta } from "./acciones";
import PaginaCategorias from "./categorias/page";
import PaginaMetodos from "./metodos/page";

// Configuración financiera: las acciones de categorías, métodos de pago y tarjetas se prueban por sus entradas y
// salidas, con dobles de Supabase y de Next. El doble anota cada escritura con sus filtros.
const h = vi.hoisted(() => {
  class Redireccion extends Error {
    destino: string;
    constructor(destino: string) {
      super(`NEXT_REDIRECT ${destino}`);
      this.destino = destino;
    }
  }
  type Falla = null | { code?: string; message?: string };
  type Escritura = { tabla: string; op: "insert" | "update" | "delete"; datos: Record<string, unknown>; filtros: string[] };
  const bd = {
    error: null as Falla,
    escrituras: [] as Escritura[],
    sinSesion: false,
    /** Lo que devuelve la lectura de cada tabla. */
    lecturas: {} as Record<string, unknown[]>,
    errorPresupuestos: false,
  };
  const listas = { categorias: [] as unknown[], metodos: [] as unknown[] };
  /** Consulta que se puede esperar directamente o seguir encadenando, como las de supabase-js. */
  function consulta(escritura: Escritura) {
    const ejecutar = () => {
      bd.escrituras.push(escritura);
      const fila = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
      return { data: escritura.op === "delete" ? [fila] : fila, error: bd.error };
    };
    const encadenable = {
      eq: (columna: string, valor: string) => (escritura.filtros.push(`${columna} = ${valor}`), encadenable),
      neq: (columna: string, valor: string) => (escritura.filtros.push(`${columna} <> ${valor}`), encadenable),
      select: () => encadenable,
      single: async () => ejecutar(),
      then: (resolver: (r: unknown) => unknown, rechazar?: (e: unknown) => unknown) =>
        Promise.resolve().then(ejecutar).then(resolver, rechazar),
    };
    return encadenable;
  }
  const supabase = {
    from: (tabla: string) => ({
      insert: (datos: Record<string, unknown>) => consulta({ tabla, op: "insert", datos, filtros: [] }),
      update: (datos: Record<string, unknown>) => consulta({ tabla, op: "update", datos, filtros: [] }),
      delete: () => consulta({ tabla, op: "delete", datos: {}, filtros: [] }),
      select: async (campos: string) => bd.errorPresupuestos && campos.includes("presupuestos")
        ? { data: null, error: { code: "PGRST200", message: "No se encontró la relación con presupuestos." } }
        : { data: bd.lecturas[tabla] ?? [], error: null },
    }),
  };
  return { Redireccion, bd, listas, supabase };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  requerirUsuario: async () => {
    if (h.bd.sinSesion) throw new h.Redireccion("/login");
    return { supabase: h.supabase, userId: "uid-de-la-sesion", email: "ana@ejemplo.com" };
  },
}));
vi.mock("@/lib/datos", () => ({
  obtenerCategorias: async () => h.listas.categorias,
  obtenerMetodos: async () => h.listas.metodos,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new h.Redireccion(destino);
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...resto }: { href: string; children: ReactNode }) => createElement("a", { href, ...resto }, children),
  useLinkStatus: () => ({ pending: false }),
}));

type Accion = (estado: EstadoAccion, fd: FormData) => Promise<EstadoAccion>;
/** Ejecuta la acción con esos campos y devuelve el destino si redirigió, o el estado que devolvió. */
async function ejecutar(accion: Accion, campos: Record<string, string>) {
  const fd = new FormData();
  for (const [nombre, valor] of Object.entries(campos)) fd.append(nombre, valor);
  try {
    return { estado: await accion(undefined, fd) };
  } catch (e) {
    if (e instanceof h.Redireccion) return { destino: e.destino };
    throw e;
  }
}

const ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CATEGORIA = { nombre: "Mascotas", tipo: "gasto", color: "#f97316" };
const TARJETA = {
  alias: "Visa Oro",
  entidad_bancaria: "BCP",
  ultimos_digitos: "1234",
  linea_credito: "5000",
  tea_pct: "45",
  dia_corte: "20",
  dia_pago: "5",
};
const A_LA_LISTA = { destino: "/ajustes/tarjetas" };

beforeEach(() => {
  h.bd.error = null;
  h.bd.escrituras = [];
  h.bd.sinSesion = false;
  h.bd.lecturas = {};
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Categorías", () => {
  it("exige el nombre, acepta hasta 40 caracteres y confirma al crear y al editar", async () => {
    for (const nombre of ["", "   "]) {
      expect((await ejecutar(guardarCategoria, { ...CATEGORIA, nombre })).estado?.error).toBe("El nombre es obligatorio.");
    }
    expect((await ejecutar(guardarCategoria, { ...CATEGORIA, nombre: "a".repeat(41) })).estado?.error).toBe(
      "El nombre admite como máximo 40 caracteres.",
    );
    expect(h.bd.escrituras).toEqual([]);
    expect((await ejecutar(guardarCategoria, { ...CATEGORIA, nombre: "a".repeat(40) })).estado?.ok).toBe("Categoría creada.");
    expect((await ejecutar(guardarCategoria, { id: ID, tipo: "gasto", nombre: "Comida", color: "#0ea5e9" })).estado?.ok).toBe(
      "Categoría actualizada.",
    );
    // Al editar no se cambia el tipo: sus movimientos pasarían de gastos a ingresos.
    expect(h.bd.escrituras).toEqual([
      { tabla: "categorias", op: "insert", datos: { nombre: "a".repeat(40), color: "#f97316", tipo: "gasto" }, filtros: [] },
      { tabla: "categorias", op: "update", datos: { nombre: "Comida", color: "#0ea5e9" }, filtros: [`id = ${ID}`] },
    ]);
  });

  it("si el nombre ya existe en esa lista, dice en cuál y conserva lo escrito", async () => {
    h.bd.error = { code: "23505" };
    expect((await ejecutar(guardarCategoria, { ...CATEGORIA, nombre: "Transporte" })).estado).toEqual({
      error: "Ya tienes una categoría con ese nombre en Gastos.",
      valores: { nombre: "Transporte", color: "#f97316" },
    });
    expect((await ejecutar(guardarCategoria, { ...CATEGORIA, tipo: "ingreso", nombre: "Sueldo" })).estado?.error).toBe(
      "Ya tienes una categoría con ese nombre en Ingresos.",
    );
  });
});

describe("Tarjetas de crédito", () => {
  it("con datos válidos guarda solo esos datos y vuelve a la lista de tarjetas, también al editar", async () => {
    // Un número completo o un código de seguridad agregados a la petición no se guardan.
    expect(await ejecutar(guardarTarjeta, { ...TARJETA, numero: "4111111111111111", cvv: "123" })).toEqual(A_LA_LISTA);
    expect(await ejecutar(guardarTarjeta, { ...TARJETA, id: ID, entidad_bancaria: "BBVA", dia_pago: "10" })).toEqual(A_LA_LISTA);
    const datos = { alias: "Visa Oro", entidad_bancaria: "BCP", ultimos_digitos: "1234", linea_credito: 5000, tea_pct: 45, dia_corte: 20, dia_pago: 5 };
    expect(h.bd.escrituras).toEqual([
      { tabla: "tarjetas", op: "insert", datos, filtros: [] },
      { tabla: "tarjetas", op: "update", datos: { ...datos, entidad_bancaria: "BBVA", dia_pago: 10 }, filtros: [`id = ${ID}`] },
    ]);
  });

  it("cada dato obligatorio vacío tiene su propio mensaje y no se guarda nada", async () => {
    const mensajes: Record<string, string> = {
      alias: "El nombre de la tarjeta es obligatorio.",
      entidad_bancaria: "El banco es obligatorio.",
      ultimos_digitos: "Los últimos 4 dígitos son obligatorios.",
      linea_credito: "La línea de crédito es obligatoria.",
      tea_pct: "La TEA es obligatoria.",
      dia_corte: "El día de corte es obligatorio.",
      dia_pago: "El día de pago es obligatorio.",
    };
    for (const [campo, mensaje] of Object.entries(mensajes)) {
      expect((await ejecutar(guardarTarjeta, { ...TARJETA, [campo]: "" })).estado?.error, campo).toBe(mensaje);
    }
    expect(h.bd.escrituras).toEqual([]);
  });

  it("los últimos dígitos deben ser exactamente cuatro números y lo inválido no vuelve al formulario", async () => {
    // Lo que no son cuatro números puede ser el número completo de la tarjeta: no se reenvía al navegador.
    for (const ultimos of ["123", "12345", "12a4", "4111 1111 1111 1111"]) {
      const { estado } = await ejecutar(guardarTarjeta, { ...TARJETA, ultimos_digitos: ultimos });
      expect(estado, ultimos).toEqual({ error: "Los últimos dígitos deben ser 4 números.", valores: { ...TARJETA, ultimos_digitos: "" } });
    }
    expect(h.bd.escrituras).toEqual([]);
  });

  it("la línea de crédito es mayor a 0, no pasa el tope y tiene como máximo dos decimales", async () => {
    const casos: [string, string][] = [
      ["0", "La línea de crédito debe ser mayor a 0."],
      ["-1", "La línea de crédito debe ser mayor a 0."],
      ["10000000000", "La línea de crédito no puede superar 9,999,999,999.99."],
      ["100.555", "La línea de crédito admite como máximo 2 decimales."],
      ["mil", "La línea de crédito debe ser un número."],
    ];
    for (const [linea, mensaje] of casos) {
      expect((await ejecutar(guardarTarjeta, { ...TARJETA, linea_credito: linea })).estado?.error, linea).toBe(mensaje);
    }
    expect(h.bd.escrituras).toEqual([]);
    for (const linea of ["0.01", "9999999999.99"]) {
      expect(await ejecutar(guardarTarjeta, { ...TARJETA, linea_credito: linea }), linea).toEqual(A_LA_LISTA);
    }
    expect(h.bd.escrituras.map((e) => e.datos.linea_credito)).toEqual([0.01, 9999999999.99]);
  });

  it("los días de corte y de pago son enteros del 1 al 31", async () => {
    const casos: [Record<string, string>, string][] = [
      [{ dia_corte: "0" }, "El día de corte debe estar entre 1 y 31."],
      [{ dia_corte: "32" }, "El día de corte debe estar entre 1 y 31."],
      [{ dia_corte: "15.5" }, "El día de corte debe ser un número entero."],
      [{ dia_pago: "0" }, "El día de pago debe estar entre 1 y 31."],
      [{ dia_pago: "32" }, "El día de pago debe estar entre 1 y 31."],
    ];
    for (const [cambio, mensaje] of casos) {
      expect((await ejecutar(guardarTarjeta, { ...TARJETA, ...cambio })).estado?.error, JSON.stringify(cambio)).toBe(mensaje);
    }
    expect(h.bd.escrituras).toEqual([]);
    for (const dia of ["1", "31"]) {
      expect(await ejecutar(guardarTarjeta, { ...TARJETA, dia_corte: dia, dia_pago: dia }), dia).toEqual(A_LA_LISTA);
    }
  });

  it("si el nombre de la tarjeta ya lo usa un método de pago, lo explica y conserva lo escrito", async () => {
    h.bd.error = { code: "23505" };
    expect((await ejecutar(guardarTarjeta, TARJETA)).estado).toEqual({
      error: "Ya tienes un método de pago llamado «Tarjeta Visa Oro». Usa otro nombre para la tarjeta.",
      valores: TARJETA,
    });
  });
});

describe("Métodos de pago", () => {
  it("agrega efectivo, débito, billetera digital y transferencia; el de crédito solo nace con su tarjeta", async () => {
    const tipos = ["efectivo", "debito", "billetera", "transferencia"];
    for (const tipo of tipos) {
      expect((await ejecutar(guardarMetodo, { nombre: `Mi ${tipo}`, tipo })).estado, tipo).toEqual({ ok: "Método de pago agregado." });
    }
    expect((await ejecutar(guardarMetodo, { nombre: "a".repeat(60), tipo: "efectivo" })).estado?.ok).toBe("Método de pago agregado.");
    expect(h.bd.escrituras.map((e) => e.datos)).toEqual([
      ...tipos.map((tipo) => ({ nombre: `Mi ${tipo}`, tipo })),
      { nombre: "a".repeat(60), tipo: "efectivo" },
    ]);
    h.bd.escrituras = [];
    expect((await ejecutar(guardarMetodo, { nombre: "Mi crédito", tipo: "credito" })).estado?.error).toBe("El tipo no es válido.");
    expect((await ejecutar(guardarMetodo, { nombre: "", tipo: "efectivo" })).estado?.error).toBe("El nombre es obligatorio.");
    expect((await ejecutar(guardarMetodo, { nombre: "a".repeat(61), tipo: "efectivo" })).estado?.error).toBe(
      "El nombre admite como máximo 60 caracteres.",
    );
    expect(h.bd.escrituras).toEqual([]);
    h.bd.error = { code: "23505" };
    expect((await ejecutar(guardarMetodo, { nombre: "Efectivo", tipo: "efectivo" })).estado).toEqual({
      error: "Ya tienes un método de pago con ese nombre.",
      valores: { nombre: "Efectivo", tipo: "efectivo" },
    });
  });

  it("renombra un método sin cambiar su tipo, nunca uno de crédito, y avisa si el nombre ya existe", async () => {
    expect((await ejecutar(guardarMetodo, { id: ID, nombre: "Caja chica", tipo: "billetera" })).estado).toEqual({
      ok: "Método de pago actualizado.",
    });
    expect(h.bd.escrituras).toEqual([
      { tabla: "metodos_pago", op: "update", datos: { nombre: "Caja chica" }, filtros: [`id = ${ID}`, "tipo <> credito"] },
    ]);
    h.bd.error = { code: "23505" };
    expect((await ejecutar(guardarMetodo, { id: ID, nombre: "Efectivo" })).estado).toEqual({
      error: "Ya tienes un método de pago con ese nombre.",
      valores: { nombre: "Efectivo", tipo: "" },
    });
  });
});

describe("Eliminar o desactivar según el uso", () => {
  it("muestra las categorías aunque todavía no se haya aplicado la migración de presupuestos", async () => {
    h.listas.categorias = [{ id: "c1", nombre: "Transporte", tipo: "gasto", color: "#0ea5e9", activo: true }];
    h.bd.lecturas.categorias = [{ id: "c1", movimientos: [{ count: 1 }], gastos_fijos: [] }];
    h.bd.errorPresupuestos = true;
    try {
      const html = renderToStaticMarkup(await PaginaCategorias());
      expect(html).toContain("Transporte");
      expect(html).toContain("Usada en 1 movimiento.");
    } finally {
      h.bd.errorPresupuestos = false;
    }
  });

  it("borra una categoría o un método que nunca se usó; lo usado no se borra y se explica que se puede desactivar", async () => {
    expect((await ejecutar(eliminarCategoria, { id: ID })).estado).toEqual({ ok: "Categoría eliminada." });
    expect((await ejecutar(eliminarMetodo, { id: ID })).estado).toEqual({ ok: "Método de pago eliminado." });
    // El método de una tarjeta no se borra desde aquí: va con su tarjeta.
    expect(h.bd.escrituras).toEqual([
      { tabla: "categorias", op: "delete", datos: {}, filtros: [`id = ${ID}`] },
      { tabla: "metodos_pago", op: "delete", datos: {}, filtros: [`id = ${ID}`, "tipo <> credito"] },
    ]);
    // Clave foránea: un movimiento o un gasto fijo todavía lo usa.
    h.bd.error = { code: "23503" };
    expect((await ejecutar(eliminarCategoria, { id: ID })).estado?.error).toBe(
      "No se puede eliminar porque tiene movimientos, gastos fijos o presupuestos. Puedes desactivarla.",
    );
    expect((await ejecutar(eliminarMetodo, { id: ID })).estado?.error).toBe(
      "No se puede eliminar porque tiene movimientos o gastos fijos. Puedes desactivarlo.",
    );
  });

  it("solo lo que nunca se usó muestra Eliminar, y avisa si un gasto fijo activo lo sigue usando", async () => {
    const uso = (movimientos: number, gastos_fijos: { descripcion: string; activo: boolean }[] = []) => ({
      movimientos: [{ count: movimientos }],
      gastos_fijos,
    });
    /** El elemento de la lista que muestra ese nombre. */
    const fila = (html: string, nombre: string) => html.split("<li").find((li) => li.includes(`>${nombre}</`)) ?? "";

    h.listas.categorias = [
      { id: "c1", nombre: "Transporte", tipo: "gasto", color: "#0ea5e9", activo: true },
      { id: "c2", nombre: "Viajes", tipo: "gasto", color: "#f97316", activo: false },
      { id: "c3", nombre: "Comidas", tipo: "gasto", color: "#f97316", activo: true },
    ];
    h.bd.lecturas.categorias = [
      { id: "c1", ...uso(3, [{ descripcion: "Pasaje mensual", activo: true }, { descripcion: "Taxi", activo: false }]) },
      { id: "c2", ...uso(0) },
      { id: "c3", ...uso(0), presupuestos: [{ count: 1 }] },
    ];
    const categorias = renderToStaticMarkup(await PaginaCategorias());
    const transporte = fila(categorias, "Transporte");
    expect(transporte).toContain("Usada en 3 movimientos y 2 gastos fijos. Puedes desactivarla, pero no eliminarla.");
    expect(transporte).toContain("Sigue activa en el gasto fijo «Pasaje mensual»: desactivarla no lo detiene.");
    expect(transporte).not.toContain("Sí, eliminar");
    // Desactivada y sin uso: se puede reactivar o eliminar.
    const viajes = fila(categorias, "Viajes");
    expect(viajes).toContain("Sin movimientos ni gastos fijos: puedes eliminarla.");
    expect(viajes).toContain("¿Eliminar «Viajes»? No se puede deshacer.");
    expect(viajes).toContain("Sí, eliminar");
    const comidas = fila(categorias, "Comidas");
    expect(comidas).toContain("Usada en 1 presupuesto.");
    expect(comidas).not.toContain("Sí, eliminar");

    h.listas.metodos = [
      { id: "m1", nombre: "Caja chica", tipo: "efectivo", tarjeta_id: null, activo: true },
      { id: "m2", nombre: "Plin", tipo: "billetera", tarjeta_id: null, activo: true },
      { id: "m3", nombre: "Tarjeta Visa", tipo: "credito", tarjeta_id: "t1", activo: true },
    ];
    h.bd.lecturas.metodos_pago = [{ id: "m1", ...uso(1) }, { id: "m2", ...uso(0) }, { id: "m3", ...uso(0) }];
    const metodos = renderToStaticMarkup(await PaginaMetodos());
    expect(fila(metodos, "Caja chica")).toContain("Usado en 1 movimiento. Puedes desactivarlo, pero no eliminarlo.");
    expect(fila(metodos, "Caja chica")).not.toContain("Sí, eliminar");
    expect(fila(metodos, "Plin")).toContain("Sin movimientos ni gastos fijos: puedes eliminarlo.");
    expect(fila(metodos, "Plin")).toContain("Sí, eliminar");
    // El método de una tarjeta se maneja desde su tarjeta.
    expect(fila(metodos, "Tarjeta Visa")).toContain("Desde su tarjeta");
    expect(fila(metodos, "Tarjeta Visa")).not.toContain("Sí, eliminar");
  });

  it("cada fila y cada confirmación de eliminar es un desplegable que se desliza, y las listas entran al llegar", async () => {
    h.listas.categorias = [{ id: "c2", nombre: "Viajes", tipo: "gasto", color: "#f97316", activo: true }];
    h.bd.lecturas.categorias = [{ id: "c2", movimientos: [{ count: 0 }], gastos_fijos: [] }];
    h.listas.metodos = [{ id: "m2", nombre: "Plin", tipo: "billetera", tarjeta_id: null, activo: true }];
    h.bd.lecturas.metodos_pago = [{ id: "m2", movimientos: [{ count: 0 }], gastos_fijos: [] }];
    for (const html of [renderToStaticMarkup(await PaginaCategorias()), renderToStaticMarkup(await PaginaMetodos())]) {
      const desplegables = html.match(/<details\b[^>]*>/g) ?? [];
      // La fila y, dentro de ella, la confirmación de «Eliminar».
      expect(desplegables).toHaveLength(2);
      for (const d of desplegables) expect(d).toMatch(/class="plegable /);
      expect(html).toMatch(/<div class="entrada grid /);
    }
  });
});

describe("Sesión vencida", () => {
  it("al guardar sin sesión, las tres acciones llevan al inicio de sesión sin escribir nada", async () => {
    h.bd.sinSesion = true;
    const intentos: [Accion, Record<string, string>][] = [
      [guardarCategoria, CATEGORIA],
      [guardarMetodo, { nombre: "Plin", tipo: "billetera" }],
      [guardarTarjeta, TARJETA],
    ];
    for (const [accion, campos] of intentos) expect(await ejecutar(accion, campos)).toEqual({ destino: "/login" });
    expect(h.bd.escrituras).toEqual([]);
  });
});
