"use client";

import { useRef, useState } from "react";
import { Plus, Target, X } from "lucide-react";
import { crearMetaParaPartida, editarPartida, editarPlantillaPartida } from "@/lib/actions";
import { proyeccion } from "@/lib/calc";
import { fechaMes, money, parseNum, pct } from "@/lib/format";
import type { Objetivo, Partida } from "@/lib/types";
import { Bar } from "./charts";
import { SelectCell, toast, useSave } from "./fields";

/** Meta de un ahorro o deuda: muestra avance y cuánto se necesita al mes; permite crearla aquí. */
export default function Meta({ origen, anio, partida, objetivos }: { origen: "mes" | "plantilla"; anio: number; partida: Partida; objetivos: Objetivo[] }) {
  const objetivo = objetivos.find((o) => o.id === partida.objetivo_id);
  const [abierta, setAbierta] = useState(false);
  const { pending, run } = useSave();
  const monto = useRef<HTMLInputElement>(null);
  const fecha = useRef<HTMLInputElement>(null);

  if (objetivo) {
    const pr = proyeccion(objetivo);
    const plan = Number(partida.estimado) || 0;
    const alcanza = pr.necesario == null || plan >= pr.necesario * 0.95;
    return (
      <div className="meta-info">
        <div className="meta-line">
          <Target size={13} />
          <span><b>{money(objetivo.acumulado)}</b> de {money(objetivo.monto_meta)}</span>
          {objetivo.fecha_meta && <span className="muted">· {fechaMes(new Date(objetivo.fecha_meta + "T12:00:00"))}</span>}
          <span className="num"><b>{pct(pr.pct)}</b></span>
        </div>
        <Bar value={objetivo.acumulado} max={objetivo.monto_meta} />
        {pr.necesario != null && pr.falta > 0 && (
          <div className={"meta-line small " + (alcanza ? "pos" : "neg")}>
            Necesitas {money(pr.necesario)}/mes{!alcanza && ` · faltan ${money(pr.necesario - plan)}/mes`}
          </div>
        )}
      </div>
    );
  }

  if (!abierta) {
    const otras = objetivos.filter((o) => o.persona === partida.persona && o.estado !== "logrado");
    return (
      <div className="meta-actions">
        <button type="button" className="chip" onClick={() => setAbierta(true)}><Plus size={11} /> Meta</button>
        {otras.length > 0 && (
          <SelectCell
            label="Vincular a objetivo"
            className="small"
            value=""
            options={[{ v: "", t: "o vincular…" }, ...otras.map((o) => ({ v: String(o.id), t: o.nombre }))]}
            onSave={(v) => (origen === "mes" ? editarPartida : editarPlantillaPartida)(partida.id, "objetivo_id", v)}
          />
        )}
      </div>
    );
  }

  return (
    <form
      className="meta-form"
      onSubmit={(e) => {
        e.preventDefault();
        let m: number | null;
        try { m = parseNum(monto.current!.value); } catch { return toast("Monto inválido"); }
        run(() => crearMetaParaPartida(origen, partida.id, anio, m, fecha.current!.value), "Meta creada", () => setAbierta(false));
      }}
    >
      <input ref={monto} className="field" inputMode="decimal" placeholder="Meta $" aria-label="Monto meta" autoFocus />
      <input ref={fecha} className="field" type="date" aria-label="Para cuándo" />
      <button className="btn sm primary" disabled={pending}>Guardar</button>
      <button type="button" className="icon-btn" aria-label="Cancelar" onClick={() => setAbierta(false)}><X size={14} /></button>
    </form>
  );
}
