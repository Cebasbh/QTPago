import type { EstadoIntegranteHogar, Hogar, IntegranteHogar, RolIntegranteHogar } from "./tipos";

const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RE_CODIGO = /^[a-f0-9]{8,32}$/i;

export function etiquetaRolHogar(rol: RolIntegranteHogar): string {
  return rol === "administrador" ? "Administrador" : "Solo consulta";
}

export function etiquetaEstadoIntegrante(estado: EstadoIntegranteHogar): string {
  switch (estado) {
    case "activo":
      return "Activo";
    case "pendiente":
      return "Invitación pendiente";
    case "inactivo":
      return "Desactivado";
  }
}

export function normalizarCorreoOpcional(valor: string): string | null {
  const limpio = valor.trim().toLowerCase();
  if (!limpio) return null;
  if (!RE_CORREO.test(limpio)) return "__INVALIDO__";
  return limpio;
}

export function esCodigoInvitacionValido(codigo: string): boolean {
  return RE_CODIGO.test(codigo.trim());
}

export function puedeAdministrarHogar(hogar: Pick<Hogar, "owner_id">, userId: string): boolean {
  return hogar.owner_id === userId;
}

export function resumirIntegrantesHogar(
  integrantes: Pick<IntegranteHogar, "estado" | "rol">[],
): { activos: number; pendientes: number; inactivos: number; habilitados: number } {
  let activos = 0;
  let pendientes = 0;
  let inactivos = 0;
  for (const i of integrantes) {
    if (i.estado === "activo") activos += 1;
    else if (i.estado === "pendiente") pendientes += 1;
    else inactivos += 1;
  }
  return { activos, pendientes, inactivos, habilitados: activos + pendientes };
}
