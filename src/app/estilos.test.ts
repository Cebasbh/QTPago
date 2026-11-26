import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { viewport } from "./layout";
import manifest from "./manifest";

// Hoja de estilos y datos que el navegador lee antes de pintar: se prueban por lo que declaran.
// Lo que se ve (que la pantalla no salte, que los bloques entren) se comprueba en el navegador.
// La hoja se lee como texto; al importar el layout no hace falta procesarla, ni descargar las fuentes.
vi.mock("./globals.css", () => ({}));
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "" }), Geist_Mono: () => ({ variable: "" }) }));

const css = readFileSync(fileURLToPath(new URL("./globals.css", import.meta.url)), "utf8");
/** Las declaraciones de la primera regla que empieza con ese selector. */
const regla = (selector: string) => css.match(new RegExp(`(?:^|\\n)\\s*${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
const MOVIMIENTO = "@media (prefers-reduced-motion: no-preference)";

describe("La pantalla no salta hacia un lado", () => {
  it("la barra de desplazamiento tiene su sitio reservado, con el fondo de la app: que aparezca no mueve el contenido", () => {
    expect(regla("html")).toMatch(/scrollbar-gutter:\s*stable/);
    expect(regla("html")).toMatch(/background:\s*var\(--color-fondo\)/);
  });

  it("la lista desplegable se abre hacia abajo y solo sube si abajo no cabe", () => {
    expect(css).toMatch(/select\.lista-desplegable::picker\(select\)\s*\{[^}]*position-try-order:\s*normal/);
  });
});

describe("Movimiento de las pantallas de acceso, Mi cuenta y la configuración", () => {
  it("solo hay movimiento si el sistema no pidió reducirlo", () => {
    const partes = css.split(MOVIMIENTO);
    expect(partes).toHaveLength(2);
    for (const clase of [".entrada", ".animada", ".brota", ".plegable"]) {
      expect(partes[0]).not.toContain(`${clase} `);
      expect(partes[1]).toContain(clase);
    }
  });

  it("las entradas solo cambian opacity y transform, que no obligan a recalcular la página", () => {
    for (const nombre of ["entrar", "brotar"]) {
      const cuadros = css.match(new RegExp(`@keyframes ${nombre}\\s*\\{\\s*from\\s*\\{([^}]*)\\}`))?.[1] ?? "";
      const propiedades = [...cuadros.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(propiedades.sort()).toEqual(["opacity", "transform"]);
    }
  });
});

describe("Colores del sistema en el celular", () => {
  it("la barra de estado, el arranque de la app instalada y el fondo usan el mismo color, en tema oscuro y hasta los bordes", () => {
    const fondo = css.match(/--color-fondo:\s*(#[0-9a-f]{6})/)?.[1];
    expect(fondo).toBe("#09090b");
    expect(viewport.themeColor).toBe(fondo);
    expect(manifest().theme_color).toBe(fondo);
    expect(manifest().background_color).toBe(fondo);
    expect(viewport.colorScheme).toBe("dark");
    expect(viewport.viewportFit).toBe("cover");
  });
});
