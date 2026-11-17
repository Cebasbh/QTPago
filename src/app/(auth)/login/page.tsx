import type { Metadata } from "next";
import { FormLogin } from "../formularios";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h2 className="mb-4 text-lg font-semibold">Iniciar sesión</h2>
      {error === "confirmacion" && (
        <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          El enlace de confirmación no es válido o expiró.
        </p>
      )}
      <FormLogin />
    </>
  );
}
