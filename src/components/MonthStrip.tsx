import Link from "next/link";
import { Lock } from "lucide-react";
import { MESES, mesActivo } from "@/lib/types";

/** Selector de meses. Los anteriores al inicio se ven bloqueados. */
export default function MonthStrip({ href, mes, anio }: { href: (mes: number) => string; mes: number; anio: number }) {
  const hoy = new Date();
  const actual = hoy.getFullYear() === anio ? hoy.getMonth() + 1 : -1;
  return (
    <nav className="months" aria-label="Mes">
      {MESES.map((m, i) =>
        mesActivo(anio, i + 1) ? (
          <Link key={m} href={href(i + 1)} aria-current={mes === i + 1 ? "page" : undefined} className={(mes === i + 1 ? "on" : "") + (actual === i + 1 ? " now" : "")}>
            {m.slice(0, 3)}
          </Link>
        ) : (
          <span key={m} className="bloqueado" title={`${m} está bloqueado`} aria-label={`${m}, bloqueado`}><Lock size={10} />{m.slice(0, 3)}</span>
        ),
      )}
    </nav>
  );
}
