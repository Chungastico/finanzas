import { redirect } from "next/navigation";

// Presupuesto ahora son las Plantillas; se conserva la ruta para enlaces guardados
export default function Presupuesto() {
  redirect("/plantillas");
}
