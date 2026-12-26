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
