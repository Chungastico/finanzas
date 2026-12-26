"use client";

import { useRef } from "react";
import { Plus } from "lucide-react";
import { parseNum } from "@/lib/format";
import { toast, useSave } from "./fields";

/** Fila para agregar un concepto con su monto. */
export default function AddRow({ placeholder, montoLabel = "Plan $", onAdd }: {
  placeholder: string; montoLabel?: string; onAdd: (nombre: string, monto: number | null) => Promise<unknown>;
}) {
  const { pending, run } = useSave();
  const nombre = useRef<HTMLInputElement>(null);
  const monto = useRef<HTMLInputElement>(null);
  return (
    <form
      className="addrow"
      onSubmit={(e) => {
        e.preventDefault();
        const n = nombre.current!.value.trim();
        if (!n) return nombre.current!.focus();
        let v: number | null;
        try { v = parseNum(monto.current!.value); } catch { return toast("Monto inválido"); }
        run(() => onAdd(n, v), "Agregado", () => {
          nombre.current!.value = ""; monto.current!.value = ""; nombre.current!.focus();
        });
      }}
    >
      <input ref={nombre} className="field" placeholder={placeholder} aria-label={placeholder} />
      <input ref={monto} className="field n" inputMode="decimal" placeholder={montoLabel} aria-label={montoLabel} />
      <button className="btn sm" disabled={pending} aria-label="Agregar" title="Agregar"><Plus size={14} /></button>
    </form>
  );
}
