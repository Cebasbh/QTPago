"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { Categoria, Moneda, Perfil, Tarjeta } from "@/lib/tipos";
import { actualizarPerfil, guardarCategoria, guardarMetodo, guardarTarjeta } from "./acciones";

export function FormPerfil({ perfil, monedas }: { perfil: Perfil; monedas: Moneda[] }) {
  const [estado, accion] = useActionState(actualizarPerfil, undefined);
  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <Campo etiqueta="Nombres" htmlFor="nombres">
        <input id="nombres" name="nombres" defaultValue={perfil.nombres} required maxLength={60} className="campo" />
      </Campo>
      <Campo etiqueta="Apellidos" htmlFor="apellidos">
        <input id="apellidos" name="apellidos" defaultValue={perfil.apellidos} maxLength={60} className="campo" />
      </Campo>
      <Campo
        etiqueta="Moneda de referencia"
        htmlFor="moneda_codigo"
        ayuda="Se usa por defecto en tus nuevos registros. No hay conversión automática entre monedas."
      >
        <select id="moneda_codigo" name="moneda_codigo" defaultValue={perfil.moneda_codigo} className="campo">
          {monedas.map((m) => (
            <option key={m.codigo} value={m.codigo}>
              {m.simbolo} · {m.nombre}
            </option>
          ))}
        </select>
      </Campo>
      <BotonEnviar className="w-full">Guardar cambios</BotonEnviar>
    </form>
  );
}

const COLORES = ["#f97316", "#0ea5e9", "#8b5cf6", "#14b8a6", "#ef4444", "#ec4899", "#6366f1", "#16a34a", "#eab308", "#64748b"];

export function FormCategoria({ categoria, tipo }: { categoria?: Categoria; tipo?: "gasto" | "ingreso" }) {
  const [estado, accion] = useActionState(guardarCategoria, undefined);
  const [color, setColor] = useState(categoria?.color ?? COLORES[0]);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && !categoria) ref.current?.reset();
  }, [estado, categoria]);
  const sufijo = categoria?.id ?? tipo;
  return (
    <form ref={ref} action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {categoria && <input type="hidden" name="id" value={categoria.id} />}
      {tipo && <input type="hidden" name="tipo" value={tipo} />}
      <input type="hidden" name="color" value={color} />
      <div className="flex gap-2">
        <label htmlFor={`nombre-${sufijo}`} className="sr-only">Nombre</label>
        <input
          id={`nombre-${sufijo}`}
          name="nombre"
          defaultValue={categoria?.nombre}
          placeholder="Nueva categoría"
          required
          maxLength={40}
          className="campo"
        />
        <BotonEnviar pendiente="…">{categoria ? "Guardar" : "Agregar"}</BotonEnviar>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Color</legend>
        {COLORES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            aria-label={`Color ${c}`}
            aria-pressed={color === c}
            className="size-7 rounded-full ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-texto ring-offset-superficie"
            style={{ backgroundColor: c }}
          />
        ))}
      </fieldset>
    </form>
  );
}

export function FormMetodo() {
  const [estado, accion] = useActionState(guardarMetodo, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok) ref.current?.reset();
  }, [estado]);
  return (
    <form ref={ref} action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      <Campo etiqueta="Nombre" htmlFor="nombre-metodo">
        <input id="nombre-metodo" name="nombre" placeholder="Ej. Débito BCP" required maxLength={60} className="campo" />
      </Campo>
      <Campo etiqueta="Tipo" htmlFor="tipo-metodo" ayuda="Las tarjetas de crédito se agregan desde “Tarjetas de crédito”.">
        <select id="tipo-metodo" name="tipo" className="campo" defaultValue="debito">
          <option value="efectivo">Efectivo</option>
          <option value="debito">Tarjeta de débito</option>
          <option value="billetera">Billetera digital</option>
          <option value="transferencia">Transferencia</option>
        </select>
      </Campo>
      <BotonEnviar className="w-full">Agregar método</BotonEnviar>
    </form>
  );
}

export function FormTarjeta({ tarjeta }: { tarjeta?: Tarjeta }) {
  const [estado, accion] = useActionState(guardarTarjeta, undefined);
  return (
    <form action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {tarjeta && <input type="hidden" name="id" value={tarjeta.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombre" htmlFor="alias">
          <input id="alias" name="alias" defaultValue={tarjeta?.alias} placeholder="Visa Oro" required maxLength={40} className="campo" />
        </Campo>
        <Campo etiqueta="Banco" htmlFor="entidad_bancaria">
          <input id="entidad_bancaria" name="entidad_bancaria" defaultValue={tarjeta?.entidad_bancaria} placeholder="BCP" required maxLength={60} className="campo" />
        </Campo>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Últimos 4 dígitos" htmlFor="ultimos_digitos">
          <input id="ultimos_digitos" name="ultimos_digitos" defaultValue={tarjeta?.ultimos_digitos ?? ""} inputMode="numeric" pattern="\d{4}" maxLength={4} className="campo" />
        </Campo>
        <Campo etiqueta="Línea de crédito" htmlFor="linea_credito">
          <input id="linea_credito" name="linea_credito" defaultValue={tarjeta?.linea_credito ?? ""} type="number" min={0} step="0.01" inputMode="decimal" className="campo" />
        </Campo>
      </div>
      <Campo
        etiqueta="TEA de compras (%)"
        htmlFor="tea_pct"
        ayuda="Tasa Efectiva Anual que informa tu banco. Se propone al registrar compras en cuotas; puedes cambiarla en cada compra."
      >
        <input id="tea_pct" name="tea_pct" defaultValue={tarjeta?.tea_pct ?? ""} type="number" min={0} max={999} step="0.01" inputMode="decimal" required className="campo" />
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Día de corte" htmlFor="dia_corte">
          <input id="dia_corte" name="dia_corte" defaultValue={tarjeta?.dia_corte ?? ""} type="number" min={1} max={31} required inputMode="numeric" className="campo" />
        </Campo>
        <Campo etiqueta="Día de pago" htmlFor="dia_pago">
          <input id="dia_pago" name="dia_pago" defaultValue={tarjeta?.dia_pago ?? ""} type="number" min={1} max={31} required inputMode="numeric" className="campo" />
        </Campo>
      </div>
      <BotonEnviar className="w-full">{tarjeta ? "Guardar cambios" : "Agregar tarjeta"}</BotonEnviar>
    </form>
  );
}
