/**
 * La clase «animada» activa el movimiento de estas pantallas (globals.css): sus bloques entran uno tras otro y los
 * avisos de los formularios aparecen sin saltos. Quien pidió menos movimiento las ve completas desde el inicio.
 */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="animada">{children}</div>;
}
