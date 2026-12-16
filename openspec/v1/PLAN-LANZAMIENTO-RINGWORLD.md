# Plan hasta el lanzamiento de Ringworld

**Redactado el 25-nov-2026 (día 3), sobre `ESTADO-V1.md` del mismo día. APROBADO por el PO el 25-nov-2026**
(«lo dejamos ya aprobado»), con el reparto de modelos de §0.4. Anotado en `DECISIONES-V1.md`.

**Enmendado el 16-dic-2026 (PO, «APROBADO»): entra la fase 4B, con la API, el MCP y el puente, antes de la carga final, la
seguridad y el piloto.**

Qué añade respecto al §3 del relevo: ordena lo que falta en fases con su puerta de salida, y mete dos fases
que no existían — **pruebas de estrés** y **revisión profunda de ciberseguridad** — como condición de
lanzamiento, no como tarea final. El documento rector sigue siendo el Portal; si este plan choca con él, manda
el Portal.

Sin fechas: no hay infraestructura ni base medida, y una fecha hoy sería inventada. Tallas: **S** (≤2 días),
**M** (≤1 semana), **L** (>1 semana).

---

## 0 · Principios

1. **La seguridad se diseña, no se audita al final.** El modelo de amenazas nace en la fase 1 con los ADR y
   cada change lleva escenarios de abuso. La fase 6 verifica; no descubre el diseño.
2. **Los umbrales se escriben antes de medir**, como `UMBRAL-FABRICA-V1.md`. Un umbral reescrito después de
   ver el resultado no vale.
3. **Nada contra infraestructura de Bearingworld.** Todo ensayo de carga o ataque va contra `ringworld-e2e`
   (o un `ringworld-stress` desechable), nunca contra producción y nunca sin comprobar el ref.
4. **Reparto de modelos** (`CLAUDE.md` §3 y `DECISIONES-V1.md`, 25-nov):

   | Trabajo | Modelo | Fuente |
   |---|---|---|
   | **Coder del arnés** (pantallas de la fase 3) | **DeepSeek-V4.1-Flash** | PO, 25-nov, al aprobar el plan. Cierra el punto 1 de `F-286`; sigue D-A («prefiero seguir con DeepSeek») |
   | **Tests que evalúan al Coder** (contrato en rojo antes del artefacto: Vitest, Playwright, banco SQL) | **Sonnet 5.5** | PO, 25-nov, decisión nueva. Refuerza la regla de que el Coder nunca escribe sus tests |
   | Test-runner del arnés | Sin LLM: ejecuta procesos y lee códigos de salida (`harness/graph/nodes/test_runner.py`) | Sin cambios |
   | Reviewer del arnés | Opus 5.5 | D-B (PO, 25-nov), construido en `93ab462`, apagado por defecto |
   | **Ciberseguridad**: toda la fase 6 interna (6.1–6.6), el modelo de amenazas 1.5 y la revisión del ADR-005 | **Claude Fable 5.2** | PO, 25-nov. El modelo más capaz de Anthropic, al doble de precio que Opus 5.5 ($8/$40 frente a $4/$20 por millón de tokens); poco volumen y el coste del fallo más alto del proyecto |
   | ADR, esquema, RLS, E2EE, VERA (construcción) | Opus 5.5 en el hilo principal, `high`; `xhigh` en criptografía y RLS | D-E (PO, 25-nov) |
   | Changes, escenarios, revisión a mano | Opus 5.5 o Sonnet 5.5, `high` | D-E |
   | Commit y push | `git-ops` (Haiku) | D-E |

   Quien construye no se revisa a sí mismo: Opus 5.5 escribe RLS y criptografía, Fable 5.2 los audita.
   **El Coder nunca escribe los tests que lo evalúan** (`CLAUDE.md` §3).

**Glosario mínimo.** **RLS** (*Row Level Security*, seguridad a nivel de fila): reglas de PostgreSQL que la
base aplica en cada consulta para decidir qué filas puede ver o tocar cada usuario. En Ringworld es lo que
impide que una empresa lea los datos de otra, aunque el cliente web pida lo que no debe.

---

## Fase 0 · Infraestructura — reutiliza la de Bearingworld (PO, 28-nov) — 🟡 bloquea las fases 4 a 7

El PO decidió el 28-nov usar la infraestructura ya construida de Bearingworld en lugar de crear otra
(`DECISIONES-V1.md`). Las antiguas 0.1 (crear proyectos de Supabase) y 0.2 (crear el de Vercel) desaparecen.

| # | Tarea | Quién | Talla |
|---|---|---|---|
| 0.1 | ~~Crear `ringworld-prod` y `ringworld-e2e`~~ Se reutilizan `troxminloxkjwihwfevs` (prod) y `ogdhyzgjjbbikjbkhxmu` (e2e). Queda: confirmar plan de pago con PITR en prod | PO | S |
| 0.2 | ~~Vercel propio~~ Se reutiliza `rin-world-io`. Queda: **plan Pro** antes de tráfico real | PO | S |
| 0.3 | Copiar a los secretos de este repositorio de GitHub los 15 que usa `ci.yml` (`SUPABASE_TOKEN`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_E2E_URL`, `SUPABASE_E2E_PUBLISHABLE_KEY`, `SUPABASE_E2E_SERVICE_KEY`, `VERCEL_NEWACCOUNT_TOKEN`, `DEMO_KEY_SEED`, `E2E_OPERATOR_PASSWORD`, `E2E_ALPHA_EMAIL`, `E2E_ALPHA_ORG`, `E2E_ALPHA_PASSWORD`, `E2E_BETA_EMAIL`, `E2E_BETA_ORG`, `E2E_BETA_PASSWORD`) y el `app/.env` local desde el repositorio congelado de Bearingworld. Después, `RINGWORLD_INFRA=lista` | PO | S |
| 0.4 | ~~Sustituir `RINGWORLD_REF_*_PENDIENTE`~~ **Hecha el 28-nov**: refs reales restaurados y `CLAUDE.md` §10 reescrito | Agente | S |
| 0.5 | Paridad de migraciones de las dos bases contra `0083` y e2e verde desde este repositorio | Agente | S |

Puede correr **en paralelo** a las fases 1 y 2.

**Puerta:** CI completa verde desde este repositorio, incluido el e2e de dos cuentas.

---

## Fase 1 · Diseño: ADR y modelo de amenazas

| # | Tarea | Talla |
|---|---|---|
| 1.1 | ~~**ADR-004 · Hilos y elementos por círculo**~~ **Hecha: ACEPTADO el 25-nov** (`docs/ADR-004_Hilos_por_circulo.md`). Se eligió `circle_id` solo en `threads` (un hilo por pareja y ámbito), no en cada elemento. El coste queda por medir en la fase 3 (umbral en su §9) | M |
| 1.2 | ~~**ADR-005 · Clave por círculo**~~ **Hecha: ACEPTADO el 30-nov, condicionado a la medida 1.3** (`docs/ADR-005_Clave_por_circulo.md`; revisión de seguridad con Opus 5.5, §12). Encargo original: CEK de círculo envuelta para cada miembro (patrón `0023`), un precio cifrado por línea y círculo, recifrado al salir un socio. Incluye a quién se envuelve la clave de un pedido directo con ámbito por usuario (ADR-002 Q-1, incógnita §6) | L |
| 1.3 | ~~**Prototipo de medida del recifrado**~~ **Hecha el 30-nov** (`openspec/v1/medidas/MEDIDA-1.3-recifrado.md`): 15 s de navegador para 500.000 precios; la red y la base se miden en la fase 3. Encargo original: **Prototipo de medida del recifrado** en el navegador con 500.000 líneas (límite de `0002`). Si no cabe en un tiempo razonable, el ADR-005 cambia antes del change (lote en segundo plano, recifrado perezoso…) | M |
| 1.4 | ~~Verificar ADR-003 §6 + §13.1 contra la base hasta `0083` y reestimar~~ **Hecha el 1-dic contra las migraciones** (`openspec/v1/VERIFICACION-ADR003-1.4.md`): fundación ≈ 11–16 semanas, tres preguntas al PO. Falta el catálogo | M |
| 1.5 | ~~**Modelo de amenazas**~~ **Hecha: aceptado el 1-dic** (`openspec/v1/MODELO-AMENAZAS-1.5.md`, Opus 5.5; Fable 5.2 lo repite en la fase 6): 54 amenazas, 27 altas, todas con control asignado tras A-1..A-5 (§6). Encargo original: **Modelo de amenazas (STRIDE) de Ringworld**: activos (precio, cantidad, CEK, claves privadas, adjuntos, metadatos de pedido), actores (socio, ex-socio, miembro con ámbito restringido, admin de empresa, admin de plataforma, servidor curioso, atacante externo, contenido inyectado en VERA), fronteras de confianza. Sale una lista de amenazas con su control y el test que lo demuestra | M |
| 1.6 | ~~**Content-Security-Policy**~~ **Hecha el 1-dic**: política en `app/vercel.json`, prueba `app/src/lib/csp.test.ts` y paso de CI que exige que producción la sirva; probada en local con `app/scripts/servir-con-cabeceras.mjs` (login, fuentes, Argon2 en el worker, Supabase; otro host, bloqueado). Encargo original: **Content-Security-Policy** en `app/vercel.json` (T-01; PO, 1-dic, A-3): `script-src 'self'`, `connect-src` limitado a Supabase y la función `vera`, sin `unsafe-inline`; arreglar lo que rompa (estilos en línea, logo) y prueba de cabeceras contra el despliegue | S |

**Puerta:** dos ADR aceptados por el PO, la medida del recifrado dentro de su umbral y el modelo de amenazas
con cada amenaza alta asignada a un control. **Cumplida el 1-dic** (la 1.6 incluida). Pantallas con sesión y Realtime, sin probar bajo la CSP en local: se ven en producción.

---

## Fase 2 · Especificación (OpenSpec)

| # | Tarea | Talla |
|---|---|---|
| 2.1 | `add-trade-circles`: círculos, admisión por unanimidad, invitación de terceros, contratación por empresa, permiso de mercado para no distribuidores, guardias en los seis puntos, pantalla Socios | L |
| 2.2 | `add-purchase-orders`: D-9 con pedido directo, cuatro estados (En curso, Entregado, Cancelado, Devuelto) y sus transiciones, devolución con adjunto cifrado (D-12), pantalla Pedidos, Panel, VERA solo con metadatos | L |
| 2.3 | **Escenarios de abuso** en ambos changes, sacados del modelo 1.5: ex-socio leyendo hilos o precios, voto de admisión de quien no es ADMIN, carrera Cancelado/Entregado, pedido directo sin precio, VERA pidiendo un precio | M |
| 2.4 | Filas en `trazabilidad.csv` y diseño HTML para el arnés | M |
| 2.5 | Higiene heredada: retirar los `add-*` del MVP, archivar `amend-e2ee-key-verifier`, cerrar o pasar a backlog la 6.1 de `amend-srch01` | S, con visto bueno del PO |
| 2.6 | Decisión del PO: ¿entra en v1 la pantalla del ámbito por usuario (`0019` sin interfaz)? | PO |

**Puerta:** changes validados (`openspec validate`), cada escenario con fila de trazabilidad, cada amenaza
alta con al menos un escenario.

---

## Fase 3 · Construcción

| # | Tarea | Talla |
|---|---|---|
| 3.1 | Migraciones aditivas de círculos y `app.partner_org_ids()`, interruptor apagado | M |
| 3.2 | Marcado por círculo de hilos (ADR-004) y RLS; banco SQL con casos de ex-socio | L |
| 3.3 | Criptografía de círculo (ADR-005) en el cliente; tests de envoltura, recifrado y revocación | L |
| 3.4 | Pedidos: esquema, máquina de estados en la base (no solo en el cliente), adjuntos cifrados | L |
| 3.0 | Pasar el arnés a DeepSeek-V4.1-Flash (`harness/core/llm.py`, nombre de API `deepseek-flash` según `F-286`) y comprobar en `model_served` que contesta ese modelo. **Hecho el 25-nov**; la API devuelve el alias, no la versión (`F-286`) | S |
| 3.5 | Pantallas por el arnés (Socios, Pedidos, Panel): tests de contrato por Sonnet 5.5, Coder DeepSeek-V4.1-Flash, Reviewer Opus 5.5, revisión a mano y commits separados Coder/mano (`CLAUDE.md` §1.6) | L |
| 3.6 | VERA: herramientas de pedidos solo con metadatos; registro de auditoría (`F-257`) **antes** de la primera herramienta que escriba | M |
| 3.7 | RPC `search_catalog` con índice parcial (backlog, `F-253`/`F-274`): se activa si la fase 5 lo confirma | M |

**Puerta:** CI verde, escenarios cubiertos al 100 % en los dos changes nuevos, revisión a mano de cada pantalla.

---

## Fase 4 · Integración y demo interna

Despliegue en e2e y preview, recorrido completo con dos y tres empresas (crear círculo, admitir, pedido
directo, cancelar, entregar, devolver, salir del círculo y comprobar que se pierde el acceso). Prueba del PO.

**Puerta:** el PO recorre el flujo sin intervención de agentes. **Superada el 15-dic-2026** en e2e, desde su localhost
(«Todas las pruebas han sido realizadas y son correctas»).

---

## Fase 4B · Integración: API, MCP y puente (PO, 16-dic-2026)

Entra entre la fase 4 y la 5. **No renumera las demás**, porque «fase 6» se cita en muchos documentos. Decisiones en
`DECISIONES-V1.md` (16-dic) y en ADR-003 §14. **Fuera de este horizonte: los conectores de ERP**, que dependen del ERP
de cada cliente. El puente intercambia ficheros (Excel o CSV) con cualquiera.

| Bloque | Contenido | Puerta: lo que prueba el PO | Talla |
|---|---|---|---|
| **4B.1 Diseño y prototipo** | ADR del puente y del principal técnico, ampliación del modelo de amenazas 1.5, revisión de **Fable 5.2** sobre el diseño, y un prototipo sin instalador que se da de alta, abre una oferta y se revoca | Aprueba un puente de prueba comparando un código; abre una oferta nueva; lo revoca y ya no abre la siguiente | M |
| **4B.2 API y webhooks** | Credenciales por empresa con **límites aplicados en el servidor** (acciones, contrapartes, cantidad, frecuencia), idempotencia en toda escritura, contrato OpenAPI, eventos de consulta y de oferta (hoy la outbox solo cubre pedidos), webhooks firmados y registro de auditoría (`F-257`) | Marca un pedido como entregado dos veces y cuenta una; intenta aceptar una oferta con la credencial y se rechaza; llega el aviso | L |
| **4B.3 MCP remoto** | Catálogo de herramientas sobre esa API, solo con metadatos | Su Claude responde «quién tiene 500 unidades del 6205»; pide un precio y dice que no puede verlo | S |
| **4B.4 Puente** | Claves propias, alta y revocación; carpeta de entrada (stock y tarifa) y de salida (pedidos como fichero); recifrado de la tarifa propia; permiso del proveedor sobre su tarifa; instalador y actualización firmada; aviso de puente caído; diagnóstico sin precios | Deja stock y tarifa en una carpeta y aparecen en la web; acepta una oferta y sale el fichero del pedido | L |
| **4B.5 MCP local** | Leer precios autorizados, preparar y ofertar dentro de límites. **Aceptar lo confirma siempre una persona, fuera del agente** | Su Claude prepara una contraoferta; un mensaje trampa le ordena aceptar y no ocurre nada sin su visto bueno | M |

**Proyección, no compromiso:** unas cinco semanas hasta cerrar 4B.5. Sale de un solo dato (círculos y pedidos se
estimaron en 8–11 semanas y se hicieron en unas dos) y la instalación en equipos reales no se acelera igual. Se
reestima al cerrar 4B.1. Las 9–14 semanas de ADR-003 §9 quedan sin valor.

**4B.1, cerrada el 16-dic:** `docs/ADR-006_Puente_y_principal_tecnico.md` **aceptado por el PO**, `MODELO-AMENAZAS-4B.md` y prototipo en
`prototipos/puente/`, probado por el PO. Dos revisiones de seguridad con Opus 5.5; la de Fable 5.2 queda pendiente por falta de créditos, y el
PO aprobó sin esperarla. El ADR cambia las propuestas 5 (la clave la entrega la dueña) y 10 (Vercel) de esta lista.

**Reestimación al cerrar 4B.1:** de cinco a **seis o siete semanas** hasta cerrar 4B.5. Lo que crece: la 4B.2 pasa de M a **L** (guardias del
hilo, núcleo compartido con la web, disparadores y adaptar el banco SQL) y la 4B.4 suma la firma de lo que emite el puente. Sigue siendo
proyección: no hay ningún bloque de la 4B construido con el que medir. Se vuelve a estimar al cerrar 4B.2.

**4B.2, construida el 17-dic:** migraciones `0111`–`0115`, la API y el enviador de webhooks en `api-publica/` y la pantalla
«Integraciones». La puerta pasa en automático sobre una base desechable (`npm run puerta` en `api-publica/`, también en la CI);
falta que la pruebe el PO. **La API no está publicada:** espera la marca y el dominio, el proyecto de Vercel aparte, la contraseña
de los roles `ringworld_api` y `ringworld_webhooks` y la medida de latencia (pasos en `api-publica/README.md`). La revisión de
Fable 5.2 sigue pendiente.

**Reestimación al cerrar 4B.2:** no se baja la de seis o siete semanas. La 4B.2 se construyó mucho antes de lo proyectado, pero es
trabajo de base y servidor; lo que más pesa de lo que queda es la 4B.4 (instalador, firma y equipos reales), que no se ha medido.

**Lo que 4B.1 tiene que resolver** (comprobado en el código el 16-dic salvo donde dice propuesta):

1. **Qué es el puente en la base.** Todas las tablas de claves apuntan a `members`, que son personas con login, rol y
   una de las 5 plazas. O un miembro de tipo técnico, o una tabla de principales propia.
2. **Con qué identidad entra una credencial.** No puede ser una sesión normal: aceptar una oferta es un `update` de
   `estado_oferta` que hoy puede hacer cualquier `authenticated`, y los tokens OAuth de Supabase dan acceso completo.
3. **Lanzar una consulta sin cifrar.** `create_inquiry` exige contenido cifrado y claves envueltas. Propuesta: desde la
   API y el MCP remoto, solo consultas sin comentario, cuyos datos el servidor ya ve.
4. **Devuelto** exige un adjunto cifrado: no cabe en el MCP remoto, al contrario de lo que dice ADR-003 D-3.
5. **Claves de tarifa.** El puente recibe la clave derivada por empresa (`derivePriceKey`), no la del círculo. Propuesta:
   la entrega el navegador que rota, que ya reparte a todos.
6. **Retirar un puente.** Corte inmediato en el servidor. Propuesta: rotar la clave del círculo solo si hay robo o
   sospecha, porque obliga a recifrar a todas las empresas.
7. **Firmas y huellas.** El contenido va cifrado pero no firmado (ADR-005 Q-4) y las públicas no se verifican (A-1). Hay
   que revisarlo con máquinas que actúan; es condición para que alguna vez acepten solas.
8. **Inyección de instrucciones.** El texto libre de otra empresa llega a un agente con permisos: los límites y el visto
   bueno van fuera del agente.
9. **Conexión del MCP local.** Claude en la web no conecta con servidores locales; la aplicación de escritorio sí. Falta
   decidir cómo llega al puente si está en otro equipo y con qué persona actúa.
10. **Dónde corre la API.** Propuesta: funciones de Supabase tras un dominio propio de API, sin servidor aparte.
11. **Correo operativo con precios** (ADR-003 D-5 nivel 2 y D-8). Propuesta: fuera de este horizonte. Sin decidir.

### En paralelo, sin migraciones nuevas

Dos sesiones no escriben migraciones a la vez.

| # | Tarea | Talla |
|---|---|---|
| P-a | CI de seguridad (6.5): secretos, dependencias, SAST, acciones fijadas por SHA. **Construida el 16-dic** (`.github/workflows/seguridad.yml`); falta proteger los entornos, que necesita a un administrador del repositorio | S |
| P-b | Revisión de permisos de la base contra el catálogo (6.1) | M |
| P-c | **Estrés de lo ya construido**: E1, E2 y E4 de la fase 5, en un proyecto desechable. Antes, umbrales escritos y aprobados (5.1). Si la búsqueda tiene que cambiar (3.7), cambia antes de publicarse en la API | M |
| P-d | Paquete criptográfico compartido (ADR-003 §12.3), con los mismos vectores que el código del que sale | M |

### Lo que tiene que traer el PO, y para cuándo

| Qué | Antes de |
|---|---|
| Respuesta del agente de la propiedad industrial sobre «Ringworld» y compra de `ringworld.es` | Publicar la API (4B.2) |
| Equipo Windows de pruebas | 4B.4 |
| Proveedor de correo (avisos y visto bueno) | 4B.5 |
| Sociedad nueva, cesión del código, firma del instalador (de 1 a 30 días laborables de validación, o más) | El primer cliente real |
| Dos o tres empresas con las que hablar del puente y del cuestionario | Cuanto antes; no bloquea |

**Puerta de la fase:** las cinco puertas pasadas por el PO y los invariantes I-1 a I-5 e I-7 de ADR-003 con su prueba.

---

## Fase 5 · Pruebas de estrés y carga

**Desde el 16-dic va en dos partes.** E1, E2 y E4 se miden ya, en paralelo a la 4B (P-c), porque la API usa esa misma
base. El resto, con E9 a E11, al cerrar la 4B.

Contra `ringworld-e2e` o un proyecto `ringworld-stress` desechable con la misma talla que producción, nunca
contra producción. VERA con el LLM **mockeado** en carga (`CLAUDE.md` §5); solo una tanda corta real para
medir latencia de extremo a extremo.

### 5.1 · Umbrales (se escriben y se aprueban antes de la primera medida)

Fichero `openspec/v1/UMBRAL-ESTRES-RINGWORLD.md`, con objetivo y límite de rechazo para cada fila de 5.2. Punto
de partida a discutir: p95 de lectura < 500 ms, p95 de escritura < 1 s, error < 0,5 %, sin degradación tras
1 h sostenida, búsqueda del lote de 50 en < 5 s (`F-274`).

### 5.2 · Escenarios

| # | Escenario | Herramienta | Qué se mide |
|---|---|---|---|
| E1 | **Búsqueda en dos fases** (`0076`) con catálogos de 100k, 500k y 1M líneas y RLS de socios | k6 contra PostgREST + `EXPLAIN ANALYZE` | p95, planes, coste de `partner_org_ids()` por fila |
| E2 | **Recifrado al salir un socio** con 500k líneas | Playwright con medida en navegador (portátil medio y gama baja) | Tiempo total, memoria, reanudación si se cierra la pestaña |
| E3 | **Hilos en tiempo real**: N empresas × M usuarios con Realtime abierto, ráfagas de mensajes | k6 (WebSocket) | Conexiones simultáneas, latencia de entrega, límites del plan de Supabase |
| E4 | **Pedidos concurrentes**: misma orden cancelada y entregada a la vez, pedido directo masivo | k6 + banco SQL | Que la máquina de estados no deje estados imposibles; bloqueos |
| E5 | **Ingestión por correo** (`INV-04`): ráfaga de correos con xlsx grandes | Script contra la función | Tiempo, memoria de la Edge Function, cola, rechazo correcto |
| E6 | **VERA**: cupo por hora (`0068`) bajo concurrencia, proxy con LLM mockeado | k6 | Que el cupo no se pueda saltar con peticiones paralelas; coste por turno |
| E7 | **Remojo (soak)**: carga mixta realista 1–4 h | k6 | Fugas, crecimiento de conexiones, degradación |
| E8 | **Pico y punto de ruptura**: rampa hasta fallar | k6 | Dónde rompe, cómo rompe (error limpio o cuelgue) y si se recupera |
| E9 | **API**: límites por credencial bajo concurrencia y reintentos con la misma clave de idempotencia | k6 | Que el límite no se salte en paralelo y que N reintentos dejen un solo objeto (I-4) |
| E10 | **Webhooks**: receptor lento, caído o que responde mal | Script | Reintentos, orden, cola y que un receptor no frene a los demás |
| E11 | **Puente**: carga de stock y tarifa grandes, corte de red a mitad y reanudación | Puente real en Windows | Tiempo, memoria y que no queden datos a medias |

### 5.3 · Salida

Informe con cada métrica contra su umbral, cuellos de botella con su arreglo o su riesgo aceptado por el PO, y
la talla de plan de Supabase y Vercel para el piloto. Hallazgos como `F-NNN`.

**Puerta:** todos los umbrales cumplidos o con riesgo aceptado por escrito en `DECISIONES-V1.md`.

---

## Fase 6 · Revisión profunda de ciberseguridad

**Desde el 16-dic, Fable 5.2 entra dos veces**: sobre el diseño, en la 4B.1, y aquí, sobre lo construido. El alcance suma
el 6.8.

Tres capas: revisión interna sistemática (agentes, Opus `xhigh`), herramientas automáticas en CI, y
**pentest externo independiente** de caja gris antes del lanzamiento. Un producto que vende zero-knowledge a
empresas no debería salir solo con auditoría propia.

### 6.1 · Base de datos y autorización

- Inventario completo **contra el catálogo** (`pg_policies`, `pg_proc`, `pg_default_acl`, grants), no contra
  los `.sql` (`F-146`): cada tabla con RLS activa, cada política revisada.
- Matriz de acceso entre inquilinos generada y ejecutada: para cada tabla y cada actor del modelo 1.5, qué
  puede leer y escribir. **Foco: ex-socio, miembro con ámbito restringido, empresa sin permiso de mercado.**
- Funciones `SECURITY DEFINER`: `search_path` fijado, comprobación de llamante, sin SQL dinámico con entrada.
- Privilegios mínimos (`0071`) revisados con las tablas nuevas; `anon` sin acceso a nada de círculos ni pedidos.
- `get_advisors` de Supabase (seguridad y rendimiento) a cero o justificado.

### 6.2 · Criptografía (E2EE)

- Revisión de ADR-001, ADR-005 y su implementación (la del ADR-005 la hizo Opus 5.5 el 30-nov por falta de créditos de Fable; **Fable 5.2 la repite aquí**, PO 30-nov, `ADR-005` §12): primitivas, IV/nonce únicos, envoltura de claves,
  derivación de la frase, verificador (`0053`).
- **Revocación real al salir un socio**: qué conserva el ex-socio (lo ya descargado no se puede borrar:
  dejarlo escrito como riesgo aceptado) y que nada nuevo le llegue.
- Que ningún campo comercial ni adjunto llegue en claro al servidor, a logs, a Sentry ni a VERA: prueba que
  intercepta todo el tráfico de un recorrido completo y busca los valores en claro.
- Evaluar `F-269` §2 (`begin_key_recovery` sin prueba de la frase), hoy en backlog «después del arranque»:
  el PO decide si el lanzamiento con terceros es ese arranque.

### 6.3 · Aplicación web y Edge Functions

- OWASP ASVS nivel 2 como lista de comprobación; OWASP Top 10 para la API.
- **Cabeceras**: hoy `app/vercel.json` solo pone `X-Robots-Tag`. Faltan CSP estricta (sin `unsafe-inline`),
  HSTS, `frame-ancestors`/`X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`.
  Con E2EE en el navegador, un XSS lee las claves: la CSP es control crítico, no adorno.
- Las siete Edge Functions (`vera`, `ingest-email`, `register-*`, `accept-invitation`, `access-request`,
  `ban-revoked-member`): autenticación, CORS, validación de entrada, límites de tamaño, mensajes de error sin
  datos internos, cupos por IP y por organización.
- `ingest-email`: suplantación de remitente (SPF/DKIM/DMARC), xlsx maliciosos (bombas zip, fórmulas,
  entidades externas), tamaño.
- Adjuntos cifrados: tamaño máximo, tipos, que el almacenamiento no sea público.
- Auth de Supabase: MFA obligatoria para ADMIN de empresa y de plataforma, política de contraseñas, protección
  de contraseñas filtradas, caducidad de sesión, enlaces de invitación de un solo uso y con caducidad.

### 6.4 · VERA (riesgo #1 y LLM)

- **Inyección de instrucciones** desde datos de otras empresas (descripciones de inventario, mensajes, foro)
  que vuelven en las herramientas: batería adversaria de prompts.
- Que VERA no pueda obtener ni deducir precio, transporte, plazo ni adjuntos (ADR-003 D-6) por ninguna
  herramienta, y que no invente datos (`CLAUDE.md` §7).
- Que la clave del modelo no llega al navegador y que el proxy no sirve como relé abierto.
- Registro de auditoría de acciones de VERA (`F-257`) operativo.

### 6.5 · Cadena de suministro y CI

- Añadir a la CI: escaneo de secretos (gitleaks sobre todo el historial), dependencias (`npm audit` /
  osv-scanner, `pip-audit` para el arnés), SAST (CodeQL o Semgrep), Dependabot.
- Acciones de GitHub fijadas por SHA; permisos mínimos del `GITHUB_TOKEN`; entornos protegidos para los
  despliegues.
- SBOM del build de producción.

### 6.6 · Operación, datos y cumplimiento

- **Lanzamiento con terceros = disparador de `F-067`**: quitar `VITE_DEMO_KEY_SEED` del entorno de
  producción (backlog). Sin cuentas de demo en producción.
- Copias: PITR activo y **una restauración ensayada**, no solo configurada.
- Registro y alertas: accesos denegados por RLS, picos de error, uso anómalo de VERA, intentos de recuperación
  de clave. Plan de respuesta a incidentes con responsables y notificación de brechas en 72 h (RGPD art. 33).
- RGPD: registro de actividades, contrato de encargo con cada cliente, lista de subencargados (Supabase,
  Vercel, Anthropic, AWS SES), política de privacidad, y EIPD si el análisis lo pide.
- Salida abrupta del ADMIN (backlog, ADR-002 §10): llevar a la interfaz la recomendación de dos ADMIN
  «antes de abrir el registro a terceros», que es este momento.

### 6.7 · Pentest externo

Empresa independiente, caja gris, con cuentas de tres empresas y dos círculos sobre `ringworld-e2e` sembrado.
Alcance: web, API, Edge Functions, MCP, puente e instalador, RLS entre inquilinos, E2EE y VERA. Reprueba de los hallazgos
corregidos. Conviene buscar la empresa ya: su agenda decide la fecha.

### 6.8 · API, MCP y puente

- Credenciales: alcance, revocación, que ninguna permita aceptar ni llegue a la base como una sesión normal.
- Webhooks: firma, repetición y que la dirección del cliente no sirva para alcanzar redes internas.
- Puente: custodia de la clave privada en el equipo, robo, revocación, y el canal de actualización (quien lo controle
  llega a las claves de todos los clientes).
- Agentes: batería de inyección de instrucciones con texto de otra empresa, y que el visto bueno no se pueda saltar.
- Tarifas: que un puente no obtenga ni la clave ni las filas de un proveedor que no lo autorizó.

**Puerta:** cero hallazgos críticos o altos abiertos (internos y externos); medios con plan o riesgo aceptado
por el PO por escrito; CI de seguridad en verde y bloqueante.

---

## Fase 7 · Piloto y lanzamiento

| # | Tarea |
|---|---|
| 7.1 | PRD de Ringworld v0.1, cuestionario del piloto, ERP de las empresas del primer círculo (incógnitas §6). **PRD y cuestionario en borrador el 3-dic** (`PRD-RINGWORLD-v0.1.md`, `CUESTIONARIO-PILOTO.md`), pendientes del PO; el ERP llega con las respuestas del piloto |
| 7.2 | Marca y dominio comprobados (EUIPO, OEPM, clases 9, 35, 42) y decisión de marca en el contenido (`CLAUDE.md` §1.2). **Comprobación hecha el 3-dic** (`MARCA-Y-DOMINIOS.md`): RINGWORLD registrada en la EUIPO por MGM en las clases 9 y 41; `ringworld.es` parece libre. **Decidido el 4-dic: «Ringworld» y `ringworld.es`.** El 16-dic se leyó la ficha de la EUIPO: la marca de MGM cubre películas, DVD y televisión, no software. Faltan la consulta al agente, la compra y cambiar «Bearingworld.io» en pantalla |
| 7.3 | **Sociedad nueva** (PO, 16-dic), requisito del primer cliente real: constitución, cesión escrita del código, quién responde de los datos que comparten base con Bearingworld y si se separan antes del piloto, titularidad de la marca, el dominio y las cuentas (Vercel, AWS, Azure) y firma del instalador (PO con asesor) |
| 7.4 | Revisión de idioma de las pantallas heredadas para mercado español |
| 7.5 | Piloto con un círculo real, monitorización reforzada dos semanas |
| 7.6 | **Go/no-go** con la lista de abajo |
| 7.7 | Quién atiende un puente caído y si se cobra aparte (pospuesto por el PO el 16-dic; antes del primer cliente real) |

### Lista de go/no-go

- [ ] Fases 0 a 4B cerradas con su puerta.
- [ ] Umbrales de estrés cumplidos o riesgos aceptados por escrito.
- [ ] Sin hallazgos de seguridad críticos o altos abiertos; pentest externo reprobado.
- [ ] Restauración de copia ensayada; alertas y plan de incidentes probados.
- [ ] `VITE_DEMO_KEY_SEED` fuera de producción; MFA en cuentas ADMIN.
- [ ] Sociedad nueva constituida, con el código cedido por escrito y el instalador firmado a su nombre.
- [ ] Soporte del puente decidido (7.7).
- [ ] Documentación RGPD firmada con el cliente piloto.
- [ ] Plan de pago de Supabase y Vercel acorde a la fase 5.

---

## Dependencias y paralelismo

```
Fase 0 (PO) ───────────────────────────────┐
Fase 1 ─► Fase 2 ─► Fase 3 ─► Fase 4 ─► 4B.1 ─► 4B.2 ─► 4B.3 ─► 4B.4 ─► 4B.5 ─► Fase 5 ─┐
                                        │                                        └─► Fase 6 ─┴─► Fase 7
                                        └─► P-a, P-b, P-c, P-d en paralelo (sin migraciones nuevas)
```

## Lo que queda por decidir (PO)

*Resueltos el 25-nov:* aprobación del plan, Fable 5.2 para ciberseguridad, Coder DeepSeek-V4.1-Flash, tests
por Sonnet 5.5.

1. Cómo se leen las medidas del arnés antes y después del cambio a V4.1 (`F-286`, punto 2).
2. Crear la infraestructura de la fase 0 y su plan de pago.
3. Si la pantalla del ámbito por usuario entra en v1 (2.6).
4. Presupuesto y proveedor del pentest externo (6.7).
5. Si el lanzamiento a terceros es el «arranque» que dispara `F-269` §2.
6. Visto bueno a la higiene de OpenSpec (2.5).
7. *(16-dic)* Si el correo operativo con precios (ADR-003 D-5 nivel 2 y D-8) queda fuera de este horizonte, como se propone.
8. *(16-dic)* Soporte del puente y su precio (7.7), antes del primer cliente real.
