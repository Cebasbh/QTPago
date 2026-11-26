import { LogoApilado } from "@/components/marca";

/**
 * Pantallas de acceso: una sola columna centrada sobre el fondo de la app, igual en el celular y en la computadora.
 * Arriba el logo; debajo, el título y el formulario de cada pantalla, todo sobre el mismo eje.
 * La clase «animada» activa el movimiento de estas pantallas (globals.css). El logo no entra con animación: es el
 * mismo en iniciar sesión y en crear cuenta, y solo entra lo que cambia debajo.
 */
export default function LayoutAuth({ children }: { children: React.ReactNode }) {
  return (
    <main className="animada flex min-h-dvh flex-col px-6 pt-[max(env(safe-area-inset-top),2.5rem)] pb-[max(env(safe-area-inset-bottom),2.5rem)] sm:px-8">
      <div className="mx-auto my-auto w-full max-w-sm">
        <LogoApilado className="mx-auto w-28 sm:w-32" />
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}
