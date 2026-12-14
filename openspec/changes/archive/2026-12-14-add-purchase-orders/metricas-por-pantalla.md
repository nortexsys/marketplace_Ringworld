# Métricas del arnés por pantalla · `add-purchase-orders` (tarea 4.5)

Resumen de las filas de `openspec/mvp/harness-metrics.csv` de las cuatro tareas de pantalla del change, sacado del
CSV y de `harness/metrics/<tarea>/attempt_*.json` el 11-dic-2026. El CSV es la fuente: si discrepan, manda él.

- **Coste:** real, en USD (DeepSeek-V4.1-Flash, `F-286`).
- **Minutos:** los del grafo, sin la revisión a mano ni la e2e de fuera.
- **Caché:** la media de los intentos.

| Tarea | Pantalla | Tarea arnés | Intentos | Coste USD | Minutos | Caché % | Veredicto y desenlace | C5 del PO |
|---|---|---|---:|---:|---:|---:|---|---|
| 4.1 | Pedidos (PED-01) | `PED-01` | 3 | 0.0575 | 1.6 | 59.2 | ESCALADO, pero no por el Coder: intento 1 con 95/96; los intentos 2 y 3 los rompió una edición a mano en mitad de la corrida (`F-305`). Después, contrato 96/96 y e2e en verde; revisión sin cambios (`813de73`) | pendiente |
| 4.2 | Ficha del pedido (PED-02) | `PED-02` | 3 | 0.1004 | 3.1 | 50.0 | ESCALADO con C1 en verde en el intento 3; C2 cayó por e2e ajenas (la columna de la 4.3 a mano, una siembra caducada). Contrato 134/134 y `pedidos-ficha` en verde sin tocar el artefacto (`1babf58`) | pendiente |
| 4.3 | Precio de socio y «Pedir» (SRCH-01-C) | `SRCH-PEDIR` | 3 | 0.0515 | 1.8 | 54.6 | ESCALADO por el Coder: cambió la API de las props (`cells?:`), y C1 no compila. Revisión a mano de 10 líneas (`e780063`), 74/74 | pendiente |
| 4.4 | Bloque Pedidos del Panel (PANEL-01-C) | `PANEL-PEDIDOS` | 3 | 0.0392 | 1.4 | 55.9 | VERDE en el intento 3, C1-C4 con la suite e2e completa | pendiente |
| **Total** | | | **12** | **0.2487** | **7.9** | | 1 de 4 en verde sin escalar; 1 de 4 escalada por el Coder | 0 de 4 |

**Lectura.** Las cuatro pantallas tienen su fila por intento. Solo un escalado (`SRCH-PEDIR`) es del Coder. Los otros
dos (`PED-01`, `PED-02`) los provocó el entorno: una edición del hilo principal durante la corrida (`F-305`), una
columna montada a mano que rompía un contrato viejo y una siembra de e2e caducada. Sobre esos dos artefactos, la
revisión a mano no cambió ni una línea.

Las cuatro comparten sesión con su capa de datos, su montaje y su contrato: no son puntos limpios de las cifras 7 y 8
del umbral (`UMBRAL-FABRICA-V1.md` §8). Falta la C5 del PO de las cuatro.
