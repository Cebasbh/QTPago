import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LayoutAjustes from "./layout";

// Mi cuenta y la configuración comparten la zona con movimiento (globals.css).
describe("Ajustes · zona con movimiento", () => {
  it("todo lo que se abre bajo /ajustes queda dentro de la zona animada, sin más envoltorio", () => {
    const html = renderToStaticMarkup(LayoutAjustes({ children: createElement("p", null, "contenido") }));
    expect(html).toBe('<div class="animada"><p>contenido</p></div>');
  });
});
