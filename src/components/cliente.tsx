"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Bell, ChevronRight, CreditCard, Home, ListOrdered, Loader2, PieChart, Repeat, Settings, Users, Wallet, type LucideIcon } from "lucide-react";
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

/**
 * Aviso de carga de un enlace que cambia lo que se ve sin salir de la pantalla (pestañas del periodo, botón Hoy,
 * meses de una tabla). En reposo no pinta nada: el enlace conserva solo su texto. Mientras llega lo pedido late una
 * barra fina al pie del enlace, que debe ser `relative`; como no ocupa sitio, nada se mueve.
 * `className` la ubica dentro del enlace.
 */
export function BarraCarga({ className = "inset-x-3 bottom-1" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <span data-cargando aria-hidden className={cx("pointer-events-none absolute h-0.5 animate-pulse rounded-full bg-marca-600", className)} /> : null;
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
      { href: "/recordatorios", etiqueta: "Recordatorios", Icono: Bell },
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

/** Las pantallas de la app, en el menú lateral. En el celular cada opción mide 44 px de alto. */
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
                    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors lg:min-h-10",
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

/** Franja del borde izquierdo de la pantalla, en px, desde la que un arrastre saca el menú. */
const BORDE = 24;

/**
 * Arrastre del menú en el celular: desde el borde izquierdo hacia la derecha lo saca, y con el menú abierto, hacia la
 * izquierda lo esconde. El menú sigue al dedo y, al soltar, termina de abrirse o de cerrarse según cuánto se movió o
 * con qué rapidez. Solo cambia `translate`, que el navegador resuelve sin volver a calcular la página.
 * Devuelve la función que quita los escuchas.
 */
function arrastrarMenu(menu: HTMLElement) {
  const celular = window.matchMedia("(width < 64rem)");
  let toque: { x: number; y: number; t: number; abierto: boolean } | null = null;
  let arrastrando = false;
  let dx = 0;

  const alTocar = (e: TouchEvent) => {
    toque = null;
    if (!celular.matches || e.touches.length !== 1) return;
    // Una zona que ya se desliza hacia los lados (las páginas de un calendario) se queda con su gesto.
    if ((e.target as Element | null)?.closest?.("[data-deslizable]")) return;
    const { clientX: x, clientY: y } = e.touches[0];
    const abierto = menu.matches(":popover-open");
    if (abierto || x <= BORDE) toque = { x, y, t: e.timeStamp, abierto };
    arrastrando = false;
    dx = 0;
  };
  const alMover = (e: TouchEvent) => {
    if (!toque) return;
    dx = e.touches[0].clientX - toque.x;
    const dy = e.touches[0].clientY - toque.y;
    if (!arrastrando) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      // Un gesto vertical es desplazar la página, y uno hacia el lado contrario no hace nada: se suelta.
      if (Math.abs(dy) > Math.abs(dx) || (toque.abierto ? dx > 0 : dx < 0)) {
        toque = null;
        return;
      }
      arrastrando = true;
      menu.style.transition = "none";
      if (!toque.abierto) menu.showPopover();
    }
    const ancho = menu.offsetWidth;
    menu.style.translate = `${Math.min(0, Math.max(-ancho, toque.abierto ? dx : dx - ancho))}px`;
  };
  const alSoltar = (e: TouchEvent) => {
    if (!toque || !arrastrando) {
      toque = null;
      return;
    }
    const rapido = Math.abs(dx) / Math.max(1, e.timeStamp - toque.t) > 0.5;
    const tercio = menu.offsetWidth / 3;
    const queda = toque.abierto ? dx > -tercio && !(rapido && dx < 0) : dx > tercio || (rapido && dx > 0);
    toque = null;
    arrastrando = false;
    // Vuelve la transición y, desde donde lo dejó el dedo, el menú termina de entrar o de salir.
    menu.style.transition = "";
    void menu.offsetWidth;
    menu.style.translate = "";
    if (!queda) menu.hidePopover();
  };

  const pasivo = { passive: true } as const;
  document.addEventListener("touchstart", alTocar, pasivo);
  document.addEventListener("touchmove", alMover, pasivo);
  document.addEventListener("touchend", alSoltar, pasivo);
  document.addEventListener("touchcancel", alSoltar, pasivo);
  return () => {
    document.removeEventListener("touchstart", alTocar);
    document.removeEventListener("touchmove", alMover);
    document.removeEventListener("touchend", alSoltar);
    document.removeEventListener("touchcancel", alSoltar);
  };
}

/** Esconde el menú si está abierto. Un navegador sin «popover» no conoce :popover-open: ahí el menú no se abre y no hay nada que esconder. */
function esconderMenu(menu: HTMLElement | null) {
  if (typeof menu?.hidePopover === "function" && menu.matches(":popover-open")) menu.hidePopover();
}

/**
 * Menú con todas las pantallas de la app. En pantallas grandes es la barra lateral fija. En el celular queda escondido
 * a la izquierda y entra deslizándose: es un «popover» del navegador, así que el botón de la cabecera lo abre, y tocar
 * fuera o Escape lo cierran, también sin JavaScript (el movimiento está en globals.css, clase `menu-lateral`).
 * Con JavaScript, además, se puede arrastrar con el dedo y se esconde solo al llegar a la pantalla elegida; mientras
 * esa pantalla carga sigue abierto, con el ícono de la opción girando.
 */
export function MenuLateral({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const menu = useRef<HTMLElement>(null);
  const ruta = usePathname();

  useEffect(() => {
    esconderMenu(menu.current);
  }, [ruta]);
  useEffect(() => {
    if (typeof menu.current?.showPopover === "function") return arrastrarMenu(menu.current);
  }, []);

  return (
    <aside
      ref={menu}
      id={id}
      popover="auto"
      className={cx("menu-lateral", className)}
      onClick={(e) => {
        // La opción de la pantalla en la que ya se está no trae nada que esperar: el menú se esconde al tocarla.
        const enlace = (e.target as Element).closest("a");
        if (enlace && enlace.pathname === window.location.pathname) esconderMenu(menu.current);
      }}
    >
      {children}
    </aside>
  );
}
