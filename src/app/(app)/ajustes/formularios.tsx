"use client";

import { Check } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import { buscarMoneda, dinero } from "@/lib/formato";
import type { Categoria, MetodoPago, Moneda, Perfil, Tarjeta } from "@/lib/tipos";
import { actualizarPerfil, guardarCategoria, guardarMetodo, guardarTarjeta } from "./acciones";

export function FormPerfil({ perfil, monedas }: { perfil: Perfil; monedas: Moneda[] }) {
  const [estado, accion] = useActionState(actualizarPerfil, undefined);
  const aviso = useRef<HTMLDivElement>(null);
  // HU02 (CA-02.22): cada respuesta lleva el foco a su aviso; el lector de pantalla lo lee y en móvil queda a la vista.
  useEffect(() => {
    if (estado) aviso.current?.focus();
  }, [estado]);
  // Si falla, el formulario se vuelve a pintar con lo escrito; si guarda, con lo guardado. La key cambia en los dos
  // casos para que el <select> también lo muestre: React no reinicia un select no controlado a un defaultValue nuevo.
  const valores = estado?.valores ?? { nombres: perfil.nombres, apellidos: perfil.apellidos, moneda_codigo: perfil.moneda_codigo };
  return (
    <div className="space-y-5">
      {estado && (
        <div ref={aviso} tabIndex={-1} className="outline-none">
          {estado.error && <Alerta>{estado.error}</Alerta>}
          {estado.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
          {estado.info && <Alerta tipo="info">{estado.info}</Alerta>}
          {estado.cambioMoneda && <ConfirmacionMoneda cambio={estado.cambioMoneda} valores={valores} monedas={monedas} accion={accion} />}
        </div>
      )}
      <form key={JSON.stringify(valores)} action={accion} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Nombres" htmlFor="nombres">
            <input id="nombres" name="nombres" autoComplete="given-name" autoCapitalize="words" defaultValue={valores.nombres} required maxLength={60} className="campo" />
          </Campo>
          <Campo etiqueta="Apellidos" htmlFor="apellidos">
            <input id="apellidos" name="apellidos" autoComplete="family-name" autoCapitalize="words" defaultValue={valores.apellidos} maxLength={60} className="campo" />
          </Campo>
        </div>
        <Campo
          etiqueta="Moneda de referencia"
          htmlFor="moneda_codigo"
          ayuda="Todos tus montos se muestran en esta moneda. Cambiarla no convierte los montos."
        >
          <select id="moneda_codigo" name="moneda_codigo" defaultValue={valores.moneda_codigo} className="campo lista-desplegable">
            {monedas.map((m) => (
              <option key={m.codigo} value={m.codigo}>
                {m.simbolo} · {m.nombre}
              </option>
            ))}
          </select>
        </Campo>
        {/* Área táctil de 44 px, igual que en el acceso. */}
        <div className="flex justify-end pt-1">
          <BotonEnviar className="w-full min-h-11 sm:w-auto">Guardar cambios</BotonEnviar>
        </div>
      </form>
    </div>
  );
}

/**
 * HU02 (CA-02.26 a CA-02.28): aviso del cambio de moneda. Es un formulario aparte que reenvía lo escrito con la
 * confirmación de esa moneda o con la cancelación; el servidor no cambia la moneda sin ella.
 */
export function ConfirmacionMoneda({
  cambio,
  valores,
  monedas,
  accion,
}: {
  cambio: { de: string; a: string };
  valores: Record<string, string>;
  monedas: Moneda[];
  accion: (fd: FormData) => void;
}) {
  const de = buscarMoneda(monedas, cambio.de).simbolo;
  const a = buscarMoneda(monedas, cambio.a).simbolo;
  // Los montos de ejemplo usan el mismo formato que las pantallas (dinero), así el aviso dice lo que se verá.
  const mensaje =
    `Vas a cambiar tu moneda de ${de} a ${a}. Todos tus registros se mostrarán en ${a} con el mismo número: ` +
    `${dinero(100, cambio.de)} pasará a verse como ${dinero(100, cambio.a)}. No se convierte ningún monto.`;
  return (
    <form action={accion} className="space-y-3">
      <Alerta tipo="info">{mensaje}</Alerta>
      {Object.entries(valores).map(([campo, valor]) => (
        <input key={campo} type="hidden" name={campo} value={valor} />
      ))}
      <div className="grid grid-cols-2 gap-2">
        <BotonEnviar name="confirmar_moneda" value={cambio.a} className="min-h-11">
          {`Sí, cambiar a ${a}`}
        </BotonEnviar>
        <BotonEnviar name="cancelar" value="1" variante="secundario" className="min-h-11">
          Cancelar
        </BotonEnviar>
      </div>
    </form>
  );
}

/** Colores para las categorías, con su nombre para el lector de pantalla. */
const COLORES = [
  { valor: "#f97316", nombre: "naranja" },
  { valor: "#0ea5e9", nombre: "celeste" },
  { valor: "#8b5cf6", nombre: "violeta" },
  { valor: "#14b8a6", nombre: "turquesa" },
  { valor: "#ef4444", nombre: "rojo" },
  { valor: "#ec4899", nombre: "rosado" },
  { valor: "#6366f1", nombre: "índigo" },
  { valor: "#16a34a", nombre: "verde" },
  { valor: "#eab308", nombre: "amarillo" },
  { valor: "#64748b", nombre: "gris" },
];

export function FormCategoria({ categoria, tipo }: { categoria?: Categoria; tipo?: "gasto" | "ingreso" }) {
  const [estado, accion] = useActionState(guardarCategoria, undefined);
  const [color, setColor] = useState(categoria?.color ?? COLORES[0].valor);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && !categoria) ref.current?.reset();
  }, [estado, categoria]);
  const sufijo = categoria?.id ?? tipo;
  // Si el servidor rechaza los datos, el formulario se vuelve a montar con lo escrito en lugar de vaciarse.
  const nombre = estado?.valores?.nombre ?? categoria?.nombre;
  return (
    <form key={estado?.valores ? JSON.stringify(estado.valores) : "guardado"} ref={ref} action={accion} className="space-y-3">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      {categoria && <input type="hidden" name="id" value={categoria.id} />}
      <input type="hidden" name="tipo" value={categoria?.tipo ?? tipo} />
      <input type="hidden" name="color" value={color} />
      <div className="flex gap-2">
        <label htmlFor={`nombre-${sufijo}`} className="sr-only">Nombre</label>
        <input
          id={`nombre-${sufijo}`}
          name="nombre"
          defaultValue={nombre}
          placeholder="Nueva categoría"
          required
          maxLength={40}
          className="campo"
        />
        <BotonEnviar pendiente="…" className="min-h-12 shrink-0">
          {categoria ? "Guardar" : "Agregar"}
        </BotonEnviar>
      </div>
      {/* Cinco colores por fila, en dos filas parejas; los diez en una sola fila cuando caben. */}
      <fieldset className="@container -mx-1.5">
        <legend className="sr-only">Color</legend>
        <div className="flex max-w-55 flex-wrap @min-[27.5rem]:max-w-none">
          {COLORES.map((c) => (
            // Área táctil de 44 px; el círculo visible es de 28 px.
            <button
              key={c.valor}
              type="button"
              onClick={() => setColor(c.valor)}
              aria-label={`Color ${c.nombre}`}
              aria-pressed={color === c.valor}
              className="group grid size-11 place-items-center rounded-full"
            >
              <span
                className="grid size-7 place-items-center rounded-full ring-offset-2 ring-offset-superficie transition-shadow group-aria-pressed:ring-2 group-aria-pressed:ring-texto"
                style={{ backgroundColor: c.valor }}
              >
                {color === c.valor && <Check className="brota size-4 text-white" strokeWidth={3} aria-hidden />}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}

/** Formulario para agregar un método de pago o, si recibe uno, para cambiarle el nombre. */
export function FormMetodo({ metodo }: { metodo?: MetodoPago }) {
  const [estado, accion] = useActionState(guardarMetodo, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && !metodo) ref.current?.reset();
  }, [estado, metodo]);
  const sufijo = metodo?.id ?? "nuevo";
  const valores = estado?.valores ?? { nombre: metodo?.nombre ?? "", tipo: "debito" };
  const campoNombre = (
    <input
      id={`nombre-metodo-${sufijo}`}
      name="nombre"
      defaultValue={valores.nombre}
      placeholder="Ej. Débito BCP"
      required
      maxLength={60}
      className="campo"
    />
  );
  return (
    <form key={estado?.valores ? JSON.stringify(estado.valores) : "guardado"} ref={ref} action={accion} className="space-y-4">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {estado?.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      {metodo && <input type="hidden" name="id" value={metodo.id} />}
      {metodo ? (
        // Al renombrar, el campo y su botón van en una sola fila, como en las categorías.
        <Campo etiqueta="Nombre" htmlFor={`nombre-metodo-${sufijo}`}>
          <div className="flex gap-2">
            {campoNombre}
            <BotonEnviar className="min-h-12 shrink-0">Guardar nombre</BotonEnviar>
          </div>
        </Campo>
      ) : (
        <>
          <Campo etiqueta="Nombre" htmlFor={`nombre-metodo-${sufijo}`}>
            {campoNombre}
          </Campo>
          <Campo etiqueta="Tipo" htmlFor="tipo-metodo" ayuda="Las tarjetas de crédito se agregan desde “Tarjetas de crédito”.">
            <select id="tipo-metodo" name="tipo" className="campo lista-desplegable tipos-metodo" defaultValue={valores.tipo || "debito"}>
              <option value="efectivo">Efectivo</option>
              <option value="debito">Tarjeta de débito</option>
              <option value="billetera">Billetera digital</option>
              <option value="transferencia">Transferencia</option>
            </select>
          </Campo>
          <BotonEnviar className="w-full min-h-11">Agregar método</BotonEnviar>
        </>
      )}
    </form>
  );
}

/** Los datos guardados de la tarjeta como texto, para los valores iniciales del formulario. */
function valoresDe(t?: Tarjeta): Record<string, string> {
  return {
    alias: t?.alias ?? "",
    entidad_bancaria: t?.entidad_bancaria ?? "",
    ultimos_digitos: t?.ultimos_digitos ?? "",
    linea_credito: t?.linea_credito != null ? String(t.linea_credito) : "",
    tea_pct: t ? String(t.tea_pct) : "",
    dia_corte: t ? String(t.dia_corte) : "",
    dia_pago: t ? String(t.dia_pago) : "",
  };
}

/** Título de un grupo de campos del formulario de la tarjeta. */
function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-4 text-xs font-semibold tracking-wider text-apagado uppercase">{titulo}</legend>
      {children}
    </fieldset>
  );
}

export function FormTarjeta({ tarjeta }: { tarjeta?: Tarjeta }) {
  const [estado, accion] = useActionState(guardarTarjeta, undefined);
  // Si el servidor rechaza los datos, el formulario se vuelve a montar con lo escrito en lugar de vaciarse.
  const v = estado?.valores ?? valoresDe(tarjeta);
  return (
    <form key={JSON.stringify(v)} action={accion} className="space-y-7">
      {estado?.error && <Alerta>{estado.error}</Alerta>}
      {tarjeta && <input type="hidden" name="id" value={tarjeta.id} />}
      <Grupo titulo="Datos de la tarjeta">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Nombre" htmlFor="alias">
            <input id="alias" name="alias" defaultValue={v.alias} placeholder="Visa Oro" required maxLength={40} className="campo" />
          </Campo>
          <Campo etiqueta="Banco" htmlFor="entidad_bancaria">
            <input id="entidad_bancaria" name="entidad_bancaria" defaultValue={v.entidad_bancaria} placeholder="BCP" required maxLength={60} className="campo" />
          </Campo>
        </div>
        {/* Sin límite de caracteres: el navegador recortaría en silencio un número completo pegado aquí. */}
        <Campo etiqueta="Últimos 4 dígitos" htmlFor="ultimos_digitos" ayuda="Nunca el número completo." className="sm:max-w-[calc(50%-0.5rem)]">
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-mono text-sm tracking-widest text-apagado">
              ••••
            </span>
            <input
              id="ultimos_digitos"
              name="ultimos_digitos"
              defaultValue={v.ultimos_digitos}
              inputMode="numeric"
              pattern="\d{4}"
              title="Solo los últimos 4 dígitos de la tarjeta"
              autoComplete="off"
              required
              className="campo pl-16! font-mono tracking-widest"
            />
          </div>
        </Campo>
      </Grupo>
      <Grupo titulo="Condiciones del banco">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Línea de crédito" htmlFor="linea_credito">
            <input
              id="linea_credito"
              name="linea_credito"
              defaultValue={v.linea_credito}
              type="number"
              min="0.01"
              max="9999999999.99"
              step="0.01"
              inputMode="decimal"
              required
              className="campo num"
            />
          </Campo>
          <Campo etiqueta="TEA de compras (%)" htmlFor="tea_pct">
            <div className="relative">
              <input
                id="tea_pct"
                name="tea_pct"
                defaultValue={v.tea_pct}
                type="number"
                min={0}
                max={999}
                step="0.01"
                inputMode="decimal"
                required
                aria-describedby="ayuda-tea"
                className="campo num pr-10!"
              />
              <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-apagado">
                %
              </span>
            </div>
          </Campo>
        </div>
        {/* Debajo de las dos columnas para que la línea de crédito y la TEA queden a la misma altura. */}
        <p id="ayuda-tea" className="-mt-2 text-xs leading-relaxed text-tenue">
          Tasa Efectiva Anual que informa tu banco. Se propone al registrar compras en cuotas; puedes cambiarla en cada compra.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Campo etiqueta="Día de corte" htmlFor="dia_corte">
            <input id="dia_corte" name="dia_corte" defaultValue={v.dia_corte} type="number" min={1} max={31} required inputMode="numeric" className="campo num" />
          </Campo>
          <Campo etiqueta="Día de pago" htmlFor="dia_pago">
            <input id="dia_pago" name="dia_pago" defaultValue={v.dia_pago} type="number" min={1} max={31} required inputMode="numeric" className="campo num" />
          </Campo>
        </div>
      </Grupo>
      <div className="flex justify-end border-t border-borde pt-5">
        <BotonEnviar className="w-full min-h-11 sm:w-auto">{tarjeta ? "Guardar cambios" : "Agregar tarjeta"}</BotonEnviar>
      </div>
    </form>
  );
}
