"use client";

import Link, { useLinkStatus } from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { nombrePeriodo, sumarPeriodo, type Periodo } from "@/lib/fechas";

/**
 * Flecha que muestra un spinner mientras su navegación está en curso. Con `data-cargando`, la pantalla que lo pida
 * atenúa su contenido mientras tanto (globals.css).
 */
export function Flecha({ direccion }: { direccion: "anterior" | "siguiente" }) {
  const { pending } = useLinkStatus();
  if (pending) return <Loader2 data-cargando className="size-5 animate-spin" aria-hidden />;
  return direccion === "anterior" ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />;
}

/**
 * Navegación entre meses mediante ?p=YYYY-MM (conserva otros parámetros).
 * Los meses vecinos se precargan completos (prefetch) para que el cambio sea instantáneo,
 * y la página actual se mantiene visible mientras tanto: no se reemplaza por un esqueleto.
 */
export function SelectorPeriodo({
  periodo,
  ruta,
  extra = {},
}: {
  periodo: Periodo;
  ruta: string;
  extra?: Record<string, string | undefined>;
}) {
  const href = (p: Periodo) => {
    const qs = new URLSearchParams(
      Object.fromEntries([...Object.entries(extra).filter((e): e is [string, string] => !!e[1]), ["p", p]]),
    );
    return `${ruta}?${qs.toString()}`;
  };
  // Área táctil de 44 × 44 px; los márgenes negativos dejan la barra con el mismo alto que con el área de 36 px, y
  // shrink-0 evita que una fila estrecha en el celular las achique.
  const boton = "-my-1 flex size-11 shrink-0 items-center justify-center rounded-full text-tenue hover:bg-superficie-2";
  return (
    <div className="mb-4 flex items-center justify-between rounded-2xl bg-superficie px-2 py-1.5 shadow-none ring-1 ring-borde">
      <Link href={href(sumarPeriodo(periodo, -1))} prefetch scroll={false} aria-label="Mes anterior" className={boton}>
        <Flecha direccion="anterior" />
      </Link>
      <span className="font-semibold text-texto">{nombrePeriodo(periodo)}</span>
      <Link href={href(sumarPeriodo(periodo, 1))} prefetch scroll={false} aria-label="Mes siguiente" className={boton}>
        <Flecha direccion="siguiente" />
      </Link>
    </div>
  );
}
