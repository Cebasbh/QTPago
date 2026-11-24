import { describe, expect, it } from "vitest";
import { MAX_FOTO_BYTES, extensionImagen, tipoImagen, tipoPorRuta } from "./imagen";

// La foto se reconoce por su contenido, no por el nombre ni por el tipo que declara el navegador.
const conRelleno = (...cabecera: number[]) => new Uint8Array([...cabecera, ...new Array(16).fill(0)]);
const texto = (s: string) => new TextEncoder().encode(s);

describe("Foto de perfil · tipo de archivo", () => {
  it("reconoce JPG, PNG y WebP por sus primeros bytes", () => {
    expect(tipoImagen(conRelleno(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(tipoImagen(conRelleno(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    const webp = new Uint8Array(20);
    webp.set(texto("RIFF"), 0);
    webp.set(texto("WEBP"), 8);
    expect(tipoImagen(webp)).toBe("image/webp");
  });

  it("rechaza lo que no es JPG, PNG ni WebP aunque se llame .jpg (GIF, SVG, PDF, texto o vacío)", () => {
    expect(tipoImagen(texto("GIF89a.............."))).toBeNull();
    expect(tipoImagen(texto("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"))).toBeNull();
    expect(tipoImagen(texto("%PDF-1.7............"))).toBeNull();
    expect(tipoImagen(texto("RIFF....WAVEfmt "))).toBeNull();
    expect(tipoImagen(new Uint8Array())).toBeNull();
  });

  it("la extensión del archivo guardado sale del tipo reconocido", () => {
    expect(extensionImagen("image/jpeg")).toBe("jpg");
    expect(extensionImagen("image/png")).toBe("png");
    expect(extensionImagen("image/webp")).toBe("webp");
  });

  it("al entregar la foto, el tipo sale de la extensión que puso el servidor; otra extensión no se entrega", () => {
    expect(tipoPorRuta("uid-1/100.jpg")).toBe("image/jpeg");
    expect(tipoPorRuta("uid-1/100.png")).toBe("image/png");
    expect(tipoPorRuta("uid-1/100.webp")).toBe("image/webp");
    expect(tipoPorRuta("uid-1/100.svg")).toBeNull();
    expect(tipoPorRuta("uid-1/100")).toBeNull();
  });

  it("el máximo es de 2 MB", () => {
    expect(MAX_FOTO_BYTES).toBe(2 * 1024 * 1024);
  });
});
