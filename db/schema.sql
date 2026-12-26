-- Finanzas v2 — la lógica del presupuesto (plan vs real, por colocar, provisiones)
-- con dueño por registro y objetivos estratégicos.
-- persona: 'gabriel' | 'mel' | 'hogar'
--   Gabriel y Mel manejan sus finanzas individuales y cada uno aporta al fondo del Hogar
--   (tipo 'aporte'). Los ingresos del Hogar son esos aportes.
-- Todas las tablas viven en el esquema "fin".
-- partidas.mes = 1..12. Las filas con mes = 0 son el antiguo "Plan base": ya no se usan, se copiaron
-- a fin.plantillas y se conservan solo como respaldo.

CREATE SCHEMA IF NOT EXISTS fin;

CREATE TABLE IF NOT EXISTS fin.objetivos (
  id            serial PRIMARY KEY,
  persona       text NOT NULL CHECK (persona IN ('gabriel','mel','hogar')),
  nombre        text NOT NULL,
  categoria     text NOT NULL DEFAULT 'ahorro' CHECK (categoria IN ('ahorro','deuda','inversion','compra','fondo','otro')),
  horizonte     text NOT NULL DEFAULT 'mediano' CHECK (horizonte IN ('corto','mediano','largo')),
  prioridad     int  NOT NULL DEFAULT 2 CHECK (prioridad BETWEEN 1 AND 3),
  monto_meta    numeric(14,2) NOT NULL DEFAULT 0,
  monto_inicial numeric(14,2) NOT NULL DEFAULT 0,
  fecha_meta    date,
  estrategia    text,
  estado        text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','pausado','logrado')),
  creado        timestamptz NOT NULL DEFAULT now()
);

-- Aportes extra a un objetivo (además de las partidas de ahorro/deuda vinculadas)
CREATE TABLE IF NOT EXISTS fin.objetivo_aportes (
  id          serial PRIMARY KEY,
  objetivo_id int NOT NULL REFERENCES fin.objetivos(id) ON DELETE CASCADE,
  fecha       date NOT NULL DEFAULT CURRENT_DATE,
  monto       numeric(14,2) NOT NULL,
  nota        text
);

CREATE TABLE IF NOT EXISTS fin.partidas (
  id          serial PRIMARY KEY,
  anio        int  NOT NULL,
  mes         int  NOT NULL CHECK (mes BETWEEN 0 AND 12),
  persona     text NOT NULL CHECK (persona IN ('gabriel','mel','hogar')),
  tipo        text NOT NULL CHECK (tipo IN ('ingreso','aporte','ahorro','gasto_fijo','gasto_variable','deuda')),
  nombre      text NOT NULL,
  estimado    numeric(14,2),
  real        numeric(14,2),              -- en gasto_variable se calcula desde movimientos
  objetivo_id int REFERENCES fin.objetivos(id) ON DELETE SET NULL,
  orden       int  NOT NULL DEFAULT 0,
  -- el aporte al hogar solo lo hacen Gabriel o Mel
  CHECK (tipo <> 'aporte' OR persona <> 'hogar')
);
CREATE INDEX IF NOT EXISTS partidas_anio_mes ON fin.partidas (anio, mes);

-- Movimientos de gasto variable ("tracker de gastos")
CREATE TABLE IF NOT EXISTS fin.movimientos (
  id        serial PRIMARY KEY,
  persona   text NOT NULL CHECK (persona IN ('gabriel','mel','hogar')),
  fecha     date NOT NULL,
  categoria text NOT NULL,
  cantidad  numeric(14,2) NOT NULL,
  notas     text
);
CREATE INDEX IF NOT EXISTS movimientos_fecha ON fin.movimientos (fecha);

CREATE TABLE IF NOT EXISTS fin.provisiones (
  id            serial PRIMARY KEY,
  anio          int  NOT NULL,
  persona       text NOT NULL CHECK (persona IN ('gabriel','mel','hogar')),
  nombre        text NOT NULL,
  meta_anual    numeric(14,2) NOT NULL DEFAULT 0,
  monto_inicial numeric(14,2) NOT NULL DEFAULT 0,
  orden         int  NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fin.provision_aportes (
  provision_id int NOT NULL REFERENCES fin.provisiones(id) ON DELETE CASCADE,
  mes          int NOT NULL CHECK (mes BETWEEN 1 AND 12),
  real         numeric(14,2),
  PRIMARY KEY (provision_id, mes)
);

CREATE TABLE IF NOT EXISTS fin.provision_usos (
  id           serial PRIMARY KEY,
  provision_id int NOT NULL REFERENCES fin.provisiones(id) ON DELETE CASCADE,
  cantidad     numeric(14,2),
  fecha        date,
  notas        text
);

-- Plantillas: cómo debería ser un mes. Cada bolsillo tiene las suyas y una por defecto.
-- El bloque corre una sola vez (cuando la tabla aún no existe) y convierte el antiguo plan base.
DO $$
BEGIN
  IF to_regclass('fin.plantillas') IS NOT NULL THEN RETURN; END IF;

  CREATE TABLE fin.plantillas (
    id         serial PRIMARY KEY,
    persona    text NOT NULL CHECK (persona IN ('gabriel','mel','hogar')),
    nombre     text NOT NULL,
    es_default boolean NOT NULL DEFAULT false,
    creado     timestamptz NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX plantillas_nombre ON fin.plantillas (persona, lower(nombre));
  CREATE UNIQUE INDEX plantillas_default ON fin.plantillas (persona) WHERE es_default;

  CREATE TABLE fin.plantilla_partidas (
    id           serial PRIMARY KEY,
    plantilla_id int  NOT NULL REFERENCES fin.plantillas(id) ON DELETE CASCADE,
    tipo         text NOT NULL CHECK (tipo IN ('ingreso','aporte','ahorro','gasto_fijo','gasto_variable','deuda')),
    nombre       text NOT NULL,
    estimado     numeric(14,2),
    objetivo_id  int REFERENCES fin.objetivos(id) ON DELETE SET NULL,
    orden        int  NOT NULL DEFAULT 0
  );
  CREATE INDEX plantilla_partidas_plantilla ON fin.plantilla_partidas (plantilla_id);

  -- Meses ya iniciados por bolsillo y con qué plantilla
  CREATE TABLE fin.meses (
    anio         int  NOT NULL,
    mes          int  NOT NULL CHECK (mes BETWEEN 1 AND 12),
    persona      text NOT NULL CHECK (persona IN ('gabriel','mel','hogar')),
    plantilla_id int REFERENCES fin.plantillas(id) ON DELETE SET NULL,
    iniciado     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (anio, mes, persona)
  );

  -- true = la fila vino de una plantilla (al cambiar de plantilla se puede quitar si no tiene nada registrado)
  ALTER TABLE fin.partidas ADD COLUMN de_plantilla boolean NOT NULL DEFAULT false;

  -- Plan base más reciente -> "Mes normal" (por defecto); los de años anteriores conservan su año
  INSERT INTO fin.plantillas (persona, nombre, es_default)
  SELECT persona, CASE WHEN r = 1 THEN 'Mes normal' ELSE 'Mes normal ' || anio END, r = 1
    FROM (SELECT persona, anio, row_number() OVER (PARTITION BY persona ORDER BY anio DESC) AS r
            FROM fin.partidas WHERE mes = 0 GROUP BY persona, anio) x;

  INSERT INTO fin.plantilla_partidas (plantilla_id, tipo, nombre, estimado, objetivo_id, orden)
  SELECT pl.id, b.tipo, b.nombre, b.estimado, b.objetivo_id, b.orden
    FROM fin.partidas b
    JOIN (SELECT persona, max(anio) AS ultimo FROM fin.partidas WHERE mes = 0 GROUP BY persona) u ON u.persona = b.persona
    JOIN fin.plantillas pl ON pl.persona = b.persona
         AND pl.nombre = CASE WHEN b.anio = u.ultimo THEN 'Mes normal' ELSE 'Mes normal ' || b.anio END
   WHERE b.mes = 0
   ORDER BY b.orden, b.id;

  -- Los meses que ya tienen datos quedan como iniciados: no se les agrega nada solo
  INSERT INTO fin.meses (anio, mes, persona)
  SELECT DISTINCT anio, mes, persona FROM fin.partidas WHERE mes > 0;
END $$;
