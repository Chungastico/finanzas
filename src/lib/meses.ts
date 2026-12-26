import "server-only";
import { pool, q } from "./db";

const COINCIDE = "x.tipo=b.tipo AND lower(trim(x.nombre))=lower(trim(b.nombre))";

/**
 * Inicia el mes con la plantilla por defecto de cada bolsillo que aún no lo tenga iniciado.
 * Es un solo statement y fin.meses tiene llave única: repetirlo o llamarlo a la vez no duplica nada.
 * `soloConMontos` evita copiar una plantilla que todavía no se ha llenado.
 */
export async function copiarPorDefecto(anio: number, mes: number, soloConMontos: boolean) {
  await q(
    `WITH ini AS (
       INSERT INTO fin.meses (anio, mes, persona, plantilla_id)
       SELECT $1, $2, pl.persona, pl.id FROM fin.plantillas pl
        WHERE pl.es_default AND (NOT $3::boolean OR EXISTS (
          SELECT 1 FROM fin.plantilla_partidas b WHERE b.plantilla_id=pl.id AND b.estimado > 0))
       ON CONFLICT DO NOTHING RETURNING persona, plantilla_id
     )
     INSERT INTO fin.partidas (anio, mes, persona, tipo, nombre, estimado, objetivo_id, orden, de_plantilla)
     SELECT $1, $2, ini.persona, b.tipo, b.nombre, b.estimado, b.objetivo_id, b.orden, true
       FROM ini JOIN fin.plantilla_partidas b ON b.plantilla_id=ini.plantilla_id
      WHERE NOT EXISTS (
        SELECT 1 FROM fin.partidas x WHERE x.anio=$1 AND x.mes=$2 AND x.persona=ini.persona AND ${COINCIDE})`,
    [anio, mes, soloConMontos],
  );
}

/** El mes en curso se inicia solo al abrir la app; los demás se inician a mano. */
export async function asegurarMesActual(anio: number, mes: number) {
  const hoy = new Date();
  if (anio === hoy.getFullYear() && mes === hoy.getMonth() + 1) await copiarPorDefecto(anio, mes, true);
}

/**
 * Aplica una plantilla a un mes: actualiza los montos planeados, agrega lo que falte y quita lo que vino
 * de otra plantilla y sigue sin usarse. Lo registrado y lo agregado a mano se conserva.
 */
export async function aplicarPlantillaAMes(anio: number, mes: number, plantillaId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [pl] } = await client.query("SELECT persona FROM fin.plantillas WHERE id=$1", [plantillaId]);
    if (!pl) throw new Error("Plantilla no encontrada");
    const params = [anio, mes, pl.persona, plantillaId];
    await client.query(
      `INSERT INTO fin.meses (anio, mes, persona, plantilla_id) VALUES ($1,$2,$3,$4)
       ON CONFLICT (anio, mes, persona) DO UPDATE SET plantilla_id=EXCLUDED.plantilla_id`,
      params,
    );
    await client.query(
      `DELETE FROM fin.partidas x
        WHERE x.anio=$1 AND x.mes=$2 AND x.persona=$3 AND x.de_plantilla AND x.real IS NULL
          AND NOT EXISTS (SELECT 1 FROM fin.plantilla_partidas b WHERE b.plantilla_id=$4 AND ${COINCIDE})
          AND NOT (x.tipo='gasto_variable' AND EXISTS (
            SELECT 1 FROM fin.movimientos m
             WHERE m.persona=x.persona AND lower(trim(m.categoria))=lower(trim(x.nombre))
               AND m.fecha >= make_date($1,$2,1) AND m.fecha < make_date($1,$2,1) + interval '1 month'))`,
      params,
    );
    await client.query(
      `UPDATE fin.partidas x SET estimado=b.estimado, objetivo_id=COALESCE(x.objetivo_id, b.objetivo_id)
         FROM fin.plantilla_partidas b
        WHERE x.anio=$1 AND x.mes=$2 AND x.persona=$3 AND b.plantilla_id=$4 AND ${COINCIDE}`,
      params,
    );
    await client.query(
      `INSERT INTO fin.partidas (anio, mes, persona, tipo, nombre, estimado, objetivo_id, orden, de_plantilla)
       SELECT $1, $2, $3, b.tipo, b.nombre, b.estimado, b.objetivo_id, b.orden, true FROM fin.plantilla_partidas b
        WHERE b.plantilla_id=$4 AND NOT EXISTS (
          SELECT 1 FROM fin.partidas x WHERE x.anio=$1 AND x.mes=$2 AND x.persona=$3 AND ${COINCIDE})`,
      params,
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
