import { redirect } from "next/navigation";

// Los meses se registran en Análisis mensual; se conserva la ruta para enlaces guardados
export default async function PresupuestoMes({ params }: PageProps<"/presupuesto/[mes]">) {
  const { mes } = await params;
  redirect(/^([1-9]|1[0-2])$/.test(mes) ? `/analisis/${mes}` : "/plantillas");
}
