import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "./avatar";

// La foto de perfil de Mi cuenta: la imagen privada o, si no hay, las iniciales.
describe("Avatar · foto de perfil", () => {
  it("con foto muestra la imagen privada; la URL cambia con cada foto para no ver una vieja en caché", () => {
    const html = renderToStaticMarkup(createElement(Avatar, { nombre: "Ana Quispe", foto: "uid-1/100.png", tamano: 40 }));
    const img = html.match(/<img\b[^>]*>/)?.[0] ?? "";
    expect(img).toContain('src="/ajustes/cuenta/foto?v=uid-1%2F100.png"');
    expect(img).toContain('alt=""');
    expect(img).toContain('width="40"');
    expect(img).toContain('height="40"');
  });

  it("sin foto muestra las iniciales del nombre", () => {
    const html = renderToStaticMarkup(createElement(Avatar, { nombre: "ana quispe", foto: null, tamano: 40 }));
    expect(html).toContain(">AQ<");
    expect(html).not.toContain("<img");
  });
});
