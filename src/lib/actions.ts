"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { cuadrarCuentaHogar } from "./cuenta";
import { pool, q } from "./db";
import { aplicarPlantillaAMes, copiarPorDefecto } from "./meses";
import { ANIO_COOKIE, VISTA_COOKIE } from "./vista";
import { INICIO, INICIO_FECHA, mesActivo, type Persona, type Tipo, type Vista } from "./types";

type Num = number | null;
const TIPOS: Tipo[] = ["ingreso", "aporte", "ahorro", "gasto_fijo", "gasto_variable", "deuda"];
const PERSONAS: Persona[] = ["gabriel", "mel", "hogar"];

const int = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error("Parámetro inválido");
  return n;
};
const id = (v: unknown) => int(v, 1, 2 ** 31 - 1);
const anioOk = (v: unknown) => int(v, 2000, 2100);
const BLOQUEADO = "Ese mes está bloqueado";
/** Año y mes válidos y no anteriores al inicio. */
const mesOk = (anio: unknown, mes: unknown): [number, number] => {
  const a = anioOk(anio), m = int(mes, 1, 12);
  if (!mesActivo(a, m)) throw new Error(BLOQUEADO);
  return [a, m];
};
const fechaActiva = (v: string | null) => {
  if (v && v < INICIO_FECHA) throw new Error(BLOQUEADO);
  return v;
};
/** Impide tocar partidas o movimientos de un mes bloqueado. */
async function filaActiva(tabla: "partidas" | "movimientos", rowId: unknown) {
  const fecha = tabla === "partidas" ? "make_date(anio, GREATEST(mes,1), 1)" : "fecha";
  const [f] = await q<{ fecha: string }>(`SELECT ${fecha} AS fecha FROM fin.${tabla} WHERE id=$1`, [id(rowId)]);
  if (f) fechaActiva(f.fecha);
}
const numOk = (v: unknown): Num => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new Error("Número inválido");
  return n;
};
const dateOk = (v: unknown) => {
  if (!v) return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error("Fecha inválida");
  return v;
};
const text = (v: unknown, max = 200) => (v == null ? "" : String(v)).trim().slice(0, max);
const personaOk = (v: unknown): Persona => {
  if (!PERSONAS.includes(v as Persona)) throw new Error("Persona inválida");
  return v as Persona;
};
const oneOf = <T extends string>(v: unknown, opts: readonly T[]) => {
  if (!opts.includes(v as T)) throw new Error("Valor inválido");
  return v as T;
};

/**
 * Envuelve cada acción: los errores de validación se devuelven como { error } en vez de lanzarse,
 * porque en producción Next oculta el mensaje de los errores lanzados desde el servidor.
 */
async function run<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    if ((e as { code?: string })?.code === "23505") return { error: "Ya existe una con ese nombre" };
    return { error: e instanceof Error ? e.message : "Error inesperado" };
  }
}

async function mutate(sql: string, params: unknown[]) {
  await q(sql, params);
  refresh();
}

/** UPDATE de un solo campo permitido. */
async function setField(table: string, rowId: unknown, campo: string, valor: unknown, allowed: Record<string, (v: unknown) => unknown>) {
  const conv = allowed[campo];
  if (!conv) throw new Error("Campo inválido");
  await mutate(`UPDATE fin.${table} SET ${campo}=$2 WHERE id=$1`, [id(rowId), conv(valor)]);
}

// ---------- contexto (vista y año) ----------
export async function setVista(v: Vista) {
  return run(async () => {
    (await cookies()).set(VISTA_COOKIE, oneOf(v, ["todos", "gabriel", "mel", "hogar"] as const), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    refresh();
  });
}

export async function setAnio(a: number) {
  return run(async () => {
    (await cookies()).set(ANIO_COOKIE, String(int(a, INICIO.anio, 2100)), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    refresh();
  });
}

// ---------- partidas (registro del mes) ----------
export async function agregarPartida(anio: number, mes: number, tipo: Tipo, persona: Persona, nombre: string, estimado: Num, real: Num = null) {
  return run(async () => {
    if (!TIPOS.includes(tipo)) throw new Error("Tipo inválido");
    const n = text(nombre);
    if (!n) throw new Error("Escribe un nombre");
    if (tipo === "aporte" && persona === "hogar") throw new Error("El aporte al hogar es de Gabriel o de Mel");
    await mutate(
      `INSERT INTO fin.partidas (anio, mes, persona, tipo, nombre, estimado, real, orden)
       VALUES ($1,$2,$3,$4,$5,$6,$7, COALESCE((SELECT MAX(orden)+1 FROM fin.partidas WHERE anio=$1 AND mes=$2 AND tipo=$4),0))`,
      [...mesOk(anio, mes), personaOk(persona), tipo, n, numOk(estimado), numOk(real)],
    );
  });
}

export async function editarPartida(rowId: number, campo: "nombre" | "estimado" | "real" | "persona" | "objetivo_id", valor: string | Num) {
  return run(async () => {
    await filaActiva("partidas", rowId);
    await setField("partidas", rowId, campo, valor, {
      nombre: (v) => text(v) || "Sin nombre",
      estimado: numOk,
      real: numOk,
      persona: personaOk,
      objetivo_id: (v) => (v === "" || v == null ? null : id(v)),
    });
  });
}

export async function borrarPartida(rowId: number) {
  return run(async () => {
    await filaActiva("partidas", rowId);
    await mutate("DELETE FROM fin.partidas WHERE id=$1", [id(rowId)]);
  });
}

/** Aplica una plantilla al mes de su dueño (inicia el mes si hace falta). Nunca borra algo registrado. */
export async function aplicarPlantilla(anio: number, mes: number, plantillaId: number) {
  return run(async () => {
    await aplicarPlantillaAMes(...mesOk(anio, mes), id(plantillaId));
    refresh();
  });
}

/** Inicia el mes con la plantilla por defecto en cada bolsillo que aún no lo tenga iniciado. */
export async function iniciarMes(anio: number, mes: number) {
  return run(async () => {
    await copiarPorDefecto(...mesOk(anio, mes), false);
    refresh();
  });
}

// ---------- plantillas ----------
/** Crea una plantilla vacía o como copia de otra del mismo bolsillo. La primera queda por defecto. */
export async function crearPlantilla(persona: Persona, nombre: string, copiarDe: Num) {
  return run(async () => {
    const p = personaOk(persona), n = text(nombre, 60);
    if (!n) throw new Error("Ponle nombre a la plantilla");
    const origen = copiarDe == null ? null : id(copiarDe);
    // Un solo statement: si algo falla no queda una plantilla a medias
    const [nueva] = await q<{ id: number }>(
      `WITH pl AS (
         INSERT INTO fin.plantillas (persona, nombre, es_default)
         VALUES ($1, $2, NOT EXISTS (SELECT 1 FROM fin.plantillas WHERE persona=$1)) RETURNING id
       ), copia AS (
         INSERT INTO fin.plantilla_partidas (plantilla_id, tipo, nombre, estimado, objetivo_id, orden)
         SELECT pl.id, x.tipo, x.nombre, x.estimado, x.objetivo_id, x.orden
           FROM pl, fin.plantilla_partidas x JOIN fin.plantillas o ON o.id=x.plantilla_id
          WHERE x.plantilla_id=$3::int AND o.persona=$1
       ) SELECT id FROM pl`,
      [p, n, origen],
    );
    refresh();
    return { id: nueva.id };
  });
}

export async function renombrarPlantilla(plantillaId: number, nombre: string) {
  return run(async () => {
    const n = text(nombre, 60);
    if (!n) throw new Error("Ponle nombre a la plantilla");
    await mutate("UPDATE fin.plantillas SET nombre=$2 WHERE id=$1", [id(plantillaId), n]);
  });
}

export async function hacerPorDefecto(plantillaId: number) {
  return run(async () => {
    const pid = id(plantillaId);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE fin.plantillas SET es_default=false WHERE es_default AND persona=(SELECT persona FROM fin.plantillas WHERE id=$1)", [pid],
      );
      await client.query("UPDATE fin.plantillas SET es_default=true WHERE id=$1", [pid]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    refresh();
  });
}

export async function borrarPlantilla(plantillaId: number) {
  return run(async () => {
    const r = await q("DELETE FROM fin.plantillas WHERE id=$1 AND NOT es_default RETURNING id", [id(plantillaId)]);
    if (r.length === 0) throw new Error("La plantilla por defecto no se puede eliminar");
    refresh();
  });
}

export async function agregarPlantillaPartida(plantillaId: number, tipo: Tipo, nombre: string, estimado: Num) {
  return run(async () => {
    const n = text(nombre);
    if (!n) throw new Error("Escribe un nombre");
    const [pl] = await q<{ persona: Persona }>("SELECT persona FROM fin.plantillas WHERE id=$1", [id(plantillaId)]);
    if (!pl) throw new Error("Plantilla no encontrada");
    if (tipo === "aporte" && pl.persona === "hogar") throw new Error("El aporte al hogar es de Gabriel o de Mel");
    await mutate(
      `INSERT INTO fin.plantilla_partidas (plantilla_id, tipo, nombre, estimado, orden)
       VALUES ($1,$2,$3,$4, COALESCE((SELECT MAX(orden)+1 FROM fin.plantilla_partidas WHERE plantilla_id=$1),0))`,
      [plantillaId, oneOf(tipo, TIPOS), n, numOk(estimado)],
    );
  });
}

export async function editarPlantillaPartida(rowId: number, campo: "nombre" | "estimado" | "objetivo_id", valor: string | Num) {
  return run(async () => {
    await setField("plantilla_partidas", rowId, campo, valor, {
      nombre: (v) => text(v) || "Sin nombre",
      estimado: numOk,
      objetivo_id: (v) => (v === "" || v == null ? null : id(v)),
    });
  });
}

export async function borrarPlantillaPartida(rowId: number) {
  return run(async () => {
    await mutate("DELETE FROM fin.plantilla_partidas WHERE id=$1", [id(rowId)]);
  });
}

/** Copia las provisiones de un año a otro que aún no tenga (empiezan en cero). */
export async function copiarProvisiones(desde: number, hacia: number, persona: Persona) {
  return run(async () => {
    await mutate(
      `INSERT INTO fin.provisiones (anio, persona, nombre, meta_anual, monto_inicial, orden)
       SELECT $2, persona, nombre, meta_anual, 0, orden FROM fin.provisiones WHERE anio=$1 AND persona=$3
         AND NOT EXISTS (SELECT 1 FROM fin.provisiones WHERE anio=$2 AND persona=$3)`,
      [anioOk(desde), anioOk(hacia), personaOk(persona)],
    );
  });
}

/** Estructura sugerida de las plantillas: finanzas individuales de Gabriel y Mel + fondo del Hogar. */
const SUGERIDA: [Persona, Tipo, string][] = [
  ...(["gabriel", "mel"] as const).flatMap((p): [Persona, Tipo, string][] => [
    [p, "ingreso", "Salario"],
    [p, "aporte", "Aporte al hogar"],
    [p, "ahorro", "Ahorro personal"],
    [p, "gasto_fijo", "Celular"],
    [p, "gasto_variable", "Gastos personales"],
    [p, "gasto_variable", "Transporte"],
  ]),
  ["hogar", "gasto_fijo", "Renta"],
  ["hogar", "gasto_fijo", "Servicios (luz, agua, internet)"],
  ["hogar", "gasto_variable", "Supermercado"],
  ["hogar", "gasto_variable", "Salidas juntos"],
];

/** Crea "Mes normal" con la estructura sugerida en cada bolsillo que no tenga plantillas. */
export async function crearPlantillasSugeridas() {
  return run(async () => {
    await mutate(
      `WITH pl AS (
         INSERT INTO fin.plantillas (persona, nombre, es_default)
         SELECT p, 'Mes normal', true FROM unnest($1::text[]) p
          WHERE NOT EXISTS (SELECT 1 FROM fin.plantillas x WHERE x.persona=p) RETURNING id, persona
       )
       INSERT INTO fin.plantilla_partidas (plantilla_id, tipo, nombre, orden)
       SELECT pl.id, s.tipo, s.nombre, s.orden
         FROM unnest($2::text[], $3::text[], $4::text[]) WITH ORDINALITY s(persona, tipo, nombre, orden)
         JOIN pl ON pl.persona=s.persona`,
      [PERSONAS, SUGERIDA.map((x) => x[0]), SUGERIDA.map((x) => x[1]), SUGERIDA.map((x) => x[2])],
    );
  });
}

// ---------- movimientos ----------
export async function agregarMovimiento(persona: Persona, fecha: string, categoria: string, cantidad: number, notas: string) {
  return run(async () => {
    const c = text(categoria, 80);
    const monto = numOk(cantidad);
    if (!c) throw new Error("Elige una categoría");
    if (monto == null || monto === 0) throw new Error("Escribe un monto");
    if (!fechaActiva(dateOk(fecha))) throw new Error("Elige una fecha");
    await mutate(
      "INSERT INTO fin.movimientos (persona, fecha, categoria, cantidad, notas) VALUES ($1,$2,$3,$4,$5)",
      [personaOk(persona), fecha, c, monto, text(notas, 300) || null],
    );
  });
}

export async function editarMovimiento(rowId: number, campo: "persona" | "fecha" | "categoria" | "cantidad" | "notas", valor: string | Num) {
  return run(async () => {
    await filaActiva("movimientos", rowId);
    await setField("movimientos", rowId, campo, valor, {
      persona: personaOk,
      fecha: (v) => fechaActiva(dateOk(v)) ?? (() => { throw new Error("Fecha requerida"); })(),
      categoria: (v) => text(v, 80) || "Otros",
      cantidad: (v) => numOk(v) ?? 0,
      notas: (v) => text(v, 300) || null,
    });
  });
}

export async function borrarMovimiento(rowId: number) {
  return run(async () => {
    await filaActiva("movimientos", rowId);
    await mutate("DELETE FROM fin.movimientos WHERE id=$1", [id(rowId)]);
  });
}

/** Ajusta la cuenta del Hogar al saldo real del banco. `visto` es el total que la persona tenía en pantalla. */
export async function cuadrarHogar(saldo: number, visto: number, fecha: string) {
  return run(async () => {
    const s = numOk(saldo), v = numOk(visto), f = fechaActiva(dateOk(fecha));
    if (s == null || v == null || !f) throw new Error("Escribe el saldo del banco");
    await cuadrarCuentaHogar(Math.round(s * 100) / 100, v, f);
    refresh();
  });
}

// ---------- provisiones ----------
export async function agregarProvision(anio: number, persona: Persona, nombre: string, meta: Num) {
  return run(async () => {
    const n = text(nombre);
    if (!n) throw new Error("Escribe un nombre");
    await mutate(
      `INSERT INTO fin.provisiones (anio, persona, nombre, meta_anual, orden)
       VALUES ($1,$2,$3,$4, COALESCE((SELECT MAX(orden)+1 FROM fin.provisiones WHERE anio=$1),0))`,
      [anioOk(anio), personaOk(persona), n, numOk(meta) ?? 0],
    );
  });
}

export async function editarProvision(rowId: number, campo: "nombre" | "meta_anual" | "monto_inicial" | "persona", valor: string | Num) {
  return run(async () => {
    await setField("provisiones", rowId, campo, valor, {
      nombre: (v) => text(v) || "Sin nombre",
      meta_anual: (v) => numOk(v) ?? 0,
      monto_inicial: (v) => numOk(v) ?? 0,
      persona: personaOk,
    });
  });
}

export async function borrarProvision(rowId: number) {
  return run(async () => {
    await mutate("DELETE FROM fin.provisiones WHERE id=$1", [id(rowId)]);
  });
}

export async function guardarAporteProvision(provisionId: number, mes: number, real: Num) {
  return run(async () => {
    const [pv] = await q<{ anio: number }>("SELECT anio FROM fin.provisiones WHERE id=$1", [id(provisionId)]);
    if (!pv) throw new Error("Provisión no encontrada");
    mesOk(pv.anio, mes);
    await mutate(
      `INSERT INTO fin.provision_aportes (provision_id, mes, real) VALUES ($1,$2,$3)
       ON CONFLICT (provision_id, mes) DO UPDATE SET real = EXCLUDED.real`,
      [id(provisionId), int(mes, 1, 12), numOk(real)],
    );
  });
}

export async function agregarUso(provisionId: number, cantidad: Num, fecha: string, notas: string) {
  return run(async () => {
    await mutate(
      "INSERT INTO fin.provision_usos (provision_id, cantidad, fecha, notas) VALUES ($1,$2,$3,$4)",
      [id(provisionId), numOk(cantidad), fechaActiva(dateOk(fecha)), text(notas, 300) || null],
    );
  });
}

export async function editarUso(rowId: number, campo: "provision_id" | "cantidad" | "fecha" | "notas", valor: string | Num) {
  return run(async () => {
    await setField("provision_usos", rowId, campo, valor, {
      provision_id: id, cantidad: numOk, fecha: (v) => fechaActiva(dateOk(v)), notas: (v) => text(v, 300) || null,
    });
  });
}

export async function borrarUso(rowId: number) {
  return run(async () => {
    await mutate("DELETE FROM fin.provision_usos WHERE id=$1", [id(rowId)]);
  });
}

// ---------- objetivos ----------
const CATS_OBJ = ["ahorro", "deuda", "inversion", "compra", "fondo", "otro"] as const;
const HORIZ = ["corto", "mediano", "largo"] as const;
const ESTADOS = ["activo", "pausado", "logrado"] as const;

export type NuevoObjetivo = {
  persona: Persona; nombre: string; categoria: string; horizonte: string; prioridad: number;
  monto_meta: Num; monto_inicial: Num; fecha_meta: string; estrategia: string;
};

export async function crearObjetivo(o: NuevoObjetivo) {
  return run(async () => {
    const n = text(o.nombre);
    if (!n) throw new Error("Ponle nombre al objetivo");
    const meta = numOk(o.monto_meta);
    if (!meta || meta <= 0) throw new Error("Define un monto meta");
    await mutate(
      `INSERT INTO fin.objetivos (persona, nombre, categoria, horizonte, prioridad, monto_meta, monto_inicial, fecha_meta, estrategia)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        personaOk(o.persona), n, oneOf(o.categoria, CATS_OBJ), oneOf(o.horizonte, HORIZ), int(o.prioridad, 1, 3),
        meta, numOk(o.monto_inicial) ?? 0, dateOk(o.fecha_meta), text(o.estrategia, 2000) || null,
      ],
    );
  });
}

export async function editarObjetivo(
  rowId: number,
  campo: "nombre" | "persona" | "categoria" | "horizonte" | "prioridad" | "monto_meta" | "monto_inicial" | "fecha_meta" | "estrategia" | "estado",
  valor: string | Num,
) {
  return run(async () => {
    await setField("objetivos", rowId, campo, valor, {
      nombre: (v) => text(v) || "Sin nombre",
      persona: personaOk,
      categoria: (v) => oneOf(v, CATS_OBJ),
      horizonte: (v) => oneOf(v, HORIZ),
      prioridad: (v) => int(v, 1, 3),
      monto_meta: (v) => numOk(v) ?? 0,
      monto_inicial: (v) => numOk(v) ?? 0,
      fecha_meta: dateOk,
      estrategia: (v) => text(v, 2000) || null,
      estado: (v) => oneOf(v, ESTADOS),
    });
  });
}

export async function borrarObjetivo(rowId: number) {
  return run(async () => {
    await mutate("DELETE FROM fin.objetivos WHERE id=$1", [id(rowId)]);
  });
}

export async function aportarObjetivo(objetivoId: number, monto: Num, fecha: string, nota: string) {
  return run(async () => {
    const m = numOk(monto);
    if (!m) throw new Error("Escribe un monto");
    await mutate(
      "INSERT INTO fin.objetivo_aportes (objetivo_id, monto, fecha, nota) VALUES ($1,$2,COALESCE($3::date, CURRENT_DATE),$4)",
      [id(objetivoId), m, dateOk(fecha), text(nota, 300) || null],
    );
  });
}

/**
 * Crea una meta (objetivo) desde un ahorro o una deuda —de un mes o de una plantilla— y la vincula a todo
 * lo que tenga ese nombre y dueño y no esté vinculado: las plantillas y los meses de ese año.
 */
export async function crearMetaParaPartida(origen: "mes" | "plantilla", rowId: number, anio: number, montoMeta: Num, fechaMeta: string) {
  return run(async () => {
    const meta = numOk(montoMeta);
    if (!meta || meta <= 0) throw new Error("Define cuánto quieres juntar");
    const fecha = dateOk(fechaMeta);
    if (!fecha) throw new Error("Elige para cuándo");
    const [p] = await q<{ persona: Persona; tipo: Tipo; nombre: string }>(
      oneOf(origen, ["mes", "plantilla"] as const) === "mes"
        ? "SELECT persona, tipo, nombre FROM fin.partidas WHERE id=$1"
        : `SELECT pl.persona, x.tipo, x.nombre FROM fin.plantilla_partidas x
             JOIN fin.plantillas pl ON pl.id=x.plantilla_id WHERE x.id=$1`,
      [id(rowId)],
    );
    if (!p) throw new Error("Partida no encontrada");
    if (p.tipo !== "ahorro" && p.tipo !== "deuda") throw new Error("Solo ahorros y deudas pueden tener meta");
    const meses = (Number(fecha.slice(0, 4)) - new Date().getFullYear()) * 12 + (Number(fecha.slice(5, 7)) - (new Date().getMonth() + 1));
    const horizonte = meses <= 12 ? "corto" : meses <= 36 ? "mediano" : "largo";
    await mutate(
      `WITH o AS (
         INSERT INTO fin.objetivos (persona, nombre, categoria, horizonte, monto_meta, fecha_meta)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id
       ), enPlantillas AS (
         UPDATE fin.plantilla_partidas x SET objetivo_id=o.id FROM o, fin.plantillas pl
          WHERE pl.id=x.plantilla_id AND pl.persona=$1 AND x.tipo=$3 AND x.nombre=$2 AND x.objetivo_id IS NULL
       )
       UPDATE fin.partidas x SET objetivo_id=o.id FROM o
        WHERE x.anio=$7 AND x.mes>0 AND x.persona=$1 AND x.tipo=$3 AND x.nombre=$2 AND x.objetivo_id IS NULL`,
      [p.persona, p.nombre, p.tipo, horizonte, meta, fecha, anioOk(anio)],
    );
  });
}

export async function borrarAporte(rowId: number) {
  return run(async () => {
    await mutate("DELETE FROM fin.objetivo_aportes WHERE id=$1", [id(rowId)]);
  });
}
