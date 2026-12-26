# Finanzas

Presupuesto del hogar para Gabriel y Mel. Next.js 16 (App Router) + Postgres en Neon.

## Cómo funciona

- **Gabriel** y **Mel** manejan sus finanzas por separado: ingresos, ahorros, gastos fijos, gastos variables, deudas y un **aporte al hogar**.
- El **Hogar** es el fondo común. Sus ingresos son los aportes de los dos y tiene sus propios gastos, ahorros, provisiones y objetivos. Lo que sobra cada mes se acumula como **saldo libre del fondo**.
- **Cuenta del hogar** (Dashboard) muestra cuánto debería haber en el banco: lo apartado más lo libre. **Cuadrar con el banco** anota la diferencia con el saldo real como gasto sin identificar.
- Las cuentas empiezan en **octubre de 2026** (`INICIO` en `src/lib/types.ts`). Los meses anteriores están bloqueados y no suman, aunque sus datos se conservan.
- **Resumen** consolida los tres bolsillos sin contar los aportes dos veces (son dinero que pasa de un bolsillo a otro).

Lógica heredada del Excel original:

- **Plantillas**: cómo debería ser un mes ("Mes normal", "Diciembre"…). Cada bolsillo tiene las suyas y una por defecto, que se copia sola al empezar el mes en curso. Cambiarla no altera los meses ya iniciados.
- **Análisis mensual**: donde se registra y se revisa el mes. Lo fijo se confirma con un toque; los gastos, ingresos extra y usos de provisión se anotan con **Registrar**. Se puede cambiar la plantilla de un mes sin perder lo registrado.
- **Por colocar** = ingresos − (ahorros + provisiones + aportes + gastos + deudas).
- **Gastos variables**: el real es la suma de los movimientos del mes.
- **Provisiones**: dinero apartado para gastos anuales. Mensual = (meta − monto inicial) ÷ 12.
- **Objetivos**: metas con fecha, prioridad y estrategia. Los ahorros y deudas de las plantillas se vinculan a un objetivo y su avance sube solo.

## Desarrollo

```bash
npm install
cp .env.example .env        # pon tu DATABASE_URL de Neon
npm run db:migrate          # crea o actualiza el esquema "fin" (se puede repetir)
npm run dev
```

## Deploy en Vercel

1. Importa este repositorio en Vercel (framework: Next.js; sin configuración extra).
2. En **Settings → Environment Variables** agrega `DATABASE_URL` con la cadena de conexión *pooled* de Neon.
3. Deploy. El esquema ya debe existir en la base (`npm run db:migrate` desde tu máquina, **antes** de desplegar una versión que cambie `db/schema.sql`).

> ⚠️ La app **todavía no tiene autenticación**: cualquiera con la URL puede ver y editar los datos.
> Hasta agregar Clerk, protege el deploy con **Vercel → Settings → Deployment Protection**.

## Estructura

- `db/schema.sql` — tablas en el esquema `fin` · `db/migrate.mjs` aplica el esquema
- `src/lib/data.ts` — consultas · `src/lib/actions.ts` — Server Actions (guardar/editar)
- `src/lib/meses.ts` — inicio de mes y aplicación de plantillas
- `src/lib/calc.ts` — cálculos (totales, por colocar, proyección de objetivos)
- `src/app/(app)/` — páginas: dashboard, análisis, movimientos, plantillas, objetivos
