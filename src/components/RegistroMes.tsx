"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Circle, Home, RotateCcw, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  agregarPartida, aplicarPlantilla, borrarPartida, editarPartida, guardarAporteProvision, iniciarMes,
} from "@/lib/actions";
import { fmt, money, sum } from "@/lib/format";
import {
  CAT_LABEL, MESES, PERSONAS, TIPOS, personaNombre, type AporteHogar, type Cat, type MesIniciado, type Objetivo, type Partida,
  type Persona, type Plantilla, type ProvisionMes, type Vista,
} from "@/lib/types";
import AddRow from "./AddRow";
import { Bar, Swatch } from "./charts";
import { ActionButton, NumCell, TextCell, toast, useSave } from "./fields";
import Meta from "./Meta";

/** Algo que se confirma una vez al mes: una partida o lo que se aparta a una provisión. */
type Fila = { key: string; persona: Persona; tipo: Cat; nombre: string; estimado: number | null; real: number | null; guardar: (v: number | null) => Promise<unknown> };

const HECHO: Record<Cat, string> = {
  ingreso: "Recibido", aporte: "Aportado", ahorro: "Apartado", provision: "Apartado", gasto_fijo: "Pagado", deuda: "Pagado", gasto_variable: "Pagado",
};
const ORDEN: Cat[] = ["ingreso", "aporte", "gasto_fijo", "deuda", "ahorro", "provision"];

export default function RegistroMes({ anio, mes, vista, partidas, provisiones, aportesHogar, iniciados, plantillas, objetivos }: {
  anio: number; mes: number; vista: Vista; partidas: Partida[]; provisiones: ProvisionMes[]; aportesHogar: AporteHogar[];
  iniciados: MesIniciado[]; plantillas: Plantilla[]; objetivos: Objetivo[];
}) {
  const [ajustando, setAjustando] = useState(false);
  const deAporte = (a: AporteHogar): Fila => ({
    key: "a" + a.id, persona: a.persona, tipo: "aporte", nombre: a.nombre, estimado: a.estimado, real: a.real,
    guardar: (v) => editarPartida(a.id, "real", v),
  });
  const filas: Fila[] = [
    ...partidas.filter((p) => p.tipo !== "gasto_variable").map((p): Fila => ({
      key: "p" + p.id, persona: p.persona, tipo: p.tipo, nombre: p.nombre, estimado: p.estimado, real: p.real,
      guardar: (v) => editarPartida(p.id, "real", v),
    })),
    // La consulta de Resumen deja fuera los aportes para no contarlos doble; aquí sí se registran
    ...(vista === "todos" ? aportesHogar.map(deAporte) : []),
    ...provisiones.map((p): Fila => ({
      key: "v" + p.id, persona: p.persona, tipo: "provision", nombre: p.nombre, estimado: p.estimado, real: p.real,
      guardar: (v) => guardarAporteProvision(p.id, mes, v),
    })),
  ].sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo));

  const visibles = PERSONAS.filter((p) => vista === "todos" || p.k === vista);
  const iniciado = (p: Persona) => iniciados.some((x) => x.persona === p);
  const faltan = visibles.filter((p) => !iniciado(p.k));
  const conteo = [...filas, ...(vista === "hogar" ? aportesHogar.map(deAporte) : [])];
  const listos = conteo.filter((f) => f.real != null).length;

  if (faltan.length === visibles.length && conteo.length === 0) {
    return (
      <section className="card registro empezar">
        <div>
          <h2>{MESES[mes - 1]} todavía no empieza</h2>
          <p>{plantillas.length ? "Copia una plantilla para tener listo qué entra, qué se paga y qué se ahorra." : "Primero crea una plantilla con lo que se repite cada mes."}</p>
        </div>
        {plantillas.length === 0 ? <Link className="btn primary" href="/plantillas">Crear plantilla</Link>
          : vista === "todos" ? <ActionButton className="btn primary" ok={`${MESES[mes - 1]} listo`} action={() => iniciarMes(anio, mes)}>Iniciar {MESES[mes - 1]} para todos</ActionButton>
            : <Iniciar anio={anio} mes={mes} plantillas={plantillas} />}
      </section>
    );
  }

  return (
    <section className="card registro">
      <div className="card-head">
        <h2>Registro del mes</h2>
        <span className="right">
          {vista !== "todos" && plantillas.length > 0 && (
            <CambiarPlantilla key={iniciados.find((x) => x.persona === vista)?.plantilla_id ?? 0} anio={anio} mes={mes} plantillas={plantillas} actual={iniciados.find((x) => x.persona === vista)?.plantilla_id ?? null} />
          )}
          {vista !== "todos" && (
            <button type="button" className={"btn sm" + (ajustando ? " dark" : "")} aria-pressed={ajustando} onClick={() => setAjustando(!ajustando)}>
              {ajustando ? <><Check size={14} /> Listo</> : <><SlidersHorizontal size={14} /> Ajustar</>}
            </button>
          )}
        </span>
      </div>

      {ajustando && vista !== "todos" ? (
        <Ajustar anio={anio} mes={mes} persona={vista} partidas={partidas} objetivos={objetivos} />
      ) : (
        <>
          {conteo.length > 0 && (
            <div className="reg-avance">
              <Bar value={listos} max={conteo.length} />
              <span className="num">{listos === conteo.length ? "Todo registrado" : `${listos} de ${conteo.length} registrados`}</span>
            </div>
          )}
          {vista === "todos" ? (
            <div className="reg-cols tres">
              {PERSONAS.map((p) => {
                const suyas = filas.filter((f) => f.persona === p.k);
                return (
                  <div className={`reg-col ${p.k}`} key={p.k}>
                    <h3><span className={`avatar sm ${p.k}`}>{p.k === "hogar" ? <Home size={13} /> : p.t[0]}</span>{p.t}</h3>
                    {p.k === "hogar" && aportesHogar.length > 0 && <AportesRecibidos aportes={aportesHogar} />}
                    {suyas.map((f) => <Renglon key={f.key} f={f} swatch />)}
                    {!iniciado(p.k) && plantillas.some((x) => x.persona === p.k) && (
                      <Iniciar anio={anio} mes={mes} plantillas={plantillas.filter((x) => x.persona === p.k)} />
                    )}
                    {suyas.length === 0 && iniciado(p.k) && <p className="hint-text">Nada fijo este mes.</p>}
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              {!iniciado(vista) && plantillas.length > 0 && <div className="reg-aviso"><span>Este mes aún no usa una plantilla.</span><Iniciar anio={anio} mes={mes} plantillas={plantillas} /></div>}
              <div className="reg-cols">
                {ORDEN.map((tipo) => {
                  const suyas = [
                    ...(vista === "hogar" && tipo === "ingreso" ? aportesHogar.map((a) => ({ ...deAporte(a), nombre: `Aporte de ${personaNombre(a.persona)}` })) : []),
                    ...filas.filter((f) => f.tipo === tipo),
                  ];
                  if (suyas.length === 0) return null;
                  return (
                    <div className="reg-col" key={tipo}>
                      <h3><Swatch c={tipo} />{CAT_LABEL[tipo]}<span className="num">{money(sum(suyas, (f) => f.real))} <span className="muted">/ {money(sum(suyas, (f) => f.estimado))}</span></span></h3>
                      {suyas.map((f) => <Renglon key={f.key} f={f} />)}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Un toque confirma el monto planeado; si fue distinto, se escribe. */
function Renglon({ f, swatch }: { f: Fila; swatch?: boolean }) {
  const { pending, run } = useSave();
  const hecho = f.real != null;
  const plan = Number(f.estimado) || 0;
  const distinto = hecho && plan > 0 && f.real !== plan;
  return (
    <div className={"reg-row" + (hecho ? " hecho" : "")}>
      <div className={"nm" + (swatch ? " con-sw" : "")}>
        <span>{swatch && <Swatch c={f.tipo} />}{f.nombre}</span>
        {distinto && <small>plan {money(plan)}</small>}
      </div>
      <NumCell label={`${HECHO[f.tipo]}: ${f.nombre}`} value={f.real} placeholder={plan ? fmt(plan) : "Monto"} onSave={f.guardar} />
      {hecho || plan > 0 ? (
        <button
          type="button"
          className={"reg-btn" + (hecho ? " on" : "")}
          aria-pressed={hecho}
          aria-label={`${HECHO[f.tipo]}: ${f.nombre}`}
          title={hecho ? "Quitar registro" : `Registrar ${money(plan)}`}
          disabled={pending}
          onClick={() => {
            if (distinto && !window.confirm(`¿Quitar los ${money(f.real)} registrados en "${f.nombre}"?`)) return;
            run(() => f.guardar(hecho ? null : plan), hecho ? "Registro quitado" : HECHO[f.tipo]);
          }}
        >
          {hecho ? <Check size={14} strokeWidth={3} /> : <Circle size={13} />}{HECHO[f.tipo]}
        </button>
      ) : <span />}
    </div>
  );
}

/** En Resumen, la columna del Hogar muestra quién ya aportó (se registra en la columna de cada uno). */
function AportesRecibidos({ aportes }: { aportes: AporteHogar[] }) {
  const falta = sum(aportes, (a) => Math.max(0, (Number(a.estimado) || 0) - (Number(a.real) || 0)));
  return (
    <div className="reg-aportes">
      {aportes.map((a) => (
        <div key={a.id}>
          <span className={`dot ${a.persona}`} />{personaNombre(a.persona)}
          <b className={"num" + (a.real != null ? " pos" : " muted")}>{a.real != null ? `Aportó ${money(a.real)}` : `Pendiente ${money(a.estimado)}`}</b>
        </div>
      ))}
      <small>{falta > 0 ? `Faltan ${money(falta)} para el fondo` : "Aportes completos"}</small>
    </div>
  );
}

function Iniciar({ anio, mes, plantillas }: { anio: number; mes: number; plantillas: Plantilla[] }) {
  const { pending, run } = useSave();
  const [elegida, setElegida] = useState(plantillas[0]?.id);
  return (
    <div className="reg-iniciar">
      {plantillas.length > 1 && (
        <select className="field" aria-label="Plantilla" value={elegida} onChange={(e) => setElegida(Number(e.target.value))}>
          {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      )}
      <button type="button" className="btn primary" disabled={pending} onClick={() => run(() => aplicarPlantilla(anio, mes, elegida), `${MESES[mes - 1]} listo`)}>
        Iniciar con {plantillas.length > 1 ? "esta plantilla" : plantillas[0].nombre}
      </button>
    </div>
  );
}

function CambiarPlantilla({ anio, mes, plantillas, actual }: { anio: number; mes: number; plantillas: Plantilla[]; actual: number | null }) {
  const { pending, run } = useSave();
  const aplicar = (pid: number) => {
    const p = plantillas.find((x) => x.id === pid);
    if (!p) return toast("Elige una plantilla");
    if (!window.confirm(`¿Usar "${p.nombre}" en ${MESES[mes - 1]}? Los montos planeados cambian; lo que ya registraste se conserva.`)) return;
    run(() => aplicarPlantilla(anio, mes, pid), "Plantilla aplicada");
  };
  return (
    <span className="reg-tpl">
      <select className="field" aria-label="Plantilla de este mes" value={actual ?? ""} disabled={pending} onChange={(e) => aplicar(Number(e.target.value))}>
        {actual == null && <option value="" disabled>Elegir plantilla</option>}
        {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
      </select>
      {actual != null && (
        <button type="button" className="icon-btn neutro" title="Volver a copiar la plantilla" aria-label="Volver a copiar la plantilla" disabled={pending} onClick={() => aplicar(actual)}><RotateCcw size={15} /></button>
      )}
    </span>
  );
}

/** Cambios que valen solo para este mes: nombres, montos planeados, agregar y quitar. */
function Ajustar({ anio, mes, persona, partidas, objetivos }: { anio: number; mes: number; persona: Persona; partidas: Partida[]; objetivos: Objetivo[] }) {
  return (
    <>
      <p className="hint-text">Estos cambios son solo para {MESES[mes - 1].toLowerCase()}. Para cambiar todos los meses que vienen, edita la <Link href="/plantillas">plantilla</Link>.</p>
      <div className="reg-cols">
        {TIPOS.filter((tp) => tp.k !== "aporte" || persona !== "hogar").map((tp) => (
          <div className="reg-col" key={tp.k}>
            <h3><Swatch c={tp.k} />{tp.t}</h3>
            {partidas.filter((p) => p.tipo === tp.k).map((p) => (
              <div className="edit-item" key={p.id}>
                <div className="edit-row">
                  <TextCell label={tp.col} value={p.nombre} onSave={(v) => editarPartida(p.id, "nombre", v)} />
                  <NumCell label={`Plan de ${p.nombre}`} value={p.estimado} onSave={(v) => editarPartida(p.id, "estimado", v)} />
                  <ActionButton className="icon-btn" title={`Quitar ${p.nombre}`} action={() => borrarPartida(p.id)} confirm={`¿Quitar "${p.nombre}" de este mes?${p.real != null ? ` También se borran los ${money(p.real)} registrados.` : ""}`}><Trash2 size={15} /></ActionButton>
                </div>
                {(tp.k === "ahorro" || tp.k === "deuda") && <Meta origen="mes" anio={anio} partida={p} objetivos={objetivos} />}
              </div>
            ))}
            <AddRow placeholder={`Agregar ${tp.col.toLowerCase()}`} onAdd={(n, v) => agregarPartida(anio, mes, tp.k, persona, n, v)} />
          </div>
        ))}
      </div>
    </>
  );
}
