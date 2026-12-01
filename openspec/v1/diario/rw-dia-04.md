# Ringworld · días 4 a 7 · 28-nov a 1-dic-2026

Una sesión larga, del 28-nov al 1-dic. Cierra la **fase 1** del plan de lanzamiento
(`PLAN-LANZAMIENTO-RINGWORLD.md`): dos ADR aceptados, la medida del recifrado dentro de su umbral, el modelo
de amenazas con un control para cada amenaza alta, y la CSP en producción.

## Infraestructura (28 y 29-nov)

- **28-nov:** el PO decide que Ringworld use toda la infraestructura de Bearingworld sin duplicarla:
  - las dos bases de Supabase pasan a Ringworld;
  - el repositorio de Bearingworld se congela en `1752bc1`;
  - las migraciones son libres en las dos bases.
  Commit `06f9325`.
- **29-nov:** el token de Vercel no llega al proyecto `rin-world-io` del equipo `ring-world`. La app se despliega
  en el equipo `rin-world-io` de nortexsys, proyecto `ringworld`, en `https://ringworld.vercel.app` (`c530e91`,
  `9021f82`). Con los secretos en GitHub y `RINGWORLD_INFRA=lista`, la CI corre entera y en verde.
- **Supabase Auth:** se revisaron las URL de redirección. La app solo usa `signInWithPassword` y
  `updateUser({password})`, así que no hace falta cambiar nada (`5321ff6`).

## ADR-005, clave por círculo (30-nov)

- El borrador (`8e1384c`) lo acepta el PO con las cinco respuestas, condicionado a la revisión de seguridad y a
  la medida 1.3 (`b3bed22`).
- **La revisión la hace Opus 5.5, no Fable 5.2.** Fable devolvió 429 por falta de créditos. No se cambió de
  modelo sin preguntar: el PO decidió Opus ahora y que Fable la repita en la fase 6.
- La revisión dejó diez hallazgos, que dieron la v2 (`eedfb10`) y dos preguntas nuevas:
  - Q-4: sin firmas en v1;
  - Q-6: rotación cada 90 días.
  El PO acepta las dos (`d8032e7`).
- **Medida 1.3** (`92c1033`): 500.000 precios se recifran en unos 15 s de navegador, unas 40 veces por debajo
  del umbral de 10 minutos.
  - **Sin medir:** la red y la base (unos 146 MB de subida), que van a la fase 3.
  - **Sin medir:** el bloqueo de pantalla, porque el panel del navegador estaba oculto y Chrome limita los
    fotogramas.

## Tarea 1.4 (1-dic)

ADR-003 §6 y §13.1 se contrastaron con las migraciones `0001`–`0083` (`946f007`):
- El bus de eventos y los webhooks no existen.
- El principal técnico choca con `members`.
- `billing_accounts` no sirve para la suspensión por círculo.

**El catálogo no se pudo leer:** las herramientas de Supabase están desactivadas en los conectores del PO.

El PO acepta P-1, P-2 y P-3 (`5087bee`). La fundación queda en unas 10–14 semanas.

## Tarea 1.5, modelo de amenazas (1-dic)

- Lo hizo Opus 5.5, con un agente que no diseñó el sistema; Fable lo repite en la fase 6. Salen 54 amenazas,
  27 de ellas altas (`c77f2d4`).
- **Una corrección al ADR-005:** su §8 decía que un servidor solo no puede falsificar un precio, pero sí puede
  devolver uno anterior (T-13).
- **Respuestas del PO** (`679e668`):
  - **A-1, opción 2:** T-02 se declara riesgo de v1, sin huellas. T-03 se cierra para empresas: la clave del
    círculo solo se entrega con el voto de admisión.
  - **A-2:** comprobar en el pedido directo que el precio es el último escrito.
  - **A-3:** CSP.
  - **A-4:** guardar el autor de cada cambio.
  - **A-5:** `org_public_keys` queda abierta hasta el permiso de mercado.

## Tarea 1.6, CSP (1-dic)

Política en `app/vercel.json`, con su prueba `csp.test.ts`, un paso de CI que compara la cabecera servida en
producción y un servidor local con las mismas cabeceras (`fbf514a`).

- **Comprobado en local con la CSP activa:** el login, las fuentes, Argon2 en su worker y Supabase funcionan, y
  una conexión a otro dominio queda bloqueada.
- **Comprobado en producción:** la CI salió verde y `curl` devuelve la cabecera.
- **Sin probar bajo la CSP:** las pantallas con sesión iniciada y Realtime.

En `app/` faltaba `node_modules`; se instaló con `npm ci`.
