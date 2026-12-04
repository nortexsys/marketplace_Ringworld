# Ringworld · día 11 · 4-dic-2026

Una sesión larga (Opus 5.5). Empieza leyendo el relevo; el PO da por decididos sus pendientes (`49ee934`) y pide
completar la `0086`, la `0087` y la `0088`, después la 1.7 y la 1.8, la `0089`, la 2.1 y la 2.2.

## Lo hecho

- **`0086` hilos por círculo** (`7339b97`), **`0087` invitación de terceros** (`bdf68bf`) y **`0088` clave y tarifa
  por círculo** (`60aface`). Cada una con su banco en rojo sin ella y en verde con ella (`16`, `15b`, `17`), aplicada
  en las dos bases por `database/migrations`, catálogo leído y paridad en verde. Las decisiones de detalle, en su
  cabecera, para Fable.
- **1.7, T-22** (`48b2e9d`): tres reglas nuevas en `06_privilegios_asserts.sql` sobre el esquema `app` (K, L y M),
  cada una con su cebo, y comprobadas contra el catálogo de las dos bases.
- **1.8, la medida** (`843ebd2`, `MEDIDA-1.8-circulos.md`), con los umbrales escritos antes de medir:
  - A (ADR-004 §9): el hilo de 1.000 cumple; la lista de hilos, no (+38–43 % en p95).
  - B (500.000 líneas): mercado y TODO, unos 0,5 s; TARIFA no terminaba en 120 s.
  - Causa de B: con RLS, `like` no es *leakproof* y no llega al índice; la búsqueda recorría todo lo visible y la
    rama TARIFA llamaba por fila a una función SECURITY DEFINER que recalculaba los círculos. Causa de A: funciones
    `language sql` que se replanifican en cada consulta y un `BitmapAnd` inútil.
- **`0089` rendimiento** (`71a345b`): `starts_with` (*leakproof*) para el prefijo, EXISTS sobre `circle_prices` por
  su clave, `circle_read_ids()` en plpgsql y el predicado del hilo en `CASE`. Banco `18_rendimiento_circulos.sql`.
  Medida antes de aplicarla, dentro de una transacción deshecha: A cumple; B, mercado 41 ms, TODO 40, TARIFA 68 de
  p95. TARIFA queda a +67 % del mercado y el PO lo acepta (`b8e30b3`, `DECISIONES-V1.md`; `F-292` cerrado).
- **2.1, contrato en rojo** (`10a61bd`): Opus fija la API de `circle-crypto.ts` y `circle-prices.ts`; Sonnet 5.5
  escribe 92 casos y los vectores con `node:crypto`. Tres huecos del contrato los decide Opus y Sonnet los convierte
  en tests (contexto que no casa con la CK, errores de la base, subida vacía).
- **2.2, el código** (`54c1579`): `crypto.ts` con `info` y AAD (los hilos dan los mismos bytes), `circle-crypto.ts`
  con un SHA-256 síncrono y `circle-prices.ts`. Los 92 en verde a la primera, sin tocar los tests; suite entera,
  `tsc` y build en verde.

## Errores propios

- **La primera tanda de la medida A coincidió con la CI** del push de la `0088`: los `alter policy` de la medida
  bloquearon la puerta de Playwright (26 fallos, un interbloqueo). Datos descartados, lanzadores con guarda de CI,
  `F-291`.
- **`coalesce(circle_id = any (lista), circle_id is null)`** parecía equivalente al predicado del hilo y no lo es:
  con la lista vacía, `null = any ('{}')` es `false` y escondía los hilos de mercado a quien no está en ningún
  círculo. Lo cazó `01_schema_smoke.sql` antes de llegar a ninguna base. Se escribió con `CASE`.
- **`replaceAll` de JavaScript interpreta `$$`** en la cadena de reemplazo: la `0089` metida en la medida salía rota.
  Se pasó a función de reemplazo.
- **La `0089` ocupó un número que `add-purchase-orders` tenía reservado** (y el banco 18). Queda en el relevo como
  deuda: renumerar ese change antes de empezarlo.

## Cierre

Comprobado al cerrar: paridad (90 migraciones en cada base, 89 ficheros), producción responde con la app. El CI de
`54c1579` seguía en marcha.
