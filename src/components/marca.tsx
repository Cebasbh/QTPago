import Image from "next/image";
import { cx } from "./ui";

// Logos de QTPago preparados desde el logo original (public/marca): fondo transparente y 3 veces el tamaño
// en pantalla, para que se vean nítidos en celulares. Ya están optimizados, así que no pasan por el optimizador.

const HORIZONTAL = { src: "/marca/logo-horizontal.webp", ancho: 413, alto: 96 };
const APILADO = { src: "/marca/logo-apilado.webp", ancho: 480, alto: 336 };

/** Símbolo y «QTPAGO» en una línea: barra lateral y cabecera. */
export function LogoHorizontal({ alto = 28, className }: { alto?: number; className?: string }) {
  return (
    <Image
      src={HORIZONTAL.src}
      alt="QTPago"
      width={Math.round((HORIZONTAL.ancho / HORIZONTAL.alto) * alto)}
      height={alto}
      unoptimized
      className={cx("select-none", className)}
    />
  );
}

/** Símbolo sobre «QTPAGO»: pantallas de acceso. El tamaño final lo da la clase (el alto se ajusta solo). */
export function LogoApilado({ className }: { className?: string }) {
  return (
    <Image
      src={APILADO.src}
      alt="QTPago"
      width={APILADO.ancho}
      height={APILADO.alto}
      unoptimized
      loading="eager"
      fetchPriority="high"
      className={cx("h-auto select-none", className)}
    />
  );
}
