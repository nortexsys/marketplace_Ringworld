# Medida 1.3 · Recifrado de precios de círculo

Tarea 1.3 de `openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md`, contra el umbral de `docs/ADR-005_Clave_por_circulo.md`
§10, escrito antes de medir:

> recifrar 500.000 precios de un círculo en Chrome, en un portátil de gama media, termina en **menos de 10
> minutos**, en segundo plano, sin bloquear la pantalla más de 100 ms seguidos, y se reanuda tras cerrar la
> pestaña.

**Medido el 30-nov-2026.** Prototipo: `openspec/v1/medidas/recifrado-1.3/` (`index.html` + `worker.js`).

## Qué reproduce

ADR-005 D-4 y D-6 paso 3, con las primitivas de `app/src/lib/crypto.ts`:

- subclave de empresa por HKDF-SHA-256;
- AES-256-GCM con IV de 12 bytes al azar;
- texto en claro de 64 bytes;
- AAD de longitud fija con línea, círculo, empresa, versión y `updated_at`.

Por cada fila: descifra con la versión 7, cifra con la 8 conservando `updated_at`, y arma el lote JSON que se
subiría a `reencrypt_circle_prices`, con bytea en `\x…` como lo recibe PostgREST. Todo en un *Web Worker*, por
lotes de 20.000 (el tamaño de lote de la importación, `0044`), con 256 operaciones en vuelo.

**No toca ninguna base ni la red.** Mide el trabajo del navegador y el tamaño de lo que se subiría.

## Máquina

Intel Core Ultra 5 125U, 15,5 GB, Windows 11. Chrome 156, en el navegador integrado de la app de escritorio.
`hardwareConcurrency` = 14.

## Resultado: 500.000 precios, tres ejecuciones

| Ejecución | Total | Cifrado | Serialización JSON | Lote más lento | Carga a subir |
|---|---|---|---|---|---|
| 1 | 14,5 s | 11,5 s | 2,5 s | 0,99 s | 146,5 MB |
| 2 | 14,6 s | 11,5 s | 2,6 s | 1,11 s | 146,5 MB |
| 3 | 15,4 s | 12,2 s | 2,7 s | 1,14 s | 146,5 MB |

Unas **34.000 filas por segundo**; 293 bytes por fila en el lote JSON.

**Comprobación criptográfica**, en las tres ejecuciones:
- la versión nueva descifra;
- con la AAD de la versión vieja falla;
- con la clave vieja falla.

## Frente al umbral

| Parte del umbral | Resultado | ¿Cumple? |
|---|---|---|
| Menos de 10 minutos | **15 s de trabajo del navegador**, unas 40 veces por debajo. La red **no se midió** (ver abajo) | Sí en navegador; la red, estimada |
| En segundo plano | Todo en un *worker*; el hilo de la pantalla solo recibe un mensaje por lote | Sí |
| Sin bloquear la pantalla más de 100 ms | **No medible en esta sesión.** El panel del navegador estaba oculto y Chrome limita una página oculta a un fotograma por segundo, así que el hueco entre fotogramas (1.016 ms) no dice nada. El observador de tareas largas del hilo principal registró **cero** tareas de 50 ms o más en las tres ejecuciones | Por construcción sí; falta confirmarlo con la página visible |
| Se reanuda tras cerrar la pestaña | No es una medida: lo da el diseño. `key_version` de cada fila dice qué falta (ADR-005 D-6) | Por diseño |

## Lo que no se midió: la red

El recifrado de 500.000 precios **baja** las filas viejas y **sube** las nuevas: unos 146,5 MB de subida en JSON,
y algo parecido de bajada. Con bytea en hexadecimal, cada byte cifrado ocupa dos caracteres.

| Subida | Tiempo de subida estimado |
|---|---|
| 5 Mbit/s | unos 4 minutos |
| 20 Mbit/s | 1 minuto |
| 100 Mbit/s | 12 s |

A eso se suma escribir 500.000 filas en la base, 25 llamadas de 20.000, que no se midió.

**Lectura:** el cuello de botella es la red, no el cifrado. Con una subida de 5 Mbit/s la estimación cabe en 10
minutos con poco margen. Dos cosas lo mejoran sin tocar el ADR:
- enviar los bytes en base64 o binario, en lugar de hexadecimal, que ahorra entre un tercio y la mitad;
- que el lote de bajada y el de subida se solapen.

## Qué queda

> **Hecho el 3-dic-2026** (`MEDIDA-RED-recifrado.md`). Red y base: 3,6–4,0 min con lotes de 5.000; los de
> 20.000 chocan con el límite de 8 s por sentencia. Bloqueo de pantalla: el mayor hueco del hilo principal fue de
> 6 ms. Lo de abajo queda como estaba escrito.

1. **Red y base, en la fase 3**, sobre `ringworld-e2e` (`ogdhyzgjjbbikjbkhxmu`), con la RPC real, y dentro del
   escenario de estrés de la fase 5. El umbral es el mismo, 10 minutos para 500.000.
2. **Bloqueo de pantalla**: repetir la medida con el panel visible.

   Para repetir: arrancar la configuración `medida-recifrado` de `.claude/launch.json` y abrir
   `http://localhost:5199/?n=500000&lote=20000&auto`. El resultado queda en `window.__resultado`.

**Con Q-6** (rotación cada 90 días), el coste por periodo para la empresa más grande es:
- unos 15 s de navegador;
- unos 300 MB de tráfico.
