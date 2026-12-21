# Estrés E1 · búsqueda en dos fases · resultados

**Parcial (21-dic).** Medido **dentro de la base** (sin red ni PostgREST), así que **no cuenta contra el umbral**: la que cuenta es la
de k6, todavía sin correr. Datos: `supabase/estres/sembrar.sql`; medida: `supabase/estres/medir.sql` (3 usuarios, 5 casos, 5
repeticiones). Talla: la de producción.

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

k6 con 500k y 1M, lote de 50, plan de cada fase y cuántas veces se evalúa `partner_org_ids()`. No hay filas en
`inventory_exclusions`, así que esa rama no pesa en estas medidas.
