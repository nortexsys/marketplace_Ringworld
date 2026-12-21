# Umbrales de estrés de Ringworld · E1, E2 y E4

**Estado: APROBADO por el PO el 21-dic-2026** («Apruebo los umbrales», sobre las tablas de E1, E2 y E4 de abajo). No se reescribe
después de ver un resultado. E3 y E5 a E11 se escriben al cerrar la 4B.

## Condiciones comunes

- Proyecto `ringworld-stress`, desechable, con la misma talla que producción. Nunca producción ni e2e (`F-291`).
  Crearlo puede tener coste en Supabase: lo aprueba el PO.
- Datos sintéticos generados por script. Ningún dato de una empresa real.
- Cada medida de latencia: 10 minutos en régimen, tras 1 minuto de calentamiento que no cuenta.
- **Objetivo** es lo que se quiere. **Rechazo** es lo que obliga a arreglar antes del piloto o a que el PO acepte el
  riesgo por escrito. Entre los dos, se anota y no bloquea.

## E1 · Búsqueda en dos fases

Catálogos de 100k, 500k y 1M líneas. 50 usuarios a la vez, cada uno con sus permisos de socio (RLS).

| Medida | Objetivo | Rechazo |
|---|---|---|
| p95 de una búsqueda, las dos fases, con 500k | < 500 ms | > 1 s |
| p95 de una búsqueda, las dos fases, con 1M | < 1 s | > 2 s |
| Lote de 50 referencias, con 500k (`F-274`) | < 5 s | > 10 s |
| Errores | < 0,5 % | > 1 % |

Se guarda además el plan (`EXPLAIN ANALYZE`) de cada fase y cuántas veces se evalúa `partner_org_ids()`.

## E2 · Recifrado de tarifas al salir un socio

500k líneas, en navegador, en un portátil medio y en uno de gama baja.

| Medida | Objetivo | Rechazo |
|---|---|---|
| Tarea más larga en el hilo de la interfaz (`circle-price-reencryption#3`) | ≤ 100 ms | > 200 ms |
| Tiempo total, portátil medio | < 15 min | > 30 min |
| Tiempo total, gama baja | < 30 min | > 60 min |
| Memoria máxima de la pestaña | < 500 MB | > 1 GB |
| Cerrar la pestaña a la mitad y volver | Reanuda sin repetir lo hecho | Empieza de cero o deja líneas sin recifrar |

## E4 · Pedidos concurrentes

La misma orden cancelada y entregada a la vez, 1.000 repeticiones; y 100 pedidos directos por segundo durante 5 minutos.

| Medida | Objetivo | Rechazo |
|---|---|---|
| Pedidos en un estado imposible | 0 | 1 o más |
| Pedidos duplicados de una misma oferta | 0 | 1 o más |
| Bloqueos mutuos (deadlock) | 0 | 1 o más sin reintento que lo resuelva |
| p95 de escritura | < 1 s | > 2 s |
| Errores que no sean el rechazo previsto de la máquina de estados | < 0,5 % | > 1 % |

## Pendiente antes de medir (no entra en la aprobación)

1. ~~Crear el proyecto~~ Hecho el 21-dic por el PO: `fcyseofunexfinarvidi` (eu-west-1).
2. Equipos de E2, decidido el 21-dic (PO, «Sí, simúlala»): **medio**, ThinkPad L16 Gen 1 (Core Ultra 5 125U, 16 GB); **gama baja**, el
   mismo con el procesador del navegador frenado 4× (CDP `Emulation.setCPUThrottlingRate`). No reproduce menos memoria ni un disco
   lento, y el informe lo dice. Antes de medir se cierran los demás programas.
