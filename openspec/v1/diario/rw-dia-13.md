# Ringworld · días 16 a 18 · 10 a 12-dic-2026

Una sesión de Opus 5.5. El PO dio la C5 de la 4.6 (SRCH-CIRCULO, 11-dic) y fijó el objetivo con `/goal`:
«4.5 y add-purchase-orders deben completarse sin interrupcion».

## Lo hecho

- **4.5 de `add-trade-circles`**: métricas por pantalla (`74a1306`).
- **`add-purchase-orders`, de la 1.1 a la 6.1**:
  - **Base**: migraciones `0099`–`0104` y bancos 26–28. `0103` (`orders_unseen_ids`) y `0104`
    (`order_history`, con nombre del actor y su empresa) aplicadas en e2e y en producción; paridad en verde.
  - **Pantallas**: cuatro por el arnés, cada una con contrato de Sonnet 5.5. Resumen en
    `openspec/changes/add-purchase-orders/metricas-por-pantalla.md`: 12 intentos, 0,2487 USD y 1 de 4 sin
    escalar.
    - PED-01: escaló por una edición mía a mitad de corrida (`F-305`). La medida limpia da 96/96.
    - PED-02: escaló por la e2e de otras pantallas, por una columna mía y por la siembra de cobros caducada.
      Revisión `1babf58`.
    - SRCH-PEDIR: el único fallo real del Coder, que hizo opcionales las props. Revisión `e780063`.
    - PANEL-PEDIDOS: verde en el intento 3 (`a1e1f61`).
  - **VERA (5.1 y 5.2)**: `listar_mis_pedidos`, Pedidos en `navegar` y el prompt con «ocho» pantallas. El
    12-dic, `navegar` aprendió a poner un número en el buscador de Pedidos (`vera-orders#3`).
  - **Carreras (6.1)**: `app/e2e/pedidos-carreras.spec.ts`, contra e2e con supabase-js; k6 no está instalado.
  - **Trazabilidad (6.2, Sonnet 5.5)**: 60 CUBIERTO, 15 PARCIAL y 2 NO_IMPLEMENTADO.
- **CI**: estaba en rojo desde `933c60e` porque `vera-tools.test.ts` no mockeaba los pedidos y salía a la red
  hasta agotar los 5 s. Arreglada en `0829983`, en verde (run 48874145611).

## Lo que salió mal

- **`F-305`**: editar `SCREENS` durante la corrida de PED-01 rompió el typecheck de `vera.real.test.ts`, y con él
  el webServer de la e2e. La regla: nada que compile se toca mientras corre el arnés.
- **La 6.3 se lanzó por error.** `DECISIONES-V1.md` (PO, 9-dic) dice que Fable entra cuando existan la API, el
  MCP y el puente. El agente no llegó a arrancar porque no había créditos para Fable.
- **`git-ops` paró un commit** que mezclaba la trazabilidad de Sonnet con código a mano bajo un solo trailer.
  Tenía razón en separar autores, aunque pensó que el código de VERA era del Coder y no lo era. Se partió en
  commits por autor.
