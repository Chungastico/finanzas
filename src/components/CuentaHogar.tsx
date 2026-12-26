"use client";

import { useState } from "react";
import { Scale } from "lucide-react";
import { cuadrarHogar } from "@/lib/actions";
import { fmt, money, parseNum } from "@/lib/format";
import type { CuentaHogar as Cuenta } from "@/lib/types";
import { toast, useSave } from "./fields";

/** Cuánto debería haber en la cuenta del Hogar, de qué se compone, y el ajuste al saldo real del banco. */
export default function CuentaHogar({ cuenta }: { cuenta: Cuenta }) {
  const { total, apartados, libre } = cuenta;
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const { pending, run } = useSave();

  let saldo: number | null = null;
  try { saldo = parseNum(texto); } catch { /* aún se está escribiendo */ }
  const dif = saldo == null ? null : Math.round((saldo - total) * 100) / 100;

  return (
    <>
      <div className="cuenta-total">
        <small>Debería haber en el banco</small>
        <strong className={total < 0 ? "neg" : ""}>{money(total)}</strong>
      </div>
      <div className="list">
        {apartados.map((a) => (
          <div className="row" key={a.nombre}><span>Apartado para {a.nombre}</span><span className="amt">{money(a.monto)}</span></div>
        ))}
        <div className="row"><span>Libre para usar</span><span className={"amt " + (libre < 0 ? "neg" : "pos")}>{money(libre)}</span></div>
      </div>
      {libre < 0 && <p className="cuenta-aviso">Faltan {money(-libre)} para completar lo que tienen apartado.</p>}

      {!abierto ? (
        <button type="button" className="btn cuadrar" onClick={() => setAbierto(true)}><Scale size={15} /> Cuadrar con el banco</button>
      ) : (
        <form
          className="cuadre"
          onSubmit={(e) => {
            e.preventDefault();
            if (saldo == null) return toast("Escribe el saldo del banco");
            if (dif === 0) { toast("Ya cuadra"); return setAbierto(false); }
            const h = new Date();
            const fecha = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
            const s = saldo;
            run(() => cuadrarHogar(s, total, fecha), "Cuenta cuadrada", () => { setAbierto(false); setTexto(""); });
          }}
          onKeyDown={(e) => e.key === "Escape" && setAbierto(false)}
        >
          <label className="lbl">¿Cuánto hay hoy en el banco?
            <input className="field" inputMode="decimal" placeholder="$0" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus autoComplete="off" />
          </label>
          <p aria-live="polite">
            {dif == null ? "Se compara con lo que han registrado."
              : dif === 0 ? "Coincide con lo registrado."
                : dif < 0 ? <>Faltan <b className="neg">${fmt(-dif)}</b>. Se anotan como gasto sin identificar.</>
                  : <>Sobran <b className="pos">${fmt(dif)}</b>. Se descuentan de gastos sin identificar; si queda algo, entra como ingreso.</>}
          </p>
          <div>
            <button type="button" className="btn sm" onClick={() => setAbierto(false)}>Cancelar</button>
            <button className="btn sm primary" disabled={pending || saldo == null}>Cuadrar</button>
          </div>
        </form>
      )}
    </>
  );
}
