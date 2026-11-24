import { describe, expect, it } from "vitest";
import { errorClaveNueva } from "./credenciales";
import { MAX_CLAVE_BYTES, MIN_CLAVE, bytesClave, requisitosClave } from "./politica-clave";

// Requisitos de la contraseña que el registro muestra mientras se escribe.
const FRASE = "mi gato duerme en la azotea";

describe("requisitos en vivo: mínimo de 15 caracteres (partición y valores límite)", () => {
  it.each([
    ["vacía", "", 0, false],
    ["14 caracteres: un carácter bajo el límite", "a".repeat(14), 14, false],
    ["15 caracteres: el límite", "a".repeat(15), 15, true],
    ["15 letras con tilde cuentan 15, no 30", "á".repeat(15), 15, true],
    ["14 emojis no alcanzan aunque ocupen 28 unidades UTF-16", "😀".repeat(14), 14, false],
    ["15 emojis alcanzan", "😀".repeat(15), 15, true],
  ])("%s", (_caso, clave, largo, minimo) => {
    expect(requisitosClave(clave, "")).toMatchObject({ largo, minimo });
  });
});

describe(`requisitos en vivo: máximo de ${MAX_CLAVE_BYTES} bytes (valores límite)`, () => {
  it.each([
    ["72 letras sin tilde", "a".repeat(72), true],
    ["73 letras sin tilde", "a".repeat(73), false],
    ["36 eñes: 72 bytes", "ñ".repeat(36), true],
    ["37 eñes: 74 bytes", "ñ".repeat(37), false],
    ["18 emojis: 72 bytes", "😀".repeat(18), true],
    ["19 emojis: 76 bytes", "😀".repeat(19), false],
  ])("%s", (_caso, clave, dentroDelMaximo) => {
    expect(requisitosClave(clave, "").dentroDelMaximo).toBe(dentroDelMaximo);
    expect(bytesClave(clave) <= MAX_CLAVE_BYTES).toBe(dentroDelMaximo);
  });
});

describe("requisitos en vivo: repetición de la contraseña", () => {
  it.each([
    ["sin escribir la repetición no hay aviso", FRASE, "", "vacia"],
    ["mientras lo repetido es el inicio de la contraseña no es error", FRASE, "mi gato due", "escribiendo"],
    ["igual", FRASE, FRASE, "coinciden"],
    ["un carácter distinto", FRASE, "mi gato duerme en la azotEa", "distintas"],
    ["más larga que la contraseña", FRASE, `${FRASE}!`, "distintas"],
    ["distingue mayúsculas desde el primer carácter", FRASE, "Mi", "distintas"],
    ["repetición sin contraseña", "", "a", "distintas"],
  ])("%s", (_caso, clave, repetida, coincidencia) => {
    expect(requisitosClave(clave, repetida).coincidencia).toBe(coincidencia);
  });
});

describe("el navegador y el servidor aplican la misma regla", () => {
  // Lo que se ve en vivo no puede contradecir a errorClaveNueva: si todo está en verde, el servidor
  // solo puede rechazar por la lista de contraseñas comunes, que se revisa al enviar.
  const comoServidor = (clave: string, repetida: string) => {
    const error = errorClaveNueva(clave, repetida);
    return error === null || error.includes("listas de contraseñas filtradas");
  };
  it.each([
    ["", ""],
    ["a".repeat(MIN_CLAVE - 1), "a".repeat(MIN_CLAVE - 1)],
    ["b".repeat(MIN_CLAVE), "b".repeat(MIN_CLAVE)],
    ["á".repeat(MIN_CLAVE - 1), "á".repeat(MIN_CLAVE - 1)],
    ["😀".repeat(MIN_CLAVE), "😀".repeat(MIN_CLAVE)],
    ["c".repeat(72), "c".repeat(72)],
    ["c".repeat(73), "c".repeat(73)],
    ["ñ".repeat(37), "ñ".repeat(37)],
    [FRASE, FRASE],
    [FRASE, `${FRASE} `],
    [FRASE, ""],
  ])("«%s» repetida como «%s»", (clave, repetida) => {
    const { minimo, dentroDelMaximo, coincidencia } = requisitosClave(clave, repetida);
    expect(minimo && dentroDelMaximo && coincidencia === "coinciden").toBe(comoServidor(clave, repetida));
  });
});
