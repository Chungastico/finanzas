"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { agregarMovimiento, agregarPartida, agregarUso } from "@/lib/actions";
import { fmt, money, parseNum } from "@/lib/format";
import { INICIO_FECHA, MESES, PERSONAS, type Partida, type Persona, type ProvisionMes, type Vista } from "@/lib/types";
import { toast, useSave } from "./fields";

type Props = { anio: number; mes: number; vista: Vista; partidas: Partida[]; provisiones: ProvisionMes[] };
type Modo = "gasto" | "ingreso" | "provision";

/** Botón y ventana para anotar en segundos un gasto, un ingreso extra o el uso de una provisión. */
export default function Registrar(props: Props) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className="btn primary registrar" onClick={() => setAbierto(true)}><Plus size={16} /> Registrar</button>
      {abierto && <Modal {...props} onClose={() => setAbierto(false)} />}
    </>
  );
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function Modal({ anio, mes, vista, partidas, provisiones, onClose }: Props & { onClose: () => void }) {
  const { pending, run } = useSave();
  const [modo, setModo] = useState<Modo>("gasto");
  const [elegida, setElegida] = useState<Persona>("gabriel");
  const persona: Persona = vista === "todos" ? elegida : vista;
  const [categoria, setCategoria] = useState("");
  const [provision, setProvision] = useState("");
  const hoy = new Date();
  const enCurso = hoy.getFullYear() === anio && hoy.getMonth() + 1 === mes;
  const [fecha, setFecha] = useState(iso(anio, mes, enCurso ? hoy.getDate() : 1));
  const monto = useRef<HTMLInputElement>(null);
  const nota = useRef<HTMLInputElement>(null);

  const categorias = [...new Set(partidas.filter((p) => p.tipo === "gasto_variable" && p.persona === persona).map((p) => p.nombre))];
  const suyas = provisiones.filter((p) => p.persona === persona);
  const modos: { k: Modo; t: string }[] = [
    { k: "gasto", t: "Gasto" }, { k: "ingreso", t: "Ingreso extra" }, ...(suyas.length ? [{ k: "provision" as const, t: "De provisión" }] : []),
  ];
  const cambiar = (m: Modo) => { setModo(m); setCategoria(""); monto.current?.focus(); };

  const guardar = (seguir: boolean) => {
    let v: number | null;
    try { v = parseNum(monto.current!.value); } catch { return toast("Monto inválido"); }
    if (!v) { toast("Escribe un monto"); return monto.current!.focus(); }
    const txt = nota.current?.value ?? "";
    if (modo !== "provision" && !categoria.trim()) return toast(modo === "gasto" ? "Elige una categoría" : "Escribe de dónde viene");
    if (modo === "provision" && !provision) return toast("Elige una provisión");
    const accion = () =>
      modo === "gasto" ? agregarMovimiento(persona, fecha, categoria, v, txt)
        : modo === "ingreso" ? agregarPartida(anio, mes, "ingreso", persona, categoria, null, v)
          : agregarUso(Number(provision), v, fecha, txt);
    run(accion, `$${fmt(v)} registrado`, () => {
      if (!seguir) return onClose();
      monto.current!.value = "";
      if (nota.current) nota.current.value = "";
      monto.current!.focus();
    });
  };

  return (
    <div className="modal-bg hoja" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form className="modal modal-sm" role="dialog" aria-modal="true" aria-label="Registrar" onSubmit={(e) => { e.preventDefault(); guardar(false); }}>
        <div className="modal-top">
          <h2>Registrar</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        <div className="opciones" role="group" aria-label="Qué registrar">
          {modos.map((m) => <button type="button" key={m.k} aria-pressed={modo === m.k} onClick={() => cambiar(m.k)}>{m.t}</button>)}
        </div>

        <label className="monto"><span>$</span>
          <input ref={monto} inputMode="decimal" placeholder="0" aria-label="Monto" autoFocus autoComplete="off" />
        </label>

        {vista === "todos" && (
          <div className="opciones" role="group" aria-label="De quién">
            {PERSONAS.map((p) => (
              <button type="button" key={p.k} aria-pressed={persona === p.k} onClick={() => { setElegida(p.k); setCategoria(""); setProvision(""); if (modo === "provision") setModo("gasto"); }}>
                <span className={`dot ${p.k}`} />{p.t}
              </button>
            ))}
          </div>
        )}

        {modo === "gasto" && categorias.length > 0 && (
          <div className="cats" role="group" aria-label="Categoría">
            {categorias.map((c) => <button type="button" key={c} aria-pressed={categoria === c} onClick={() => setCategoria(c)}>{c}</button>)}
          </div>
        )}
        <div className="form-grid">
          {modo === "provision" ? (
            <label className="lbl full">Provisión
              <select className="field" value={provision} onChange={(e) => setProvision(e.target.value)}>
                <option value="" disabled>Elige una</option>
                {suyas.map((p) => <option key={p.id} value={p.id}>{p.nombre} · disponible {money(p.provisionado - p.usado)}</option>)}
              </select>
            </label>
          ) : (
            <label className={"lbl" + (modo === "ingreso" ? " full" : "")}>{modo === "gasto" ? "Categoría" : "De dónde viene"}
              <input className="field" value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder={modo === "gasto" ? "Otra categoría" : "Ej. Bono, freelance, venta"} />
            </label>
          )}
          {modo === "ingreso" ? <p className="hint-text full">Se suma a los ingresos de {MESES[mes - 1].toLowerCase()}.</p> : (
            <>
              <label className={"lbl" + (modo === "provision" ? " full" : "")}>Fecha
                <input className="field" type="date" min={INICIO_FECHA} value={fecha} onChange={(e) => setFecha(e.target.value)} required />
              </label>
              <label className="lbl full">Nota
                <input ref={nota} className="field" placeholder="Opcional" />
              </label>
            </>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={pending} onClick={() => guardar(true)}>Guardar y anotar otro</button>
          <button className="btn primary" disabled={pending}>Guardar</button>
        </div>
      </form>
    </div>
  );
}
