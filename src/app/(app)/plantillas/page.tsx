import { Home, Plus } from "lucide-react";
import BolsilloTabs from "@/components/BolsilloTabs";
import { ActionButton } from "@/components/fields";
import PlantillaEditor from "@/components/PlantillaEditor";
import { AbrirPlantilla, NuevaPlantilla } from "@/components/PlantillaLinks";
import { crearPlantillasSugeridas } from "@/lib/actions";
import { getAportesPlantilla, getObjetivos, getPlantillaPartidas, getPlantillas, getProvisionesPlan } from "@/lib/data";
import { PERSONAS, type Persona } from "@/lib/types";
import { getContexto } from "@/lib/vista";

export default async function Plantillas({ searchParams }: PageProps<"/plantillas">) {
  const { vista, anio } = await getContexto();
  const pedida = Number((await searchParams).p);
  const plantillas = await getPlantillas(vista);
  const plantilla = plantillas.find((x) => x.id === pedida) ?? plantillas[0];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Plantillas</h1>
          <p className="lead">Así debería ser un mes. La que está por defecto se copia sola al empezar cada mes; cambiarla no altera los meses ya iniciados.</p>
        </div>
      </div>
      <BolsilloTabs vista={vista} />
      {plantillas.length === 0 ? (
        <div className="card empty">
          <h3>Aún no hay plantillas</h3>
          <p>Empieza con una sugerida para Gabriel, Mel y Hogar, y ponle tus montos.</p>
          <ActionButton className="btn primary" ok="Plantillas creadas" action={crearPlantillasSugeridas}><Plus size={15} /> Crear plantillas sugeridas</ActionButton>
        </div>
      ) : vista === "todos" ? (
        <div className="grid cols-3">
          {PERSONAS.map((p) => {
            const suyas = plantillas.filter((x) => x.persona === p.k);
            return (
              <section key={p.k} className={`card bolsillo ${p.k}`}>
                <div className="card-head">
                  <span className={`avatar ${p.k}`}>{p.k === "hogar" ? <Home size={17} /> : p.t[0]}</span><h2>{p.t}</h2>
                </div>
                <div className="tpl-list">{suyas.map((x) => <AbrirPlantilla key={x.id} plantilla={x} />)}</div>
                <NuevaPlantilla persona={p.k} plantillas={suyas} className="btn sm" />
              </section>
            );
          })}
        </div>
      ) : (
        <Editor anio={anio} persona={vista} plantilla={plantilla} plantillas={plantillas} />
      )}
    </div>
  );
}

async function Editor({ anio, persona, plantilla, plantillas }: {
  anio: number; persona: Persona; plantilla: Awaited<ReturnType<typeof getPlantillas>>[number]; plantillas: Awaited<ReturnType<typeof getPlantillas>>;
}) {
  const [partidas, aportes, provisiones, previas, { objetivos }] = await Promise.all([
    getPlantillaPartidas(plantilla.id),
    persona === "hogar" ? getAportesPlantilla() : Promise.resolve([]),
    getProvisionesPlan(anio, persona),
    getProvisionesPlan(anio - 1, persona),
    getObjetivos(persona),
  ]);
  return (
    <PlantillaEditor
      key={plantilla.id} anio={anio} persona={persona} plantilla={plantilla} plantillas={plantillas} partidas={partidas}
      aportes={aportes} provisiones={provisiones} objetivos={objetivos} provisionesPrevias={previas.length > 0}
    />
  );
}
