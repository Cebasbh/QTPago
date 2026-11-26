"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, CreditCard, Home, ListOrdered, Loader2, PieChart, Repeat, Settings, Users, Wallet, type LucideIcon } from "lucide-react";
import { useFormStatus } from "react-dom";
import { claseBoton, cx, type VarianteBoton } from "./ui";

export function BotonEnviar({
  children,
  variante = "primario",
  className,
  pendiente = "Guardando…",
  name,
  value,
  confirmar,
}: {
  children: React.ReactNode;
  variante?: VarianteBoton;
  className?: string;
  pendiente?: string;
  name?: string;
  value?: string;
  confirmar?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={(e) => {
        if (confirmar && !window.confirm(confirmar)) e.preventDefault();
      }}
      className={claseBoton(variante, className)}
    >
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {pendiente}
        </>
      ) : (
        children
      )}
    </button>
  );
}

/**
 * Flecha al final de una fila que lleva a otra pantalla. Mientras esa pantalla carga gira un indicador en su lugar,
 * del mismo tamaño para que la fila no se mueva. `data-cargando` le sirve a globals.css para atenuar el resto.
 */
export function FlechaFila() {
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2 data-cargando className="size-5 shrink-0 animate-spin text-marca-600" aria-hidden />
  ) : (
    <ChevronRight className="size-5 shrink-0 text-apagado transition-transform group-hover:translate-x-0.5" aria-hidden />
  );
}

const PESTANAS = [
  { href: "/", etiqueta: "Resumen", tambien: ["/movimientos", "/tarjetas"] },
  { href: "/pagos", etiqueta: "Pagos", tambien: [] },
  { href: "/presupuestos", etiqueta: "Presupuestos", tambien: [] },
  { href: "/hogar", etiqueta: "Hogar", tambien: [] },
];

/** Texto de la pestaña; mientras carga muestra una barra animada debajo. */
function EtiquetaPestana({ texto }: { texto: string }) {
  const { pending } = useLinkStatus();
  return (
    <span className="relative">
      {texto}
      {pending && <span className="absolute -bottom-1.5 left-0 h-0.5 w-full animate-pulse rounded bg-marca-500" aria-hidden />}
    </span>
  );
}

export function NavPestanas() {
  const ruta = usePathname();
  const activo = (p: (typeof PESTANAS)[number]) =>
    p.href === "/" ? ruta === "/" || p.tambien.some((t) => ruta.startsWith(t)) : ruta.startsWith(p.href);
  return (
    <nav aria-label="Navegación principal" className="flex px-2">
      {PESTANAS.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={activo(p) ? "page" : undefined}
          className={cx(
            "flex min-h-11 flex-1 items-center justify-center border-b-2 text-sm font-medium transition-colors",
            activo(p) ? "border-marca-600 text-texto" : "border-transparent text-tenue hover:text-texto-2",
          )}
        >
          <EtiquetaPestana texto={p.etiqueta} />
        </Link>
      ))}
    </nav>
  );
}

/** Ícono del menú lateral; mientras su navegación carga muestra un spinner. */
function IconoLateral({ Icono }: { Icono: LucideIcon }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : <Icono className="size-[18px]" aria-hidden />;
}

const LATERAL: { titulo?: string; items: { href: string; etiqueta: string; Icono: LucideIcon }[] }[] = [
  {
    items: [
      { href: "/", etiqueta: "Resumen", Icono: Home },
      { href: "/pagos", etiqueta: "Pagos", Icono: Wallet },
      { href: "/hogar", etiqueta: "Hogar", Icono: Users },
    ],
  },
  {
    titulo: "Finanzas",
    items: [
      { href: "/movimientos", etiqueta: "Movimientos", Icono: ListOrdered },
      { href: "/tarjetas", etiqueta: "Tarjetas", Icono: CreditCard },
      { href: "/gastos-fijos", etiqueta: "Gastos fijos", Icono: Repeat },
      { href: "/presupuestos", etiqueta: "Presupuestos", Icono: PieChart },
    ],
  },
  { titulo: "Cuenta", items: [{ href: "/ajustes", etiqueta: "Ajustes", Icono: Settings }] },
];

/** Navegación lateral para pantallas grandes (en móvil se usan las pestañas). */
export function NavLateral() {
  const ruta = usePathname();
  const activo = (href: string) => (href === "/" ? ruta === "/" : ruta.startsWith(href));
  return (
    <nav aria-label="Navegación principal" className="space-y-6">
      {LATERAL.map((g, i) => (
        <div key={i}>
          {g.titulo && <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-apagado uppercase">{g.titulo}</p>}
          <ul className="space-y-0.5">
            {g.items.map((it) => (
              <li key={it.href}>
                <Link
                  href={it.href}
                  aria-current={activo(it.href) ? "page" : undefined}
                  className={cx(
                    "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                    activo(it.href) ? "bg-superficie-3 text-texto" : "text-tenue hover:bg-superficie-2 hover:text-texto",
                  )}
                >
                  <span className={activo(it.href) ? "text-marca-600" : ""}>
                    <IconoLateral Icono={it.Icono} />
                  </span>
                  {it.etiqueta}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
