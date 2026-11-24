import { describe, expect, it } from "vitest";
import { ErrorValidacion, nombrePersona } from "./validacion";

// HU02 · Regla de nombres y apellidos de persona (CA-02.7, CA-02.8, CA-02.15, CA-02.16; PA-3, PA-4 y PA-5).
function formulario(valor: string): FormData {
  const fd = new FormData();
  fd.append("campo", valor);
  return fd;
}
const nombre = (valor: string) => nombrePersona(formulario(valor), "campo", { requerido: true, etiqueta: "El nombre" });
const apellido = (valor: string) => nombrePersona(formulario(valor), "campo", { etiqueta: "El apellido" });
/** Mensaje de validación que produce la regla, o null si el valor se acepta. */
function error(validar: () => unknown): string | null {
  try {
    validar();
    return null;
  } catch (e) {
    if (e instanceof ErrorValidacion) return e.message;
    throw e;
  }
}

const OBLIGATORIO = "El nombre es obligatorio.";
const INVISIBLES = "El nombre tiene caracteres invisibles. Bórralo y escríbelo de nuevo.";
const CARACTERES = "El nombre solo puede tener letras, espacios, apóstrofos, guiones y puntos.";
const SIN_LETRAS = "El nombre debe tener al menos una letra.";
const LARGO = "El nombre admite como máximo 60 caracteres.";

describe("nombrePersona · caracteres permitidos (PA-3)", () => {
  it.each(["María José", "Núñez-O’Brien", "O'Higgins", "Mª Ángeles", "J. R.", "Zoë Łukasz", "Ψυχή", "李小龍", "محمد", "देवनागरी"])(
    "acepta %s tal como se escribió",
    (valor) => {
      expect(nombre(valor)).toBe(valor);
    },
  );

  it.each(["Ana123", "@#$%", "Ana 😀", "<b>Ana</b>", "Ana\nMaría", "Ana_María", "Ana, María"])("rechaza %j", (valor) => {
    expect(error(() => nombre(valor))).toBe(CARACTERES);
  });

  it.each(["'-.", "-", "\u0301"])("exige al menos una letra: %j", (valor) => {
    expect(error(() => nombre(valor))).toBe(SIN_LETRAS);
  });

  it.each([
    ["espacio de ancho cero", "Ana\u200BMaría"],
    ["guion suave", "Ana\u00ADMaría"],
    ["control de dirección del texto", "A\u202Ena"],
    ["relleno de Hangul", "Ana\u3164"],
    ["unión de grafemas", "Ana\u034F"],
  ])("rechaza un carácter invisible entre letras (%s)", (_, valor) => {
    expect(error(() => nombre(valor))).toBe(INVISIBLES);
  });

  it("el mensaje usa la etiqueta del campo", () => {
    expect(error(() => apellido("Quispe2"))).toBe("El apellido solo puede tener letras, espacios, apóstrofos, guiones y puntos.");
  });
});

describe("nombrePersona · obligatorio y normalización (CA-02.5, CA-02.6, CA-02.16)", () => {
  it.each(["", "   ", "\u200B\u200B", "\u3164", "\u2060 \uFEFF"])("vacío, solo espacios o solo invisibles es obligatorio: %j", (valor) => {
    expect(error(() => nombre(valor))).toBe(OBLIGATORIO);
  });

  it.each(["", "   ", "\u200B"])("si el campo es opcional, %j se guarda vacío (PA-5)", (valor) => {
    expect(apellido(valor)).toBe("");
  });

  it("quita los espacios de los extremos y deja uno solo entre palabras, también los de no separación y los tabuladores", () => {
    expect(nombre("  Ana \u00A0 María\t ")).toBe("Ana María");
  });

  it("normaliza a NFC: la tilde escrita como carácter aparte se une a su letra", () => {
    expect(nombre("Jose\u0301")).toBe("José");
  });
});

describe("nombrePersona · longitud (PA-4, valores límite)", () => {
  it("admite 1 y 60 caracteres, y no 61", () => {
    expect(nombre("A")).toBe("A");
    expect(nombre("a".repeat(60))).toHaveLength(60);
    expect(error(() => nombre("a".repeat(61)))).toBe(LARGO);
  });

  it("los espacios que se quitan no cuentan para el máximo", () => {
    expect(nombre(`  ${"a".repeat(60)}  `)).toHaveLength(60);
  });

  it("cuenta caracteres y no unidades UTF-16, igual que la BD", () => {
    expect([...nombre("𝐀".repeat(60))]).toHaveLength(60);
    expect(error(() => nombre("𝐀".repeat(61)))).toBe(LARGO);
  });
});
