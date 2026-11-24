import type { Metadata } from "next";
import { Users } from "lucide-react";
import { Encabezado, Tarjeta, TituloSeccion } from "@/components/ui";
import { obtenerMonedaCuenta } from "@/lib/datos";
import { dinero } from "@/lib/formato";

export const metadata: Metadata = { title: "Hogar" };

// Vista previa del módulo de gastos compartidos (RF14–RF15, Release 2), según el prototipo.
const EJEMPLO = [
  { nombre: "Yo", aporte: 450, pct: 50 },
  { nombre: "Ana", aporte: 270, pct: 30 },
  { nombre: "Luis", aporte: 180, pct: 20 },
];

export default async function PaginaHogar() {
  // Los montos de ejemplo también se muestran en la moneda de la cuenta (HU02, CA-02.30).
  const moneda = await obtenerMonedaCuenta();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Dividir gasto del hogar" subtitulo="Disponible en el Release 2" />
      <Tarjeta className="mb-4 border-dashed bg-superficie-2">
        <div className="flex items-start gap-3 text-sm text-tenue">
          <Users className="mt-0.5 size-5 shrink-0 text-marca-700" aria-hidden />
          <p>
            Aquí podrás marcar un gasto como compartido, dividirlo por <strong>monto</strong> o <strong>porcentaje</strong> entre
            los integrantes de tu hogar e invitarlos a consultar su parte.
          </p>
        </div>
      </Tarjeta>
      <Tarjeta className="pointer-events-none opacity-60" aria-hidden>
        <div className="mb-3 flex items-baseline justify-between">
          <p className="font-semibold">Alquiler</p>
          <p className="text-sm text-tenue">
            Total <span className="font-semibold text-texto num">{dinero(900, moneda)}</span>
          </p>
        </div>
        <p className="mb-1 text-sm font-medium text-texto-2">Dividir por</p>
        <div className="mb-4 grid grid-cols-2 rounded-xl bg-superficie-3 p-1 text-sm font-semibold">
          <span className="rounded-lg py-1.5 text-center text-tenue">Monto</span>
          <span className="rounded-lg bg-superficie py-1.5 text-center shadow-none">Porcentaje</span>
        </div>
        <TituloSeccion>Integrantes</TituloSeccion>
        <table className="w-full text-sm num">
          <thead className="text-xs text-tenue">
            <tr>
              <th className="py-1 text-left font-medium">Integrante</th>
              <th className="py-1 text-right font-medium">Aporte</th>
              <th className="py-1 text-right font-medium">Porcentaje</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {EJEMPLO.map((i) => (
              <tr key={i.nombre}>
                <td className="py-2">{i.nombre}</td>
                <td className="py-2 text-right">{dinero(i.aporte, moneda)}</td>
                <td className="py-2 text-right">{i.pct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 rounded-xl bg-marca-700 py-2.5 text-center text-sm font-semibold text-zinc-950">Guardar</div>
      </Tarjeta>
    </div>
  );
}
