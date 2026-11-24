"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Campo } from "@/components/ui";

interface PropsCampoClave {
  /** Se usa también como name: las acciones leen "clave" y "clave2". */
  id: string;
  etiqueta: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  /** id del texto que describe el campo (aria-describedby). */
  descripcion?: string;
  invalido?: boolean;
  alCambiar?: (valor: string) => void;
}

/**
 * Contraseña con botón para mostrarla u ocultarla.
 * NIST SP 800-63B-4 §3.1.1.2: ofrecer verla mientras se escribe y hasta que se envía.
 * Sin maxLength: el navegador recortaría en silencio lo pegado. El servidor informa el máximo.
 */
export function CampoClave({ id, etiqueta, autoComplete, minLength, descripcion, invalido, alCambiar }: PropsCampoClave) {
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
    <Campo etiqueta={etiqueta} htmlFor={id}>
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
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-tenue hover:text-texto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-marca-700"
        >
          {visible ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
        </button>
      </div>
    </Campo>
  );
}
