"use client";

import { Check, Circle, Eye, EyeOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Campo } from "@/components/ui";
import { MAX_CLAVE_BYTES, MIN_CLAVE, requisitosClave } from "@/lib/politica-clave";

interface PropsCampoClave {
  /** Se usa también como name: las acciones leen "clave" y "clave2". */
  id: string;
  etiqueta: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  /** id del texto que describe el campo (aria-describedby). */
  descripcion?: string;
  /** Texto de ayuda debajo del campo. */
  ayuda?: React.ReactNode;
  invalido?: boolean;
  alCambiar?: (valor: string) => void;
}

/**
 * Contraseña con botón para mostrarla u ocultarla.
 * NIST SP 800-63B-4 §3.1.1.2: ofrecer verla mientras se escribe y hasta que se envía.
 * Sin maxLength: el navegador recortaría en silencio lo pegado. El servidor informa el máximo.
 */
export function CampoClave({ id, etiqueta, autoComplete, minLength, descripcion, ayuda, invalido, alCambiar }: PropsCampoClave) {
  const [visible, setVisible] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  // Al enviar vuelve a ser type="password" antes de que el formulario se procese:
  // el navegador no la guarda como texto en su autocompletado ni queda a la vista.
  useEffect(() => {
    const formulario = campo.current?.form;
    if (!formulario) return;
    const ocultar = () => flushSync(() => setVisible(false));
    formulario.addEventListener("submit", ocultar);
    return () => formulario.removeEventListener("submit", ocultar);
  }, []);

  return (
    <Campo etiqueta={etiqueta} htmlFor={id} ayuda={ayuda}>
      <div className="relative">
        {/* Visible pasa a type="text": sin corrector (Chrome y Edge envían el texto a sus servidores),
            sin mayúscula automática ni autocorrección del teclado del celular. */}
        <input
          ref={campo}
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          aria-describedby={descripcion}
          aria-invalid={invalido || undefined}
          onChange={(e) => alCambiar?.(e.target.value)}
          className="campo pr-12!"
        />
        {/* El clic no le quita el foco al campo: en el celular el teclado sigue abierto. */}
        <button
          type="button"
          aria-controls={id}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          title={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-tenue transition-colors hover:text-texto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-marca-700"
        >
          {visible ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
        </button>
      </div>
    </Campo>
  );
}

type EstadoRequisito = "cumple" | "pendiente" | "falla";

const iconoRequisito = {
  // «brota»: el check aparece con un pequeño salto en el momento en que el requisito se cumple.
  cumple: <Check aria-hidden="true" className="brota size-3.5 shrink-0 text-marca-500" />,
  pendiente: <Circle aria-hidden="true" className="size-3.5 shrink-0" />,
  falla: <X aria-hidden="true" className="size-3.5 shrink-0 text-red-400" />,
};
const prefijoLector = { cumple: "Cumplido: ", pendiente: "Pendiente: ", falla: "No cumple: " };

function Requisito({ estado, children }: { estado: EstadoRequisito; children: React.ReactNode }) {
  return (
    <li data-estado={estado} className={`flex items-center gap-1.5 ${estado === "cumple" ? "text-texto-2" : estado === "falla" ? "text-red-400" : "text-tenue"}`}>
      {iconoRequisito[estado]}
      <span>
        <span className="sr-only">{prefijoLector[estado]}</span>
        {children}
      </span>
    </li>
  );
}

/**
 * Contraseña y repetición del registro con los requisitos a la vista mientras se escribe.
 * Usa las mismas reglas que el servidor (politica-clave.ts). Las contraseñas comunes se revisan al enviar.
 * Los avisos para lector de pantalla cambian solo cuando cambia un requisito, no con cada tecla.
 */
export function ClavesRegistro() {
  const [clave, setClave] = useState("");
  const [repetida, setRepetida] = useState("");
  const { largo, minimo, dentroDelMaximo, coincidencia } = requisitosClave(clave, repetida);

  return (
    <>
      <div className="space-y-1.5">
        <CampoClave id="clave" etiqueta="Contraseña" autoComplete="new-password" minLength={MIN_CLAVE} descripcion="requisitos-clave" invalido={!dentroDelMaximo} alCambiar={setClave} />
        <ul id="requisitos-clave" className="space-y-1 text-xs">
          <Requisito estado={minimo ? "cumple" : "pendiente"}>
            Al menos {MIN_CLAVE} caracteres{!minimo && <span aria-hidden="true"> ({largo}/{MIN_CLAVE})</span>}
          </Requisito>
          {!dentroDelMaximo && (
            <Requisito estado="falla">Máximo {MAX_CLAVE_BYTES} caracteres; las letras con tilde y la ñ cuentan doble</Requisito>
          )}
          <li className="text-tenue">Usa una frase que recuerdes. Las contraseñas muy usadas se rechazan al crear la cuenta.</li>
        </ul>
        <p role="status" className="sr-only">
          {minimo && dentroDelMaximo ? `La contraseña ya tiene ${MIN_CLAVE} caracteres.` : !dentroDelMaximo ? "La contraseña pasa del máximo." : ""}
        </p>
      </div>
      <div className="space-y-1.5">
        <CampoClave id="clave2" etiqueta="Repite la contraseña" autoComplete="new-password" minLength={MIN_CLAVE} descripcion="coincidencia-clave" invalido={coincidencia === "distintas"} alCambiar={setRepetida} />
        <p id="coincidencia-clave" role="status" className="text-xs">
          {coincidencia === "coinciden" && (
            <span className="flex items-center gap-1.5 text-texto-2">
              {iconoRequisito.cumple}Las contraseñas coinciden
            </span>
          )}
          {coincidencia === "distintas" && (
            <span className="flex items-center gap-1.5 text-red-400">
              {iconoRequisito.falla}Las contraseñas no coinciden
            </span>
          )}
        </p>
      </div>
    </>
  );
}
