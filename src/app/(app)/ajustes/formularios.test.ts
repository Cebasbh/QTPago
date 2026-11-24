import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConfirmacionMoneda } from "./formularios";

// HU02 · El aviso del cambio de moneda se prueba por lo que muestra y por lo que envía al servidor.
vi.mock("./acciones", () => ({ actualizarPerfil: vi.fn(), guardarCategoria: vi.fn(), guardarMetodo: vi.fn(), guardarTarjeta: vi.fn() }));

const MONEDAS = [
  { codigo: "EUR", nombre: "Euro", simbolo: "€" },
  { codigo: "PEN", nombre: "Sol peruano", simbolo: "S/" },
  { codigo: "USD", nombre: "Dólar estadounidense", simbolo: "US$" },
];
const VALORES = { nombres: "Ana", apellidos: "Quispe Ñaupa", moneda_codigo: "USD" };
const pintar = () =>
  renderToStaticMarkup(createElement(ConfirmacionMoneda, { cambio: { de: "PEN", a: "USD" }, valores: VALORES, monedas: MONEDAS, accion: () => {} }));
/** La etiqueta de apertura del botón con ese texto (React no garantiza el orden de los atributos). */
const boton = (html: string, texto: string) => html.match(new RegExp(`<button\\b[^>]*>(?=${texto}</button>)`))?.[0] ?? "";

describe("Mi cuenta · aviso del cambio de moneda (CA-02.26 a CA-02.28)", () => {
  it("CP-02.39: dice de qué moneda a cuál y que cambia el símbolo, no el número (con el formato de las pantallas)", () => {
    const html = pintar();
    expect(html).toContain(
      "Vas a cambiar tu moneda de S/ a US$. Todos tus registros se mostrarán en US$ con el mismo número: " +
        "S/\u00a0100.00 pasará a verse como USD\u00a0100.00. No se convierte ningún monto.",
    );
    expect(html).toMatch(/<p\b[^>]*role="status"/);
  });

  it("CP-02.40: «Sí, cambiar a US$» envía la confirmación de esa moneda junto con lo escrito", () => {
    const html = pintar();
    const confirmar = boton(html, "Sí, cambiar a US\\$");
    expect(confirmar).toMatch(/\bname="confirmar_moneda"/);
    expect(confirmar).toMatch(/\bvalue="USD"/);
    for (const [campo, valor] of Object.entries(VALORES)) expect(html).toContain(`<input type="hidden" name="${campo}" value="${valor}"/>`);
  });

  it("CP-02.41: «Cancelar» envía la cancelación", () => {
    const cancelar = boton(pintar(), "Cancelar");
    expect(cancelar).toMatch(/\bname="cancelar"/);
    expect(cancelar).toMatch(/\bvalue="1"/);
  });

  it("CP-02.36: los dos botones del aviso tienen área táctil de 44 px (PA-6)", () => {
    const botones = pintar().match(/<button\b[^>]*>/g) ?? [];
    expect(botones).toHaveLength(2);
    for (const boton of botones) expect(boton).toContain("min-h-11");
  });
});
