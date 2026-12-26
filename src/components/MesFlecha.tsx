"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { setAnio } from "@/lib/actions";
import { MESES, mesActivo } from "@/lib/types";

/** Pasa al mes anterior o siguiente, cruzando de año cuando toca. */
export default function MesFlecha({ anio, mes, paso }: { anio: number; mes: number; paso: -1 | 1 }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const n = anio * 12 + (mes - 1) + paso;
  const a = Math.floor(n / 12), m = (n % 12) + 1;
  const abierto = mesActivo(a, m);
  const texto = abierto ? `${MESES[m - 1]} ${a}` : `${MESES[m - 1]} ${a} está bloqueado`;
  return (
    <button
      type="button" className="icon-btn neutro" aria-label={texto} title={texto} disabled={pending || !abierto}
      onClick={() => start(async () => { if (a !== anio) await setAnio(a); router.push(`/analisis/${m}`); })}
    >
      {paso < 0 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
    </button>
  );
}
