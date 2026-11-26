import Link from "next/link";
import { ChevronDown, ChevronLeft, CircleAlert, CircleCheck, Info, type LucideIcon } from "lucide-react";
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

/**
 * Bloque de las pantallas de ajustes: título, una descripción opcional y el contenido.
 * En la variante de peligro el borde y el título van en rojo.
 */
export function Seccion({
  titulo,
  descripcion,
  accion,
  peligro,
  className,
  children,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  accion?: React.ReactNode;
  peligro?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cx("rounded-2xl border bg-superficie", peligro ? "border-red-500/25" : "border-borde", className)}>
      <div className="flex items-start justify-between gap-3 px-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className={cx("text-base font-semibold tracking-tight", peligro ? "text-red-400" : "text-texto")}>{titulo}</h2>
          {descripcion && <p className="mt-1 text-sm text-tenue">{descripcion}</p>}
        </div>
        {accion}
      </div>
      <div className="px-4 pt-4 pb-5 sm:px-6 sm:pb-6">{children}</div>
    </section>
  );
}

/**
 * Sección de ajustes plegada: se abre y se cierra al tocar su cabecera (un details, funciona sin JavaScript).
 * Cerrada muestra el ícono, el título y la descripción; `abierta` la pinta abierta, por ejemplo cuando trae un aviso.
 */
export function SeccionDesplegable({
  titulo,
  descripcion,
  icono: Icono,
  peligro,
  abierta,
  children,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  icono?: LucideIcon;
  peligro?: boolean;
  abierta?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={abierta} className={cx("plegable group/seccion rounded-2xl border bg-superficie", peligro ? "border-red-500/25" : "border-borde")}>
      <summary
        className={cx(
          "flex min-h-18 cursor-pointer list-none items-center gap-3.5 rounded-2xl px-4 py-4 transition-colors select-none group-open/seccion:rounded-b-none sm:px-6",
          peligro ? "hover:bg-red-500/5" : "hover:bg-superficie-2/60",
        )}
      >
        {Icono && (
          <span
            aria-hidden
            className={cx(
              "grid size-10 shrink-0 place-items-center rounded-xl border",
              peligro ? "border-red-500/20 bg-red-500/10 text-red-400" : "border-borde-2 bg-superficie-2 text-texto-2",
            )}
          >
            <Icono className="size-[18px]" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <h2 className={cx("text-base font-semibold tracking-tight", peligro ? "text-red-400" : "text-texto")}>{titulo}</h2>
          {descripcion && <span className="mt-0.5 block text-sm leading-snug text-tenue">{descripcion}</span>}
        </span>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-tenue transition-transform duration-200 group-open/seccion:rotate-180 group-hover/seccion:text-texto-2"
        />
      </summary>
      <div className={cx("border-t px-4 pt-5 pb-5 sm:px-6 sm:pb-6", peligro ? "border-red-500/15" : "border-borde")}>{children}</div>
    </details>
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
    <header className="mb-5 flex items-start gap-2 lg:mb-8">
      {volver && (
        // Área táctil de 44 × 44 px (PA-6 de la HU02); los márgenes negativos dejan el ícono, el título y el alto
        // de la cabecera donde estaban con el área de 32 px.
        <Link
          href={volver}
          aria-label="Volver"
          className="-mt-1 -mr-1.5 -mb-1.5 -ml-3.5 flex size-11 shrink-0 items-center justify-center rounded-full text-tenue transition-colors hover:bg-superficie-3 hover:text-texto"
        >
          <ChevronLeft className="size-5" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold tracking-tight text-texto lg:text-2xl">{titulo}</h1>
        {subtitulo && <p className="mt-0.5 text-sm text-tenue">{subtitulo}</p>}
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
    <div className={cx("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-texto-2">
        {etiqueta}
      </label>
      {children}
      {ayuda && <p className="text-xs leading-relaxed text-tenue">{ayuda}</p>}
    </div>
  );
}

const estilosBoton = {
  primario:
    "bg-marca-700 text-zinc-950 shadow-[inset_0_1px_0_rgb(255_255_255/0.22)] hover:bg-marca-600 disabled:bg-marca-700/60 disabled:shadow-none",
  secundario: "border border-borde-2 bg-superficie text-texto-2 hover:border-zinc-600 hover:bg-superficie-2 hover:text-texto",
  peligro: "border border-red-500/30 bg-superficie text-red-400 hover:border-red-500/50 hover:bg-red-500/10",
  fantasma: "text-marca-700 hover:bg-marca-50",
} as const;

export type VarianteBoton = keyof typeof estilosBoton;

export function claseBoton(variante: VarianteBoton = "primario", extra?: string) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-[color,background-color,border-color,transform] duration-150 select-none active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100",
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

const ALERTAS = {
  error: { clase: "border-red-500/30 bg-red-500/10 text-red-300", Icono: CircleAlert, color: "text-red-400" },
  ok: { clase: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200", Icono: CircleCheck, color: "text-emerald-400" },
  info: { clase: "border-sky-500/30 bg-sky-500/10 text-sky-200", Icono: Info, color: "text-sky-400" },
};

/** La clase «alerta» no da estilo: es el nombre con el que las pantallas animadas (globals.css) hacen entrar el aviso. */
export function Alerta({ tipo = "error", children }: { tipo?: "error" | "ok" | "info"; children: React.ReactNode }) {
  const { clase, Icono, color } = ALERTAS[tipo];
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={cx("alerta flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-snug", clase)}>
      <Icono className={cx("mt-px size-4 shrink-0", color)} aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Etiqueta pequeña de estado (por ejemplo, «Desactivada»). */
export function Insignia({ children }: { children: React.ReactNode }) {
  return (
    <span className="shrink-0 rounded-full border border-borde-2 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-tenue">
      {children}
    </span>
  );
}

/** Final de una fila desplegable (un details con la clase group): dice Editar con una flecha y, abierta, Cerrar. */
export function IndicadorEditar() {
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-tenue transition-colors group-hover:text-texto-2">
      <span className="group-open:hidden">Editar</span>
      <span className="hidden group-open:inline">Cerrar</span>
      <ChevronDown className="size-4 transition-transform duration-200 group-open:rotate-180" aria-hidden />
    </span>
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
