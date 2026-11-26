/**
 * Mi cuenta y la configuración. La clase «animada» activa el movimiento de estas pantallas
 * (globals.css): los avisos entran y el contenido se atenúa mientras carga la pantalla de la fila que se tocó.
 */
export default function LayoutAjustes({ children }: { children: React.ReactNode }) {
  return <div className="animada">{children}</div>;
}
