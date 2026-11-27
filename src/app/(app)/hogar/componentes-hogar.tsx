"use client";

import { useActionState, useState } from "react";
import { Check, Copy, MailPlus, UserPlus } from "lucide-react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { IntegranteHogar } from "@/lib/tipos";
import {
  aceptarInvitacionHogar,
  actualizarIntegrante,
  agregarIntegrante,
  crearHogar,
  renombrarHogar,
} from "./acciones";

export function FormCrearHogar() {
  const [estado, accion] = useActionState(crearHogar, undefined);
  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <Campo etiqueta="Nombre del hogar" htmlFor="nombre-hogar" ayuda="Ej. Casa, Departamento, Familia Quispe.">
        <input
          id="nombre-hogar"
          name="nombre"
          placeholder="Ej. Mi hogar"
          required
          maxLength={60}
          className="campo"
        />
      </Campo>
      <BotonEnviar className="w-full">Crear hogar</BotonEnviar>
    </form>
  );
}

export function FormRenombrarHogar({ id, nombre }: { id: string; nombre: string }) {
  const [estado, accion] = useActionState(renombrarHogar, undefined);
  return (
    <form action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <input type="hidden" name="id" value={id} />
      <Campo etiqueta="Nombre del hogar" htmlFor="editar-nombre-hogar">
        <input
          id="editar-nombre-hogar"
          name="nombre"
          defaultValue={nombre}
          required
          maxLength={60}
          className="campo"
        />
      </Campo>
      <BotonEnviar variante="secundario" className="w-full sm:w-auto">
        Guardar nombre
      </BotonEnviar>
    </form>
  );
}

export function FormAgregarIntegrante({ hogarId }: { hogarId: string }) {
  const [estado, accion] = useActionState(agregarIntegrante, undefined);
  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <input type="hidden" name="hogar_id" value={hogarId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre" htmlFor="integrante-nombre">
          <input
            id="integrante-nombre"
            name="nombre"
            placeholder="Ej. Ana, Luis"
            required
            maxLength={60}
            className="campo"
          />
        </Campo>
        <Campo
          etiqueta="Correo para invitar (opcional)"
          htmlFor="integrante-correo"
          ayuda="Si indicas un correo, se genera un código de invitación con acceso de solo consulta."
        >
          <input
            id="integrante-correo"
            name="correo"
            type="email"
            placeholder="ana@ejemplo.com"
            maxLength={120}
            className="campo"
          />
        </Campo>
      </div>
      <BotonEnviar className="w-full sm:w-auto">
        <UserPlus className="size-4" aria-hidden /> Agregar integrante
      </BotonEnviar>
    </form>
  );
}

export function FormEditarIntegrante({ integrante }: { integrante: IntegranteHogar }) {
  const [estado, accion] = useActionState(actualizarIntegrante, undefined);
  return (
    <form action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <input type="hidden" name="id" value={integrante.id} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre" htmlFor={`nombre-${integrante.id}`}>
          <input
            id={`nombre-${integrante.id}`}
            name="nombre"
            defaultValue={integrante.nombre}
            required
            maxLength={60}
            className="campo"
          />
        </Campo>
        <Campo etiqueta="Correo (opcional)" htmlFor={`correo-${integrante.id}`}>
          <input
            id={`correo-${integrante.id}`}
            name="correo"
            type="email"
            defaultValue={integrante.correo ?? ""}
            maxLength={120}
            className="campo"
          />
        </Campo>
      </div>
      <BotonEnviar variante="secundario" className="w-full sm:w-auto">
        Guardar cambios
      </BotonEnviar>
    </form>
  );
}

export function FormAceptarInvitacion() {
  const [estado, accion] = useActionState(aceptarInvitacionHogar, undefined);
  return (
    <form action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <Campo
        etiqueta="Código de invitación"
        htmlFor="codigo-invitacion"
        ayuda="Al aceptarla entrarás con rol de solo consulta en ese hogar."
      >
        <input
          id="codigo-invitacion"
          name="codigo"
          placeholder="Ej. a1b2c3d4e5f6"
          required
          maxLength={32}
          className="campo font-mono"
        />
      </Campo>
      <BotonEnviar variante="secundario" className="w-full sm:w-auto">
        <MailPlus className="size-4" aria-hidden /> Unirme con código
      </BotonEnviar>
    </form>
  );
}

export function BotonCopiarCodigo({ codigo }: { codigo: string }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <button
      type="button"
      onClick={copiar}
      className="inline-flex items-center gap-1.5 rounded-lg border border-borde-2 bg-superficie-2 px-2.5 py-1 text-xs font-medium text-texto-2 transition-colors hover:border-zinc-600 hover:text-texto"
    >
      {copiado ? (
        <>
          <Check className="size-3.5 text-emerald-400" aria-hidden /> Copiado
        </>
      ) : (
        <>
          <Copy className="size-3.5" aria-hidden /> <span className="font-mono">{codigo}</span>
        </>
      )}
    </button>
  );
}
