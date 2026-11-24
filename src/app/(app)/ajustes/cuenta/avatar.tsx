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
 * navegador no muestre la anterior.
 */
export function Avatar({ nombre, foto, tamano }: { nombre: string; foto?: string | null; tamano: number }) {
  if (foto) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- next/image la pediría desde el servidor, sin las cookies de la sesión, y no podría leerla
      <img
        src={`/ajustes/cuenta/foto?v=${encodeURIComponent(foto)}`}
        alt=""
        width={tamano}
        height={tamano}
        className="shrink-0 rounded-full bg-superficie-2 object-cover"
        style={{ width: tamano, height: tamano }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-marca-700/15 font-semibold text-marca-700"
      style={{ width: tamano, height: tamano, fontSize: Math.round(tamano * 0.4) }}
    >
      {iniciales(nombre)}
    </span>
  );
}
