"use client";

import { Camera, ImageUp, KeyRound, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { CampoClave } from "@/app/(auth)/campos-clave";
import { BotonEnviar } from "@/components/cliente";
import { Alerta, Campo, claseBoton, SeccionDesplegable } from "@/components/ui";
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

/**
 * Foto de perfil. La foto (o las iniciales) abre el selector de archivos; al elegir una se ve en su lugar antes de
 * subirla. «Subir foto» aparece solo con un archivo elegido: lo decide el CSS con la validez del campo, así funciona
 * también sin JavaScript.
 */
export function FormFoto({ tieneFoto, avatar, nombre }: { tieneFoto: boolean; avatar?: React.ReactNode; nombre?: string }) {
  const [estadoSubir, subir] = useActionState(subirFoto, undefined);
  const [estadoQuitar, quitar] = useActionState(quitarFoto, undefined);
  // Dos formularios (funcionan sin JavaScript); el aviso es el del último que se envió.
  const [ultimo, setUltimo] = useState<"subir" | "quitar" | null>(null);
  const estado = ultimo === "quitar" ? estadoQuitar : ultimo === "subir" ? estadoSubir : (estadoSubir ?? estadoQuitar);
  const [preparando, setPreparando] = useState(false);
  // Foto elegida y todavía sin subir. Se deja de mostrar cuando llega la respuesta del servidor: si se guardó, la
  // pantalla ya muestra la nueva; si no, el formulario se reinicia y el archivo ya no está elegido.
  const [elegida, setElegida] = useState<{ url: string; nombre: string; antes: EstadoAccion } | null>(null);
  const vista = elegida && elegida.antes === estadoSubir ? elegida : null;
  const campo = useRef<HTMLInputElement>(null);

  // La vista previa es una URL temporal del navegador: se libera al cambiarla o al salir de la pantalla.
  useEffect(() => {
    if (!elegida) return;
    return () => URL.revokeObjectURL(elegida.url);
  }, [elegida]);

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const entrada = e.currentTarget;
    const archivo = entrada.files?.[0];
    if (!archivo) {
      setElegida(null);
      return;
    }
    setElegida({ url: URL.createObjectURL(archivo), nombre: archivo.name, antes: estadoSubir });
    setPreparando(true);
    const reducida = await reducirFoto(archivo);
    if (reducida) {
      const lista = new DataTransfer();
      lista.items.add(reducida);
      entrada.files = lista.files;
    }
    setPreparando(false);
  }

  function descartar() {
    if (campo.current) campo.current.value = "";
    setElegida(null);
  }

  return (
    <div className="space-y-5">
      <Aviso estado={estado} />
      <div className="flex items-center gap-4 xl:flex-col xl:text-center">
        {avatar && (
          <label htmlFor="foto" className="group relative shrink-0 cursor-pointer rounded-full">
            {vista ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) del archivo elegido
              <img src={vista.url} alt="" className="size-24 rounded-full object-cover ring-2 ring-marca-600" />
            ) : (
              avatar
            )}
            <span
              aria-hidden
              className="absolute right-0 bottom-0 grid size-8 place-items-center rounded-full bg-marca-700 text-zinc-950 ring-4 ring-superficie transition-transform group-hover:scale-110"
            >
              <Camera className="size-4" />
            </span>
          </label>
        )}
        <div className="min-w-0">
          {nombre && <p className="truncate text-base font-semibold text-texto">{nombre}</p>}
          <p className="mt-0.5 text-xs leading-relaxed text-tenue">JPG, PNG o WebP, hasta 2 MB. Solo tú puedes verla.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 xl:flex-col">
        <form action={subir} onSubmit={() => setUltimo("subir")} className="group/foto contents">
          <input
            ref={campo}
            id="foto"
            name="foto"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            onChange={alElegir}
            className="sr-only"
          />
          {/* El botón visible es la etiqueta del campo: con el teclado, el foco del campo se dibuja en ella. */}
          <label
            htmlFor="foto"
            className={claseBoton(
              "secundario",
              "min-h-11 cursor-pointer xl:w-full group-has-[input:focus-visible]/foto:outline-2 group-has-[input:focus-visible]/foto:outline-offset-2 group-has-[input:focus-visible]/foto:outline-marca-600",
            )}
          >
            <ImageUp className="size-4" aria-hidden />
            {tieneFoto ? "Cambiar foto" : "Elegir foto"}
          </label>
          <BotonEnviar className="min-h-11 xl:w-full group-has-[input:invalid]/foto:hidden" pendiente="Subiendo…">
            {preparando ? "Preparando…" : "Subir foto"}
          </BotonEnviar>
        </form>
        {tieneFoto && (
          <form action={quitar} onSubmit={() => setUltimo("quitar")} className="contents">
            <BotonEnviar variante="secundario" className="min-h-11 xl:w-full" pendiente="Quitando…">
              Quitar foto
            </BotonEnviar>
          </form>
        )}
      </div>
      {vista && (
        <p className="flex min-w-0 items-center gap-2 text-xs text-tenue xl:flex-col xl:justify-center xl:gap-1">
          <span className="truncate">
            <span className="text-texto-2">{vista.nombre}</span> · lista para subir
          </span>
          <button type="button" onClick={descartar} className="shrink-0 rounded font-semibold text-marca-600 hover:underline">
            Descartar
          </button>
        </p>
      )}
    </div>
  );
}

/** Plegada mientras no se use; se pinta abierta cuando trae un aviso, también sin JavaScript. */
export function FormClave() {
  const [estado, accion] = useActionState(cambiarClave, undefined);
  return (
    <SeccionDesplegable
      titulo="Contraseña"
      descripcion="Al cambiarla, cerramos tu sesión en los demás dispositivos."
      icono={KeyRound}
      abierta={!!estado}
    >
      <div className="space-y-4">
        <Aviso estado={estado} />
        {/* Sin maxLength: el navegador recortaría en silencio una contraseña pegada; el tope lo revisa el servidor. */}
        <form action={accion} className="space-y-4">
          <CampoClave id="clave_actual" etiqueta="Contraseña actual" autoComplete="current-password" />
          <CampoClave
            id="clave_nueva"
            etiqueta="Nueva contraseña"
            autoComplete="new-password"
            minLength={15}
            ayuda="Mínimo 15 caracteres. Una frase que recuerdes sirve."
          />
          <CampoClave id="clave_nueva2" etiqueta="Repite la nueva contraseña" autoComplete="new-password" minLength={15} />
          <div className="flex justify-end pt-1">
            <BotonEnviar className="w-full min-h-11 sm:w-auto" pendiente="Cambiando…">
              Cambiar contraseña
            </BotonEnviar>
          </div>
        </form>
      </div>
    </SeccionDesplegable>
  );
}

/** Plegada mientras no se use, igual que la contraseña. */
export function FormEliminarCuenta({ correo }: { correo: string }) {
  const [estado, accion] = useActionState(eliminarCuenta, undefined);
  return (
    <SeccionDesplegable
      titulo="Eliminar cuenta"
      descripcion="Borra tu cuenta y todos tus datos para siempre."
      icono={Trash2}
      peligro
      abierta={!!estado}
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-texto-2">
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
          <CampoClave id="confirmar_clave" etiqueta="Tu contraseña" autoComplete="current-password" />
          <div className="flex justify-end pt-1">
            <BotonEnviar variante="peligro" className="w-full min-h-11 sm:w-auto" pendiente="Eliminando…">
              Eliminar mi cuenta
            </BotonEnviar>
          </div>
        </form>
      </div>
    </SeccionDesplegable>
  );
}
