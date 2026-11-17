export default function LayoutAuth({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-2xl bg-marca-700 text-xl font-black text-zinc-950 shadow-lg shadow-marca-700/30">
          QT
        </div>
        <h1 className="text-2xl font-bold tracking-tight">QTPago</h1>
        <p className="text-sm text-tenue">Tus gastos, tarjetas y pagos del mes en un solo lugar.</p>
      </div>
      <div className="rounded-2xl border border-borde bg-superficie p-5 shadow-none">{children}</div>
    </main>
  );
}
