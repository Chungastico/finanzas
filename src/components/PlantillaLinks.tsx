"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { crearPlantilla, setVista } from "@/lib/actions";
import type { Persona, Plantilla } from "@/lib/types";
import { useSave } from "./fields";

/** Abre una plantilla desde la vista Resumen: cambia al bolsillo de su dueño. */
export function AbrirPlantilla({ plantilla }: { plantilla: Plantilla }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="tpl-row"
      disabled={pending}
      onClick={() => start(async () => { await setVista(plantilla.persona); router.push(`/plantillas?p=${plantilla.id}`); })}
    >
      <b>{plantilla.nombre}</b>
      {plantilla.es_default && <span className="chip green">Por defecto</span>}
      <span className="muted small">{plantilla.partidas} {plantilla.partidas === 1 ? "concepto" : "conceptos"}</span>
    </button>
  );
}

export function NuevaPlantilla({ persona, plantillas, className = "btn" }: { persona: Persona; plantillas: Plantilla[]; className?: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setAbierta(true)}><Plus size={15} /> Nueva plantilla</button>
      {abierta && <Modal persona={persona} plantillas={plantillas} onClose={() => setAbierta(false)} />}
    </>
  );
}

function Modal({ persona, plantillas, onClose }: { persona: Persona; plantillas: Plantilla[]; onClose: () => void }) {
  const router = useRouter();
  const { pending, run } = useSave();
  const [nombre, setNombre] = useState("");
  const [desde, setDesde] = useState(String(plantillas.find((p) => p.es_default)?.id ?? ""));
  const crear = async () => {
    const r = await crearPlantilla(persona, nombre, desde ? Number(desde) : null);
    if ("id" in r) {
      await setVista(persona);
      router.push(`/plantillas?p=${r.id}`);
    }
    return r;
  };
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form className="modal modal-sm" role="dialog" aria-modal="true" aria-label="Nueva plantilla" onSubmit={(e) => { e.preventDefault(); run(crear, "Plantilla creada", onClose); }}>
        <div className="modal-top">
          <h2>Nueva plantilla</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="form-grid">
          <label className="lbl full">Nombre
            <input className="field" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Diciembre, Vacaciones" autoFocus required maxLength={60} />
          </label>
          <label className="lbl full">Empezar desde
            <select className="field" value={desde} onChange={(e) => setDesde(e.target.value)}>
              {plantillas.map((p) => <option key={p.id} value={p.id}>Copia de {p.nombre}</option>)}
              <option value="">Vacía</option>
            </select>
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={pending}>Crear plantilla</button>
        </div>
      </form>
    </div>
  );
}
