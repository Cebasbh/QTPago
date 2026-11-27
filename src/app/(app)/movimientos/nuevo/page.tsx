import type { Metadata } from "next";
import Link from "next/link";
import { Encabezado, Seccion } from "@/components/ui";
import { obtenerCategorias, obtenerMetodos, obtenerMonedas, obtenerPerfil, obtenerTarjetas } from "@/lib/datos";
import { hoyLima, periodoDe } from "@/lib/fechas";
import { obtenerPresupuestos } from "@/lib/presupuestos";
import { buscarMoneda } from "@/lib/formato";
import { FormMovimiento } from "../form-movimiento";

export const metadata: Metadata = { title: "Nuevo movimiento" };

export default async function PaginaNuevoMovimiento() {
  const hoy = hoyLima();
  const periodo = periodoDe(hoy);
  const [categorias, metodos, tarjetas, monedas, perfil, presupuestos] = await Promise.all([
    obtenerCategorias(),
    obtenerMetodos(),
    obtenerTarjetas(),
    obtenerMonedas(),
    obtenerPerfil(),
    obtenerPresupuestos(periodo),
  ]);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Encabezado titulo="Registrar movimiento" volver="/movimientos" />
      <div className="entrada space-y-3">
      <Seccion titulo="Nuevo gasto o ingreso" descripcion="Monto, fecha, categoría y método de pago. Se guarda en la moneda de tu cuenta.">
        <FormMovimiento
          categorias={categorias}
          metodos={metodos}
          tarjetas={tarjetas}
          moneda={buscarMoneda(monedas, perfil.moneda_codigo)}
          hoy={hoy}
          presupuestos={{ periodo, lista: presupuestos }}
        />
      </Seccion>
      {tarjetas.length === 0 && (
        <p className="mt-3 text-center text-xs text-tenue">
          ¿Compras en cuotas?{" "}
          <Link href="/ajustes/tarjetas/nueva" className="font-semibold text-marca-700 hover:underline">
            Agrega tu tarjeta de crédito
          </Link>
        </p>
      )}
      </div>
    </div>
  );
}
