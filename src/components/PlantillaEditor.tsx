"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Star, Trash2 } from "lucide-react";
import {
  agregarPlantillaPartida, agregarProvision, borrarPlantilla, borrarPlantillaPartida, borrarProvision, copiarProvisiones,
  editarPlantillaPartida, editarProvision, hacerPorDefecto, renombrarPlantilla,
} from "@/lib/actions";
import { porColocar, totalesMes } from "@/lib/calc";
import { fmt, money, pct } from "@/lib/format";
import {
  TIPOS, personaNombre, type AporteHogar, type Objetivo, type Partida, type Persona, type Plantilla, type ProvisionMes,
} from "@/lib/types";
import AddRow from "./AddRow";
import { Bar, Swatch } from "./charts";
import { ActionButton, NumCell, TextCell } from "./fields";
import Meta from "./Meta";
import { NuevaPlantilla } from "./PlantillaLinks";

export default function PlantillaEditor({ anio, persona, plantilla, plantillas, partidas, aportes, provisiones, objetivos, provisionesPrevias }: {
  anio: number; persona: Persona; plantilla: Plantilla; plantillas: Plantilla[]; partidas: Partida[];
  aportes: AporteHogar[]; provisiones: ProvisionMes[]; objetivos: Objetivo[]; provisionesPrevias: boolean;
}) {
  const router = useRouter();
  const t = totalesMes(partidas, [], provisiones, aportes);
  const libre = porColocar(t, "e");
  const tipos = TIPOS.filter((tp) => tp.k !== "aporte" || persona !== "hogar");
  const parte = (v: number) => (t.ingreso.e > 0 && v > 0 ? pct(v / t.ingreso.e) : null);

  return (
    <>
      <div className="tpl-tabs">
        <nav aria-label="Plantillas">
          {plantillas.map((p) => (
            <Link key={p.id} href={`/plantillas?p=${p.id}`} className={p.id === plantilla.id ? "on" : ""} aria-current={p.id === plantilla.id ? "page" : undefined}>
              {p.es_default && <Star size={13} fill="currentColor" aria-label="Por defecto" />}{p.nombre}
            </Link>
          ))}
        </nav>
        <NuevaPlantilla persona={persona} plantillas={plantillas} className="btn sm" />
      </div>

      <section className="card tpl-head">
        <div className="tpl-title">
          <TextCell label="Nombre de la plantilla" className="title" value={plantilla.nombre} onSave={(v) => renombrarPlantilla(plantilla.id, v)} />
          {plantilla.es_default ? (
            <span className="chip green">Se usa sola cada mes</span>
          ) : (
            <>
              <ActionButton className="btn sm" ok="Ahora es la plantilla por defecto" action={() => hacerPorDefecto(plantilla.id)}><Star size={14} /> Usar por defecto</ActionButton>
              <ActionButton
                className="icon-btn" title="Eliminar plantilla" ok="Plantilla eliminada"
                confirm={`¿Eliminar la plantilla "${plantilla.nombre}"? Los meses donde ya se usó no cambian.`}
                action={async () => { const r = await borrarPlantilla(plantilla.id); if (!r) router.replace("/plantillas"); return r; }}
              ><Trash2 size={16} /></ActionButton>
            </>
          )}
        </div>
        <div className="tpl-stats">
          <div><small>Ingresos</small><b>{money(t.ingreso.e)}</b></div>
          <div><small>Asignado</small><b>{money(t.ingreso.e - libre)}</b></div>
          <div className={libre < 0 ? "neg" : "pos"}>
            <small>{libre < 0 ? "Te pasas por" : persona === "hogar" ? "Al fondo hogar" : "Por colocar"}</small><b>{money(Math.abs(libre))}</b>
          </div>
        </div>
      </section>

      <div className="grid cols-2">
        {tipos.map((tp) => {
          const rows = partidas.filter((p) => p.tipo === tp.k);
          const auto = tp.k === "ingreso" ? aportes : [];
          return (
            <section className="card" key={tp.k}>
              <div className="card-head">
                <Swatch c={tp.k} /><h2>{tp.t}</h2>
                {tp.k !== "ingreso" && parte(t[tp.k].e) && <span className="hint">{parte(t[tp.k].e)} del ingreso</span>}
                <span className="right num"><b>{money(t[tp.k].e)}</b></span>
              </div>
              {rows.length + auto.length === 0 && <p className="hint-text">{tp.ayuda}</p>}
              <div className="list">
                {auto.map((a) => (
                  <div className="edit-row auto" key={"a" + a.id}>
                    <span className="nm"><span className={`dot ${a.persona}`} /> Aporte de {personaNombre(a.persona)}</span>
                    <span className="num">{fmt(a.estimado) || "0"}</span>
                  </div>
                ))}
                {rows.map((p) => (
                  <div key={p.id} className="edit-item">
                    <div className="edit-row">
                      <TextCell label={tp.col} value={p.nombre} onSave={(v) => editarPlantillaPartida(p.id, "nombre", v)} />
                      <NumCell label={`Monto de ${p.nombre}`} value={p.estimado} onSave={(v) => editarPlantillaPartida(p.id, "estimado", v)} />
                      <ActionButton className="icon-btn" title={`Quitar ${p.nombre}`} action={() => borrarPlantillaPartida(p.id)} confirm={`¿Quitar "${p.nombre}" de esta plantilla?`}><Trash2 size={15} /></ActionButton>
                    </div>
                    {(tp.k === "ahorro" || tp.k === "deuda") && <Meta origen="plantilla" anio={anio} partida={p} objetivos={objetivos} />}
                  </div>
                ))}
              </div>
              <AddRow placeholder={`Agregar ${tp.col.toLowerCase()}`} montoLabel="Monto $" onAdd={(n, v) => agregarPlantillaPartida(plantilla.id, tp.k, n, v)} />
            </section>
          );
        })}

        <section className="card span-2">
          <div className="card-head">
            <Swatch c="provision" /><h2>Provisiones {anio}</h2>
            <span className="hint">Iguales en todas las plantillas</span>
            <span className="right num"><b>{money(t.provision.e)}</b><span className="muted small">al mes</span></span>
          </div>
          {provisiones.length === 0 && (
            <p className="hint-text">
              Gastos que llegan una vez al año, como seguros o matrícula. Pones la meta anual y se aparta una parte cada mes.
              {provisionesPrevias && (
                <> <ActionButton className="btn sm" ok="Provisiones copiadas" action={() => copiarProvisiones(anio - 1, anio, persona)}><Copy size={14} /> Copiar las de {anio - 1}</ActionButton></>
              )}
            </p>
          )}
          <div className="list">
            {provisiones.map((p) => (
              <div key={p.id} className="edit-item">
                <div className="edit-row">
                  <TextCell label="Provisión" value={p.nombre} onSave={(v) => editarProvision(p.id, "nombre", v)} />
                  <NumCell label={`Meta anual de ${p.nombre}`} value={p.meta_anual} onSave={(v) => editarProvision(p.id, "meta_anual", v)} />
                  <ActionButton className="icon-btn" title={`Eliminar ${p.nombre}`} action={() => borrarProvision(p.id)} confirm={`¿Eliminar "${p.nombre}" y todo lo apartado y usado en ${anio}?`}><Trash2 size={15} /></ActionButton>
                </div>
                <div className="meta-info">
                  <Bar value={p.provisionado} max={p.meta_anual} />
                  <span className="muted small num">{money(p.estimado)} al mes · apartado {money(p.provisionado)} · usado {money(p.usado)} · disponible {money(p.provisionado - p.usado)}</span>
                </div>
              </div>
            ))}
          </div>
          <AddRow placeholder="Agregar provisión" montoLabel="Meta año $" onAdd={(n, v) => agregarProvision(anio, persona, n, v)} />
        </section>
      </div>
    </>
  );
}
