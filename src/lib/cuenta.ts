import "server-only";
import type { PoolClient } from "pg";
import { pool } from "./db";
import { INICIO, INICIO_FECHA, type CuentaHogar } from "./types";

export const SIN_IDENTIFICAR = "Gasto sin identificar";
const INGRESO_SIN_IDENTIFICAR = "Ingreso sin identificar";
const centavos = (n: number) => Math.round(n * 100) / 100;

/**
 * Dinero que debería haber en la cuenta del Hogar desde el inicio (acumula entre años).
 * Lo apartado en provisiones y ahorros sigue en la cuenta: solo sale lo gastado, lo pagado y lo usado de provisiones.
 * monto_inicial cuenta solo en el primer año; después sería dinero ya contado.
 */
export async function getCuentaHogar(db: Pick<PoolClient, "query"> = pool): Promise<CuentaHogar> {
  const desde = INICIO.anio * 12 + INICIO.mes;
  const { rows: [m] } = await db.query(
    `SELECT
       (SELECT COALESCE(SUM(real),0) FROM fin.partidas WHERE mes>0 AND anio*12+mes >= $1
          AND (tipo='aporte' OR (persona='hogar' AND tipo='ingreso')))::float AS entro,
       (SELECT COALESCE(SUM(real),0) FROM fin.partidas WHERE mes>0 AND anio*12+mes >= $1
          AND persona='hogar' AND tipo IN ('gasto_fijo','deuda'))::float AS pagado,
       (SELECT COALESCE(SUM(real),0) FROM fin.partidas WHERE mes>0 AND anio*12+mes >= $1
          AND persona='hogar' AND tipo='ahorro')::float AS ahorro,
       (SELECT COALESCE(SUM(cantidad),0) FROM fin.movimientos WHERE persona='hogar' AND fecha >= $2::date)::float AS gastado`,
    [desde, INICIO_FECHA],
  );
  const { rows: prov } = await db.query(
    `SELECT pv.nombre,
            SUM(CASE WHEN pv.anio=$2 THEN pv.monto_inicial ELSE 0 END)::float AS inicial,
            SUM((SELECT COALESCE(SUM(a.real),0) FROM fin.provision_aportes a WHERE a.provision_id=pv.id AND pv.anio*12+a.mes >= $1))::float AS puesto,
            SUM((SELECT COALESCE(SUM(u.cantidad),0) FROM fin.provision_usos u WHERE u.provision_id=pv.id))::float AS usado
       FROM fin.provisiones pv WHERE pv.persona='hogar' GROUP BY pv.nombre ORDER BY min(pv.orden), pv.nombre`,
    [desde, INICIO.anio],
  );
  const apartados = prov
    .map((p) => ({ nombre: p.nombre as string, monto: centavos(p.inicial + p.puesto - p.usado) }))
    .concat({ nombre: "Ahorros", monto: centavos(m.ahorro) })
    .filter((p) => p.monto !== 0);
  const inicial = prov.reduce((s, p) => s + p.inicial, 0), usado = prov.reduce((s, p) => s + p.usado, 0);
  const total = centavos(m.entro + inicial - m.pagado - m.gastado - usado);
  return { total, apartados, libre: centavos(total - apartados.reduce((s, p) => s + p.monto, 0)) };
}

/**
 * Ajusta los registros al saldo real del banco. Si falta dinero, anota un gasto sin identificar.
 * Si sobra, primero descuenta gastos sin identificar anteriores (ya se supo en qué fueron) y el resto entra como ingreso.
 */
export async function cuadrarCuentaHogar(saldo: number, visto: number, fecha: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Dos cuadres a la vez anotarían la misma diferencia dos veces
    await client.query("SELECT pg_advisory_xact_lock(hashtext('fin.cuadre_hogar'))");
    const { total } = await getCuentaHogar(client);
    if (centavos(total - visto) !== 0) throw new Error("Los registros cambiaron. Recarga la página y vuelve a cuadrar");
    const falta = centavos(total - saldo);
    const nota = `Cuadre con el banco: debía haber $${total.toFixed(2)}, había $${saldo.toFixed(2)}`;
    if (falta > 0) {
      await client.query(
        "INSERT INTO fin.movimientos (persona, fecha, categoria, cantidad, notas) VALUES ('hogar',$1,$2,$3,$4)",
        [fecha, SIN_IDENTIFICAR, falta, nota],
      );
    } else if (falta < 0) {
      let sobra = -falta;
      const { rows } = await client.query(
        `SELECT id, cantidad FROM fin.movimientos
          WHERE persona='hogar' AND categoria=$1 AND cantidad > 0 AND fecha >= $2::date ORDER BY fecha DESC, id DESC FOR UPDATE`,
        [SIN_IDENTIFICAR, INICIO_FECHA],
      );
      for (const r of rows) {
        if (sobra <= 0) break;
        const quita = Math.min(sobra, Number(r.cantidad));
        if (quita === Number(r.cantidad)) await client.query("DELETE FROM fin.movimientos WHERE id=$1", [r.id]);
        else await client.query("UPDATE fin.movimientos SET cantidad=cantidad-$2 WHERE id=$1", [r.id, quita]);
        sobra = centavos(sobra - quita);
      }
      if (sobra > 0) {
        await client.query(
          "INSERT INTO fin.partidas (anio, mes, persona, tipo, nombre, real, orden) VALUES ($1,$2,'hogar','ingreso',$3,$4,999)",
          [Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)), INGRESO_SIN_IDENTIFICAR, sobra],
        );
      }
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
