import { describe, expect, it } from "vitest";
import { buscarMoneda, dinero } from "./formato";

const MONEDAS = [
  { codigo: "PEN", nombre: "Sol peruano", simbolo: "S/" },
  { codigo: "USD", nombre: "Dólar estadounidense", simbolo: "US$" },
];

describe("dinero · los montos se muestran en la moneda de la cuenta (HU02, CA-02.30)", () => {
  it("CP-02.46: formatea con la moneda indicada, sin suponer soles", () => {
    expect(dinero(1234.5, "PEN")).toBe("S/\u00a01,234.50");
    expect(dinero(1234.5, "USD")).toBe("USD\u00a01,234.50");
    expect(dinero("12", "EUR")).toBe("EUR\u00a012.00");
  });

  it("CP-02.46: la moneda es obligatoria; sin ella no compila ni formatea", () => {
    // @ts-expect-error la moneda es obligatoria: ninguna pantalla puede suponer soles
    expect(() => dinero(10)).toThrow();
  });
});

describe("buscarMoneda (HU02)", () => {
  it("devuelve la moneda del catálogo o, si no está, una que usa su código como nombre y símbolo", () => {
    expect(buscarMoneda(MONEDAS, "USD")).toEqual({ codigo: "USD", nombre: "Dólar estadounidense", simbolo: "US$" });
    expect(buscarMoneda(MONEDAS, "JPY")).toEqual({ codigo: "JPY", nombre: "JPY", simbolo: "JPY" });
  });
});
