import { describe, expect, it } from "vitest";
import { CLAVES_COMUNES } from "./claves-comunes";
import { MAX_CLAVE_BYTES, MAX_CORREO, MIN_CLAVE, errorClaveNueva, errorCorreo, largoClave, normalizarCorreo } from "./credenciales";

/** Contraseña de prueba de n caracteres que no está en la lista de comunes. */
const clave = (n: number) => "Prueba-" + "z".repeat(n - 7);

describe("correo (CA-01.18, RFC 5321)", () => {
  it("quita los espacios de los extremos y pasa a minúsculas", () => {
    expect(normalizarCorreo("  Ana.Quispe@Ejemplo.COM  ")).toBe("ana.quispe@ejemplo.com");
    expect(normalizarCorreo(null)).toBe("");
  });

  it("acepta un correo válido", () => {
    expect(errorCorreo("ana@ejemplo.com")).toBeNull();
  });

  it("vacío es obligatorio", () => {
    expect(errorCorreo("")).toBe("Ingresa tu correo.");
  });

  it.each(["ana@", "ana@dominio", "ana.ejemplo.com", "@ejemplo.com", "ana quispe@ejemplo.com", "ana@@ejemplo.com"])(
    "rechaza %s por formato",
    (correo) => {
      expect(errorCorreo(correo)).toBe("Ingresa un correo válido.");
    },
  );

  it("admite 254 caracteres en total y rechaza 255 (valor límite)", () => {
    const local = "a".repeat(64);
    const correo254 = `${local}@${"d".repeat(185)}.com`;
    expect(correo254).toHaveLength(MAX_CORREO);
    expect(errorCorreo(correo254)).toBeNull();
    expect(errorCorreo(`${local}@${"d".repeat(186)}.com`)).toBe("El correo admite como máximo 254 caracteres.");
  });

  it("admite 64 caracteres antes de la @ y rechaza 65 (valor límite)", () => {
    expect(errorCorreo(`${"a".repeat(64)}@ejemplo.com`)).toBeNull();
    expect(errorCorreo(`${"a".repeat(65)}@ejemplo.com`)).toBe("Ingresa un correo válido.");
  });
});

describe("contraseña nueva (CA-01.19, NIST SP 800-63B-4 y OWASP ASVS 5.0)", () => {
  it("fija 15 caracteres como mínimo y 72 bytes como máximo", () => {
    expect(MIN_CLAVE).toBe(15);
    expect(MAX_CLAVE_BYTES).toBe(72);
  });

  it("rechaza 14 caracteres y acepta 15 (valor límite)", () => {
    expect(errorClaveNueva(clave(14), clave(14))).toBe("La contraseña debe tener al menos 15 caracteres.");
    expect(errorClaveNueva(clave(15), clave(15))).toBeNull();
  });

  it("acepta 72 bytes y rechaza 73 (valor límite)", () => {
    expect(errorClaveNueva(clave(72), clave(72))).toBeNull();
    expect(errorClaveNueva(clave(73), clave(73))).toBe(
      "La contraseña admite como máximo 72 caracteres (las letras con tilde y la ñ cuentan doble).",
    );
  });

  it("cuenta caracteres por punto de código y el máximo en bytes UTF-8", () => {
    expect(largoClave("😀")).toBe(1);
    expect(errorClaveNueva("ñ".repeat(15), "ñ".repeat(15))).toBeNull(); // 15 caracteres, 30 bytes
    expect(errorClaveNueva("ñ".repeat(36), "ñ".repeat(36))).toBeNull(); // 72 bytes
    expect(errorClaveNueva("ñ".repeat(37), "ñ".repeat(37))).toMatch(/cuentan doble/); // 74 bytes
  });

  it("no exige tipos de caracteres y compara la contraseña tal como llega", () => {
    expect(errorClaveNueva("frase de prueba", "frase de prueba")).toBeNull();
    expect(errorClaveNueva(" frase de prueba", "frase de prueba")).toBe("Las contraseñas no coinciden.");
    expect(errorClaveNueva("Frase de Prueba", "frase de prueba")).toBe("Las contraseñas no coinciden.");
  });

  it("rechaza las contraseñas comunes sin distinguir mayúsculas (ASVS 6.2.4)", () => {
    const comun = [...CLAVES_COMUNES][0];
    const mensaje = "Esa contraseña aparece en listas de contraseñas filtradas. Elige otra.";
    expect(CLAVES_COMUNES.size).toBeGreaterThanOrEqual(3000);
    expect(errorClaveNueva(comun, comun)).toBe(mensaje);
    expect(errorClaveNueva(comun.toUpperCase(), comun.toUpperCase())).toBe(mensaje);
  });

  it("exige que la repetición coincida", () => {
    expect(errorClaveNueva(clave(20), clave(21))).toBe("Las contraseñas no coinciden.");
  });
});
