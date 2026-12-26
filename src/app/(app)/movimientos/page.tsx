import MonthStrip from "@/components/MonthStrip";
import MovimientosView from "@/components/MovimientosView";
import { getMovimientos } from "@/lib/data";
import { MESES, mesActivo, primerMes } from "@/lib/types";
import { getContexto } from "@/lib/vista";
import Link from "next/link";

export default async function Movimientos({ searchParams }: PageProps<"/movimientos">) {
  const { vista, anio } = await getContexto();
  const hoy = new Date();
  const m = Number((await searchParams).mes);
  const mes = Number.isInteger(m) && m >= 1 && m <= 12 && mesActivo(anio, m) ? m : anio === hoy.getFullYear() ? hoy.getMonth() + 1 : primerMes(anio);
  const d = await getMovimientos(anio, mes, vista);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{MESES[mes - 1]} {anio}</h1>
        </div>
        <div className="actions"><Link className="btn" href={`/analisis/${mes}`}>Ver análisis</Link></div>
      </div>
      <MonthStrip href={(m) => `/movimientos?mes=${m}`} mes={mes} anio={anio} />
      <MovimientosView anio={anio} mes={mes} vista={vista} {...d} />
    </div>
  );
}
