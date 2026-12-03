# Medida de red y base del recifrado, y bloqueo de pantalla

Completa la medida 1.3 (`MEDIDA-1.3-recifrado.md`, «Qué queda», puntos 1 y 2) contra el mismo umbral de
`docs/ADR-005_Clave_por_circulo.md` §10, escrito antes de medir:

> recifrar 500.000 precios de un círculo en Chrome, en un portátil de gama media, termina en **menos de 10
> minutos**, en segundo plano, sin bloquear la pantalla más de 100 ms seguidos, y se reanuda tras cerrar la
> pestaña.

**Medido el 3-dic-2026** en la misma máquina que la 1.3: Intel Core Ultra 5 125U, 15,5 GB, Windows 11, desde la
conexión a Internet de esa máquina hacia `ogdhyzgjjbbikjbkhxmu` (ringworld-e2e, eu-west-1).

## 1 · Red y base

**Montaje** (`recifrado-red/montaje.sql`, retirado después con `limpieza.sql`): una tabla con la forma de
`circle_prices` de ADR-005 §14 (E-1), con clave primaria `(owner_org_id, circle_id, part_key, brand_key)`, y dos RPC
que hacen lo que hará `reencrypt_circle_prices`. La de lectura devuelve un lote de filas de la versión vieja, en el
orden de la clave. La de escritura pone la versión nueva, el IV y el cifrado nuevos, con el mismo `updated_at`, y
solo en filas que siguen en la versión vieja, así que es reanudable (D-6). Datos: 500.000 precios de 80 bytes de
cifrado y 12 de IV, 124 MB en la base.

**Cliente** (`recifrado-red/medir.mjs`, Node 24): por cada lote lee por PostgREST, cifra con AES-256-GCM e IV
nuevo, y sube el lote con bytea en `\x…`, igual que la 1.3. Llama como `service_role`, que tiene el mismo límite de
8 s por sentencia que `authenticated` porque los dos entran por `authenticator`.

### El tamaño de lote lo fija el límite de 8 s

El primer intento, con lotes de 20.000 (el de la 1.3), **falló en el primer lote**: `canceling statement due to
statement timeout`. Con una sola llamada por tamaño:

| Filas por lote | Subida | Tiempo de la llamada | Dentro de la función |
|---|---|---|---|
| 1.000 | 0,3 MB | 1,5 s | 33 ms |
| 5.000 | 1,4 MB | 1,2 s | 87 ms |
| 10.000 | 2,8 MB | 2,9–5,1 s | 0,3–1,7 s |
| 15.000 | 4,2 MB | 3,2 s | 0,5 s |
| 20.000 | 5,5 MB | 9,3 s, o corte a los 8 s | 2,3 s |

El límite de 8 s cuenta la sentencia entera de PostgREST, no solo la función: también leer y convertir los
5,5 MB de JSON. **Con 20.000 filas se va al límite; con 5.000 queda muy por debajo.** La medida completa se hizo con
lotes de 5.000.

### Resultado: 500.000 precios

| Modo | Total | Lectura | Cifrado (Node) | Escritura | Dentro de la base | Lote más lento | Subida | Bajada |
|---|---|---|---|---|---|---|---|---|
| Secuencial (versión 7 → 8) | **242 s (4,0 min)** | 65 s | 16 s | 159 s | 26 s | 7,1 s | 142 MB | 172 MB |
| Solapado (8 → 9): se lee el lote siguiente mientras se sube el actual | **218 s (3,6 min)** | 122 s* | 16 s | 200 s* | 34 s | 13,5 s | 142 MB | 172 MB |

\* En el modo solapado, lectura y escritura se pisan, así que sus tiempos no se suman.

Al terminar, la base tenía las 500.000 filas en la versión 9, ninguna perdida ni repetida. La subida efectiva fue de
unos 7–9 Mbit/s.

**Lectura:**
- **Cumple el umbral de 10 minutos**, con unos 6 minutos de margen, con una subida efectiva de 7–9 Mbit/s. Con la estimación
  de la 1.3, una subida de 5 Mbit/s rondaría los 6–7 minutos.
- **El cuello de botella es la red**: unos 3,5 de los 4 minutos son transferencia y PostgREST. La base gasta menos
  de 35 s en total, y el cifrado unos 15 s.
- Solapar bajada y subida ahorra un 10 %. Pasar los bytea de hexadecimal a base64 reduciría la carga en un tercio
  (`MEDIDA-1.3` «Lectura»); no se ha medido.

## 2 · Bloqueo de pantalla

Se repitió la medida 1.3 (`recifrado-1.3/`, 500.000 precios, lote de 20.000) con el panel del navegador abierto.
`document.visibilityState` era `visible` en todas las ejecuciones, pero **la ventana de la app no estaba en pantalla**:
el hueco entre fotogramas siguió en 1.017 ms, que es el límite de Chrome de un fotograma por segundo. Así que el
pintado sigue sin poder medirse.

Para no depender del pintado se añadió una **sonda del hilo principal**: un ping continuo por `MessageChannel`, que
Chrome no limita, y el mayor hueco entre dos pings.

| Ejecución | Total | Cifrado | Serialización | Lote más lento | Tareas ≥ 50 ms | Mayor hueco del hilo principal |
|---|---|---|---|---|---|---|
| 1 | 22,3 s | 18,0 s | 3,7 s | 1,4 s | 0 | — |
| 2 | 21,5 s | 17,4 s | 3,5 s | 1,3 s | 0 | — |
| 3 | 21,5 s | 17,5 s | 3,4 s | 1,2 s | 0 | — |
| 4, con la sonda | 20,5 s | — | — | — | 0 | **6 ms** (4,2 millones de pings) |

En las cuatro ejecuciones, la comprobación criptográfica fue la de la 1.3: la versión nueva descifra; la AAD vieja
y la clave vieja fallan. Son un 40 % más lentas que el 30-nov (15 s). No se aisló la causa: el equipo tenía más procesos en marcha, entre
ellos el servidor de la app. Siguen muy por debajo del umbral.

**Lectura:** el hilo principal **nunca estuvo ocupado más de 6 ms seguidos** mientras el *worker* recifraba. El
umbral de 100 ms se cumple con holgura en lo que depende del código. Solo queda sin medir cuánto cuesta pintar con la
ventana en pantalla, que no depende del recifrado.

## 3 · Frente al umbral

| Parte del umbral | Resultado | ¿Cumple? |
|---|---|---|
| Menos de 10 minutos | 3,6–4,0 min de extremo a extremo con red y base reales | **Sí** |
| En segundo plano | *Worker* en el navegador; la base, en lotes reanudables | **Sí** |
| Sin bloquear la pantalla más de 100 ms | Mayor hueco del hilo principal: 6 ms; cero tareas largas | **Sí**, salvo el pintado, que no se pudo observar |
| Se reanuda tras cerrar la pestaña | La escritura solo toca filas en la versión vieja; un lote repetido no escribe nada | Por diseño, y el montaje lo respeta |

**La condición de ADR-005 («condicionado a la medida 1.3») queda cumplida con red y base.**

## 4 · Para la construcción (`add-trade-circles`, 0088)

1. **`reencrypt_circle_prices` con lotes de 5.000 filas como máximo**, o el límite de 8 s de `authenticated` corta la
   llamada. Lo mismo vale para la escritura masiva de la tarifa en INV-08 (`write_circle_price` por lotes).
2. Leer con paginación por clave (`part_key > última`), no con `offset`.
3. Solapar la bajada del lote siguiente con la subida del actual, que ahorra un 10 %.
4. La medida de la fase 5 (E2) se repite con la RPC real y un portátil de gama baja.

Para repetir: aplicar `recifrado-red/montaje.sql` en e2e por el MCP, ejecutar
`node recifrado-red/medir.mjs 7 8 secuencial 5000` con `SUPABASE_ACCESS_TOKEN` en el entorno y aplicar
`limpieza.sql`.
