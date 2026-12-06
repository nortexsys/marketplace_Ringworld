# Ringworld · días 12 y 13 · 5 y 6-dic-2026

Una sola sesión de Opus 5.5 que cruza la noche: arranca el 4-dic por la tarde con SOC-01 (`add-trade-circles` 4.1) y
cierra el 6-dic con la pantalla Socios aprobada por el PO, los avisos de círculo y la regla de la empresa suspendida.

## Lo hecho

- **SOC-01 por la fábrica.** Capa de datos `lib/partners.ts`, montaje y tarea del arnés (`7182b37`); contrato en rojo
  de Sonnet 5.5 (`ace6985`, Vitest y Playwright con ALPHA, BETA y GAMMA). Primera corrida cortada por el plazo de
  pared (`F-294`); la segunda escaló con dos intentos inejecutables por la suspensión nocturna del equipo (`F-295`).
  El artefacto del intento 3 (`aff6004`), repetido a mano, es verde.
- **Revisión a mano** (`7fe2382`, 107 líneas, 6,7 %): dos defectos venían de la tarea (decía que el shell hacía el
  scroll y pedía `cold-white`). Arreglados también los chips de quién falta por votar, el chip de círculo, el ancho a
  375 px y el foco del diálogo.
- **Prueba del PO en localhost contra producción.** CIRCULO-1 (Beta y Alpha) se activó con pagos simulados por el
  operador. Salió un defecto: la fundadora propuesta perdía el botón de aceptar al activarse el círculo, porque la
  capa de datos era más estrecha que `accept_circle` (`627c059`). `F-293`: la RLS de la 0084 deja leer el sentido de
  los votos abiertos a las socias; la pantalla no lo pide.
- **Avisos de círculo** (enmienda `circle-notifications`, PO 5-dic, `16301ff`): rechazo, cada voto sin su sentido,
  cierre con resultado, admisión, constitución parcial y total, disolución.
  - 7.1, `0091` (`f39118c`): tabla `circle_events` solo de inserción, escrita por disparadores y por
    `decline_circle`; quién lee se fija al ocurrir el hecho. Banco 19.
  - 7.2, la capa de datos (`519b172`).
  - 7.3, `SOC-01-AVISOS`: tarea `6a180b6`, contrato `c5946ef`. El Coder sale verde 4/4 al primer intento
    (`36fa0d2`, 0,028 $) y la revisión a mano no toca nada. Para no perder lo arreglado en `7fe2382`, se escribió en
    la tarea (`F-296`).
- **Una empresa suspendida no vota** (PO 6-dic, `a57b537`). La admisión de Suministros Industriales Levante en
  CIRCULO-1 esperaba a JULSA, admitida el 5-dic y suspendida por impago. La spec no decía nada.
  - La `0092` quita el voto y la propuesta a la suspendida y cuenta la unanimidad solo sobre las empresas al día.
  - Al aplicarse cerró la admisión de Levante como APROBADA: Levante ACTIVA y suspendida hasta que pague.
  - Banco 20.
- **C5 de SOC-01 y SOC-01-AVISOS: sí** (PO, 6-dic, «apruebo todo lo revisado de SOCIOS»).

## Lo que se aprendió

- El Coder rehace los ficheros sin ver la versión actual: una segunda pasada necesita lo arreglado a mano escrito en
  la tarea (`F-296`).
- Una corrida larga sin vigilancia necesita el equipo despierto. El 6-dic, con la opción de la app que lo mantiene
  despierto, la corrida no tuvo incidencias (`F-295` sigue abierto: el arnés no lo detecta solo).
- Al usar la pantalla de verdad, el PO encontró dos huecos que ningún contrato cubría: la fundadora que acepta tarde
  y la suspendida que bloquea las votaciones.

## Números

Dos migraciones nuevas por base (`0091`, `0092`; 93 en cada una). Bancos 19 y 20 en verde con todos los anteriores.
Vitest 3.314. Dos corridas del Coder: 0,078 $ (SOC-01, tres intentos) y 0,028 $ (SOC-01-AVISOS, uno).
