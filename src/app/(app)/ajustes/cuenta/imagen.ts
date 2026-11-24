// Fotos de perfil: el tipo se reconoce por los primeros bytes del archivo («firma»). El nombre y el tipo que declara
// el navegador los elige quien sube el archivo, así que no sirven para decidir qué se guarda ni cómo se entrega.
export const MAX_FOTO_BYTES = 2 * 1024 * 1024;

const EXTENSIONES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

export type TipoFoto = keyof typeof EXTENSIONES;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function empiezaCon(bytes: Uint8Array, firma: number[], desde = 0): boolean {
  return bytes.length >= desde + firma.length && firma.every((b, i) => bytes[desde + i] === b);
}

/** JPG, PNG o WebP según el contenido; null para cualquier otra cosa (GIF, SVG, PDF, texto, vacío). */
export function tipoImagen(bytes: Uint8Array): TipoFoto | null {
  if (empiezaCon(bytes, JPEG)) return "image/jpeg";
  if (empiezaCon(bytes, PNG)) return "image/png";
  if (empiezaCon(bytes, RIFF) && empiezaCon(bytes, WEBP, 8)) return "image/webp";
  return null;
}

export function extensionImagen(tipo: TipoFoto): string {
  return EXTENSIONES[tipo];
}

/** Tipo de una foto ya guardada, por la extensión que le puso el servidor al subirla. */
export function tipoPorRuta(ruta: string): TipoFoto | null {
  const extension = ruta.slice(ruta.lastIndexOf(".") + 1);
  const tipo = (Object.keys(EXTENSIONES) as TipoFoto[]).find((t) => EXTENSIONES[t] === extension);
  return ruta.includes(".") && tipo ? tipo : null;
}
