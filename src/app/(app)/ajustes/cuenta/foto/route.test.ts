import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

// La foto es privada: esta ruta la entrega solo a la sesión dueña, leyendo la ruta del perfil, nunca de la URL.
// El navegador puede guardarla, pero debe preguntar antes de usarla: así otra cuenta en el mismo equipo no la ve.
const h = vi.hoisted(() => ({
  ruta: null as string | null,
  descargas: [] as string[],
  errorDescarga: null as null | { message: string },
}));
vi.mock("@/lib/supabase/server", () => ({
  requerirUsuario: async () => ({
    userId: "uid-1",
    email: "ana@ejemplo.com",
    supabase: {
      from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { foto_ruta: h.ruta }, error: null }) }) }) }),
      storage: {
        from: () => ({
          download: async (ruta: string) => {
            h.descargas.push(ruta);
            return h.errorDescarga
              ? { data: null, error: h.errorDescarga }
              : { data: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }), error: null };
          },
        }),
      },
    },
  }),
}));

const pedir = (cabeceras: Record<string, string> = {}) =>
  new Request("http://localhost/ajustes/cuenta/foto?v=uid-1%2F100.png", { headers: cabeceras });

beforeEach(() => {
  h.ruta = null;
  h.descargas = [];
  h.errorDescarga = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Foto de perfil · entrega", () => {
  it("entrega la foto del perfil de la sesión con su tipo, sin que el navegador adivine el tipo ni la reutilice sin preguntar", async () => {
    h.ruta = "uid-1/100.png";
    const r = await GET(pedir());
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toBe("private, no-cache");
    expect(r.headers.get("etag")).toBe('"uid-1/100.png"');
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(h.descargas).toEqual(["uid-1/100.png"]);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
  });

  it("si el navegador ya tiene esa misma foto, responde 304 sin descargarla de nuevo", async () => {
    h.ruta = "uid-1/100.png";
    const r = await GET(pedir({ "if-none-match": '"uid-1/100.png"' }));
    expect(r.status).toBe(304);
    expect(h.descargas).toEqual([]);
    const otra = await GET(pedir({ "if-none-match": '"uid-2/100.png"' }));
    expect(otra.status).toBe(200);
  });

  it("sin foto responde 404 sin guardar nada en caché y no consulta Storage", async () => {
    const r = await GET(pedir());
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(h.descargas).toEqual([]);
  });

  it("si Storage falla o la ruta no es de una foto, responde 404 sin detalles", async () => {
    h.ruta = "uid-1/100.png";
    h.errorDescarga = { message: "Object not found" };
    const r = await GET(pedir());
    expect(r.status).toBe(404);
    expect(await r.text()).toBe("");
    h.ruta = "uid-1/100.svg";
    expect((await GET(pedir())).status).toBe(404);
  });
});
