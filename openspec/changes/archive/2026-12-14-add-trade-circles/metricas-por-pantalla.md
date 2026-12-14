# Métricas del arnés por pantalla · `add-trade-circles` (tarea 4.5)

Resumen de las filas de `openspec/mvp/harness-metrics.csv` de las seis tareas de pantalla del change, sacado del CSV
el 11-dic-2026. El CSV es la fuente: si discrepan, manda él. Coste real en USD (DeepSeek-V4.1-Flash, `F-286`); los
minutos son los del grafo, sin la revisión a mano ni la e2e de fuera; la caché es la media de los intentos.

| Tarea | Pantalla | Tarea arnés | Intentos | Coste USD | Minutos | Caché % | Veredicto y desenlace | C5 del PO |
|---|---|---|---:|---:|---:|---:|---|---|
| 4.1 | Socios (SOC-01) | `SOC-01` | 3 | 0.0785 | 2.6 | 84.0 | ESCALADO al 3.º intento; revisión a mano `7fe2382` | 6-dic |
| 4.1 | Avisos de Socios | `SOC-01-AVISOS` | 1 | 0.0279 | 0.7 | 0.0 | PASA a la primera | 6-dic |
| 4.2 | Ámbito en la lista y el hilo (MSG-01-C/02-C) | `MSG-AMBITO` | 3 | 0.0349 | 1.2 | 58.8 | ESCALADO solo por el plazo de la e2e (`F-297`); repetida a mano, 216/216 | 6-dic |
| 4.3 | Tarifas en INV-08 | `INV-08` | 3 | 0.1577 | 6.3 | 46.3 | ESCALADO al 3.º intento (`F-298`); revisión a mano `1df5c3a` | 8-dic |
| 4.4 | Registro y panel del operador | `OPER-CIRCULOS` | 2 | 0.0378 | 1.0 | 40.9 | Corrida cortada en el 2.º intento con C2 inejecutable (`F-300`); revisión a mano `d2f0432` | 9-dic |
| 4.6 | Consulta «solo socios» (SRCH-01-C) | `SRCH-CIRCULO` | 2 | 0.0190 | 0.6 | 44.1 | PASA al 2.º intento; revisión a mano solo de un comentario (`8fc9723`) | 11-dic |
| **Total** | | | **14** | **0.3558** | **12.4** | | 2 de 6 en verde sin escalar | 6 de 6 |

**Lectura.** Las seis pantallas tienen su fila por intento y las seis tienen la C5 del PO. Ninguna sale limpia
del todo: dos pasan solas (`SOC-01-AVISOS`, `SRCH-CIRCULO`) y cuatro necesitaron mano, tres de ellas porque un check
no se pudo ejecutar o expiró (C1/C2 inejecutables, plazo de la e2e) más que por el código del Coder. Las seis
comparten sesión con su capa de datos, su montaje y su contrato: no son puntos limpios de las cifras 7 y 8 del
umbral (`UMBRAL-FABRICA-V1.md` §8).
