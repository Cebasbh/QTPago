import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { EstadoEfectivo } from "@/lib/tipos";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Tarjeta({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <section className={cx("rounded-2xl border border-borde bg-superficie p-4 lg:p-5", className)}>
      {children}
    </section>
  );
}

export function TituloSeccion({ children, accion }: { children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="text-sm font-semibold text-texto-2">{children}</h2>
      {accion}
    </div>
  );
}

export function Encabezado({
  titulo,
  volver,
  accion,
  subtitulo,
}: {
  titulo: string;
  volver?: string;
  accion?: React.ReactNode;
  subtitulo?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex items-start gap-2">
      {volver && (
        // Área táctil de 44 × 44 px (PA-6 de la HU02); los márgenes negativos dejan el ícono, el título y el alto
        // de la cabecera donde estaban con el área de 32 px.
        <Link
          href={volver}
          aria-label="Volver"
          className="-mt-1 -mr-1.5 -mb-1.5 -ml-3.5 flex size-11 shrink-0 items-center justify-center rounded-full text-tenue hover:bg-superficie-3"
        >
          <ChevronLeft className="size-5" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold tracking-tight text-texto lg:text-2xl">{titulo}</h1>
        {subtitulo && <p className="text-sm text-tenue">{subtitulo}</p>}
      </div>
      {accion}
    </header>
  );
}

export function Campo({
  etiqueta,
  htmlFor,
  ayuda,
  children,
  className,
}: {
  etiqueta: string;
  htmlFor: string;
  ayuda?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("space-y-1", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-texto-2">
        {etiqueta}
      </label>
      {children}
      {ayuda && <p className="text-xs text-tenue">{ayuda}</p>}
    </div>
  );
}

const estilosBoton = {
  primario: "bg-marca-700 text-zinc-950 hover:bg-marca-800 disabled:bg-marca-700/60",
  secundario: "border border-borde-2 bg-superficie text-texto-2 hover:bg-superficie-2",
  peligro: "border border-red-500/30 bg-superficie text-red-400 hover:bg-red-500/10",
  fantasma: "text-marca-700 hover:bg-marca-50",
} as const;

export type VarianteBoton = keyof typeof estilosBoton;

export function claseBoton(variante: VarianteBoton = "primario", extra?: string) {
  return cx(
    "inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed",
    estilosBoton[variante],
    extra,
  );
}

export function EnlaceBoton({
  href,
  variante = "primario",
  className,
  children,
}: {
  href: string;
  variante?: VarianteBoton;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={claseBoton(variante, className)}>
      {children}
    </Link>
  );
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-borde-2 p-4 text-center text-sm text-tenue">{children}</p>;
}

export function Alerta({ tipo = "error", children }: { tipo?: "error" | "ok" | "info"; children: React.ReactNode }) {
  const estilos = {
    error: "border-red-500/30 bg-red-500/10 text-red-400",
    ok: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    info: "border-sky-500/30 bg-sky-500/10 text-sky-400",
  }[tipo];
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={cx("rounded-xl border px-3 py-2 text-sm", estilos)}>
      {children}
    </p>
  );
}

const ESTADOS: Record<EstadoEfectivo, { texto: string; clase: string }> = {
  pendiente: { texto: "Por pagar", clase: "bg-amber-500/15 text-amber-400" },
  vencido: { texto: "Vencido", clase: "bg-red-500/15 text-red-400" },
  pagado: { texto: "Pagado", clase: "bg-emerald-500/15 text-emerald-400" },
  auto: { texto: "Cobro automático", clase: "bg-sky-500/15 text-sky-400" },
};

export function InsigniaEstado({ estado }: { estado: EstadoEfectivo }) {
  const e = ESTADOS[estado];
  return <span className={cx("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", e.clase)}>{e.texto}</span>;
}

export function Punto({ color }: { color: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />;
}
