# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 13 de Ringworld · 6-dic-2026, noche.** La 4.2 (ámbito de los hilos) cerrada del todo salvo la C5 del PO:
solo lectura sin acciones de negociación, e2e con un círculo ACTIVO y las cuatro comprobaciones del arnés en verde.
Siguiente: 4.3. Historia: `diario/rw-dia-11.md` (la mañana, en `rw-dia-10.md`).

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Las dos bases están en la `0094`** | `supabase_migrations.schema_migrations` por el MCP (6-dic, 18:50 UTC) | 95 en cada una; `0093_estado_de_escritura_del_hilo` y `0094_estado_de_escritura_en_lote` en las dos |
| **`0093` y `0094` aplicadas como en el repo** | Catálogo de las dos bases (6-dic) | `thread_write_state(uuid)` y `thread_write_states(uuid[])`: `security definer`, `search_path` fijado, anon sin EXECUTE, authenticated sí |
| **Paridad de migraciones** | Job de la CI en `fc01238` (6-dic) | Repo, producción y e2e coinciden |
| **El banco SQL pasa entero, con el 21** | `supabase/tests/run.sh` (6-dic) | ESQUEMA VERDE y CATÁLOGO VERDE |
| **Cliente** | `tsc` y `vitest run` (6-dic, tras la revisión) | 3.386 en verde |
| **e2e completa con la 4.2** | `run-e2e-against-e2e-project.mjs` sin plazo (6-dic, 18:08–18:23 UTC) | 216 de 216 en 15,0 min (`F-297`) |
| **e2e con un círculo ACTIVO** | `thread-scope-circulo.spec.ts` sola (6-dic, 20:35 UTC) y limpieza por el MCP | 4 de 4; sin círculos ni hilos de círculo de prueba en la base |
| **Las cuatro comprobaciones del arnés sobre `13151f1`** | Nodo de checks con `HARNESS_PLAZO_COMANDO=1800`, base libre (6-dic, noche) | 4/4 en verde en 18,7 min (`F-297`) |
| **CI y despliegue de `f845f86`** | `gh run` (6-dic, 20:22 UTC, Playwright relanzado tras pisarse con la C2 local) | Todos los jobs en verde, desplegado |
| **CI y despliegue de `fc01238`** | `gh run` y `curl` del bundle de `ringworld.vercel.app` (6-dic) | Todos los jobs en verde; el bundle contiene «Cerrado por salida del círculo», «Filtrar hilos por ámbito» y `thread_write_states` |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con tres cuentas (ALPHA, BETA, GAMMA). Corre en `troxminloxkjwihwfevs`.
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **`add-trade-circles`** (`openspec/changes/add-trade-circles/tasks.md`):
  - **Base**: `0084`–`0094`. Bancos `15`–`21`. Cada migración lleva sus decisiones de detalle para Fable.
  - **Cliente**: 2.1–2.3 hechas (cifrado de precios, llavero, reparto, rotación, recifrado).
  - **Pantallas**: 4.1 Socios hecha y aprobada (C5, 6-dic). **4.2 hecha, C5 pendiente**: ámbito y «Solo lectura»
    en la lista, filtro por ámbito, selector en el hilo (Mercado, círculos compartidos e hilos existentes; un ámbito
    sin hilo nace con el primer mensaje), aviso de solo lectura sin campo de escribir. 4.3–4.4 pendientes.
  - **4.2, cerrada después**: en solo lectura no se ofrecen las acciones de negociación (`f845f86`); e2e de un
    círculo ACTIVO (`thread-scope-circulo.spec.ts`). La consulta «solo socios» eligiendo círculo
    (`circle-thread-scope#3`) pasa a su propia tarea, la **4.6**.
  - **Avisos de círculo**: 7.1–7.3 hechas; 7.4, el correo, bloqueada por `F-223` (sin proveedor).
  - Lado de la aplicación que la base ya espera y nadie llama: `access-request` debe insertar `org_kind` y llamar a
    `attach_circle_invitation` (4.4).
- **`add-purchase-orders`**: sin empezar; su numeración choca otra vez (§5).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`: SOC-01, INV-08, PED-01, PED-02 y los
  complementos `-C`. Son contrato; se regeneran con `_generar.py`. Ningún HTML nuevo reutiliza un id del MVP.
- **Fundación reestimada**: ≈ 10–14 semanas (P-1..P-3, 1-dic).

## 3 · Qué toca, en este orden

1. **C5 de la 4.2** (PO): se ve en producción con CIRCULO-1 (Ibéricos y Nordwälz al día). Lo que se aprueba es
   `13151f1` + `fc01238` + `f845f86` y las decisiones de detalle de la tarea 4.2.
2. **4.3 tarifas en INV-08** y **4.4 registro y panel del operador**: contrato en rojo (Sonnet 5.5) y Coder. La 4.3
   tiene que usar los lotes del cliente (`F-290`).
3. **Decidir el plazo o el alcance de C2 en el arnés** (`F-297`) antes de la próxima corrida: con 900 s la suite e2e
   completa ya no cabe; hasta decidir, `HARNESS_PLAZO_COMANDO=1800` y `--plazo 2400`. No empujar con una C2 en marcha:
   la CI y el arnés se pisan en la base de e2e.
4. **Renumerar `add-purchase-orders`** antes de empezarlo (§5).
5. **Corregir ADR-003 §13.3** para que diga lo que manda ADR-005 Q-5: cada empresa recifra lo suyo.
6. **Probar bajo la CSP un evento de Realtime entrante de otra empresa y una descarga por `blob:`** (el PO entra con
   dos sesiones).
7. **Sigue esperando al PO**: el círculo piloto, el precio del complemento, el foro en los círculos, el agente de la
   propiedad industrial, la compra del dominio y el proveedor de correo (7.4).

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El localhost del PO apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción.
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`).
- **Una suspendida por impago no vota, no propone y no cuenta para la unanimidad** (PO, 6-dic). Que no proponga es
  lectura de Claude Code, anotada como tal.
- **Avisos de círculo**: ADMIN de las empresas del hecho; el voto, «X ha votado» sin el sentido; dentro de Socios
  ahora, por correo cuando haya proveedor (PO, 5-dic).
- **Medida 1.8 aceptada con TARIFA a +67 % del mercado** (PO, 4-dic). El umbral no se reescribe.
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Un stock y una tarifa por círculo** (PO, 2-dic); **INV-08** sin «copiar de otro círculo» (PO, 2-dic); **la orden
  de compra se adjunta en la ficha del pedido** (PO, 3-dic); **INV-07 no se aplica entre socias** (1-dic); **el pedido
  es registro fiscal** (`add-purchase-orders` Q-1, Q-6).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Ciberseguridad con Fable 5.2**: ADR-005 §14, el modelo de amenazas y las decisiones de detalle de `0084`–`0092`
  van a la fase 6.
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`**; el conector de claude.ai, inactivo (`F-289`).
- **Commits por `git-ops`**; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Fable 5.2 sin créditos**: la fase 6 lo necesita, también para ADR-005 §14 (`F-288`) | PO |
| 🟡 | **`add-purchase-orders` reservaba `0089`–`0091` y el banco 18**; de la `0089` a la `0094` y los bancos 18–21 son ya de los círculos. Pasa a **`0095`–`0097` y bancos 22–24** en su `design.md`, `tasks.md` y `trazabilidad.csv` | Agente, antes de empezarlo |
| 🟡 | **`F-297`**: el arnés corta la suite e2e completa a los 900 s y ya tarda 15,0 min; además la C2 y la CI se pisan en la base de e2e | Agente, con decisión del PO si cambia lo que mide C2 |
| 🟡 | **`F-293`**: la RLS de la `0084` deja leer el sentido de los votos abiertos a las socias activas; la pantalla no lo pide | Agente con Fable (fase 6) |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido; la corrida no lo detecta. Mitigado con la opción de la app que mantiene el equipo despierto | Agente |
| 🟡 | ADR-003 §13.3 dice que recifra «el siguiente socio que entre»; ADR-005 Q-5, que cada empresa lo suyo. Manda ADR-005 | Agente |
| 🟡 | `F-290`: falta que la 4.3 use los lotes del cliente | Agente |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Cómo se ve la 4.2 a ojos del PO con CIRCULO-1**: la e2e recorre un círculo de prueba, pero nadie ha mirado en
  pantalla un hilo de CIRCULO-1 ni el aviso de solo lectura contra los aprobados.
- **Si `thread_write_states` aguanta una lista llena** sin empeorar la lista de hilos: llama a `thread_write_state`
  fila a fila, como mucho 30 por página; no se ha medido.
- **Si las decisiones de detalle de `0084`–`0094`, la enmienda §14 de ADR-005 y el contrato de la 2.1 aguantan una
  revisión de seguridad**: los escribió Opus. Van a Fable 5.2 (fase 6).
- **Si la clave de CIRCULO-1 se genera y reparte bien en producción**: `key_rotation_pending` sigue a `true` y
  ninguna socia ha abierto todavía la tarifa (4.3).
- **Cuánto tarda con TARIFA la búsqueda en modo «contiene» o solo por marca** en producción real (unos 3 s en e2e).
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si enseñarle el fichero actual al Coder sería mejor que escribir lo arreglado en la tarea** (`F-296`).
- **Si los trabajos de `pg_cron` de los círculos (vencimientos, rotación, cierre de votaciones tras una suspensión)
  hacen lo que deben** en una base real: el banco llama a las funciones, no espera a la hora.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si con la CSP llega un evento de Realtime de otra empresa y funcionan las descargas por `blob:`**.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»**, ni si `ringworld.es` está libre de verdad.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas**: SOC-01, 3 intentos y 6,7 % tocado a mano; SOC-01-AVISOS,
  1 intento y nada tocado; MSG-AMBITO, 3 intentos (escalado solo por el plazo; recomprobado en verde, `F-297`) y nada tocado
  (`harness-review.csv`). Tres puntos no son una serie (`UMBRAL-FABRICA-V1.md`).

---

*Día 13 de Ringworld · 6-dic-2026, noche (`date -u`: Sun Dec 6 20:43 UTC 2026). Comprobado el 6-dic contra el
catálogo y las migraciones de las dos bases, el banco SQL, Vitest, la e2e completa y la del círculo, el arnés, la CI
y el bundle de producción · Dirección Técnica, Nortex Systems*
