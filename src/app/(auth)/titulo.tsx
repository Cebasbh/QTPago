/** Título de cada pantalla de acceso, centrado bajo el logo, con el lema de QTPago debajo. */
export function TituloAcceso({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-8 text-center">
      <h1 className="text-2xl font-bold tracking-tight text-texto">{children}</h1>
      <p className="mx-auto mt-2 max-w-72 text-sm leading-relaxed text-balance text-tenue">
        Tus gastos, tarjetas y pagos del mes en un solo lugar.
      </p>
    </div>
  );
}
