"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo } from "@/components/ui";
import type { EstadoAccion } from "@/lib/tipos";
import { cambiarClave, eliminarCuenta, quitarFoto, subirFoto } from "./acciones";
import { MAX_FOTO_BYTES } from "./imagen";

/** Aviso de la última respuesta; recibe el foco para que el lector de pantalla lo lea y en el celular quede a la vista. */
function Aviso({ estado }: { estado: EstadoAccion }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (estado) ref.current?.focus();
  }, [estado]);
  if (!estado) return null;
  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      {estado.error && <Alerta>{estado.error}</Alerta>}
      {estado.ok && <Alerta tipo="ok">{estado.ok}</Alerta>}
      {estado.info && <Alerta tipo="info">{estado.info}</Alerta>}
    </div>
  );
}

const LADO_MAXIMO = 512;

/**
 * Achica la foto en el navegador (512 px por lado como máximo) antes de subirla: una foto del celular suele pesar más
 * de 2 MB. Al volver a dibujarla también se quitan sus metadatos, como la ubicación. Si algo falla devuelve null y se
 * sube la original; el servidor la valida igual.
 */
async function reducirFoto(archivo: File): Promise<File | null> {
  try {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(imagen.width * escala));
    lienzo.height = Math.max(1, Math.round(imagen.height * escala));
    lienzo.getContext("2d")?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    imagen.close();
    const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/webp", 0.85));
    const extension = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" }[blob?.type ?? ""];
    if (!blob || !extension) return null;
    if (blob.size >= archivo.size && archivo.size <= MAX_FOTO_BYTES) return null;
    return new File([blob], `foto.${extension}`, { type: blob.type });
  } catch {
    return null;
  }
}

export function FormFoto({ tieneFoto }: { tieneFoto: boolean }) {
  const [estadoSubir, subir] = useActionState(subirFoto, undefined);
  const [estadoQuitar, quitar] = useActionState(quitarFoto, undefined);
  // Dos formularios (funcionan sin JavaScript); el aviso es el del último que se envió.
  const [ultimo, setUltimo] = useState<"subir" | "quitar" | null>(null);
  const estado = ultimo === "quitar" ? estadoQuitar : ultimo === "subir" ? estadoSubir : (estadoSubir ?? estadoQuitar);
  const [preparando, setPreparando] = useState(false);

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const campo = e.currentTarget;
    const archivo = campo.files?.[0];
    if (!archivo) return;
    setPreparando(true);
    const reducida = await reducirFoto(archivo);
    if (reducida) {
      const lista = new DataTransfer();
      lista.items.add(reducida);
      campo.files = lista.files;
    }
    setPreparando(false);
  }

  return (
    <div className="space-y-3">
      <Aviso estado={estado} />
      <form action={subir} onSubmit={() => setUltimo("subir")} className="space-y-3">
        <Campo etiqueta="Nueva foto" htmlFor="foto" ayuda="JPG, PNG o WebP, hasta 2 MB. Solo tú puedes verla.">
          <input
            id="foto"
            name="foto"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            onChange={alElegir}
            className="block w-full text-sm text-texto-2 file:mr-3 file:min-h-11 file:rounded-xl file:border-0 file:bg-superficie-2 file:px-4 file:text-sm file:font-semibold file:text-texto"
          />
        </Campo>
        <div className="flex flex-wrap gap-2">
          <BotonEnviar className="min-h-11" pendiente="Subiendo…">
            {preparando ? "Preparando…" : "Subir foto"}
          </BotonEnviar>
        </div>
      </form>
      {tieneFoto && (
        <form action={quitar} onSubmit={() => setUltimo("quitar")}>
          <BotonEnviar variante="secundario" className="min-h-11" pendiente="Quitando…">
            Quitar foto
          </BotonEnviar>
        </form>
      )}
    </div>
  );
}

export function FormClave() {
  const [estado, accion] = useActionState(cambiarClave, undefined);
  return (
    <div className="space-y-4">
      <Aviso estado={estado} />
      {/* Sin maxLength: el navegador recortaría en silencio una contraseña pegada; el tope lo revisa el servidor. */}
      <form action={accion} className="space-y-4">
        <Campo etiqueta="Contraseña actual" htmlFor="clave_actual">
          <input id="clave_actual" name="clave_actual" type="password" autoComplete="current-password" required className="campo" />
        </Campo>
        <Campo etiqueta="Nueva contraseña" htmlFor="clave_nueva" ayuda="Mínimo 15 caracteres. Una frase que recuerdes sirve.">
          <input id="clave_nueva" name="clave_nueva" type="password" autoComplete="new-password" minLength={15} required className="campo" />
        </Campo>
        <Campo etiqueta="Repite la nueva contraseña" htmlFor="clave_nueva2">
          <input id="clave_nueva2" name="clave_nueva2" type="password" autoComplete="new-password" minLength={15} required className="campo" />
        </Campo>
        <BotonEnviar className="w-full min-h-11" pendiente="Cambiando…">
          Cambiar contraseña
        </BotonEnviar>
      </form>
    </div>
  );
}

export function FormEliminarCuenta({ correo }: { correo: string }) {
  const [estado, accion] = useActionState(eliminarCuenta, undefined);
  return (
    <div className="space-y-4">
      <p className="text-sm text-texto-2">
        Se borran para siempre tu perfil, tu foto, tus movimientos, tarjetas, compras en cuotas, gastos fijos, categorías y
        métodos de pago. Esta acción no se puede deshacer.
      </p>
      <Aviso estado={estado} />
      {/* Si falla, el formulario se vuelve a pintar con el correo escrito; la contraseña nunca vuelve. */}
      <form key={estado?.valores?.confirmar_correo ?? ""} action={accion} className="space-y-4">
        <Campo etiqueta="Escribe tu correo para confirmar" htmlFor="confirmar_correo" ayuda={correo}>
          <input
            id="confirmar_correo"
            name="confirmar_correo"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={estado?.valores?.confirmar_correo}
            required
            className="campo"
          />
        </Campo>
        <Campo etiqueta="Tu contraseña" htmlFor="confirmar_clave">
          <input id="confirmar_clave" name="confirmar_clave" type="password" autoComplete="current-password" required className="campo" />
        </Campo>
        <BotonEnviar variante="peligro" className="w-full min-h-11" pendiente="Eliminando…">
          Eliminar mi cuenta
        </BotonEnviar>
      </form>
    </div>
  );
}
