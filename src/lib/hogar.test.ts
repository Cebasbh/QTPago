import { describe, expect, it } from "vitest";
import {
  esCodigoInvitacionValido,
  etiquetaEstadoIntegrante,
  etiquetaRolHogar,
  normalizarCorreoOpcional,
  puedeAdministrarHogar,
  resumirIntegrantesHogar,
} from "./hogar";

describe("hogar e integrantes (RF14)", () => {
  it("normaliza correos opcionales y detecta correos inválidos", () => {
    expect(normalizarCorreoOpcional("")).toBeNull();
    expect(normalizarCorreoOpcional("   ")).toBeNull();
    expect(normalizarCorreoOpcional("  Ana@Ejemplo.COM ")).toBe("ana@ejemplo.com");
    expect(normalizarCorreoOpcional("correo-invalido")).toBe("__INVALIDO__");
    expect(normalizarCorreoOpcional("sin@dominio")).toBe("__INVALIDO__");
  });

  it("valida formato de código de invitación", () => {
    expect(esCodigoInvitacionValido("a1b2c3d4e5f6")).toBe(true);
    expect(esCodigoInvitacionValido("  ABCDEF123456 ")).toBe(true);
    expect(esCodigoInvitacionValido("corto")).toBe(false);
    expect(esCodigoInvitacionValido("no-hex-!!!!")).toBe(false);
  });

  it("entrega etiquetas legibles de rol y estado", () => {
    expect(etiquetaRolHogar("administrador")).toBe("Administrador");
    expect(etiquetaRolHogar("consulta")).toBe("Solo consulta");
    expect(etiquetaEstadoIntegrante("activo")).toBe("Activo");
    expect(etiquetaEstadoIntegrante("pendiente")).toBe("Invitación pendiente");
    expect(etiquetaEstadoIntegrante("inactivo")).toBe("Desactivado");
  });

  it("verifica si el usuario autenticado es administrador del hogar", () => {
    expect(puedeAdministrarHogar({ owner_id: "u1" }, "u1")).toBe(true);
    expect(puedeAdministrarHogar({ owner_id: "u1" }, "u2")).toBe(false);
  });

  it("resume conteo de integrantes activos, pendientes, desactivados y habilitados", () => {
    const r = resumirIntegrantesHogar([
      { rol: "administrador", estado: "activo" },
      { rol: "consulta", estado: "activo" },
      { rol: "consulta", estado: "pendiente" },
      { rol: "consulta", estado: "inactivo" },
    ]);
    expect(r).toEqual({ activos: 2, pendientes: 1, inactivos: 1, habilitados: 3 });
  });
});
