import { cx } from "@/components/ui";

/** Iniciales de la primera y la última palabra («Ana Quispe» → «AQ»). */
function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "?";
  const primera = palabras[0][0];
  const ultima = palabras.length > 1 ? palabras[palabras.length - 1][0] : "";
  return `${primera}${ultima}`.toUpperCase();
}

/**
 * Foto de perfil o, si no hay, las iniciales. Es decorativa (el nombre está al lado), por eso `alt=""`.
 * La foto es privada: la entrega /ajustes/cuenta/foto solo a su dueño. `v` cambia con cada foto nueva para que el
 * navegador no muestre la anterior. El anillo fino separa del fondo oscuro una foto también oscura.
 */
export function Avatar({ nombre, foto, tamano, className }: { nombre: string; foto?: string | null; tamano: number; className?: string }) {
  if (foto) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- next/image la pediría desde el servidor, sin las cookies de la sesión, y no podría leerla
      <img
        src={`/ajustes/cuenta/foto?v=${encodeURIComponent(foto)}`}
        alt=""
        width={tamano}
        height={tamano}
        className={cx("shrink-0 rounded-full bg-superficie-2 object-cover ring-1 ring-white/10", className)}
        style={{ width: tamano, height: tamano }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cx(
        "flex shrink-0 items-center justify-center rounded-full bg-marca-700/15 font-semibold tracking-tight text-marca-600 ring-1 ring-marca-700/30",
        className,
      )}
      style={{ width: tamano, height: tamano, fontSize: Math.round(tamano * 0.38) }}
    >
      {iniciales(nombre)}
    </span>
  );
}
