# Ringworld · días 14 y 15 · 6-dic noche a 9-dic-2026

Una sesión de Opus 5.5 con un encargo del PO: «construye 4.3 y 4.4» (`add-trade-circles`). Las dos hechas, con la C5
pendiente del PO y una pieza de la 4.3 pendiente de su decisión.

## Lo hecho

- **4.3 · INV-08 Precios para socios.** Precondición a mano (`1754e7a`: `0095 own_tariff_rows` y
  `ingest_events.price_columns_discarded`, banco 22, `lib/partner-prices.ts`, montaje, botón en INV-01 y descarte del
  precio en INV-03 e INV-04). Contrato de Sonnet 5.5 (`d843913`: 93 de unidad, 4 e2e). Coder (`21d817b`, ESCALADO en 3
  intentos, 0,158 $). Revisión a mano (`1df5c3a`): **ninguna línea del Coder tocada**; se arregló el contrato.
- **4.4 · registro y panel del operador.** Precondición a mano (`a7acde3`: `lib/operator-circles.ts`, `access-request`
  con `org_kind` y `attach_circle_invitation`, REG-00, ADMIN-01 y ADMIN-02). Contrato de Sonnet 5.5 (`b02f445`: 57 de
  unidad, 7 e2e). Coder (`5dfaac0`, intento 2). Revisión a mano (`d2f0432`): una línea, `背景:` por `background:`.
- **El arnés**, tres arreglos: C4 ya no confunde un `data-testid` con un `import` (`716488c`, F-298); al vencer el plazo
  se mata el árbol de procesos (`360de5e`, F-300); Playwright se niega a correr contra producción (`716488c`, F-299).
- CI verde en `360de5e`, Playwright y los dos despliegues incluidos.

## Lo que se aprende

- **Los tres rojos de INV-08 no eran del Coder** (F-298). C1 cayó por el contrato en rojo de OPER-CIRCULOS, que se
  commiteó antes de correr INV-08: con `test:arnes` corriendo todos los unitarios, dos contratos en rojo a la vez
  hacen imposible un verde. C2, por un fixture sin `circle_formation_acceptances`. C4, por un falso positivo del
  detector. Su artefacto era 4/4.
- **Un `npx playwright test` a secas sembró la demo en producción** (F-299). `app/.env` apunta a
  `troxminloxkjwihwfevs`; la siembra y el reposo corrieron allí y pararon en la comprobación final. Producción es aún la
  demo heredada (14 organizaciones, ninguna nueva desde el 10-oct), y lo escrito es la siembra. Ya no puede pasar.
- **El plazo de F-297 no cortaba nada en Windows** (F-300): OPER-CIRCULOS se quedó 9 h colgada con la suite e2e
  fallando a un test por minuto. Por qué fallaba entera aquella noche no se sabe: tras reponer la demo de e2e, su spec
  pasa sola.
- DeepSeek escribió una propiedad CSS en chino (`背景:`): ningún check la caza, porque un CSS inválido no rompe ni tsc
  ni Vitest ni el e2e. Solo la vio la revisión a mano.

## Pendiente del PO

- Nada de la 4.3 ni de la 4.4: las dos cerradas (ver abajo).

## Cierre de la 4.3 (8-dic)

El PO: «el Editar de INV-08 lo cubre, 4.3 cerrada». El precio por círculo de la ficha de la línea queda cubierto por
INV-08 e INV-01 sigue sin cambios. Es también la C5 de INV-08.

## C5 de la 4.4 (9-dic)

El PO: «Approve C5», a la pregunta de si aprobaba la C5 de la 4.4 con los HTML del MVP como referencia. 4.4 cerrada.

## C1 del arnés (9-dic)

El PO elige que C1 corra solo los unitarios de la tarea («Solo unitarios tarea»). Cierra F-298: un contrato en rojo de
otra tarea ya no tumba C1. Lo de al lado lo siguen mirando el typecheck, la suite e2e entera de C2 y la CI.

## Lo siguiente del estado (9-dic)

- **`add-purchase-orders` renumerado**: migraciones `0089`–`0091` pasan a `0096`–`0098` y los bancos 18–20 a 23–25, en
  `design.md`, `tasks.md` y `trazabilidad.csv`. Ninguna otra referencia en el repositorio.
- **ADR-003 corregido** en §13.3 y en la fila de §13 sobre el precio del inventario: tras una salida cada empresa recifra
  solo lo suyo (ADR-005 D-6, Q-5), hoy al abrir «Precios para socios»; al entrar una empresa no se rota (D-7).
- **CSP con Realtime entrante y descarga `blob:`**: build contra e2e servida con las cabeceras de `vercel.json` (solo
  cambia el host de Supabase) y un `report-uri`. Beta envía un mensaje y Alpha lo recibe sin recargar; «Exportar
  resumen» de SRCH-02 descarga su CSV. Cero violaciones. La prueba fue temporal y no se commitea.
- La siembra de e2e no se reponía (`demo:reset:e2e-project`: «Nordwälz Lager (2)»); la reposición del propio Playwright
  sí pasó, y el reposo al terminar la dejó congelada.

## Decisiones del PO sobre sus pendientes (9-dic)

Claude Code le dio el detalle de cada pendiente y el PO respondió de una vez:

- El piloto: «no tengo empresas con que probar, es ya un tema comercial»; «El piloto no puede paralizar el resto de
  los desarrollos».
- El correo: «dejalo en pendiente. Pasaré a un agente específico la aplicacion heztner».
- La marca, el dominio y el precio de Círculos: son suyos y no paralizan nada.
- El foro: «No quiero foro para un circulo. los foros se apagan para todos menos para MERCADO». Al anotarlo se vio
  que la Q-1 de `add-trade-circles` (sin permiso de mercado no hay foro) no tiene guardia ni en la base ni en el
  cliente: pasa a ser lo primero de §3.
- Fable 5.2: entra cuando existan la API, el MCP y el puente; si hace falta otra revisión de seguridad, Opus 5.5.
  Claude Code la recomienda antes de meter datos reales (`0084`–`0095`); queda la pregunta al PO.
- El tema jurídico, mucho más adelante.

## Migración 0096: los hallazgos de la revisión de seguridad (9-dic)

El PO eligió para F-301 «Solo invitar con el círculo activo». Banco `23_revision_seguridad_circulos.sql` primero, en
rojo en su primera aserción (F-303); después la `0096`, que parte de la última definición de cada función (`0087`,
`0092`) y cambia solo lo necesario: invitar y canjear exigen círculo ACTIVO e invitante al día, `circle_admit_invited`
pierde la rama de fundadora y comprueba que quien firmó sigue siendo ADMIN, `circle_close_motions` gana un segundo
argumento para que la caducidad no cierre expulsiones, y la política de votos de admisión excluye a la candidata.

Cayó el `15b`, que invitaba desde Sur (en formación): ahora comprueba que eso falla. En el cliente, `invitableCircles`
filtra por círculo ACTIVO, mi empresa ACTIVA y sin impago; no se apoyó en `canPropose` porque las vistas a mano de los
tests de pantalla no lo traen coherente. El contrato de SOC-01 (`PartnersDialogs.test.tsx` y `e2e/partners.spec.ts`)
se adaptó a mano, con nota: el e2e ya no puede invitar desde su círculo, que no sale de FORMANDOSE por la UI.

Aplicada en e2e (Socios y operador: 18 verdes, 1 saltado) y en producción, que no tenía ninguna invitación de círculo.
Mismo `md5(prosrc)` en las dos; paridad correcta. `add-purchase-orders` pasa a `0097`–`0099` y bancos 24–26.

## Migración 0097: el foro solo para el MERCADO (9-dic)

«Pues sigue»: lo siguiente del estado. En el catálogo de e2e ninguna de las diez políticas del foro miraba
`market_access`; las vistas son `security_invoker` y `forum_create_thread` no es definer, así que basta con las
políticas. De paso se comprobó que el cliente no puede darse el permiso: `market_access` tiene UPDATE de columna para
`authenticated`, pero `guard_organization_columns` lo rechaza.

Banco `24_foro_solo_mercado.sql` en rojo (la socia sin mercado veía 45 filas del foro); la `0097` crea
`app.is_market_member()` y la pone en las diez políticas; verde, con los rechazos por RLS. Cliente: el perfil trae
`market_access` en la misma consulta, `hasForum` y `showsNavItem` esconden «Foros» en las dos navegaciones, y
`navigate` no entra en el foro sin permiso (tampoco si lo pide VERA). Pruebas nuevas en
`session.foro-mercado.test.tsx`. Ninguna empresa de las dos bases estaba sin mercado. e2e del foro y Socios: 28 verdes.

Lo publicado por una empresa a la que después se le retira el permiso sigue visible para el mercado, con su nombre:
lo elegí sin preguntar y el PO lo confirmó («Dejarlo visible»). `add-purchase-orders` pasa a `0098`–`0100` y bancos 25–27.

## 4.6: la consulta sobre una línea «solo socios» (9-dic)

«Sí, sigue». La base ya aceptaba la consulta en un círculo (`create_circle_inquiry`, banco 16) y la rechazaba en el
mercado; faltaba la pantalla. El mapa del flujo dio dos cosas: ninguna consulta de SRCH-01 traía `partners_only` (las
líneas «solo socios» de un socio salían y, al consultarlas, la base respondía «ya no está publicada»), y «Crear
consulta» en un hilo de círculo iba por `create_inquiry`, de mercado. Además, `partners_only` no basta para saber si
una línea admite mercado: cuentan `market_inventory_hidden`, `market_access`, `inventory_scope` y la tarifa.

Por eso la `0098` crea `inquiry_scopes`, invoker, que pregunta a las mismas funciones que usan las dos RPC de consulta
(banco 25 en rojo y después verde; la primera versión pasaba los argumentos de `thread_scope_writable` en otro orden y
el banco lo cazó). Capa de datos (`lib/inquiry-scopes.ts`, `sendInquiries` con círculo) y montaje a mano; contrato de
Sonnet 5.5 (35 unitarios y un e2e con dos círculos reales); el Coder escribió la insignia y el diálogo, verde en dos
intentos por 0,019 USD. El artefacto no necesitó retoque de comportamiento. En la suite completa falló una vez
`AppSettingsNav.test.tsx` y sola pasa tres de tres: es inestable bajo carga, no de esta tarea.

## C5 de SRCH-CIRCULO (11-dic)

El PO revisó en localhost (base de producción) las partes A–E: marcar «solo socios» desde INV-08, la insignia en
SRCH-01, la consulta directa con un solo círculo compartido, el diálogo con dos y «Crear consulta» desde el hilo
del círculo. Todo aprobado. Para el diálogo hizo falta un segundo círculo entre ALPHA y BETA: con su permiso expreso
se creó en producción «Círculo C5 · Norte» (ALPHA, BETA y Levante, ACTIVO directo como en los e2e) y, aprobada la
C5, se borró con su hilo y la consulta de prueba; `CIRCULO-1` intacto. La línea `30205` y la `22208` de Nordwälz
quedan marcadas «solo socios» por el PO.

Pregunta del PO durante la revisión: el precio que BETA puso a la 6208-2RS en `CIRCULO-1` no lo ve ALPHA. Está bien
guardado (`circle_prices`, clave vigente); la vista del comprador («Precio de socio» y «Pedir») es
`direct-order-entry` de `add-purchase-orders`, aún sin empezar.
