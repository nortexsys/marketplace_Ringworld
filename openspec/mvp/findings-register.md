# Findings Register — MVP Bearingworld.io

> Índice. El detalle completo de cada hallazgo está en `findings/F-NNN.md`. Nuevo hallazgo: añade su fila aquí y crea su fichero.

Registro de hallazgos del MVP. Clasificación: `SPEC-GAP` · `HARNESS` · `MODEL` · `INFRA` · `DESIGN`.

| ID | Fecha | Clasificación | Título | Estado |
|---|---|---|---|---|
| [F-043b](findings/F-043b.md) | 2026-08-10 | `SPEC-GAP` | `RETIRADA` sí tiene una fuente aprobada, y no es el `Plan §7`: es VND-01. | Cerrado |
| [F-001](findings/F-001.md) | 2026-08-05 | `INFRA` | DeepSeek oficial `deepseek-v4-flash` | Cerrado |
| [F-002](findings/F-002.md) | 2026-08-05 | `MODEL` | C1 (compila) pass, C4 (idiomático) pass | Cerrado |
| [F-003](findings/F-003.md) | 2026-08-05 | `HARNESS` | Corregido el 7-ago tras revisar los HTML aprobados: el diagnóstico original era erróneo en dos puntos y el Coder salió mejor parado de lo q... | Cerrado |
| [F-004](findings/F-004.md) | 2026-08-05 | `DESIGN` | 72px | Cerrado |
| [F-005](findings/F-005.md) | 2026-08-05 | `HARNESS` | `max_tokens=8192` truncó la salida de un modelo de razonamiento (`finish_reason: length`), sin artefacto. | Cerrado |
| [F-006](findings/F-006.md) | 2026-08-05 | `INFRA` | propaga entre dos sesiones | Cerrado |
| [F-007](findings/F-007.md) | 2026-08-05 | `INFRA` | descartó 6/20 | Cerrado |
| [F-008](findings/F-008.md) | 2026-08-05 | `SPEC-GAP` | cifra nativamente extremo a extremo | Abierto |
| [F-009](findings/F-009.md) | 2026-08-06 | `HARNESS` | No se corrige el trailer: | Cerrado |
| [F-010](findings/F-010.md) | 2026-08-06 | `HARNESS` | 0.003581 | Cerrado |
| [F-011](findings/F-011.md) | 2026-08-06 | `HARNESS` | 99,58% de cache hit | Cerrado |
| [F-012](findings/F-012.md) | 2026-08-06 | `HARNESS` | parafraseó mal dos capabilities cerradas | Cerrado |
| [F-013](findings/F-013.md) | 2026-08-06 | `INFRA` | 500 `unexpected_failure` · "Database error querying schema" | Cerrado |
| [F-014](findings/F-014.md) | 2026-08-06 | `HARNESS` | NULL siempre | Cerrado |
| [F-015](findings/F-015.md) | 2026-08-06 | `HARNESS` | Un `test.skip` condicional reportó verde sin probar nada. | Cerrado |
| [F-016](findings/F-016.md) | 2026-08-06 | `DESIGN` | No hay HTML aprobado de la pantalla de inicio de sesión. | Abierto |
| [F-017](findings/F-017.md) | 2026-08-06 | `DESIGN` | ninguna consulta por rol es unívoca | Cerrado |
| [F-018](findings/F-018.md) | 2026-08-07 | `SPEC-GAP` | SRCH-01 exigía dos cosas que el esquema del día 2 no tenía. | Cerrado |
| [F-019](findings/F-019.md) | 2026-08-07 | `DESIGN` | Las dos organizaciones nacieron con el nombre mal escrito, y ese nombre es contenido de demo. | Cerrado |
| [F-020](findings/F-020.md) | 2026-08-07 | `INFRA` | La migración 0005 rompió el login, y el mensaje de error lo tapó. | Cerrado |
| [F-021](findings/F-021.md) | 2026-08-07 | `HARNESS` | Las migraciones 0005 y 0006 añaden la misma columna dos veces y el registro cuenta una historia que los ficheros no contienen. | Cerrado |
| [F-022](findings/F-022.md) | 2026-08-07 | `MODEL` | El Coder pasa una tarea de datos al primer intento, y deja la primera cifra de coste en frío del proyecto. | Cerrado |
| [F-023](findings/F-023.md) | 2026-08-07 | `DESIGN` | El diseño aprobado de INV-01 promete cuatro cosas que el MVP no tiene, y una es un agujero del propio diseño. | Abierto |
| [F-024](findings/F-024.md) | 2026-08-07 | `HARNESS` | Dos trampas para el Test-runner del día 5, las dos de la misma familia que F-003: comparar contra el mock en vez de contra el spec. | Cerrado |
| [F-025](findings/F-025.md) | 2026-08-07 | `DESIGN` | El HTML de cada pantalla lleva un shell distinto del shell base aprobado, y eso va a romper el criterio C2 del arnés desde el día 5. | Cerrado |
| [F-026](findings/F-026.md) | 2026-08-09 | `HARNESS` | El chip decía `Desactualizados (3)` sobre una tabla con dos filas en naranja: la misma regla del spec implementada dos veces, con dos borde... | Cerrado |
| [F-027](findings/F-027.md) | 2026-08-09 | `SPEC-GAP` | La spec de MSG-01 promete dos cosas que el esquema no puede sostener, y una de ellas se contradice consigo misma dos secciones más abajo. | CERRADO 18-nov-2026: (a) registro de lectura en `0082`, Panel y lista de Hilos lo pintan (PO); (b) a favor de la §7 |
| [F-028](findings/F-028.md) | 2026-08-10 | `HARNESS` | `npm` no se podía ejecutar, y los checks lo reportaron como si el Coder hubiera fallado. | Cerrado |
| [F-029](findings/F-029.md) | 2026-08-10 | `HARNESS` | C4 suspendió tres veces un componente correctamente tipado. | Cerrado |
| [F-030](findings/F-030.md) | 2026-08-10 | `HARNESS` | La tarea declaraba `data_layer` y el prompt no lo entregaba. | Cerrado |
| [F-031](findings/F-031.md) | 2026-08-10 | `HARNESS` | C2 no se había ejecutado ni una vez en todo el proyecto. | Cerrado |
| [F-032](findings/F-032.md) | 2026-08-10 | `HARNESS` | La salida de los checks se perdía por decodificarse en cp1252. | Cerrado |
| [F-033](findings/F-033.md) | 2026-08-10 | `HARNESS` | El CSV no distingue un check en ROJO de un check INEJECUTABLE | Cerrado el 12-ago: tercer estado por che |
| [F-034](findings/F-034.md) | 2026-08-10 | `SPEC-GAP` | Al formato congelado el día 4 le faltaba un campo, y se vio en su primer uso real. | Cerrado |
| [F-035](findings/F-035.md) | 2026-08-10 | `DESIGN` | El panel de contenido salió sin padding | Cerrado |
| [F-036](findings/F-036.md) | 2026-08-10 | `MODEL` | El dato del día sobre el Coder, y no es el que se esperaba medir. | Abierto |
| [F-037](findings/F-037.md) | 2026-08-10 | `INFRA` | Por qué la CI llevaba roja desde el día 2, y no era nada de lo que se sospechaba. | Cerrado |
| [F-038](findings/F-038.md) | 2026-08-10 | `INFRA` | La contraseña de la cuenta de pruebas ha estado descargable en texto plano desde un repositorio público. | Cerrado |
| [F-039](findings/F-039.md) | 2026-08-10 | `SPEC-GAP` | Dos specs cerradas dicen cosas distintas sobre cuándo se habilita "Consultar seleccionados", y no es un matiz de redacción. | CERRADO 14-oct: la capability y la spec de pantalla coinciden en ≥ 1 fila, y el código también |
| [F-040](findings/F-040.md) | 2026-08-10 | `SPEC-GAP` | Una advertencia del fichero de relevo no sobrevivió a comprobarla, y es justo para eso que existe la regla. | Cerrado |
| [F-041](findings/F-041.md) | 2026-08-10 | `DESIGN` | El HTML aprobado de SRCH-01 titula la pantalla "Mis consultas"; su spec la titula "Resultados de búsqueda". | Cerrado |
| [F-042](findings/F-042.md) | 2026-08-10 | `HARNESS` | La corrida en seco ignora la tarea que se le pasa. | Cerrado |
| [F-043](findings/F-043.md) | 2026-08-10 | `SPEC-GAP` | La máquina de estados que el `Plan §7` dibuja no es la del spec cerrado ni la del DDL desplegado, y el trabajo del día se llama literalment... | Abierto |
| [F-044](findings/F-044.md) | 2026-08-10 | `SPEC-GAP` | Nadie escribe `threads.state`, y MSG-01 lleva desde ayer pintando badges de esa columna. | Cerrado |
| [F-045](findings/F-045.md) | 2026-08-10 | `SPEC-GAP` | Cuatro specs aprobadas dicen que `CERRADO SIN ACUERDO` es irreversible, y ninguna contempla reabrir el hilo escribiendo. | Cerrado |
| [F-046](findings/F-046.md) | 2026-08-10 | `HARNESS` | El escalado reventó al imprimir su propia razón, y la razón se perdió. | Cerrado |
| [F-047](findings/F-047.md) | 2026-08-10 | `HARNESS` | La corrida escaló 3/3 y lo que suspendió fue el contrato de aceptación, no el artefacto. | Cerrado |
| [F-048](findings/F-048.md) | 2026-08-10 | `HARNESS` | La convención ASCII del JSON de tarea se filtró a literales que ve el usuario. | Cerrado |
| [F-049](findings/F-049.md) | 2026-08-10 | `HARNESS` | Un test de aceptación exigía un control que el `component_api` no daba con qué implementar. | Cerrado |
| [F-050](findings/F-050.md) | 2026-08-10 | `INFRA` | Detrás de F-037 había una segunda causa: a la clave le sobraba un `;`. | Cerrado |
| [F-051](findings/F-051.md) | 2026-08-10 | `SPEC-GAP` | Una organización podía aceptar su propia oferta. | Cerrado |
| [F-052](findings/F-052.md) | 2026-08-11 | `INFRA` | Una suite que no arranca deja de cubrirse a sí misma, y acumula defectos propios que solo aparecen el día que vuelve a correr. | Cerrado |
| [F-053](findings/F-053.md) | 2026-08-11 | `INFRA` | Quinta vez que el veredicto sobrevive y la razón no, y esta en el trabajo de esquema. | Cerrado |
| [F-054](findings/F-054.md) | 2026-08-11 | `INFRA` | La ruta de despliegue que este registro le dio al PO no existe. | Cerrado |
| [F-055](findings/F-055.md) | 2026-08-11 | `INFRA` | Las dos migraciones que cerraban dos agujeros vivos no las prueba nada. | Cerrado |
| [F-056](findings/F-056.md) | 2026-08-11 | `INFRA` | La guardia que cerraba F-051 se desactivaba a sí misma, y estuvo así en producción. | Cerrado |
| [F-057](findings/F-057.md) | 2026-08-11 | `HARNESS` | El arnés solo sabía enseñar UNA capa de datos, y MSG-02 importa de tres. | Cerrado |
| [F-058](findings/F-058.md) | 2026-08-11 | `HARNESS` | Nueve asertos del contrato de MSG-02 pasaban en VERDE contra un componente que no pintaba nada. | Cerrado |
| [F-059](findings/F-059.md) | 2026-08-11 | `MODEL` | Tercera pantalla seguida que escala 3/3, y por tercera vez el modelo tuvo la salida exacta de `tsc` delante en dos reintentos sin resolverl... | Cerrado |
| [F-060](findings/F-060.md) | 2026-08-11 | `HARNESS` | Quinta repetición de F-046, esta vez de mi propia mano: la escalada volvió a no verse en el código de salida. | Cerrado |
| [F-061](findings/F-061.md) | 2026-08-11 | `INFRA` | La publicación `supabase_realtime` estaba VACÍA, y SP-3 la dio por buena el día 1. | Cerrado |
| [F-062](findings/F-062.md) | 2026-08-11 | `INFRA` | 0011 funcionaba contra el remoto y reventaba la CI. | Cerrado |
| [F-063](findings/F-063.md) | 2026-08-11 | `HARNESS` | Construir una pantalla por el arnés deja DOS commits rojos en la CI, y los dos son rojos por diseño. | Cerrado |
| [F-064](findings/F-064.md) | 2026-08-11 | `HARNESS` | ⚠ EL REINTENTO DEL ARNÉS NO LE ENSEÑA AL CODER EL CÓDIGO QUE ESCRIBIÓ, y eso invalida tres días de conclusiones sobre el modelo. | CERRADO el 12-ago-2026 a las 10:12 en `e |
| [F-065](findings/F-065.md) | 2026-08-12 | `SPEC-GAP` | ⚠ `Dia-08_decisiones_e2ee.md` AFIRMABA CON LA PALABRA "COMPROBADO" ALGO QUE NO ERA CIERTO, y detrás de esa afirmación iba una migración inn... | Cerrado el 12-ago: 0012 escrita sin colu |
| [F-066](findings/F-066.md) | 2026-08-12 | `HARNESS` | Un aserto negativo del e2e que NUNCA pudo casar, y llevaba un día en verde diciendo que medía la frontera del cifrado. | Cerrado el 12-ago |
| [F-067](findings/F-067.md) | 2026-08-12 | `SPEC-GAP` | Divergencia deliberada de ADR-001, registrada y no escondida: | ABIERTO, agravado 14-oct: la semilla está en el JS de producción; ver el hallazgo y `BACKLOG-V1.md` |
| [F-068](findings/F-068.md) | 2026-08-12 | `HARNESS` | ⚠ EL ARNÉS LE MANDA AL CODER LOS CÓDIGOS DE COLOR DE LA TERMINAL COMO TEXTO, y el intento 3 pegó dos dentro de un `import`. | Cerrado |
| [F-069](findings/F-069.md) | 2026-08-12 | `HARNESS` | El único defecto real del intento 1 lo causó mi tarea: le di el `style_reference` equivocado. | Cerrado |
| [F-070](findings/F-070.md) | 2026-08-12 | `HARNESS` | ⚠ LOS CUATRO CHECKS DEL ARNÉS NO VEN EL E2E, así que un artefacto puede salir 4/4 VERDE y romper la suite entera. | Cerrado |
| [F-071](findings/F-071.md) | 2026-08-12 | `INFRA` | La orden que le di al PO —"añade `SUPABASE_SERVICE_KEY` como secret de GitHub"— no habría servido de nada, y por dos motivos independientes. | Cerrado |
| [F-072](findings/F-072.md) | 2026-08-12 | `INFRA` | El primer despliegue a Vercel falló, y la simulación que escribí para que no fallara no podía haberlo cazado. | Cerrado |
| [F-073](findings/F-073.md) | 2026-08-12 | `INFRA` | La CLI de Supabase está logueada en la cuenta equivocada, y la respuesta del PO daba por hecho que no. | Cerrado |
| [F-074](findings/F-074.md) | 2026-08-12 | `HARNESS` | Tres asertos negativos de MI PROPIO contrato pasaban contra un fichero vacío | Cerrado |
| [F-075](findings/F-075.md) | 2026-08-12 | `MODEL` | EL RIESGO #1 DEL PROYECTO, OBSERVADO. | Cerrado |
| [F-076](findings/F-076.md) | 2026-08-12 | `HARNESS` | Los tests de unidad no vieron que la aplicación real había cambiado de comportamiento; el e2e sí. | Cerrado |
| [F-077](findings/F-077.md) | 2026-08-13 | `HARNESS` | Cuatro selectores del contrato de aceptación se corrigieron DESPUÉS de ver el artefacto, y eso contamina la medida. | Cerrado |
| [F-078](findings/F-078.md) | 2026-08-13 | `HARNESS` | ESTA ENTRADA SE ESCRIBIÓ MAL Y SE CORRIGE ENTERA. | Cerrado |
| [F-079](findings/F-079.md) | 2026-08-13 | `MODEL` | EL ÚNICO DEFECTO REAL DEL ARTEFACTO, y era un bucle infinito de consultas. | Cerrado |
| [F-080](findings/F-080.md) | 2026-08-13 | `HARNESS` | Un aserto de aislamiento demasiado ancho prohibía el producto. | Cerrado |
| [F-081](findings/F-081.md) | 2026-08-13 | `HARNESS` | Escribí en el relevo, como 🔴 dirigido al PO, que la `DEEPSEEK_API_KEY` estaba rotada. Me lo inventé. | CERRADO el 17-ago por el PO: no hubo nin |
| [F-082](findings/F-082.md) | 2026-08-13 | `MODEL` | `ON CONFLICT DO NOTHING` no evita que un trigger `BEFORE INSERT` se dispare. | Cerrado |
| [F-083](findings/F-083.md) | 2026-08-13 | `MODEL` | `sendInquiries` envolvía la CEK solo para el distribuidor, nunca para quien escribía. | Cerrado |
| [F-084](findings/F-084.md) | 2026-08-13 | `INFRA` | 🔴 **Las tres variables de entorno de *Production* en Vercel valían literalmente `"n"`, puestas así desde el 12-ago. | Cerrado |
| [F-085](findings/F-085.md) | 2026-08-13 | `HARNESS` | `ESTADO.md` afirmó durante dos días seguidos que el día 11 (`Plan §3`) era la reunión con el socio, sin comprobarlo contra `Plan §10`. | Cerrado |
| [F-086](findings/F-086.md) | 2026-08-14 | `DESIGN` | El tooltip nativo de un botón deshabilitado no se ve en Chromium, y el texto de repuesto es invisible para quien no usa lector de pantalla. | Cerrado |
| [F-087](findings/F-087.md) | 2026-08-14 | `SPEC-GAP` | Una selección mixta (filas nuevas + ya consultadas) no avisa de cuántas se omitieron. | Cerrado |
| [F-088](findings/F-088.md) | 2026-08-14 | `DESIGN` | La tabla de resultados de SRCH-01 no tiene scroll vertical en ningún punto de la cadena de contenedores — el contenido que no cabe en el al... | Cerrado |
| [F-089](findings/F-089.md) | 2026-08-14 | `HARNESS` | `ESTADO.md` describió un estado de la base que la base real no tiene, y nadie lo comprobó con SQL antes de escribirlo. | Cerrado |
| [F-090](findings/F-090.md) | 2026-08-14 | `SPEC-GAP` | VERA no tiene ninguna herramienta que lea el contenido de un hilo, y al preguntarle algo sobre el hilo abierto no dice que no puede — lo ma... | Cerrado |
| [F-091](findings/F-091.md) | 2026-08-14 | `HARNESS` | `ESTADO.md` marcó el panel de vista-servidor como "CERRADO" el 13-ago sin que el commit hubiera llegado nunca a la URL de Vercel que Álvaro... | Cerrado |
| [F-092](findings/F-092.md) | 2026-08-14 | `HARNESS` | `ESTADO.md` citaba `Plan §3` para el trabajo de los días 10 y 11, y `Plan §3` es Sprint 1 (días 1-5) | Cerrado |
| [F-093](findings/F-093.md) | 2026-08-14 | `DESIGN` | MSG-01 tenía el mismo defecto de recorte que SRCH-01, y no se vio porque la lista de hilos todavía es corta. | Cerrado |
| [F-094](findings/F-094.md) | 2026-08-14 | `HARNESS` | El catálogo de demo envejece solo, y el aserto que debía vigilarlo solo miraba un lado. | Cerrado |
| [F-095](findings/F-095.md) | 2026-08-14 | `HARNESS` | `ESTADO.md` volvió a describir un estado de la base que la base no tiene —tercera vez (F-012, F-089)— pero esta vez la causa es mecánica y ... | Cerrado |
| [F-096](findings/F-096.md) | 2026-08-16 | `HARNESS` | La suite e2e repone la siembra de demo al ARRANCAR y no al terminar, así que se va dejando la base rota — y la rotura concreta es que MSG-0... | Cerrado |
| [F-097](findings/F-097.md) | 2026-08-16 | `SPEC-GAP` | conteste bien y sea mentira | Cerrado |
| [F-098](findings/F-098.md) | 2026-08-16 | `INFRA` | El entorno de demo se queda sin aislar: demo y pruebas siguen compartiendo `troxminloxkjwihwfevs`. | CERRADO 14-oct: la CI corre contra `bearingworld-e2e`; residuo: `npm run e2e` local a secas toca el compartido |
| [F-099](findings/F-099.md) | 2026-08-16 | `SPEC-GAP` | La aplicación no tiene ninguna forma de ORIGINAR una oferta. Solo existe la contraoferta, que exige una oferta anterior — así que un vended... | CERRADO 14-oct: `create_offer` (0055) y «Crear oferta» / «Responder con oferta» existen |
| [F-100](findings/F-100.md) | 2026-08-16 | `DESIGN` | Los botones `Consultar` y `Contactar` de cada fila de SRCH-01 están habilitados y no hacen NADA — clic y silencio— y como el botón masivo e... | Cerrado |
| [F-101](findings/F-101.md) | 2026-08-16 | `SPEC-GAP` | VERA es de un solo turno: nunca recibe la pregunta anterior, así que cualquier refinamiento se ejecuta como búsqueda nueva y devuelve el ca... | CERRADO 15-oct-2026: construido y medido contra Sonnet 5 (`F-258`); el filtro quitado a mano (B2), resuelto con un control en la herramienta |
| [F-102](findings/F-102.md) | 2026-08-16 | `SPEC-GAP` | `listar_mis_hilos` no dice QUIÉN envió el último elemento, y VERA rellena el hueco: afirma que el usuario tiene que responder una consulta ... | Cerrado |
| [F-103](findings/F-103.md) | 2026-08-16 | `MODEL` | VERA contesta en el idioma de quien pregunta, contra lo que dice su propio prompt, y al hacerlo traduce los valores de enum del estado del ... | Cerrado |
| [F-104](findings/F-104.md) | 2026-08-16 | `DESIGN` | VERA responde con markdown y el panel lo pinta en crudo: el usuario ve los asteriscos y las tablas convertidas en una tira de pipes. | Cerrado |
| [F-105](findings/F-105.md) | 2026-08-16 | `MODEL` | VERA no inventa, pero SÍ oculta: ve 13 filas, enseña 8 y descarta 5 bajo un criterio propio que no declara — y las descartadas son las de m... | Cerrado con reserva |
| [F-106](findings/F-106.md) | 2026-08-16 | `SPEC-GAP` | (a) | Cerrado |
| [F-107](findings/F-107.md) | 2026-08-16 | `HARNESS` | 12 | Cerrado |
| [F-108](findings/F-108.md) | 2026-08-16 | `INFRA` | El worktree de la sesión se creó desde `main`, que va 8 commits por detrás, así que no contenía NADA del MVP: ni `app/`, ni `supabase/`, ni... | Cerrado |
| [F-109](findings/F-109.md) | 2026-08-17 | `INFRA` | `npm run demo:reset` llevaba dos jornadas devolviendo verde sin haber ejecutado nunca la línea que estaba rota, y habría reventado la mañan... | Cerrado y verificado ejecutándolo: `221 |
| [F-110](findings/F-110.md) | 2026-08-17 | `HARNESS` | Las dieciséis preguntas del guion existían solo como cita desde el día 13, y `F-105` seguía sin verse actuar. | Cerrado |
| [F-111](findings/F-111.md) | 2026-08-17 | `MODEL` | VERA se niega a dar un dato que sí tiene, y justifica la negativa con una afirmación FALSA sobre la arquitectura del propio producto. | Cerrado |
| [F-112](findings/F-112.md) | 2026-08-28 | ~~`MODEL`~~ → `HARNESS` | El bucle arreglado (B-008/B-009) resuelve unas tareas y no otras, y las que no resuelve fallan EXACTAMENTE igual que antes del arreglo. | Cerrado |
| [F-113](findings/F-113.md) | 2026-08-28 | `HARNESS` | `inputs.decisions` no llega nunca al prompt del Coder. | Cerrado |
| [F-114](findings/F-114.md) | 2026-08-28 | `HARNESS` | El feedback que vuelve al Coder es el recorte de las últimas 40 líneas, así que cuando hay más de dos fallos el arnés elige cuál le enseña ... | Cerrado |
| [F-115](findings/F-115.md) | 2026-08-28 | `HARNESS` | Una corrida puede borrar su propia evidencia sin que nadie se entere, y la del 28-ago lo hizo. | Cerrado |
| [F-116](findings/F-116.md) | 2026-08-28 | `HARNESS` | C2 puntúa tests que el propio contrato marca como fuera del alcance de la tarea. | Cerrado |
| [F-117](findings/F-117.md) | 2026-08-28 | `HARNESS` | C4 lee `!important` como si fuera un `import`, y le imputa al Coder una dependencia inventada. | Cerrado |
| [F-118](findings/F-118.md) | 2026-08-28 | `HARNESS` | `SRCH-01` no puede compilar: la tarea le prohíbe lo que el repo le exige. | Cerrado el 29-ago-2026 en `1183a38`, y e |
| [F-119](findings/F-119.md) | 2026-08-28 | `HARNESS` | Una corrida puede morir o colgarse sin dejar ni una fila, y tarda horas en notarse. | Cerrado a medias |
| [F-120](findings/F-120.md) | 2026-08-29 | `HARNESS` | La señal de vida no llegaba al log: se quedaba en el buffer. | Cerrado |
| [F-121](findings/F-121.md) | 2026-08-29 | `HARNESS` | Dos corridas midieron a la vez sobre el mismo `app/src`, y ninguna de las dos se enteró. | Cerrado |
| [F-122](findings/F-122.md) | 2026-08-29 | `HARNESS` | Un timeout dentro del proceso no protege de un proceso bloqueado. | Cerrado |
| [F-123](findings/F-123.md) | 2026-08-29 | `HARNESS` | La tarea de SRCH-01 le prohíbe al Coder, por escrito, lo que su contrato de aceptación le exige. | Cerrado |
| [F-124](findings/F-124.md) | 2026-08-29 | `HARNESS` | El cerrojo de `F-121` y el plazo de `F-122` se peleaban: el plazo garantizaba que el cerrojo se quedara puesto. | Cerrado |
| [F-125](findings/F-125.md) | 2026-08-29 | `HARNESS` | El e2e de `SRCH-01` busca un nombre accesible que la tarea no declara. | Cerrado |
| [F-126](findings/F-126.md) | 2026-08-29 | `HARNESS` | CORREGIDO AL VERIFICARLO: la primera redacción de esta fila era falsa en dos tercios. | Cerrado |
| [F-127](findings/F-127.md) | 2026-08-29 | `HARNESS` | El contrato de `MSG-01` busca el aviso de error por su ROL y la tarea no lo pide. | Cerrado |
| [F-128](findings/F-128.md) | 2026-08-29 | `HARNESS` | El contrato exige que el aviso de error enseñe el error DE VERDAD, y nadie se lo pide al Coder. | Cerrado |
| [F-129](findings/F-129.md) | 2026-08-30 | `HARNESS` | Una decisión viva del relevo afirma una marca que no existe en ningún sitio. | Cerrado |
| [F-130](findings/F-130.md) | 2026-08-30 | `HARNESS` | El guardia solo lee literales entrecomillados, y el contrato busca la mitad de las cosas con expresiones regulares. | Cerrado |
| [F-131](findings/F-131.md) | 2026-08-30 | `HARNESS` | La tarea le enseña al Coder qué roles ESCRIBIR y no le dice ninguno que no deba PISAR — y ha pisado el que sostiene siete asertos. | Cerrado |
| [F-132](findings/F-132.md) | 2026-08-30 | `PROCESO` | «Fundación V1 · no empezada» era falso, y el entregable que sí está hecho es el caro. | Cerrado con documento; el hito sigue abi |
| [F-133](findings/F-133.md) | 2026-08-30 | `PROCESO` | Un ref de organización usado como ref de proyecto, en la sección que existe para que nadie adivine refs. | Cerrado |
| [F-134](findings/F-134.md) | 2026-08-30 | `HARNESS` | `MSG-01` no puede sacar 4/4 por construcción, y el arnés lo apunta como fallo del artefacto. | Abierto |
| [F-135](findings/F-135.md) | 2026-08-30 | `TEST` | Dos tests e2e de `MSG-02` pasan sin que `MSG-02` llegue a abrirse. | Cerrado |
| [F-136](findings/F-136.md) | 2026-08-30 | `HARNESS` | Las tres corridas de la primera medida con `n>1` del proyecto no dejaron ni un log, y el hueco de `.gitignore` para versionarlos se había a... | Cerrado |
| [F-137](findings/F-137.md) | 2026-08-31 | `HARNESS` | Un `TS2375` que no protegía nada. | Cerrado |
| [F-138](findings/F-138.md) | 2026-08-31 | `HARNESS` | Un `data-testid` que solo existía por costumbre, nunca por contrato. | Cerrado |
| [F-139](findings/F-139.md) | 2026-08-31 | `HARNESS` | `Nuevo contacto: 9 de 9` no era del modelo — era la misma clase que `F-138`, con una vuelta de tuerca. | Cerrado |
| [F-140](findings/F-140.md) | 2026-09-01 | `HARNESS` | El propio arreglo de `F-139` rompió el guardia que prueba `F-128`, y las tres CI siguientes salieron rojas sin que nadie lo notara hasta ce... | Cerrado |
| [F-141](findings/F-141.md) | 2026-09-01 | `HARNESS` | El estado vacío nunca declaró su FORMA, solo su contenido — y a la sexta corrida le tocó la forma equivocada. | Cerrado |
| [F-142](findings/F-142.md) | 2026-09-01 | `HARNESS` | `_nota_accesibilidad` de `PANEL-01` describe un contrato de aceptación que ya no existe — lleva desactualizada desde `F-077` (13-ago). | Cerrado |
| [F-143](findings/F-143.md) | 2026-09-03 | `HARNESS` | Dos corridas seguidas, el mismo `TS2322` en el mismo objeto: el diccionario tono→clase se declara sin el `\/ undefined` que el proyecto exi... | Cerrado |
| [F-144](findings/F-144.md) | 2026-09-03 | `HARNESS` | El mismo literal `fuera del MVP` hace falta en DOS sitios independientes, y solo estaba declarado en uno. | Cerrado |
| [F-145](findings/F-145.md) | 2026-09-04 | `HARNESS` | Un `aria-label` correcto rompe el aserto que busca el botón por su número, y la tarea no decía que el número tenía que ser el nombre accesi... | Cerrado |
| [F-146](findings/F-146.md) | 2026-09-04 | `INFRA` | `revoke execute … from public` no le quita nada a `anon`, y llevaba así desde `0012`. | Cerrado |
| [F-147](findings/F-147.md) | 2026-09-04 | `HARNESS` | La frase del estado vacío tiene que vivir en UN solo nodo, y la tarea declaraba el botón y el motivo pero nunca la frase. | Cerrado |
| [F-148](findings/F-148.md) | 2026-09-04 | `INFRA` | Desde `0019` (3-sep), encender el interruptor de D-7 dejaba a esa organización sin poder escribir NADA: ni un mensaje, ni una consulta, ni ... | Cerrado |
| [F-149](findings/F-149.md) | 2026-09-05 | `INFRA` | Un dato escrito y confirmado dos veces desapareció solo, y la causa no era la aplicación: era esta misma sesión. | Cerrado |
| [F-150](findings/F-150.md) | 2026-09-06 | `INFRA` | F-091 y F-072 quedaron "cerrados" en su día con un parche de proceso, no de causa: el despliegue seguía siendo manual, así que el mismo hue... | Cerrado |
| [F-151](findings/F-151.md) | 2026-09-07 | `INFRA` | Tres tokens de Vercel seguidos fallaron con variantes del mismo error (`"User not found"`, luego `"Not able to load user... 404"`), y la ca... | Cerrado |
| [F-152](findings/F-152.md) | 2026-09-10 | `MODEL` | **`18b`-`18e` salieron verdes al primer intento, igual que las cinco de la 17. | Cerrado |
| [F-153](findings/F-153.md) | 2026-09-10 | `INFRA` | Tres causas encadenadas, ninguna visible desde el dashboard. | Cerrado |
| [F-154](findings/F-154.md) | 2026-09-10 | `INFRA` | Ni V-1 ni V-2 de `app.guard_cek_recipients` (`0023`) comprobaban que cada `member_id` de `p_keys` perteneciera a ALGUNA de las dos organiza... | Cerrado |
| [F-155](findings/F-155.md) | 2026-09-10 | `INFRA` | `create_thread_item` y `counter_offer` calculaban la organización de enfrente (`otra`) con un `SELECT` normal sobre `threads`, sujeto a RLS... | Cerrado |
| [F-156](findings/F-156.md) | 2026-09-10 | `INFRA` | El guardia "ya has consultado esta referencia con este distribuidor" de `create_inquiry` (0014/0023) se saltaba en silencio para cualquier ... | Cerrado |
| [F-157](findings/F-157.md) | 2026-09-11 | `HARNESS` | El medidor del coste de orquestación BORRA su propia historia cada vez que se usa. | Cerrado |
| [F-158](findings/F-158.md) | 2026-09-11 | `DESIGN` | La spec aprobada de `ADMIN-01` se contradice a sí misma en el umbral de un indicador de color. | Cerrado el 17-sep |
| [F-159](findings/F-159.md) | 2026-09-11 | `HARNESS` | Un test de e2e que puede fallar sin que haya ningún defecto, y falla justo cuando la máquina va lenta. | Cerrado |
| [F-160](findings/F-160.md) | 2026-09-11 | `HARNESS` | `--seco` escalaba en FALSO sobre las seis tareas del corpus, `DIR-01` incluida, sin que ninguna tuviera nada que ver con un escalado real. | Cerrado |
| [F-161](findings/F-161.md) | 2026-09-13 | `HARNESS` | `DIR-01` escaló al humano al tercer intento, y el veredicto no depende del artefacto que generó el Coder. | Cerrado |
| [F-162](findings/F-162.md) | 2026-09-13 | `HARNESS` | `ADMIN-01` escaló al humano al tercer intento, y las tres fallas propias del artefacto -las que `F-161`/`FORO-01` no explica- eran del prop... | Cerrado |
| [F-163](findings/F-163.md) | 2026-09-14 | `HARNESS` | `orchestration_pricing.py` llevaba dos días sin tarifa para `claude-haiku-4-5-20251001`, y la fila que alguien le añadió sin pedirlo -rever... | Cerrado |
| [F-164](findings/F-164.md) | 2026-09-17 | `PROCESO` | El push del cierre del Día 16 no disparó CI porque su propio mensaje nombraba el marcador de salto. | Cerrado |
| [F-165](findings/F-165.md) | 2026-09-17 | `INFRA` | Playwright revienta en CI desde que existe el e2e de `ADMIN-01` (11-sep, `2932e1a`): `ci.yml` nunca le pasó `E2E_OPERATOR_EMAIL`/`E2E_OPERA... | Cerrado |
| [F-166](findings/F-166.md) | 2026-09-17 | `HARNESS` | El e2e declarado de `ADMIN-01` no se había ejecutado NUNCA —ni en la corrida del arnés ni en CI— y el arnés lo contó como verde. | Cerrado |
| [F-167](findings/F-167.md) | 2026-09-17 | `INFRA` | Con los cuatro jobs de prueba en verde, el despliegue falló igual: `supabase functions deploy vera` devolvió `401 Unauthorized` con el toke... | Desacoplado y verificado: en el run `352 |
| [F-168](findings/F-168.md) | 2026-09-17 | `INFRA` | La app de producción (`rin-world-io.vercel.app`) no arranca, y lleva así desde el 8-sep. | Cerrado el 17-sep |
| [F-169](findings/F-169.md) | 2026-09-17 | `PROCESO` | La revisión C5 de `ADMIN-01` dejó descuadrada la siembra de la base de producción, y el e2e local lo cazó como 3 de 4 en rojo. | Cerrado el 17-sep |
| [F-170](findings/F-170.md) | 2026-09-17 | `SPEC-GAP` | `F-158` no era un caso aislado: once contradicciones más de la misma clase | Cerrado el 17-sep, las once: `INVT-01` |
| [F-171](findings/F-171.md) | 2026-09-17 | `INFRA` | El paso «Producción sirve la app» puede dar verde contra el despliegue ANTERIOR. | CERRADO 14-oct: el paso espera a ver el SHA del commit en el bundle; comprobado en el run 38605908970 |
| [F-172](findings/F-172.md) | 2026-09-18 | `DESIGN` | ningún | Cerrado |
| [F-173](findings/F-173.md) | 2026-09-18 | `HARNESS` | el límite no limitaba a nadie | Cerrado el mismo día, antes de aplicar a |
| [F-174](findings/F-174.md) | 2026-09-18 | `HARNESS` | `ForumThread. | Cerrado el mismo día |
| [F-175](findings/F-175.md) | 2026-09-18 | `HARNESS` | El commit se dejó SIN `[skip ci]` en un momento en que el repo ya tenía `ForumThread. | Cerrado sin acción -el rojo era exacto y |
| [F-176](findings/F-176.md) | 2026-09-18 | `HARNESS` | no generó ningún run de CI | Cerrado sin acción correctiva sobre el c |
| [F-177](findings/F-177.md) | 2026-09-18 | `INFRA` | `authenticated` -y en varias tablas, hasta `anon`- tiene INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN de sobra en CASI TODA ta... | Cerrado como comprobación, no como parch |
| [F-178](findings/F-178.md) | 2026-09-18 | `HARNESS` | 2 reacciones en vez de 1 | Cerrado el mismo día: dato restaurado, C |
| [F-179](findings/F-179.md) | 2026-09-19 | `SPEC-GAP` | sombrea otra fila | Cerrado el 19-sep |
| [F-180](findings/F-180.md) | 2026-09-19 | `SPEC-GAP` | seis | Cerrado el 19-sep |
| [F-181](findings/F-181.md) | 2026-09-20 | `HARNESS` | escapa las comillas | Cerrado el 20-sep |
| [F-182](findings/F-182.md) | 2026-09-20 | `HARNESS` | que no capturaba nadie | Cerrado el 20-sep, antes de la primera c |
| [F-183](findings/F-183.md) | 2026-09-20 | `HARNESS` | Los ocho fallos eran del contrato de aceptación, no del artefacto. | Cerrado el 20-sep |
| [F-184](findings/F-184.md) | 2026-09-20 | `HARNESS` | 36 de las 49 líneas del recorte que vuelve al Coder eran avisos de Node | Cerrado el 21-sep-2026 |
| [F-185](findings/F-185.md) | 2026-09-20 | `MODEL` | La API pública de Atria no sostiene, de forma fiable, una respuesta del tamaño de una pantalla entera. | Cerrado como decisión: `CLAUDE |
| [F-186](findings/F-186.md) | 2026-09-21 | `DESIGN` | (1) dos «x» | Cerrado el 21-sep-2026; confirmado por e |
| [F-187](findings/F-187.md) | 2026-09-21 | `PROCESO` | El Día 20 de `ESTADO-V1.md` afirmaba que `F-161`/`F-162` «fijaron que una escalada cuenta sea cual sea la causa». Es al revés para la cifra... | Cerrado el 21-sep-2026 |
| [F-188](findings/F-188.md) | 2026-09-21 | `PROCESO` | `entornos.md` dice que el desarrollo local «comparte el proyecto de staging (`bearingworld-e2e`)»; con el `app/.env` actual, `npm run dev` ... | Cerrado como decisión |
| [F-189](findings/F-189.md) | 2026-09-22 | `DESIGN` | Confirmado, en un navegador real (no jsdom, que no calcula layout). | Cerrado el 22-sep-2026, confirmado por e |
| [F-190](findings/F-190.md) | 2026-09-22 | `DESIGN` | Confirmado por el PO: ninguna de las dos tiene scroll propio. | Cerrado el 22-sep-2026, confirmación del |
| [F-191](findings/F-191.md) | 2026-09-24 | `ENTORNO` | Consecuencia: el banco de esquema oficial no se pudo correr hoy | Cerrado el 24-sep-2026 por el PO |
| [F-192](findings/F-192.md) | 2026-09-24 | `SEGURIDAD` | Supabase concede ALL sobre cada tabla nueva de `public` a `anon`, `authenticated` y `service_role` por DEFAULT PRIVILEGES, y `00_auth_stub.... | CERRADO (20-oct): `0071` aplicada en las dos bases; `06_privilegios_asserts.sql` en el banco |
| [F-193](findings/F-193.md) | 2026-09-24 | `HARNESS` | Fallo del entorno, no del artefacto. | Cerrado |
| [F-194](findings/F-194.md) | 2026-09-24 | `CONTRATO` | defectos de mi contrato | Cerrado el 24-sep-2026 |
| [F-195](findings/F-195.md) | 2026-09-24 | `DATOS` | Producción tenía una reacción DESPLAZADA respecto a la siembra: la de `c003` post 2 estaba en `c004` post 2 (5 reacciones en total, la últi... | Residuo cerrado; `F-178` |
| [F-196](findings/F-196.md) | 2026-09-24 | `SPEC` | Tres contradicciones de la spec resueltas por mí, para que el PO las confirme o cambie | CERRADO, aceptado por el PO |
| [F-197](findings/F-197.md) | 2026-09-24 | `MEDIDA` | `orchestration_metrics` solo escanea los worktrees de este repo y no la habría visto | Cerrado para esta cifra, abierto como hu |
| [F-198](findings/F-198.md) | 2026-09-24 | `HARNESS` | El Coder la cumplió sin intervención | Cerrado |
| [F-199](findings/F-199.md) | 2026-09-24 | `HARNESS` | El shell de la herramienta de comandos se come una capa de barras invertidas dentro de un heredoc, incluso entrecomillado (`<<'EOF'`). | Cerrado el 24-sep-2026 |
| [F-200](findings/F-200.md) | 2026-09-24 | `CONTRATO` | Ninguna de las tres escaladas fue del Coder salvo un tramo: | Cerrado |
| [F-201](findings/F-201.md) | 2026-09-24 | `UI` | no se han tocado | CERRADO sin acción |
| [F-202](findings/F-202.md) | 2026-09-24 | `SPEC` | La spec de INV-07 promete lo que el modelo de datos no expresa: | CERRADO sin acción |
| [F-203](findings/F-203.md) | 2026-09-24 | `SPEC` | no agrupa cuatro cifras | Cerrado como decisión, reversible |
| [F-204](findings/F-204.md) | 2026-09-24 | `SPEC` | `Crear watchers para referencias sin stock` | CERRADO sin acción |
| [F-205](findings/F-205.md) | 2026-09-24 | `MEDIDA` | Las cifras 7 y 8 de las dos pantallas NO son limpias y no se van a poder limpiar | Cerrado como límite conocido: la serie d |
| [F-206](findings/F-206.md) | 2026-09-24 | `UI` | (1) Real, de diseño: |  |
| [F-207](findings/F-207.md) | 2026-09-24 | `DOC` | El relevo decía algo falso sobre `INV-07`: | Cerrado |
| [F-208](findings/F-208.md) | 2026-09-24 | `DATOS` | No encuentra por cuatro causas de datos y una de código: |  |
| [F-209](findings/F-209.md) | 2026-09-24 | `DESIGN` | Lo que recordaba es el diseño aprobado (`INV-07 · VIS v1.0.html`), no la pantalla construida: | Cerrado; el PO lo confirmó el 25-sep |
| [F-210](findings/F-210.md) | 2026-09-24 | `DESIGN` | Comparación medida en el navegador, elemento por elemento, contra `INV-07 · VIS v1.0.html` | Cerrado; el PO lo confirmó el 25-sep |

---

## Cierres del 12-ago (tarde), tras las respuestas del PO

| Hallazgo | Cómo queda |
|---|---|
| **F-064** | **CERRADO CON DATO, no con hipótesis.** Se arregló el bucle (B-008) y se relanzó **VND-01** —misma tarea, mismo contrato, mismo repo, único cambio el bucle—. Bucle roto: **escalado 3/3, $0,026346**. Bucle arreglado: **VERDE en 2, $0,017783, cero líneas de revisión a mano**. Y el mecanismo se ve en los tokens: el reintento pasó de **39.163** tokens de salida a **14.361**, porque con su propio código delante el modelo hace una corrección dirigida en vez de regenerar los cuatro ficheros. Resolvió el defecto exacto que no resolvió en tres intentos por la mañana. **Lo que NO se cierra: las cuatro corridas anteriores siguen sin valer como dato sobre el modelo.** |
| **F-068** | **Cerrado (B-009).** Color apagado en origen (`NO_COLOR=1`, `FORCE_COLOR=0`) más `strip_ansi` en la frontera, con el ESC opcional en el patrón — que era lo que se colaba. Verificado en la corrida siguiente: **0 secuencias**, frente a 72. |
| **F-054** | **Cerrado. La CLI es la ruta oficial y el repo la fuente de verdad.** Y sin renombrar nada: medido contra un Postgres desechable, la CLI 2.109 parsea `0001`…`0012` como versiones y **aplica las doce desde cero**. Renombrar habría roto **76 punteros** del tipo `0003:269`. El registro del remoto se alineó a `0001`…`0012`. **Falta una orden del PO: `supabase link`**, que pide la contraseña de la base. |
| **F-063** | **Cerrado.** Convención en `CLAUDE.md` §1.6: los commits previsiblemente rojos del arnés llevan `[skip ci]` con el motivo en el cuerpo; la CI entera va en el de la revisión. **Un artefacto verde no lo lleva** — salvo LOGIN-01, que era verde para el arnés y rojo para la CI (F-070), y lo dice en su commit. |
| **F-016** | **Cerrado.** LOGIN-01 tiene spec propia (`LOGIN-01_spec.md`, marcada como no cerrada), contrato de 17 asertos verificado en rojo total, y pantalla construida por el Coder **verde al primer intento**. |
| **F-038** | **Reabierto y vuelto a cerrar el mismo día**, por F-070. La mitigación seguía escrita y un `disabled` de más la desactivaba. Ahora hay un aserto que lo fija. |
| **F-033** | **Cerrado, y con las dos mitades que pidió el PO.** (1) **Tercer estado por check** — `verde` / `rojo` / `inejecutable`, con columna propia `checks_inejecutables` en el CSV y mención aparte en `resultado`. **No se deduce del código de salida**, y ese fue el hallazgo al implementarlo: `corrida-01` salía con **127** pero `corrida-02` con **1** —vitest arrancó, dijo *"No test files found"* y devolvió 1, indistinguible de un test que falla—. Cada check lo declara donde sabe que no miró; el código de salida es solo la red. **Las 27 filas históricas se han rellenado derivando el valor de los JSON guardados, no de mi suposición sobre el orden: 7 de 27 tenían algún check ciego.** (2) **La métrica del objetivo 4 cambia**: ver abajo. |

### ⚠ El cambio de métrica del objetivo 4 (decisión del PO, 12-ago)

**«Intentos hasta verde» deja de ser la cifra con la que se decide si el arnés sirve en V1.**
No porque esté mal medida ahora, sino porque **es frágil por construcción**: mide el bucle
tanto como al modelo, y el bucle estuvo roto tres días sin que nadie lo notara (F-064) más
otro día con la entrada corrompida (F-068). De las 24 filas de intento sobre pantallas, solo
**3** las produjo un instrumento que hoy creemos sano.

**Pasan a ser la cifra dos medidas que han sobrevivido a los cuatro problemas**, porque no
dependen ni del bucle ni de la rúbrica:

- **líneas tocadas en la revisión a mano sobre líneas del artefacto**, y
- **ficheros que salen sin tocar**.

Viven en `openspec/mvp/harness-review.csv`, una fila por corrida, **derivada de git** —
`commit_artefacto` y `commit_revision` están en cada fila, así que cualquiera puede
recomputarla. Lo que ya hay, con las siete corridas del MVP:

| Corrida | Líneas | Revisión | Sin tocar |
|---|---|---|---|
| MSG-01 · corrida 3 | 695 | +171 / −145 | 0 de 4 |
| SRCH-01 · corrida 1 | 1076 | *(sustituida por la 2, sin revisar)* | — |
| SRCH-01 · corrida 2 | 1089 | +64 / −13 | 3 de 6 |
| MSG-02 | 1294 | +68 / −55 | 6 de 8 |
| VND-01 · bucle roto | 652 | +39 / −4 | 2 de 4 |
| **VND-01 · bucle arreglado** | **629** | **+0 / −0** | **4 de 4** |
| LOGIN-01 | 241 | +8 / −2 | 1 de 2 |

**La tendencia se lee sola, y es lo que "intentos hasta verde" no dejaba ver:** de tocar los
cuatro ficheros en MSG-01 a no tocar ninguno en VND-01 con el bucle arreglado. **El CSV de
intentos sigue existiendo** —el coste, los tokens y el caché se miden ahí y son fiables—;
lo que deja de hacer es responder solo a la pregunta del objetivo 4.

---

## Notas de la puerta de decisión — SP-1 (pendiente cierre por PO)

**Rúbrica (≥3 de 5 para aprobar):**

| # | Criterio | Veredicto |
|---|---|---|
| C1 | Compila (`tsc --noEmit`) | ✅ **pass** (exit 0, sin errores) |
| C2 | Renderiza reconocible vs HTML aprobado | ✅ **pass** — PO 5-ago: "es idéntico, no hay duda" |
| C3 | Usa tokens, no valores inventados | ✅ **pass con matiz** — usa bien todos los tokens definidos; los "inventados" rellenan neutros que el sistema aún no define. Único desvío real: `#ef4444` vs `#dc2626` (ver F-003) |
| C4 | React idiomático (props tipadas, sin `dangerouslySetInnerHTML`) | ✅ **pass** |
| C5 | ¿Lo mantendrías? | ✅ **pass** — PO 5-ago: sí |

**Puerta SUPERADA: 5 de 5.** DeepSeek-V4-Flash entra al camino crítico como nodo Coder. Los
matices (definir tokens neutros y corregir el rojo) están en F-003, no cambian el aprobado.
Aviso de alcance: el spike generó **solo** el componente `InventoryTable` (la tabla), no la
pantalla INV-01 completa — eso es del día 3 en adelante.

---

## Puerta de decisión del día — los tres spikes

| Spike | Pregunta | Resultado | Consecuencia |
|---|---|---|---|
| **SP-1** · Coder | ¿DeepSeek-V4-Flash convierte HTML aprobado a React? | ✅ **PASA 5/5** | DeepSeek al camino crítico como nodo Coder |
| **SP-3** · Realtime | ¿Propaga Supabase entre dos sesiones? | ✅ **PASA** (20/20, <1 s, reconecta solo) | Tiempo real, sin plan B de polling |
| **SP-2** · WebCrypto | ¿Cifra el navegador nativamente? | ✅ **PASA con X25519** (mejor que lo esperado) | Alineado con ADR-001; informa GAP-001 hacia WebCrypto nativo |

**Los tres pasan.** El plan de 15 días sigue tal cual; el día 2 arranca con esquema Supabase y
scaffold React. Único hallazgo que cambia una decisión de spec: SP-2 inclina GAP-001 hacia
WebCrypto nativo (F-008), pendiente de confirmar X25519 en Safari/Firefox antes de retirar el
fallback P-256.
| [F-211](findings/F-211.md) | 2026-09-25 | `SPEC` | `Contactar` sin hilo previo no se puede construir con el esquema actual | Cerrado |
| [F-212](findings/F-212.md) | 2026-09-25 | `SPEC` | La spec y el HTML aprobado prometen un correo que el proyecto no puede enviar | CERRADO |
| [F-213](findings/F-213.md) | 2026-09-25 | `DESIGN` | No existe `Ajustes` | ABIERTO, menor |
| [F-214](findings/F-214.md) | 2026-09-25 | `SEGURIDAD` | Revocar un usuario no le impide iniciar sesión, solo le deja sin datos | CERRADO 26-sep: `session.ts` + Edge Function `ban-revoked-member`; ban real probado (`User is banned`) |
| [F-215](findings/F-215.md) | 2026-09-25 | `INFRA` | Dos trampas del banco de esquema que costaron una vuelta cada una | Cerrado, sin acción |
| [F-216](findings/F-216.md) | 2026-09-25 | `HARNESS` | Mi tarea no decía lo que el contrato exige (`string \| undefined` de un módulo CSS, `F-143`) | Cerrado para `INVT-01` |
| [F-217](findings/F-217.md) | 2026-09-26 | `SPEC-GAP` | El alta de `FRU` crea cuentas de Auth con contraseña del ADMIN que nadie puede completar (sin flujo E2EE del nuevo usuario ni correo) | ABIERTO, del PO |
| [F-218](findings/F-218.md) | 2026-09-26 | `SPEC-GAP` | `REG-09` solo se ve con un ADMIN en `KEY_ACTIVE`, que ningún flujo ni cuenta de prueba produce | CERRADO (7-oct: `REG-07` lleva a `KEY_ACTIVE`) |
| [F-219](findings/F-219.md) | 2026-09-26 | `HARNESS` | Mi contrato de `FRU` en el árbol tumbaba `C1` y `C2` de `REG-09`: verde imposible en los tres intentos | Cerrado para `REG-09` |
| [F-220](findings/F-220.md) | 2026-09-26 | `HARNESS` | Mi contrato de `FRU` no compilaba (`TS6133`, constante sin usar): `C1` rojo en los tres intentos; validé en seco y no ejecuté `tsc` | Cerrado para `FRU` |
| [F-221](findings/F-221.md) | 2026-09-26 | `INFRA` | La comprobación por contenido del despliegue dio 404 unos segundos tras desplegar (carrera de propagación de Vercel) | Cerrado: reintentos |
| [F-222](findings/F-222.md) | 2026-09-28 | `SEGURIDAD` | Un miembro no `ACTIVE` (`REGISTERED`, y también `CANCELLED`) lee inventario, miembros e hilos de su organización: 7 políticas `SELECT` sin `is_active_member()`. Yo había afirmado lo contrario | CERRADO 28-sep: `0039` en las dos bases |
| [F-223](findings/F-223.md) | 2026-09-28 | `SPEC-GAP` | La Ruta 00.2 promete VERA sin sesión, un correo tras la decisión del Operador (aprobar en `ADMIN-01` solo cambia el estado) y una web pública de entrada; `REG-00`/`REG-00-WAIT` se construyen sin las tres | DECIDIDO 29-sep: token con enlace copiable y `REG-01`, sin correo por ahora, VERA fuera |
| [F-224](findings/F-224.md) | 2026-09-28 | `HARNESS` | El e2e local del arnés va contra producción, donde la cuenta de prueba del PO ocupa una plaza en Rodamientos Ibéricos: `INVT-01` y `REG-09` fallan haga lo que haga el Coder; la corrida 01 de `REG-00` escaló por eso. No pasé la suite e2e antes de la corrida | CERRADO 14-oct-2026: el e2e del arnés ya no corre contra producción (`F-230`) |
| [F-225](findings/F-225.md) | 2026-09-28 | `INFRA` | La suite e2e local contra producción falla a ratos en tests ajenos, uno distinto cada vez: el C2 del arnés se los apunta al Coder y la corrida 01 de `REG-00-WAIT` escaló con el artefacto verde | CERRADO 14-oct-2026: el e2e del arnés corre contra `bearingworld-e2e` (`F-230`) |
| [F-226](findings/F-226.md) | 2026-09-29 | `SPEC-GAP` | El FRO (`REG-01`) pide NIF, países de operación, marcas, sitio web y logo sin columna ni almacenamiento, Google SSO sin proveedor, email único en vivo sin camino seguro para `anon` y un destino (`REG-05`) que no existe | ABIERTO |
| [F-227](findings/F-227.md) | 2026-09-29 | `HARNESS` | El medidor de orquestación se para con cada modelo nuevo de Claude Code (Opus 5.5, Sonnet 5.5) y hay que añadir la tarifa a mano: la cifra 7 depende de que alguien se acuerde de mirarlo antes de empezar | Cerrado |
| [F-228](findings/F-228.md) | 2026-09-29 | `INFRA` | El paso de la CI que comprueba por contenido que producción sirve la app (`F-168`) falla con 404 tras un despliegue bueno: el alias de Vercel tarda más que sus 30 s de reintentos; rojo falso e intermitente | CERRADO |
| [F-229](findings/F-229.md) | 2026-09-29 | `SPEC-GAP` | El chip «Zona / País» de `SRCH-01` se construyó solo con la zona (continente): no se puede filtrar por país concreto; la columna País ordena pero no filtra | CERRADO 14-oct: el chip de zona admite país (`Zona / País`) |
| [F-230](findings/F-230.md) | 2026-09-30 | `HARNESS` | La suite e2e local va contra producción y los datos vivos del PO la rompen: 4 hilos de `beta@` (borrados con su visto bueno) impedían el reseteo de la demo y los datos de la C5 de `REG-01` hacen fallar 3 tests más; excusados en la tarea | Cerrado |
| [F-231](findings/F-231.md) | 2026-09-30 | `DESIGN` | `toLocaleString('es-ES')` no agrupa los números de cuatro cifras (`1247`, no `1.247`): `Inventory`, `InventoryTable`, `Messages` y `Panel` lo usan; `INV-03` trae su propio `formatCount` | Cerrado |
| [F-232](findings/F-232.md) | 2026-09-30 | `MODEL` | El intento 3 de `INV-03` se truncó dos veces por longitud y gastó 268 218 tokens de salida (0,359 $, el 84 % de la corrida) | ABIERTO |
| [F-233](findings/F-233.md) | 2026-10-04 | `INFRA` | El dominio `bearingworld.io` no está registrado (NXDOMAIN): la dirección de ingestión de `INV-04` apuntaría a un dominio que cualquiera puede comprar; `INV-04` sigue fuera | CERRADO 14-oct-2026: el PO usa un dominio propio verificado en SES (fase 0) |
| [F-234](findings/F-234.md) | 2026-10-06 | `INFRA` | `INV-01` no carga con 18 302 líneas (la importación real del PO): las políticas de `inventory_lines` llaman a funciones `SECURITY DEFINER` por fila y la API pasa del `statement_timeout` de 8 s (500). Velocidad arreglada con `0047` (494 → 33 ms); quedan 3 e2e rotos por el dato | CERRADO 14-oct-2026 (`0047`, `0051`, `0062`; el dato, cerrado el 9-oct) |
| [F-235](findings/F-235.md) | 2026-10-06 | `HARNESS` | `--seco` no comprueba `inputs.spec` y la corrida real de `REG-05` murió con `KeyError` antes de llamar al modelo (sin coste) | Cerrado |
| [F-236](findings/F-236.md) | 2026-10-06 | `HARNESS` | C4 leía «importante» en el texto de un JSX como un `import` y cobró al Coder una «dependencia nueva ` `»; el Coder lo esquivó con `impo{'r'}tante`. Arreglado (`\bimport\b`) | CERRADO |
| [F-237](findings/F-237.md) | 2026-10-07 | `SPEC-GAP` | `REG-07` no tiene texto aprobado para el fallo en los pasos 1–2 ni para el del paso 4, (la parte de `REC-01` se cerró el 7-oct, ver `F-239`; quedan los textos sin aprobar) | Cerrado |
| [F-238](findings/F-238.md) | 2026-10-07 | `HARNESS` | La reescritura del perfil en los e2e del onboarding fallaba a veces (*«Response has been disposed»*) y dejaba pasar el perfil ACTIVE real; helper común con reintento que aborta en vez de filtrar | CERRADO |
| [F-239](findings/F-239.md) | 2026-10-07 | `SPEC-GAP` | El límite de 5 intentos de `REC-01` lo cuenta el servidor pero no es estanco (lectura directa de la fila propia, `end_key_recovery` sin prueba); y el HTML y la spec de `REC-01`/`SET-SEC-01` difieren en textos | CERRADO |
| [F-240](findings/F-240.md) | 2026-10-07 | `SPEC-GAP` | Sin pantalla para canjear una invitación (`F-212`) ni para activar a un EDITOR (`F-217`): propuesta de diseño `INVT-02` y `ACT-02` en `v1/diseno/`, sin aprobar | CERRADO |
| [F-241](findings/F-241.md) | 2026-10-07 | `SPEC-GAP` | `INVT-02` y `ACT-02` construidas: cinco desviaciones de la propuesta aprobada (aviso de la frase corregido, sin shell sin sesión, `Ir al inicio de sesión`, token en `#invitacion?token=`, `discard_key_backup` abierto al EDITOR), el enlace se entrega a mano y nada se ha visto en un navegador real | Cerrado |
| [F-242](findings/F-242.md) | 2026-10-07 | `SEGURIDAD` | `replace_key_backup` no exige probar la frase anterior: quien tenga una sesión robada puede SUSTITUIR el backup por uno que solo abre su frase (no leer el de la víctima, dejarla sin recuperación) | CERRADO para los nuevos; los anteriores suben su verificador al primer uso |
| [F-243](findings/F-243.md) | 2026-10-08 | `SEGURIDAD` | Los destinatarios de la CEK incluían miembros no ACTIVE sin clave: un EDITOR invitado sin activar bloqueaba todos los envíos de su empresa | CERRADO (0055) |
| [F-244](findings/F-244.md) | 2026-10-08 | `SPEC-GAP` | Nada pasaba la consulta a «Respondida»: tras aceptar una oferta el hilo seguía CON CONSULTA PENDIENTE | CERRADO (0055) |
| [F-245](findings/F-245.md) | 2026-10-08 | `SEGURIDAD` | `thread_items` aceptaba inserciones y reescrituras directas que se saltaban la máquina de estados de la oferta y la consulta | CERRADO (0055) |
| [F-246](findings/F-246.md) | 2026-10-10 | `MODEL` | VERA describió un botón «+» que no existe en INV-01: el prompt cubría los datos pero no la interfaz, y afirmaba que solo había cinco pantallas | CERRADO (código; falta comprobar la respuesta tras el despliegue) |
| [F-247](findings/F-247.md) | 2026-10-10 | `INFRA` | `demo_reanchor_freshness()` anclaba y desplazaba TODA la tabla y contaba líneas no publicadas: con una empresa real no re-anclaba | CERRADO (0059) |
| [F-248](findings/F-248.md) | 2026-10-10 | `HARNESS` | La CI cancela el e2e entre borrar y reponer el hilo Alpha–Beta y deja `bearingworld-e2e` rota para las corridas siguientes | CERRADO (demo-reset.mjs repone las filas) |
| [F-249](findings/F-249.md) | 2026-10-11 | `SPEC-GAP` | `MSG-03` (v1.2, dos tablas) no se había construido nunca: «vive en `MSG-02`» describía dónde se pinta, no si estaba hecha | ABIERTO (tablas por la fábrica; formulario de consulta, duplicado, `Crear consulta` y VERA sin fecha) |
| [F-250](findings/F-250.md) | 2026-10-12 | `MODEL` | `SearchResults.load` no descartaba respuestas viejas: el chip `Ref 32007` sobre los 183 resultados sin filtrar | CERRADO 14-oct-2026: auditadas 13 pantallas, 4 con la misma carrera, arregladas |
| [F-251](findings/F-251.md) | 2026-10-12 | `HARNESS` | Reescribir el contrato de SRCH-01 hizo saltar el guardia del arnés; la CI roja dejó dos despliegues saltados | CERRADO 14-oct-2026 |
| [F-252](findings/F-252.md) | 2026-10-13 | `INFRA` | `INV-04` rechaza (`AUTENTICACION`) a un remitente cuyo dominio no publica DMARC ni DKIM: `julsaindustrial.com` (Arsys) solo tiene SPF | CERRADO: resuelto para JULSA (`_dmarc` publicado, `PROCESADO` el 13-oct) y avisado en la pantalla a los demás clientes (14-oct-2026) |
| [F-253](findings/F-253.md) | 2026-10-14 | `INFRA` | La búsqueda cruzada entre organizaciones cuesta ~115 µs por línea ajena (la política llama por fila a `app.can_view_inventory_of`): 3,1 s con las 24.000 líneas de hoy, ~115 s con 1 millón; el tope es de 8 s. `0064` la calcula una vez: 3.086 ms → 45 ms en producción | CERRADO lo urgente (`0064`); ABIERTO lo de escala (RPC, en el backlog) |
| [F-254](findings/F-254.md) | 2026-10-14 | `SPEC-GAP` | La búsqueda casa la referencia por «contiene»: «6204» trae 15 designaciones que no se sustituyen entre sí (2RS, ZZ, C3, inox…), y los sufijos de cada fabricante no se reconocen como equivalentes | CERRADO 27-oct-2026 en coincidencia y agrupado (búsqueda en dos fases); las equivalencias de sufijos pasan a `F-281` |
| [F-255](findings/F-255.md) | 2026-10-14 | `DESIGN` | En Empresas y Foros a VERA se le decía que el usuario estaba en el Panel, y las subpantallas no llegaban: se usó la lista de destinos de `navegar` como la de dónde está | CERRADO 14-oct-2026 |
| [F-256](findings/F-256.md) | 2026-10-14 | `INFRA` | El proxy de VERA aceptaba peticiones de cualquier tamaño y sin límite por usuario: una API de Sonnet abierta para cualquier miembro con sesión | Cerrado: tope de tamaño (14-oct); cupo de 150/h y `usage` por llamada con `0068` (20-oct) |
| [F-257](findings/F-257.md) | 2026-10-14 | `SPEC-GAP` | `profile-context-layer` y `action-audit-logging` de la spec de VERA sin construir (hoy VERA no escribe nada, así que el registro aún no tiene qué anotar) | Abierto, con disparador |
| [F-258](findings/F-258.md) | 2026-10-14 | `MODEL` | Primera pasada contra Sonnet 5: 134 turnos, 1,06 $. Memoria y contexto de pantalla funcionan; falla en inventar un control del Directorio, no saber el rol, reponer un filtro quitado a mano y decir «se muestran 25» | Abierto solo por B7 (recuento); B2 resuelto el 15-oct con un control en `buscar_en_catalogo` (3/3, y su opuesto B9 2/2) |
| [F-259](findings/F-259.md) | 2026-10-14 | `INFRA` | `bearingworld-e2e` se para 4-13 s varias veces por hora de uso (auth incluida) y la suite esperaba 5 s por aserción: `messages` y `keys-intro` fallaron en la CI de `0357340` sin relación con el cambio | ABIERTO hasta ver la CI: `expect` a 15 s y test a 60 s en `playwright.config.ts` |
| [F-260](findings/F-260.md) | 2026-10-14 | `DESIGN` | Primer repaso visual con navegador real (Playwright, 1440 y 375): PANEL-01 sin scroll propio, seis pantallas sin el fondo `#F1F3F6` de su aprobado, INV-04 decía que no admite XLSX, la fila de ADMIN-01 no abría el detalle; VERA a 375 px tapa un tercio | CERRADO 16-oct-2026: 1–5 verificados por el PO; el móvil (tratamiento aparte) y las tablas anchas, a `BACKLOG-V1.md` |
| [F-261](findings/F-261.md) | 2026-10-14 | `MEDIDA` | Segundo punto de las cifras 7 y 8: `INV-04` reconstruida por el arnés en `exp/inv-04-fabrica` (no se fusiona). Reloj 27 min, orquestación 16,81 $ en bruto y ~10,05 $ sin el contexto heredado, generador 0,065 $, corrección 1,3 %. Con salvedades declaradas antes de medir | C5 NO del PO (16-oct): no cuenta como pantalla aceptada; las cifras quedan como coste de un intento. Abierto: Haiku 5.5 sin tarifa y `orchestration_metrics.py` sin subagentes |
| [F-262](findings/F-262.md) | 2026-10-14 | `INFRA` | Dos corridas de Playwright a la vez contra `bearingworld-e2e` se pisan: el `fixture`/`restore` de cada una repone los mismos `HILO_IDS`. La del arnés de `INV-04` tumbó `messages` y MSG-02 en la CI de otra sesión | CERRADO 16-oct-2026 con regla de proceso (PO): avisar a las demás sesiones y mirar la CI antes de lanzar; sin cerrojo por ahora |
| [F-263](findings/F-263.md) | 2026-10-14 | `HARNESS` | Las claves `_nota_*` de `component_api` y de `inputs` no llegan al Coder (`build_system` las salta), y las tareas guardan ahí reglas para él (nombres accesibles, `aria-label`, no reimplementar) | CERRADO 16-oct (PO, opción B): `component_api._nota*` llega al Coder; las 28 tareas validan; remedir en la próxima serie |
| [F-264](findings/F-264.md) | 2026-10-16 | `MODEL` | VERA entendía cualquier idioma y contestaba en español: la regla estaba al final y Sonnet 5 copiaba literal las frases en español del prompt | Abierto solo por el cambio de idioma a mitad de conversación (1 de 2); el resto, bien contra Sonnet 5 |
| [F-265](findings/F-265.md) | 2026-10-17 | `SPEC-GAP` | Los escenarios de las specs no tenían mapa a pruebas: de 185, 54 con prueba que los ejerce y corre en CI, 80 parciales, 48 sin prueba, 3 fuera (el plan decía 182 de 182) | ABIERTO: matriz en `openspec/v1/trazabilidad.csv`; huecos de cifrado primero |
| [F-266](findings/F-266.md) | 2026-10-17 | `SPEC-GAP` | Cifrado (nivel 2): faltaban vectores públicos, la propiedad de IV no repetido y asertos de que la frase no sale en recuperación y rotación; ya están. El código no tiene tope duro de usos por clave, y Wycheproof no se integra | Decisiones del PO (17-oct): vectores oficiales bastan, sin tope duro. Abierto: vista de servidor en SQL y mutación |
| [F-267](findings/F-267.md) | 2026-10-17 | `SPEC-GAP` | Paso 3 de la corriente C: de 48 escenarios sin prueba, 4 son hueco de pruebas y 31 son funciones que la spec pide y el producto no tiene (la más pesada: sin pantalla de suspensión); 2 divergen | ABIERTO: qué se implementa y qué se aplaza, del PO |
| [F-268](findings/F-268.md) | 2026-10-17 | `SPEC-GAP` | Paso 4 de la corriente C: de 87 parciales, 22 se cierran con prueba; 23 escenarios divergen de la spec (cifrado: `p_old_proof`, `p_public_key`; una pantalla promete un email que no sale) y 40 no están implementados; 35 solo se cierran con SQL, modelo real o e2e | ABIERTO: decisiones del PO sobre divergencias |
| [F-269](findings/F-269.md) | 2026-10-18 | `SEGURIDAD` | Tres huecos de F-242 a la vista tras aceptar el verificador: `replace_key_backup` no cuenta intentos fallidos; `begin_key_recovery` no pide la prueba antes de entregar el blob; la vía «sin prueba, una vez» de `0053`. `0066` (19-oct) cierra el contador y la vía «sin prueba»; | PARCIAL: queda `begin_key_recovery` sin pedir la prueba (diseño de `REC-01`) |
| [F-270](findings/F-270.md) | 2026-10-19 | `INFRA` | La CI de un commit solo de documentos falló en `watchers.spec.ts` porque la siembra de watchers de `bearingworld-e2e` envejece con el calendario (mismo mecanismo que F-094). Resembrado a mano; volverá a caducar | CERRADO: `reponerWatchers()` en `demo-reset.mjs` los repone en cada corrida |
| [F-271](findings/F-271.md) | 2026-10-19 | `SPEC-GAP` | `import_inventory` (REPLACE) actualiza en el sitio la línea coincidente y conserva su ID: su consulta pendiente sigue marcada, y la spec de `inquiry-card` pide ID nuevo y Consultar disponible | CERRADO (PO, 19-oct): se deja como está; el stock se actualiza a diario y la línea sigue siendo la misma |
| [F-272](findings/F-272.md) | 2026-10-19 | `SEGURIDAD` | `forum_posts`/`forum_threads` dan SELECT de tabla entera: otra organización lee `author_member_id` por la API (no se resuelve a persona, pero correlaciona publicaciones) | CERRADO (20-oct): `0070`, SELECT por columna sin `author_member_id` |
| [F-273](findings/F-273.md) | 2026-10-19 | `SEGURIDAD` | Un ADMIN puede mover `organizations.created_at` con RLS: prorroga su prueba de 90 días sin límite; `guard_organization_columns` no lo protege | CERRADO (19-oct): `0067` bloquea `created_at` en el guardia; aplicada en e2e y producción |
| [F-274](findings/F-274.md) | 2026-10-20 | `INFRA` | La búsqueda por lotes de 50 referencias tarda 7–33 s en `bearingworld-e2e` y la spec pide 5 s; la traza lo pone en la latencia (dos viajes por referencia, ~400 ms) más paradas de la instancia, no en la base | Cerrado: divergencia aceptada por el PO (20-oct); favoritos ya una vez por lote |
| [F-275](findings/F-275.md) | 2026-10-20 | `SEGURIDAD` | El inventario de una organización SUSPENDED lo oculta el `!inner` de la búsqueda con `organizations`, no la RLS de `inventory_lines`: fuera de la búsqueda (API, selector del hilo) se lee; sus miembros conservan permisos en la base; en el foro sus publicaciones salen sin nombre de organización | CERRADO (20-oct): `0069`, la suspensión también en la base y el foro nombra a la autora |
| [F-276](findings/F-276.md) | 2026-10-20 | `SEGURIDAD` | `forum_reactions.member_id` (la persona que reacciona) es legible por otra organización: mismo patrón que `F-272`; cerrarlo pide reescribir `reacted_by_me` de `forum_post_detail` | CERRADO (21-oct): `0072`, SELECT de `forum_reactions` solo por `post_id`; `reacted_by_me` desde `app.forum_reacted_by_me` |
| [F-277](findings/F-277.md) | 2026-10-20 | `INFRA` | `bearingworld-e2e` no tenía `0061`–`0064` ni `0068`: la CI probaba un esquema que no era el de producción; nadie compara las migraciones de las dos bases | CERRADO (21-oct): job `migraciones` en la CI compara repo, producción y e2e antes del e2e; paridad restablecida |
| [F-278](findings/F-278.md) | 2026-10-21 | `INFRA` | Tres commits de solo docs del 20-oct rojos en e2e con tests distintos cada vez; `F-277` no lo explica (mismo esquema dio verde 20 min antes) | ABIERTO, causa comprobada el 21-oct: paradas de la instancia Free (Nano) de hasta 56 s, sin solape (una sola IP, el runner); `retries: 1` y 15 s ya puestos no bastaron. Disk IO balance 99 % (panel): no es el disco ni nuestro consumo, sino el entorno compartido. MITIGADO con la opción (b) del PO (`c0407d0`): un push de solo docs no corre e2e ni despliega. Abierto para los runs con código |
| [F-279](findings/F-279.md) | 2026-10-22 | `MODEL` | Pasada del runner con Sonnet 5: B7 turno 2 dijo «la más fresca» a la fila de 16 días teniendo 7 de 8 días en el retorno (L6 acertó); D7 no ejercitó la regla de las tres opciones | ABIERTO: falta medir la tasa con n = 5; A24, L6 y B7 turno 1 bien; coste por pregunta 0,012–0,020 $ |
| [F-280](findings/F-280.md) | 2026-10-24 | `SPEC-GAP` | La estrella de favoritos marcaba y quitaba de un clic sin avisar, y la ficha no tenía forma de marcar; el PO pide confirmación siempre, botón en la ficha de otra organización y ninguno en la propia; el 27-oct se construyen «Mis favoritos» (botón en Comprando) y «Favoritos recibidos» del Panel (`0077`) | CERRADO (27-oct) |
| [F-281](findings/F-281.md) | 2026-10-27 | `SPEC-GAP` | La clave normalizada no reconoce como equivalentes los sufijos de cada fabricante para el mismo producto (2RS/DDU/LLU/2RSH, 2Z/ZZ, jaulas FAG): «6204-2RS» no encuentra una NSK `6204DDU` | Desestimado 29-oct-2026 (PO): sin tabla de equivalencias en base ni en JSON |
| [F-282](findings/F-282.md) | 2026-10-31 | `HARNESS` | Dos pushes (`228192a`, `e5cda40`) dejaron la CI en rojo sin que el relevo lo registrara: un cambio de comportamiento (reintentos del backup) llegó sin actualizar su e2e; y un `npx playwright test` a secas ejecutó el reseteo de demo contra producción por el `.env` | CERRADO 31-oct: e2e reescrito (`6b6160a`), producción comprobada por SQL; queda la regla en el relevo |
| [F-283](findings/F-283.md) | 2026-11-01 | `MODEL` | En la lista de categorías del Foro, VERA sugirió categorías por nombre que no existen («la de Rodamientos»; 2 de 5 en E5); el test real no tenía ningún `expect` | CERRADO en prompt y test; sin remedir con modelo real |
| [F-284](findings/F-284.md) | 2026-11-15 | `INFRA` | `npx supabase` sin versión instaló la CLI 3.x, que pide confirmación al desplegar: el e2e cae en el paso de funciones y desde el 3-nov no se despliega nada | CERRADO 15-nov: CLI fija en 2.122.0; CI verde y desplegado, comprobado por contenido |
| [F-285](findings/F-285.md) | 2026-11-18 | `DESIGN` | VERA solo recibía que había un hilo abierto, no con quién: nombraba la empresa del hilo de la conversación («en el hilo con Julsa» estando en Levante) y se negaba a preparar donde sí podía | CORREGIDO 18-nov: `hiloCon` al bloque dinámico y la empresa en el retorno de preparar; falta la prueba del PO en producción |
| [F-286](findings/F-286.md) | 2026-11-25 | `MODEL` | `deepseek-v4-flash` está retirado: DeepSeek sirve sus peticiones con `DeepSeek-V4.1-Flash-1017` bajo el mismo nombre, y el arnés no lo veía porque registraba el modelo pedido; además la tarifa había bajado | ABIERTO: tarifa y registro corregidos 25-nov; nombre decidido por el PO (DeepSeek-V4.1-Flash, 25-nov), falta aplicarlo en el arnés; falta decidir la lectura de medidas |
| [F-287](findings/F-287.md) | 2026-12-03 | `PROCESO` | Se dieron por aprobados los HTML de v1 a partir de «procede a cierre tal y como está todo», que no los nombraba; se cerró la fase 2 y se adelantó la 1.1 | CERRADO 3-dic: revocado en `f45bbcd`; aprobación real del PO el 3-dic, citada |
| [F-288](findings/F-288.md) | 2026-12-03 | `DESIGN` | El precio de círculo iba atado a `line_id` y se borraba en cascada: con «Reemplazo total» (`0046`) una referencia que se quedaba un día sin stock perdía sus precios | CORREGIDO en el diseño el 2-dic: tarifa por referencia y marca, ADR-005 §14 (`8cbc4e6`); revisión de Fable 5.2 pendiente (fase 6) |
| [F-289](findings/F-289.md) | 2026-12-03 | `INFRA` | El conector de Supabase de claude.ai quedó autorizado contra la organización de otro cliente (`F-073`) y no podía autorizar la de Ringworld; la 0084 se aplicó por la Management API con un token personal de la cuenta correcta | CERRADO (4-dic): MCP propio operativo; conector de claude.ai inactivo y sin desconectar, no se reactiva (PO) |
| [F-290](findings/F-290.md) | 2026-12-03 | `MEDIDA` | La medida 1.3 suponía lotes de 20.000 filas para el recifrado; con red y base reales la llamada choca con el límite de 8 s por sentencia de `authenticator` | ABIERTO: base hecha el 4-dic (`0088` rechaza más de 5.000 filas por llamada); falta que el cliente trocee (tareas 2.3 y 4.3) |
| [F-291](findings/F-291.md) | 2026-12-04 | `INFRA` | La medida 1.8 cambiaba políticas con `alter policy` en ringworld-e2e mientras la puerta de Playwright de la CI usaba esa base: 26 pruebas fallidas y despliegue saltado | CORREGIDO 4-dic: los lanzadores no miden con la CI en marcha; puerta repetida en verde |
| [F-292](findings/F-292.md) | 2026-12-04 | `MEDIDA` | Medida 1.8: la rama TARIFA de la 0088 no termina una búsqueda sobre 500.000 líneas (`tariff_line_visible` por fila) y la lista de hilos de la 0086 empeora un 38–43 % en p95 (umbral 10 %) | CERRADO 4-dic: `0089` corrige A; TARIFA a +67 % del mercado en B, aceptado por el PO (`DECISIONES-V1.md`) |
| [F-293](findings/F-293.md) | 2026-12-04 | `SPEC-GAP` | El sentido de un voto abierto de círculo solo lo oculta la pantalla SOC-01: la RLS de la 0084 y el `SELECT (vote)` de `authenticated` se lo dan a cualquier socia activa | ABIERTO: para la auditoría de Fable o decisión del PO |
| [F-294](findings/F-294.md) | 2026-12-04 | `HARNESS` | El plazo de pared de 1200 s cortó la primera corrida de SOC-01 en los checks: la suite e2e entera ya tarda unos 10 min y la batería no cabe | ABIERTO: relanzada con `--plazo 2700`; falta el valor por defecto |
| [F-295](findings/F-295.md) | 2026-12-05 | `INFRA` | La suspensión nocturna del equipo agotó los timeouts de los intentos 2 y 3 de SOC-01: ESCALADO con un artefacto que, repetido a mano, es verde | ABIERTO: falta mantener el equipo despierto en corridas largas |
| [F-296](findings/F-296.md) | 2026-12-06 | `HARNESS` | El Coder rehace los ficheros sin ver la versión actual: una segunda pasada sobre una pantalla revisada borra lo arreglado a mano si la tarea no lo dice | CERRADO con `SOC-01-AVISOS`: lo arreglado en `7fe2382` se escribió en la tarea |
| [F-297](findings/F-297.md) | 2026-12-06 | `HARNESS` | La suite e2e completa tarda 15,0 min y el arnés la corta a los 900 s: C2 INEJECUTABLE y MSG-AMBITO ESCALADA con 216/216 en verde | ABIERTO en parte: plazo decidido (1.800 s por comando, 2.400 s por paso; PO 6-dic); falta que C2 y CI no se pisen en la base de e2e |
| [F-298](findings/F-298.md) | 2026-12-07 | `HARNESS` | INV-08 sale ESCALADA con un artefacto correcto: C1 contaminado por el contrato de OPER-CIRCULOS, C2 por un fixture sin aceptaciones, C4 por un `data-testid` acabado en «-import» | CERRADO (C1 solo corre los unitarios de la tarea, PO 9-dic) |
| [F-299](findings/F-299.md) | 2026-12-07 | `INFRA` | Un `npx playwright test` a secas sembraba la demo en producción (`app/.env` apunta a `troxminloxkjwihwfevs`) | CERRADO con la guarda de `playwright.config.ts` |
| [F-300](findings/F-300.md) | 2026-12-07 | `HARNESS` | El plazo de C2 mataba solo al hijo y esperaba a los nietos de Playwright: OPER-CIRCULOS colgada 9 h | CERRADO: se mata el árbol |
| [F-301](findings/F-301.md) | 2026-12-09 | `DESIGN` | Una empresa invitada por una sola fundadora mientras el círculo se forma recibe la clave v1 sin que las demás la acepten | CERRADO (`0096`) |
| [F-302](findings/F-302.md) | 2026-12-09 | `SPEC-GAP` | Tras la 0092, con solo dos empresas al día, el SÍ de una basta para expulsar a la otra | CERRADO (`0096`) |
| [F-303](findings/F-303.md) | 2026-12-09 | `DESIGN` | La candidata, una vez admitida, puede leer quién la vetó en una admisión anterior | CERRADO (`0096`) |
| [F-304](findings/F-304.md) | 2026-12-09 | `DESIGN` | Una empresa suspendida en un círculo sigue pudiendo invitar a un tercero, y la invitación lleva su SÍ | CERRADO (`0096`) |
| [F-305](findings/F-305.md) | 2026-12-11 | `HARNESS` | Una edición a mano durante una corrida del arnés le rompe las puertas al Coder y la corrida escala sin culpa suya | ABIERTO |
| [F-306](findings/F-306.md) | 2026-12-14 | `TEST` | Una CI cancelada deja en e2e un círculo de `partners.spec` a medio formar, y lo ven otros contratos | CERRADO (limpieza en `partners.spec.ts`) |
| [F-307](findings/F-307.md) | 2026-12-15 | `INFRA` | Vercel rechaza a ratos el despliegue de producción con «The commit author doesn't have access to this team»; se despliega sin `.git` (PO, 15-dic) | CERRADO (`987f2ba`) |
| [F-308](findings/F-308.md) | 2026-12-16 | `DESIGN` | El aviso de pedidos que superan el stock no cuenta los que nacen de una oferta: no guardan la línea de inventario | CERRADO (`0109`) |
| [F-309](findings/F-309.md) | 2026-12-15 | `DESIGN` | La última empresa de un círculo disuelto lo seguía viendo en «Precios para socios», «renovando su clave» | CERRADO (`0108`) |
| [F-310](findings/F-310.md) | 2026-12-16 | `DESIGN` | Si el cliente contraoferta y el proveedor acepta, el pedido nace con cliente y proveedor invertidos | CERRADO (`0110`) |
| [F-311](findings/F-311.md) | 2026-12-16 | `SPEC-GAP` | Cuestionario del piloto, PRD, README, `CLAUDE.md` y la spec de mensajería decían que la cantidad va cifrada; el servidor la ve desde la `0020` (ADR-002 D-3) | ABIERTO: corregidos los documentos, falta la spec |
| [F-312](findings/F-312.md) | 2026-12-16 | `DESIGN` | El operador no puede registrar un pago con fecha de hoy entre las 00:00 y la 01:00 de España: la pantalla manda el día local y la base compara con el día UTC | ABIERTO |
| [F-313](findings/F-313.md) | 2026-12-19 | `INFRA` | Tests que fallan a ratos sin tocar código: Playwright `thread-tabs` en la CI (18 y 19-dic, pasa al repetir) y tiempos agotados de Vitest con la máquina cargada | ABIERTO |
| [F-314](findings/F-314.md) | 2026-12-19 | `DESIGN` | La clave de la respuesta de un hilo abierto por un agente se reparte a toda la empresa del agente, no a su persona (`thread_public_keys`, `0086`; ADR-002 §10 Q-1) | ABIERTO |
| [F-315](findings/F-315.md) | 2026-12-21 | `DESIGN` | `organization_admin_name` da el nombre de la persona administradora de empresas que no están en el directorio del llamante | CERRADO (`0119`) |
| [F-316](findings/F-316.md) | 2026-12-21 | `INFRA` | Nueve funciones están sin comentarios en producción frente a e2e; la paridad solo compara nombres y no lo ve | ABIERTO |
| [F-317](findings/F-317.md) | 2026-12-21 | `DESIGN` | La búsqueda puede recalcular las empresas visibles por cada línea: 1,9 s con 100k líneas; 30 ms con la lista calculada una vez | ABIERTO |
