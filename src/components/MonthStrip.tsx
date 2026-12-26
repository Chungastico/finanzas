import Link from "next/link";
import { MESES } from "@/lib/types";

/** Selector de meses. */
export default function MonthStrip({ href, mes, anio }: { href: string; mes: number; anio: number }) {
  const hoy = new Date();
  const actual = hoy.getFullYear() === anio ? hoy.getMonth() + 1 : -1;
  return (
    <nav className="months" aria-label="Mes">
      {MESES.map((m, i) => (
        <Link key={m} href={`${href}/${i + 1}`} className={(mes === i + 1 ? "on" : "") + (actual === i + 1 ? " now" : "")}>
          {m.slice(0, 3)}
        </Link>
      ))}
    </nav>
  );
}
