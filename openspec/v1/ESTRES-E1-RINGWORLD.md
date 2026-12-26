# Estrés E1 · búsqueda en dos fases · resultados

**21-dic: con 500.000 líneas E1 no pasa el umbral**, ni con el código actual ni con el arreglo de `F-317`. Falta 1M.
Datos: `supabase/estres/sembrar.sql`. Talla: la de producción.

## Carga con k6 contra PostgREST, 500.000 líneas (la medida que cuenta)

50 usuarios, 1 a 3 s entre búsquedas, 1 min de calentamiento y 10 en régimen; después 20 lotes de 50 referencias. Lanzada desde el
portátil del PO, así que incluye la red.

| Medida | Objetivo | Rechazo | Código actual | Con el arreglo |
|---|---|---|---|---|
| p95 de una búsqueda, dos fases | < 500 ms | > 1 s | **21,6 s** | **10,7 s** |
| mediana (sin umbral) | | | 5,3 s | 1,4 s |
| p95 del lote de 50 | < 5 s | > 10 s | 3,4 s | 9,8 s |
| Errores | < 0,5 % | > 1 % | **4,6 %** | 0,17 % |
| Búsquedas hechas en los 11 min | | | 3.123 | 6.966 |

Los errores de la muestra son `57014` (la base corta la consulta por tiempo), salvo dos sin respuesta HTTP; con el arreglo hubo además
una petición de 5 min 51 s, sin explicar. La tanda del arreglo fue la segunda (caché más caliente) y el lote salió más lento con él; no
sé por qué. **Hipótesis sin comprobar:** la máquina de la base se queda sin procesador; no se ha mirado su consumo.

# Medida previa dentro de la base (no cuenta contra el umbral)

`supabase/estres/medir.sql`: 3 usuarios, 5 casos, 5 repeticiones, sin red ni PostgREST.

## Medianas, fase A + fase B más lenta de los casos

| Líneas | Código | Caso peor (mediana) | Máximo visto |
|---|---|---|---|
| 100.000 | actual | `6000`: 1.912 + 23 ms (usuario 1) | 2.440 ms |
| 100.000 | con el arreglo de `F-317` | «contiene 2RS»: 120 + 31 ms | 124 ms |
| 500.000 | actual | prefijo `62`: 636 + 117 ms | 763 ms |
| 500.000 | con el arreglo | «contiene 2RS»: 527 + 70 ms | 15.977 ms una vez |

El máximo de 15,9 s (fase A, prefijo `62`, con el arreglo, usuario 1) salió una sola vez de cinco. **No sé la causa**; la tanda
empezó justo tras cargar 400.000 líneas. k6 dirá si se repite.

## Falta

1M líneas, saber qué satura (procesador, conexiones o disco), plan de cada fase y cuántas veces se evalúa `partner_org_ids()`. No hay filas en
`inventory_exclusions`, así que esa rama no pesa en estas medidas.

# 25-dic · dónde se va el tiempo (500.000 líneas, dentro de la base, sin carga)

`medir.sql` sin y con `probar_f317.sql` en estrés; el arreglo se quitó al acabar. Medianas en ms, usuario 1.

| Caso | Fase A sin | Fase A con | Fase B sin | Fase B con |
|---|---|---|---|---|
| contiene `2RS` | 433 | 448 | 49 | 50 |
| prefijo corto `62` | 556 | 373 | 91 | 95 |
| prefijo popular `6000` | 57 | 35 | 48 | 48 |
| exacta `6205-2RS` | 26 | 25 | 14 | 14 |

- **`F-317`, confirmado en el plan sin el arreglo:** `visible_inventory_owner_ids()` se ejecutó 404 veces en una consulta
  (una por línea candidata) y se llevó 67.910 de las 70.166 lecturas de búfer.
- **El arreglo no basta:** en las búsquedas amplias la fase A sigue en 370 a 450 ms sin nadie más, porque recorre y agrupa
  todas las líneas que casan. En la mezcla de k6, el 15 % de las búsquedas son así.
- **Hipótesis, sin comprobar:** con 2 procesadores y 50 usuarios esas búsquedas saturan la base. No se ha mirado su consumo.
- La siguiente migración libre ya no es la `0120`: la salida de la auditoría usa de la `0120` a la `0127`. El arreglo de
  `F-317` sería la `0128`.
- **26-dic:** la `0128` está aplicada en e2e y producción (no en el proyecto de estrés).

# 26-dic · índice de cobertura en la fase A: probado y descartado por ahora

500.000 líneas, proyecto de estrés con la forma de la `0128`. Índice probado:
`inventory_lines (org_id, part_key text_pattern_ops) include (partners_only, brand, status) where status='PUBLISHED'`.

**Sin carga** (una consulta de agrupación, usuario 1): `62` de 369 a 60 ms y «contiene 2RS» de 430 a 188 ms. Ocupa 27 MB y una carga de
20.000 líneas pasó de 9,6 a 12,9 s. La política de filas no cambia.

**Con k6, 50 usuarios.** Tandas de 4 min de régimen salvo la primera. Rechazo: p95 > 1 s, lote > 10 s, errores > 1 %.

| Tanda, en orden | p50 | p95 | p99 | Lote p95 | Errores |
|---|---|---|---|---|---|
| Con índice, 10 min | 17,4 s | 59,5 s | 72 s | 11,0 s | 5,44 % |
| Con índice, justo después | 0,96 s | 27,1 s | 41,9 s | 7,7 s | 0,99 % |
| Sin índice, tras 2 min | 1,02 s | 5,3 s | 6,9 s | 10,9 s | 0,02 % |
| Con índice, tras 8 min | 0,64 s | 7,0 s | 27,7 s | 31,1 s | 0,21 % |

- **E1 no pasa en ninguna**, con índice ni sin él.
- **Las tandas no son comparables entre sí con precisión:** la misma configuración dio p95 de 59, 27 y 7 s. La base no leyó de disco;
  **hipótesis sin comprobar:** la máquina se queda sin margen de procesador y el resultado depende de lo que se haya hecho antes.
- Con índice, la fase B (`search_offers`) leyó más búfers por llamada (2.223 frente a 1.678) y tardó más de media (254 frente a 204 ms).
- El índice se quitó de estrés al acabar. **Siguiente paso propuesto:** repetir sin índice y con él en una máquina mayor, solo en estrés.
