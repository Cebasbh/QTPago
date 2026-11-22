import { describe, expect, it } from "vitest";
import { MENSAJE_REGISTRO_NO_COMPLETADO, mensajeAuth } from "./mensajes-auth";

describe("mensajes de Supabase Auth (CA-01.21)", () => {
  it.each([
    ["invalid_credentials", "Correo o contraseña incorrectos."],
    ["email_not_confirmed", "Debes confirmar tu correo antes de iniciar sesión."],
    ["user_already_exists", MENSAJE_REGISTRO_NO_COMPLETADO],
    ["email_exists", MENSAJE_REGISTRO_NO_COMPLETADO],
    ["over_request_rate_limit", "Demasiados intentos. Espera unos minutos e intenta de nuevo."],
    ["over_email_send_rate_limit", "Demasiados intentos. Espera unos minutos e intenta de nuevo."],
    ["weak_password", "La contraseña no cumple los requisitos de seguridad."],
    ["signup_disabled", "El registro de nuevas cuentas está deshabilitado por ahora."],
    ["email_address_invalid", "Ese correo no es válido. Usa una dirección real."],
  ])("%s", (code, esperado) => {
    expect(mensajeAuth({ code, message: "texto del proveedor" })).toBe(esperado);
  });

  it("usa un mensaje genérico sin código o con un código desconocido", () => {
    const generico = "No se pudo completar la operación. Intenta nuevamente.";
    expect(mensajeAuth({ message: "fetch failed" })).toBe(generico);
    expect(mensajeAuth({ code: "constructor", message: "x" })).toBe(generico);
  });

  it("el registro con un correo existente no confirma que la cuenta exista (CA-01.23)", () => {
    expect(MENSAJE_REGISTRO_NO_COMPLETADO).not.toMatch(/ya existe|existe una cuenta/i);
  });
});
