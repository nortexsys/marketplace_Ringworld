# Umbral de la fábrica — el criterio de cierre del H1

> **Escrito ANTES de medir nada.** 11-sep-2026, con el corpus en seis tareas, sin una sola
> línea escrita de las tres pantallas de la prueba y sin sus tareas. Las tres se confirmaron
> ese mismo día, también antes de correr nada (§1). Los dos commits —el del umbral y el de
> la confirmación— son anteriores a la primera corrida, y esa precedencia es comprobable con
> `git log`. **Un umbral escrito después de ver el resultado no es un umbral: es una
> justificación.**

> **Por qué existe este fichero.** El plan V1 v2.3 pone el H1 en la semana 3 con este
> criterio: *«Tres pantallas construidas y aceptadas, con su coste y su tiempo por pantalla
> registrados. A partir de aquí el plan deja de estimar y empieza a extrapolar»*. Y su tabla
> de riesgos añade la condición que este documento cumple: *«La fábrica de pantallas no
> rinde | MEDIO | Se pone a prueba en la semana tres con tres pantallas reales y **umbral
> escrito de antemano**»*. El umbral no existía. Ahora existe, y con él el H1 pasa a ser una
> medición con un sí y un no, en vez de una impresión.

---

## 1 · Qué se mide, y sobre qué

La unidad es **una pantalla**, y una pantalla son cuatro cosas, en este orden:

1. Su capa de datos, **escrita a mano y entregada**, no solo declarada. Es la práctica que
   ya siguen las seis tareas del corpus (`_nota_data_layer` de `SRCH-01.json`) y la que hace
   que el generador no toque criptografía (Plan §4.3).
2. Su **tarea en formato fijo**, que pasa `--seco` sin error.
3. Sus **tests de aceptación**, escritos antes de que el Coder vea la tarea y que el Coder
   no ve.
4. Una **corrida del arnés** y su **revisión humana**.

### Las tres pantallas se eligen antes, y se escriben aquí

**Regla, no preferencia.** Las tres se nombran en este fichero **antes** de la primera
corrida, y cumplen las tres condiciones siguientes:

- Son pantallas **pendientes para V1**: de las 24 que el Plan §3.2 deja sin construir. No
  vale remedir una de las siete del MVP: sobre corpus conocido la fábrica ya se sabe que
  rinde, y eso no es lo que el H1 pregunta.
- Son de **tres módulos distintos**. Tres pantallas del mismo módulo comparten capa de
  datos, vocabulario y forma, y medirían una sola cosa tres veces.
- Tienen **diseño aprobado y spec escrita** en `openspec/design-gui/specs y html
  aprobados/`.

**CONFIRMADAS POR EL PO EL 11-SEP-2026, antes de la primera corrida.** Son estas tres, y
no se cambian a partir de aquí:

| Pantalla | Módulo | Spec | Qué le hace falta a su capa de datos |
|---|---|---|---|
| **`DIR-01`** · Directorio de Organizaciones | 04 · Mensajería/Directorio | 167 líneas | ⚠ **Corregido el 11-sep, al escribir su capa de datos: NO corría sobre `organizations` tal como estaba.** Dos de las cinco columnas de su tabla —Teléfono y Email— no existían en el esquema. Las añade `0027`, con sus dos `CHECK` y metidas en `app.guard_organization_columns`, porque una columna nueva no entra sola en ese guardia y nacía editable por cualquier ADMIN. Sigue siendo la más barata de las tres —dos columnas frente a un módulo de foro sin una sola tabla— pero **no era gratis, y la frase anterior se escribió mirando las columnas de la tabla sin cruzarlas con las que la spec pinta**. Su forma —tabla con filtros, orden por cabecera y paginación— sí es la de `SRCH-01` e `INV-01`: **es la única comparable con algo ya medido** |
| **`ADMIN-01`** · Panel de Aprobación del Operador | 01 · Alta de empresas | 187 líneas | Campos nuevos. La tabla de solicitudes pide más de lo que `organizations` guarda hoy: `status` existe, el resto de la solicitud no |
| **`FORO-01`** · Lista de Categorías del Foro | 08 · Foro | 154 líneas | Tablas nuevas enteras: el foro **no tiene ni una** en las 26 migraciones. Es además la única parte no cifrada del producto, así que no arrastra ninguna decisión de criptografía |

**La mezcla es deliberada, y el PO la eligió sabiendo lo que cuesta.** Una pantalla sobre
esquema existente, una con campos nuevos y una con tablas nuevas. Si las tres corrieran
sobre lo que ya existe, la fábrica se mediría en su caso más cómodo y el número no se
parecería al trabajo real de las 24 pantallas que quedan. Eso alarga el paso 2 de §7, y ese
alargamiento **es el precio de que la cifra sirva para extrapolar**, que es lo único que el
H1 existe para conseguir.

**Y por qué NO están las tres que se propusieron primero, que es parte del registro.**
`REG-07` se cayó al leer su spec: es *Generación de Claves y Almacenamiento de Backup*, o
sea criptografía, y el Plan §4.3 tiene decidido que el generador no la toca — medir la
fábrica con ella habría medido otra cosa, y se propuso sin haber leído la spec. `INV-02`
(procesamiento y mapeo de columnas con confirmación humana) se cayó por el motivo
contrario: es de las pantallas más complejas del producto y mediría el techo, no la media.

---

## 2 · Qué cuenta como «construida y aceptada»

| Puerta | Quién la da | Dónde queda registrada |
|---|---|---|
| C1 a C4 | El arnés | Una fila en `harness-metrics.csv`, con coste, minutos e intentos |
| C5 · aceptación | **El PO, a mano** | Una fila en `harness-review.csv`, con la corrección humana medida y el veredicto en `nota` |

**C5 no se deduce de C1–C4.** Las 143 filas del CSV terminan hoy con la nota *«C5 lo da el
PO»* y en ninguna consta que se haya dado: por eso el H1 sigue abierto aunque haya siete
pantallas medidas. Una pantalla verde que el PO no ha mirado **no cuenta** para este hito.

---

## 3 · Las ocho cifras, y de dónde sale cada umbral

Ninguna cifra de esta tabla es redonda por gusto. Cada una dice de dónde sale, y las que
salen de un juicio y no de un dato lo declaran.

| # | Cifra | Umbral | De dónde sale | Qué decide |
|---|---|---|---|---|
| 1 | Pantallas aceptadas | **3 de 3** | El criterio literal del H1 | Si el hito se cierra |
| 2 | Corridas sin escalada | **3 de 3** | El arnés escala al humano al tercer intento sin verde | Si la fábrica **produce** o solo **asiste** |
| 3 | Verdes limpias al primer intento | **≥ 2 de 3** | Las series 17 y 18 dieron 5/5 y 4/5 con `n=5`, pero **sobre corpus conocido**; sobre pantalla nueva se exige menos a propósito | Si el coste por pantalla es estable o depende de la suerte |
| 4 | Corrección humana | **Mediana ≤ 10 %** de las líneas del artefacto, y **ninguna > 25 %** | Los **dos únicos** puntos válidos tras arreglar el bucle: VND-01 `+0/−0` (0 %) y LOGIN-01 `+8/−2` sobre 241 (4,1 %). El 10 % deja aire para una pantalla más dura; el 25 % es el punto en que revisar cuesta más que escribir, y **eso es juicio, no medida** | Si la revisión de una persona escala a 24 pantallas |
| 5 | Ficheros sin tocar en la revisión | **≥ la mitad**, en cada una de las tres | En el MVP fue de 0 de 4 (MSG-01, bucle roto) a 4 de 4 (VND-01, bucle arreglado) | Lo mismo que la 4, por otra vía: mide dispersión, no volumen |
| 6 | Coste del generador | **≤ 0,25 $** por pantalla aceptada, reintentos incluidos | El MVP entero costó 0,41 $ para siete pantallas (0,06 $ cada una). El tope es cuatro veces eso | **Nada.** Es el nodo barato y se sabe. Se registra para no perder la serie |
| 7 | Coste de orquestación | **Mediana ≤ 50 $** de coste-sombra por pantalla, **ninguna > 100 $** | El plan estima 1.500–4.500 € para TODA la orquestación de V1 y llama a esa cifra su estimación menos firme. Punto medio 3.000 € ≈ 3.300 $; un tercio para la fábrica ≈ 1.100 $ entre 24 pantallas ≈ 46 $ | **Esta es la cifra que importa.** Si se pasa, la partida de modelos del plan no se sostiene y hay que rehacerla antes de la semana 6 |
| 8 | Tiempo de reloj | **≤ 1 jornada** por pantalla, de tarea validada a C5 dada | El propio plan fija el límite de cuatro agentes porque *«cuatro es aproximadamente lo que una persona puede revisar bien en un día»*. Una pantalla por jornada es ese techo con cuatro veces de margen | Si las 21 semanas se sostienen |

> **El tiempo se mide sin las esperas del PO.** El reloj para cuando la pantalla queda lista
> para C5 y arranca otra vez cuando el PO responde. Medir la agenda de una persona como si
> fuera rendimiento de la fábrica mezcla dos cosas que se arreglan de maneras distintas.

---

## 4 · La regla de decisión

Se evalúa **una sola vez**, con las tres pantallas terminadas, y el resultado se escribe en
`ESTADO-V1.md` §1 con las ocho cifras al lado. Los tres veredictos son los tres escenarios
de calendario del propio plan, para que la medición decida algo y no solo informe:

| Veredicto | Condición | Consecuencia en el plan |
|---|---|---|
| **La fábrica rinde** | Las ocho cifras dentro de umbral | Escenario favorable, 18 semanas. La corriente B se abre con cuatro agentes |
| **Funciona con supervisión** | Las tres aceptadas, pero falla la 3, la 4 o la 5 sin pasar de `mediana 25 %` ni de una escalada | Escenario base, 21 semanas. La corriente B se abre con **dos** agentes, no cuatro, y se remide al llegar a seis pantallas |
| **No rinde** | Menos de tres aceptadas, o mediana de corrección > 25 %, o dos escaladas o más, o la cifra 7 por encima de 100 $ de mediana | Escenario adverso, 30 semanas. Las pantallas se construyen asistidas a mano y **el plan se rehace antes de la semana 6**, que es cuando se contrata la auditoría y deja de haber margen |

---

## 5 · Las cuatro reglas que impiden hacerse trampas

Salen de errores que este proyecto ya cometió, no de teoría.

1. **Las tres pantallas se eligen antes** (§1). Elegir después de ver cuál salió bien es
   medir la suerte y llamarlo rendimiento.
2. **La que falla, cuenta.** No se sustituye una pantalla por otra a mitad de la prueba. Si
   una escala al humano, el resultado es «escaló», y la cifra 2 lo recoge.
3. **No se repite una corrida para quedarse con la mejor.** Si hay que repetir por un fallo
   del arnés y no del Coder, se repite entera **y se dice en `nota` por qué**, con el
   hallazgo abierto en `findings-register.md`. Es lo que se hizo con `F-114` y con `F-118`:
   una corrida cuyo veredicto no depende del artefacto no mide al Coder.
4. **La tarea no se toca a mitad.** Si aparece un `F-116`/`F-118` —el contrato pide de más,
   o el repo ha avanzado por delante de la tarea— la prueba se **para**, se arregla la
   tarea, y las tres pantallas se corren otra vez desde el principio. Una vara de medir que
   cambia a mitad de la medición no mide.

---

## 6 · Lo que este umbral NO mide

Sección obligatoria, misma regla que `ESTADO-V1.md` §6.

- **La corrección humana tiene una muestra de dos.** Solo VND-01 y LOGIN-01 se revisaron
  con el bucle ya arreglado; las otras cuatro filas de la tabla del MVP se midieron con el
  instrumento roto y no valen como base. Los umbrales 4 y 5 se apoyan en dos puntos y en
  juicio. **Es exactamente la razón por la que existe el H1**, y por eso el hito no se cierra
  con menos de tres pantallas.
- **No mide la calidad de lo que sale, solo cuánto hay que corregirlo.** Una pantalla que
  nadie toca porque nadie la miró bien pasa este umbral. C5 es la única defensa contra eso,
  y C5 es un juicio humano sin métrica.
- **No mide el coste de escribir la tarea ni los tests de aceptación**, que los escribe
  Claude Code antes y que en el MVP fueron trabajo real. Entran en la cifra 7 solo si se
  hacen en la misma sesión; si se hacen en otra, quedan fuera y la cifra 7 sale **baja**.
  Conviene hacerlos en la misma sesión, precisamente por eso.
- **La cifra 7 no es dinero que se pague.** Es coste-sombra a tarifa publicada, calculado
  sobre las transcripciones. Sirve para extrapolar y para comparar sesiones entre sí, no
  para conciliar una factura.
- **Y su instrumento acaba de demostrar que es frágil.** `F-157`: hasta hoy, cada pasada
  del medidor borraba las sesiones cuya transcripción ya no estaba en disco. Está
  arreglado y fijado con una prueba, pero **lo que ya se podó antes de medirse no vuelve**.
  Si una de las tres pantallas se construye en una sesión que nadie mide a tiempo, su cifra
  7 no existe y no se puede reconstruir.
- **Si el ritmo de gasto de orquestación de estas tres semanas se parece al de las 21.**
  Los 550 $ de V1 en 16 días de calendario dan unos 34 $/día; a ese ritmo, las 21 semanas
  del plan salen por encima de los 4.500 € que el plan pone como techo de TODA la
  orquestación. **No es una predicción:** estas primeras semanas han sido de auditoría y de
  documento, donde el modelo caro hace casi todo, y la fase de fábrica mueve trabajo al
  generador barato. Justamente por eso importa medir las tres pantallas: son las primeras
  sesiones con la forma que tendrán las 24.
- **No dice nada sobre las 21 pantallas restantes.** Tres pantallas de tres módulos son
  mejor muestra que tres del mismo, pero siguen siendo tres de veinticuatro. La regla de
  decisión del escenario base incluye una remedición a las seis por este motivo.

---

## 7 · Precondiciones antes de la primera corrida

Ninguna de las cuatro es opcional, y ninguna depende de nadie de fuera.

1. ~~El PO confirma las tres pantallas de §1.~~ **Hecho el 11-sep-2026: `DIR-01`,
   `ADMIN-01` y `FORO-01`.**
2. **Sus tres capas de datos, escritas a mano y entregadas.** Es la condición que la
   corriente B ya tenía escrita: se abre cuando la corriente A publica el contrato de datos
   de cada módulo. ~~`DIR-01`, `ADMIN-01` y `FORO-01`.~~ **LAS TRES HECHAS el 11-sep**, cada
   una con su migración, su capa de datos a mano, su prueba de unidad, sus asertos de
   esquema y su siembra de demo: `0027` para `DIR-01` (dos columnas), `0028` para
   `ADMIN-01` (tres tablas, un actor nuevo y dos disparadores) y `0029` para `FORO-01`
   (tres tablas, una vista con `security_invoker`, dos disparadores y las cuatro categorías
   de lanzamiento como producto). Las tres verificadas contra un Postgres desechable ANTES
   de aplicarse y releídas del catálogo después, en las dos bases.
   ⚠ **`ADMIN-01` tiene DOS dependencias que no son capa de datos, y sin las dos su prueba
   de extremo a extremo no puede existir.**
   **(a) ~~Una cuenta de Operador de Plataforma.~~ HECHA el 11-sep en producción**
   (`operador@bearingworld.test`, creada por el PO y dada de alta en
   `platform_operators`; comprobado desde su propia sesión que la RLS le reconoce y le
   enseña las tres solicitudes). **Y la del proyecto de e2e, también creada el 11-sep**
   y dada de alta. **Y el secreto de CI, puesto el mismo día:**
   `E2E_OPERATOR_PASSWORD`. El correo NO va como secreto —no lo es— y cuando exista el e2e
   de ADMIN-01 irá literal en `ci.yml`. **Con esto, la tarea de ADMIN-01 ya puede declarar
   un test de extremo a extremo: no queda nada pendiente del PO en esta pantalla.** `0028` no crea ninguna a propósito —una cuenta es
   credenciales, y eso lo decide el PO, como con `E2E_EDITOR_*` el 5-sep—. Sin ella la
   pantalla no se puede ver ni probar de extremo a extremo, y su tarea del paso 3 no puede
   declarar ningún test e2e que la ejercite.
   **(b) ~~Una rama de sesión para quien no tiene organización.~~ HECHA el 11-sep.** Descubierto el 11-sep
   leyendo `App.tsx:117`: hoy, cualquier usuario autenticado sin fila en `members` acaba en
   la pantalla de login con el mensaje *"La cuenta existe pero no está asignada a ninguna
   organización. Habla con el operador."* — que es exactamente lo que le diría **al
   operador**. `session.ts` ya distingue ese caso (`status: 'orphan'`), así que el arreglo
   es corto: consultar `platform_operators` cuando no hay miembro y devolver un estado
   propio. **Es trabajo de corriente A, escrito a mano, no del generador**, y toca el shell,
   así que se hizo a propósito y no de paso. `session.ts` tiene ya `status: 'operator'` y
   `App.tsx` su rama, con un `data-testid="operator-home"` que es el ancla por la que el
   e2e comprobará que el Operador pasa del login. **Lo que hay detrás de esa rama es un
   hueco con nombre, no una pantalla:** ADMIN-01 la construye el generador, y lo que se
   sustituirá es el interior del `return`, no la condición.
3. **Sus tres tareas en formato fijo**, validadas con `--seco`. Con ellas el corpus pasa de
   seis a nueve, camino de las diez a quince que el plan declaró objetivo no alcanzado del
   MVP y asignó a este mismo hito.
4. ~~`python -m harness.core.orchestration_metrics` corrido, para que la cifra 7 tenga
   línea base.~~ **Hecho el 11-sep-2026, y de paso salió `F-157`:** el medidor borraba su
   propia historia en cada pasada —once filas de agosto, 387 $ ya medidos, desaparecidas en
   una ejecución normal— porque reescribía el fichero entero con lo que quedaba en disco.
   Arreglado el mismo día (funde por sesión en vez de reescribir) y la historia restaurada.
   **Línea base: 21 filas, 887,77 $ de coste-sombra acumulado, de los cuales 550,25 $ son
   de V1** (desde el 27-ago). ⚠ **Y una consecuencia para esta medición: el medidor se
   corre ANTES y DESPUÉS de cada una de las tres pantallas**, no al final de las tres. Una
   transcripción podada es una medida que ya no existe.

---

## 8 · La séptima pantalla

> **Adenda del 22-sep-2026.** La remedición a seis del Día 21
> (`remedicion-seis-pantallas.md`) dejó las cifras 7 y 8 sin veredicto porque
> ninguna de las seis se midió en una sesión propia con cronómetro. El relevo
> del Día 21 puso como primer punto del día siguiente decidir cuál es la
> séptima, delegado por el PO a esta sesión el 22-sep («elige la que
> estimes oportuno»).

**Elegida: `SRCH-03` · Gestión de Watchers — Módulo 03, Búsqueda Conversacional.**
Spec en `openspec/design-gui/specs y html aprobados/specs/Rinworld_spec_SRCH-03.md`
y HTML aprobado en la misma carpeta.

**Por qué esta y no otra**, con el mismo criterio de mezcla que fijó las tres
primeras (§1):

- **Módulo sin tocar por la corriente B.** Las seis ya construidas cubren los
  módulos 01 (`ADMIN-01`), 04 (`DIR-01`) y 08 (`FORO-01/02/03`), más 07
  (`ADMIN-02`). El 03 sigue sin una sola pantalla de V1 — solo `SRCH-01`, que
  es del MVP.
- **Forma conocida, coste medio.** Lista con chips de filtro y tarjetas de
  estado, el mismo patrón de tabla-con-filtros que `SRCH-01`/`DIR-01`/`INV-01`
  — comparable a algo ya medido, como se valoró para `DIR-01` — pero con una
  tabla nueva (`watchers`, comprobado que no existe en las migraciones:
  `grep -rl watcher supabase/migrations` no devuelve nada) y estados propios
  (`ACTIVE`/`PAUSED`/`TRIGGERED`/`PENDIENTE RENOVACIÓN`/`EXPIRED`), así que no
  es tan barata como `DIR-01` ni tan cara como `FORO-01`. La spec funcional ya
  describe el comportamiento de los watchers con detalle
  (`openspec/specs/conversational-search/spec.md`), así que la capa de datos
  no parte de cero.
- **Se descartó `INV-07`** (Configuración de Visibilidad del Inventario,
  Módulo 02, también con spec y HTML aprobados): dos mecanismos de exclusión
  a la vez —por organización y por geografía, cada uno con su propia lista—
  y ninguno de los dos tiene nada parecido ya construido (`members.
  visibility_scope` de `ADR-002` D-4 es un concepto distinto: ámbito de
  visibilidad de un miembro sobre los hilos, no quién puede ver el stock de
  una organización). Es una candidata razonable para una octava pantalla,
  pero se pareció demasiado al motivo por el que `INV-02` se descartó de las
  tres primeras: mediría el techo, no la media.

**Lo que NO se ha hecho hoy, a propósito:** construirla. El propio relevo del
Día 21 pide **una sesión nueva por pantalla y un cronómetro** para que las
cifras 7 y 8 tengan veredicto, y esta sesión ya se abrió para otra cosa
(`F-189`). Construir `SRCH-03` aquí habría repetido el mismo defecto de
medición que dejó esas dos cifras sin dato.

---

**Adenda del 24-sep-2026 — octava y novena pantallas (`INV-07` y `SRCH-02`).**
El PO dejó la elección a la sesión («puedes elegir libremente las dos pantallas»).
Criterio: **las dos que NO necesitan esquema nuevo** y cuya capa de datos es
razonablemente barata, para producir dos puntos más en el menor tiempo:

- **`INV-07` · Visibilidad del Inventario** (Módulo 02). El esquema existe desde `0002`
  (`organizations.inventory_visibility_mode` y `inventory_exclusions`, con RLS de escritura
  solo para el ADMIN). Era la candidata que el §8 descartó del `SRCH-03` por «mediría el
  techo, no la media»; ahora se construye la primera vez con la capa de datos ya
  entregada. Sin migración.
- **`SRCH-02` · Búsqueda por Lotes** (Módulo 03). Reutiliza `fetchResults` y `ResultsTable`
  de `SRCH-01`: ninguna consulta nueva, ninguna migración. Mide otra cosa que las
  anteriores: una pantalla que **compone** piezas ya construidas en vez de pintar una
  lista nueva.

**Lo que NO son: puntos limpios de las cifras 7 y 8.** Comparten sesión entre sí y con el
cierre de `SRCH-03` (`F-205`), así que solo cuentan para las cifras 1 a 6. Se descartaron
`INV-02`/`INV-03` (importación: dependen de un flujo de subida que no existe), `INV-04`
(canal de email de ingestión: promete un proveedor de correo que el proyecto no tiene) y
`MSG-03` (componente dentro de `MSG-02`, sin shell propio).

*Escrito el 11-sep-2026, Día 14 de V1, antes de medir · Dirección Técnica, Nortex Systems*
*§8 añadido el 22-sep-2026, antes de construir nada de `SRCH-03`.*

---

**Adenda del 25-sep-2026 (tarde) — décima y undécima pantallas (`DIR-02` e `INVT-01`).**
El PO dejó la elección a la sesión («elige 2 pantallas más según tu propio criterio»).
Criterio: módulos sin tocar por la corriente B (04 y 01) y esquema pequeño y conocido
(`DIR-02`: tres columnas; `INVT-01`: una tabla, una vista y cuatro funciones). Descartadas,
con su motivo, en `diario/dia-23.md` (tercera parte).

**Lo que NO son: puntos limpios de las cifras 7 y 8.** Comparten sesión entre sí y con la
revisión de pendientes del PO. Solo cuentan para las cifras 1 a 6, y solo cuando el PO dé
la C5. `INVT-01` costó tres corridas y dos no midieron al Coder (`F-216`).

*§8 ampliado el 25-sep-2026, antes de construir nada de `DIR-02` ni de `INVT-01`.*

---

**Adenda del 26-sep-2026 — duodécima y decimotercera pantallas (`REG-09` y `FRU`).**
El PO dejó la elección a la sesión («eligiendo 2 pantallas que estimes oportuno»). Criterio:
forman un flujo (Bienvenida → Registro de usuario → vuelta) y reutilizan la capa de datos y
el límite de 5 de `INVT-01`; el esquema nuevo es pequeño (`0038`: cuatro funciones y ninguna
tabla). Descartadas, con su motivo, en `DECISIONES-V1.md`.

**Lo que NO son: puntos limpios de las cifras 7 y 8.** Comparten sesión entre sí y con el
cierre de `F-214` y `F-178`.

**Regla 4 aplicada dos veces, por defectos míos de contrato** (`F-219`, `F-220`): las corridas
01 de las dos pantallas quedan como evidencia y no cuentan para la cifra 2. **Añadido a la
lista previa a una corrida:** `tsc --noEmit` y `vitest` sobre el árbol con los marcadores, y
comprobar que solo fallan los ficheros de esa tarea. `--seco` valida que los ficheros existan,
no que el resto del repo esté en verde.

---

**Adenda del 28-sep-2026 — decimocuarta y decimoquinta pantallas (`REG-00` y `REG-00-WAIT`).**
El PO dejó la elección a la sesión («procede a elegir las dos pantallas a producir»). Criterio:
**forman el flujo de entrada de la Ruta 00.2** (FSR → espera) y **alimentan la cola de `ADMIN-01`**,
ya construida: `registration_requests` (`0028`) tiene exactamente los seis campos del FSR, así que
no hace falta ni una tabla ni una columna. Módulo 01.

**Lo que las descartó el 26-sep, y por qué ahora no:** «sin sesión: exigen un camino de escritura
para `anon` que no existe». Ese camino **es su capa de datos a mano**, del mismo tamaño que la de
`FRU`: una Edge Function (`access-request`) con la service key, desplegada sin verificación de JWT,
que valida en servidor, limita el abuso y escribe con `service_role`. **A `anon` no se le concede
nada** en la base. No abre el registro a terceros en el sentido de `F-192`: una solicitud no crea
cuenta ni organización; la activación sigue siendo un acto manual del Operador.

Las demás pendientes siguen fuera por lo mismo que el 26-sep (`DECISIONES-V1.md`): `REG-01`
(token de invitación y alta completa), `REG-05`/`06`/`07`, `REC-01` y `SET-SEC-01` (criptografía),
`INV-02`/`03`/`04` (subida de ficheros y correo) y `MSG-03` (componente dentro de `MSG-02`).

**Lo que NO son: puntos limpios de las cifras 7 y 8.** Comparten sesión entre sí. Medidor corrido
antes de empezar: 5,06 $ el 28-sep hasta las 05:50 UTC.

*§8 ampliado el 28-sep-2026, antes de construir nada de `REG-00` ni de `REG-00-WAIT`.*

---

**Adenda del 29-sep-2026 — decimosexta pantalla (`REG-01`).**
Orden del PO en la apertura de jornada, decidida en `F-223`: después del token y del enlace de
`ADMIN-01` (a mano, hechos hoy), `REG-01` por el arnés. **Elegida antes de construir**: es la puerta a la
que lleva el enlace, y sin ella el token no se puede canjear. Módulo 01.

**Coste conocido de antemano, y por qué no es una pantalla barata:** su capa de datos es la mayor de la Ruta
00.2 — migración `0041` (una tabla y tres columnas), una función `security definer` que canjea el token y
crea organización y ADMIN, y una Edge Function nueva sin JWT (`register-organization`) que crea la cuenta de
Auth y compensa si la base falla —. Todo eso es **precondición a mano**, no tarea del Coder (mismo criterio
que `access-request` en `REG-00`). Lo que mide el arnés es el formulario de 17 campos.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con el cierre de `F-225` y con
`ADMIN-01`. Medidor corrido antes de empezar: **10,02 $** el 29-sep hasta las 07:15 UTC (con la tarifa de
Sonnet 5.5 añadida ese mismo día, que el medidor no conocía).

*§8 ampliado el 29-sep-2026, antes de construir nada de `REG-01`.*

---

**Adenda del 11-oct-2026 — vigesimosexta pantalla (`MSG-03`, las dos tablas de la v1.2).**
Orden del PO del 11-oct («prefiero que las tablas pasen por fábrica»), tras ver que `MSG-03` no se
había construido nunca como tal: las tarjetas de `MSG-02` eran el diseño v1.0. **Elegida antes de
construir.** Módulo 04. Lo que mide el arnés son **dos componentes presentacionales**, la tabla de
consultas y la de ofertas, que pintan filas ya calculadas.

**Precondición a mano, fuera de la tarea** (la regla de `REG-06`: el Coder no decide ni un texto): la
capa de datos de las filas (`lib/negotiation-tables.ts`: etiquetas de estado, acciones por fila, la
oferta expirada con `Aceptar igualmente`, cifras formateadas), el país de la línea consultada en
`fetchThreadItems` y el montaje en `ThreadHistory` (los formularios de oferta y contraoferta siguen
siendo `OfferCounterForm`). Los otros cuatro huecos de `MSG-03` frente a su spec (formulario de
consulta, bloqueo por duplicado, `Crear consulta` en el hilo, VERA) **no son de esta tarea**.

**El contrato de `MSG-02` cambia, y se dice:** las tablas sustituyen a las tarjetas (spec `MSG-03`
v1.2), así que los asertos de tarjeta de `ThreadHistory.test.tsx` pasan a las dos tablas. Se reescriben
a mano, antes de la corrida y en el commit del contrato; no es tocar un contrato para otra cosa, es
que el diseño aprobado cambió.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con el cierre del sprint de
demo y con la capa de datos.

*§8 ampliado el 11-oct-2026, antes de construir nada de `MSG-03`.*

---

**Adenda del 17-oct-2026 — cierre de las cifras 7 y 8.**
Decidido por el PO: `INV-04` por el arnés se da por **intento fallido** (C5 NO, `F-261`) y las cifras 7 y 8 se
cierran con lo medido. No se escribe ningún umbral nuevo ni se reabre ninguno.

- **Cifra 7 (orquestación) y cifra 8 (reloj):** un único punto limpio, `SRCH-03`. El de `INV-04` (27 min, ~10–17 $) es
  el coste de un intento que no llegó a pantalla aceptada, no el de una pantalla; no entra en la mediana. Con un solo
  punto no hay mediana, así que **estas dos cifras quedan sin veredicto por mediana** y se dice así, sin extrapolar.
- **Cifra 1 (pantallas aceptadas):** `INV-04` suma un rechazo (§2: C5 no se deduce de C1–C4).
- **No se repite `INV-04`** con el prompt nuevo de `F-263`: ese prompt cambia las 28 tareas, así que cualquier serie
  futura parte de ahí y no es comparable con estas medidas (`F-225`). Si el PO abre una serie, se pre-declara antes.
- **Instrumento:** las dos deudas de `F-261` (tarifa de `claude-haiku-5-5` y subagentes en el medidor) se saldaron el 17-oct.

*Cierre escrito el 17-oct-2026, después de medir; no cambia ningún umbral de §3.*

---

**Adenda del 16-nov-2026 — vigesimonovena tarea (`MSG-HILO-PESTANAS`, el hilo con tres pestañas).**
Orden del PO del 15-nov («Sí, lánzala»), dentro del change `amend-msg-hilos-pestanas-y-etiqueta`
(DECISIONES-V1, 14-nov-2026). **Elegida antes de construir.** Módulo 04. Lo que mide el arnés son **tres
componentes presentacionales**: la tabla de Soy cliente / Soy proveedor (`NegotiationTable`), la lista de
la pestaña Mensajes (`MessagesTimeline`) y el buscador del hilo (`ThreadSearch`), con su CSS.

**Precondición a mano, fuera de la tarea:**
- la capa de datos `lib/negotiation-rows.ts`: filas, estados, acciones, filtros, orden, referencias del hilo,
  línea de tiempo y todos los literales en `TAB_TEXTS`;
- las migraciones `0080` y `0081` (la etiqueta del mensaje);
- el montaje en `Thread.tsx`: pestañas, «Sobre:», formularios de oferta y contraoferta, y el bloqueo de envío
  en `ThreadComposer`.

**El contrato de `MSG-02` y `MSG-03` cambia, y se dice:** `Thread.test.tsx`, `messages.spec.ts` y
`zz-h5-negociacion.spec.ts` pasan a buscar la oferta y sus botones en su pestaña. Se reescriben a mano, antes
de la corrida, en el commit del contrato. Es la spec la que cambió, no el contrato para otra cosa.

**Primera tarea con el prompt de `F-263`** (adenda del 17-oct): no es comparable con las 28 anteriores, y no
abre una serie.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con la capa de datos, las migraciones
y el contrato.

*§8 ampliado el 16-nov-2026, antes de lanzar la corrida de `MSG-HILO-PESTANAS`.*

**Adenda del 4-dic-2026 — trigésima tarea (`SOC-01`, la pantalla Socios de los círculos).**
Orden del PO del 4-dic («adelante con SOC-01»; antes, el 3-dic: «vamos de momento a hacer SOC-01 y si la cosa
sale bien haremos las tres de golpe»), dentro del change `add-trade-circles` (tarea 4.1). **Elegida antes de
construir.** Lo que mide el arnés son **dos componentes presentacionales**: el cuerpo de la pantalla
(`PartnersBoard`) y sus seis diálogos (`PartnersDialogs`), con su CSS.

**Precondición a mano, fuera de la tarea:**
- la capa de datos `lib/partners.ts`: la vista ya calculada (quién puede hacer qué, entregas de clave por voto,
  avisos de clave de la `0090`, votaciones sin su sentido) y todos los literales en `PARTNERS_TEXTS`;
- el montaje en `screens/partners/Partners.tsx` y la entrada «Socios» en `AppShell.tsx` y `App.tsx`.

**Dos contratos ajenos cambian, y se dice:** `AppShell.test.tsx` pasa de ocho a nueve ítems de navegación
(Socios, tras Inventario), y `admin-billing.parciales.test.ts` exceptúa `lib/partners.ts`, que lee
`suspended_since` de la suscripción del círculo y no el cobro de la plataforma. Los dos cambian a mano, en el
commit del contrato, porque cambió la spec (`partners-screen`), no para que pase otra cosa.

**Primer contrato de pantalla escrito por Sonnet 5.5** (CLAUDE.md §3, PO 25-nov) y primero e2e con tres cuentas
(ALPHA, BETA, GAMMA): no es comparable con las 29 anteriores.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con la capa de datos, el montaje y el
contrato.

*§8 ampliado el 4-dic-2026, antes de lanzar la corrida de `SOC-01`.*

**Adenda del 6-dic-2026 — trigésima primera tarea (`SOC-01-AVISOS`, los avisos de círculo en Socios).**
Orden del PO del 6-dic («Sí, lánzala»), tarea 7.3 de `add-trade-circles` (enmienda `circle-notifications` del
5-dic). **Elegida antes de construir.** Lo que mide el arnés es **un componente**: el cuerpo de la pantalla
(`PartnersBoard` y su CSS), rehecho entero con la zona nueva de avisos. Los diálogos de `SOC-01` no entran.

**Precondición a mano, fuera de la tarea:** la migración `0091` (los hechos y quién los lee) y la capa de datos
(`circleNotices` hechos texto en `lib/partners.ts`, tarea 7.2).

**Lo que la revisión a mano de `SOC-01` (`7fe2382`) arregló en el tablero se escribe ahora en la tarea**
(superficies `--bw-warm-cream`, chips de quién falta por votar, chip de círculo, ancho de 375 px): el Coder
rehace el fichero entero sin ver el anterior, y sin eso la corrida mediría también la regresión de lo ya
arreglado. Es la tarea la que se corrige, no el contrato.

**El contrato de `SOC-01` se amplía, no se reescribe:** Sonnet 5.5 añade los casos de los avisos a
`PartnersBoard.test.tsx` y a `partners.spec.ts`; lo que ya había no cambia.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con la migración, la capa de datos y el
contrato, y es la segunda pasada del Coder sobre la misma pantalla.

*§8 ampliado el 6-dic-2026, antes de lanzar la corrida de `SOC-01-AVISOS`.*

**Adenda del 6-dic-2026 (tarde) — trigésima segunda tarea (`MSG-AMBITO`, el ámbito de los hilos).**
Orden del PO del 6-dic («acabar la 4.2»), tarea 4.2 de `add-trade-circles`. **Elegida antes de construir.** Lo que
mide el arnés son **tres componentes presentacionales en un fichero** (`ThreadScope.tsx` y su CSS): la etiqueta de
ámbito de la fila con la marca «Solo lectura», la barra de filtro de la lista y el selector de ámbito del hilo con el
aviso de solo lectura. Contrato de aspecto: los complementos aprobados `MSG-01-C` y `MSG-02-C`.

**Precondición a mano, fuera de la tarea:** las migraciones `0093` y `0094` (si un hilo se escribe y por qué, una sola
regla con las políticas), la capa de datos (`lib/thread-scope.ts`, el ámbito en `threads.ts`, `contactOrganization`
con círculo; `26e3bd6`) y el montaje en `ThreadList`, `Messages`, `Thread` y `App`.

**Donde el aprobado y la spec discrepan, manda la spec (F-041):** el aviso de MSG-02-C («Tu empresa ya no está en el
círculo…») describe un caso que ADR-004 D-3 no deja existir (la que sale no lee nada); el aviso es el de
`circle-thread-access#4` y los de `design.md` §6.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con las migraciones, la capa de datos, el
montaje y el contrato.

*§8 ampliado el 6-dic-2026, antes de lanzar la corrida de `MSG-AMBITO`.*

**Adenda del 6-dic-2026 (noche) — trigésima tercera tarea (`INV-08`, Precios para socios).**
Orden del PO del 6-dic («construye 4.3 y 4.4»), tarea 4.3 de `add-trade-circles`. **Elegida antes de construir.** Lo
que mide el arnés son **dos componentes presentacionales con sus CSS** (`PartnerPricesBoard` y
`PartnerPricesDialogs`): la pantalla INV-08 entera (avisos, audiencia, resumen, barra, tabla que abre vacía, paginación)
y sus diálogos «Editar» e «Importar tarifa». Contrato de aspecto: el HTML aprobado `INV-08 · Precios para socios v1.0`.
Es la pantalla más grande que se le ha dado al Coder en v1.

**Precondición a mano, fuera de la tarea:** la migración `0095` (`own_tariff_rows`, las filas paginadas de la tarifa
propia, y la columna del precio descartado en el historial del correo; banco `22`), la capa de datos
(`lib/partner-prices.ts`: llaveros, descifrado por página, edición, importación, descarga), el montaje
(`PartnerPrices.tsx`), el botón de INV-01 (complemento `INV-01-C`) y el aviso de precio descartado en INV-03 e INV-04.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con la migración, la capa de datos, el montaje
y el contrato.

*§8 ampliado el 6-dic-2026 (noche), antes de lanzar la corrida de `INV-08`.*

**Adenda del 6-dic-2026 (noche) — trigésima cuarta tarea (`OPER-CIRCULOS`, tipo de empresa, permiso de mercado y
cobro de círculos).** Orden del PO del 6-dic («construye 4.3 y 4.4»), tarea 4.4 de `add-trade-circles`. **Elegida antes
de construir.** Lo que mide el arnés son **cuatro piezas presentacionales con sus CSS** que el montaje inserta en
pantallas existentes: `OrgKindField` (REG-00) y `RequestCircleSection`, `MarketAccessSection` y `CircleBillingSection`
(ADMIN-01 y ADMIN-02). **No hay HTML aprobado de v1** para ellas: el contrato de aspecto son los HTML aprobados del MVP
de las tres pantallas que las acogen (decisión de Claude Code, pendiente del PO).

**Precondición a mano, fuera de la tarea:** la capa de datos (`lib/operator-circles.ts`), el tipo y el token en
`lib/access-request.ts` y en la función `access-request` (canjea `attach_circle_invitation` y borra la solicitud si el
enlace no vale), y los montajes (`AccessRequest.tsx`, `App.tsx`, `RequestDetailPanel.tsx`, `AdminRequests.tsx`,
`BillingDetailPanel.tsx`, `AdminBilling.tsx`). La base ya lo tenía (`0084`, `0087`): sin migración.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con la capa de datos, los montajes, `INV-08` y
el contrato.

*§8 ampliado el 6-dic-2026 (noche), antes de lanzar la corrida de `OPER-CIRCULOS`.*

**Adenda del 9-dic-2026 — trigésima quinta tarea (`SRCH-CIRCULO`, la consulta sobre una línea «solo socios»).**
Orden del PO del 9-dic («Sí, sigue»), tarea 4.6 de `add-trade-circles` (`circle-thread-scope#3`). **Elegida antes de
construir.** Lo que mide el arnés son **dos piezas presentacionales con su CSS** que el montaje inserta en SRCH-01: la
insignia «Solo socios» de la fila de resultados y el diálogo «¿En qué círculo consultas?». Contrato de aspecto: el HTML
aprobado `SRCH-01-C · Complemento de busqueda Pedir v1.0`, solo la insignia y el diálogo `mConsultar` (la columna
«Precio de socio» y «Pedir» son de `add-purchase-orders`).

**Precondición a mano, fuera de la tarea:** la migración `0098` (`inquiry_scopes`, banco `25`), la capa de datos
(`lib/inquiry-scopes.ts` y `sendInquiries` con círculo) y el montaje (`PartSearch.tsx`, `ResultsTable.tsx`, y
`Thread.tsx`, donde «Crear consulta» en un hilo de círculo pasa a ir a ese círculo).

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con la migración, la capa de datos, el montaje
y el contrato, y es la tarea más pequeña de las de los círculos.

*§8 ampliado el 9-dic-2026, antes de lanzar la corrida de `SRCH-CIRCULO`.*

**Adenda del 11-dic-2026 — trigésima sexta tarea (`PED-01`, la lista de Pedidos).**
Orden del PO del 11-dic (`/goal`: «4.5 y add-purchase-orders deben completarse sin interrupción»), tarea 4.1 de
`add-purchase-orders` (spec `purchase-orders/orders-screen`). **Elegida antes de construir.** Lo que mide el arnés es
**un componente presentacional con su CSS**, `OrdersList`: cabecera, pestañas «Soy cliente» y «Soy proveedor» con sus
recuentos y nuevos, filtro por estado, buscador, la tabla de ocho columnas con orden por precio, importe y fecha, la
marca azul de lo nuevo y la de lo marcado por el navegador, y la leyenda. Contrato de aspecto: el HTML aprobado
`PED-01 · Pedidos v1.0`, sin el panel de VERA (lo pone el shell).

**Precondición a mano, fuera de la tarea:** las migraciones `0099`-`0103` (bancos 26-28), la capa de datos
(`lib/orders.ts`, `lib/orders-texts.ts`, `lib/order-crypto.ts`, `lib/price-freshness.ts`), Realtime
(`onOrdersChanged`) y el montaje (`OrdersPage.tsx`; Pedidos en `NAV_ITEMS` con su contador; `App.tsx`).

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con todo lo anterior y con el contrato.

*§8 ampliado el 11-dic-2026, antes de lanzar la corrida de `PED-01`.*

**Adenda del 11-dic-2026 — trigésima séptima tarea (`PED-02`, la ficha del pedido).**
Misma orden del PO, tarea 4.2 de `add-purchase-orders` (specs `order-screen`, `order-states`, `order-numbers`,
`order-attachments`, `direct-order-supplier-check`). **Elegida antes de construir.** Lo que mide el arnés es **un
componente presentacional con su CSS**, `OrderDetail`: cabecera con estado, ámbito y origen, avisos de la comprobación
del proveedor, condiciones descifradas, números editables por papel, acciones según estado y papel, adjuntos, historial
y los diálogos de cancelar y de devolución. Contrato de aspecto: el HTML aprobado `PED-02 · Ficha del pedido v1.0`, sin
la barra «Solo maqueta» ni la tabla «Otros estados de la ficha» (es documentación del aprobado).

**Precondición a mano, fuera de la tarea:** `0104` (`order_history`, banco 26), la capa de datos y textos
(`lib/orders.ts`, `lib/orders-texts.ts`) y el montaje (`OrderDetailPage.tsx`).

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con todo lo anterior, con `PED-01` y con el
contrato.

*§8 ampliado el 11-dic-2026, antes de lanzar la corrida de `PED-02`.*

**Adenda del 11-dic-2026 — trigésima octava tarea (`SRCH-PEDIR`, precio de socio y «Pedir»).**
Misma orden del PO, tarea 4.3 de `add-purchase-orders` (spec `direct-order`). **Elegida antes de construir.** Lo que
mide el arnés son **tres componentes presentacionales con su CSS** en `DirectOrder.tsx`: la celda «Precio de socio», el
botón «Pedir» y el diálogo «Pedir». Contrato de aspecto: el complemento aprobado `SRCH-01-C · Complemento de busqueda
Pedir v1.0`, sin lo que ya existe (insignia «Solo socios», diálogo de consulta).

**Precondición a mano, fuera de la tarea:** `lib/member-prices.ts` (ámbitos, filas de `circle_prices`, versión vigente
y descifrado con su AAD), la columna en `ResultsTable.tsx` y el diálogo y el envío en `PartSearch.tsx`.

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con todo lo anterior.

*§8 ampliado el 11-dic-2026, antes de lanzar la corrida de `SRCH-PEDIR`.*

**Adenda del 11-dic-2026 — trigésima novena tarea (`PANEL-PEDIDOS`, el bloque Pedidos del Panel).**
Misma orden del PO, tarea 4.4 de `add-purchase-orders` (spec `dashboard-orders`). **Elegida antes de construir.** Lo
que mide el arnés es **un componente presentacional sin estado con su CSS**, `PanelOrders`: recuentos por papel y
estado, importes del mes por divisa y la píldora de nuevos. Contrato de aspecto: el complemento aprobado `PANEL-01-C ·
Complemento del Panel v1.0`, solo la tarjeta del bloque.

**Precondición a mano, fuera de la tarea:** `lib/panel-orders.ts` (recuentos de `order_counts`, importes con
`monthAmountsByCurrency`, nuevos) y el montaje (`PanelOrdersBlock.tsx`, `Panel.tsx`).

**Lo que NO es: un punto limpio de las cifras 7 y 8.** Comparte sesión con todo lo anterior.

*§8 ampliado el 11-dic-2026, antes de lanzar la corrida de `PANEL-PEDIDOS`.*
