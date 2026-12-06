# Ringworld · día 13, tarde · 6-dic-2026

Una sesión de Opus 5.5 con un solo encargo del PO: «acabar la 4.2» (`add-trade-circles`, lista de hilos con ámbito y
selector de ámbito en el hilo). Cerrada el mismo día, con la C5 pendiente del PO.

## Lo hecho

- **Base.** La pantalla tiene que saber si un hilo se escribe y, si no, por qué. La regla ya vivía en
  `app.thread_scope_writable` (`0086`); `0093` la expone con el motivo (`thread_write_state`) y `0094` en lote para la
  lista (`thread_write_states`, tope de 100). Banco `21`, aplicadas en e2e y producción, paridad verde en la CI.
- **Capa de datos a mano** (`26e3bd6`): `lib/thread-scope.ts` (ámbito, botones del selector, punto de sin leer, aviso,
  texto de ayuda, filtro), ámbito, filtro y marca de solo lectura en `threads.ts`, y `contactOrganization` con
  círculo (`open_circle_thread`).
- **Los complementos aprobados mandaban más que el ADR.** ADR-004 D-9 pide «los hilos que existen»; `MSG-01-C` y
  `MSG-02-C` piden además el filtro por ámbito, la marca «Solo lectura», un botón por círculo compartido, el punto de
  sin leer y el ámbito en el texto de ayuda. Se hizo lo de los aprobados; un ámbito sin hilo lo crea el primer mensaje.
- **Montaje a mano** (`d321783`), **contrato de Sonnet 5.5** (`71d25de`: 52 de unidad, 4 e2e; rojo 38/52 solo en su
  fichero) y **corrida del Coder** (`13151f1`, tres intentos, 0,035 $).
- **Revisión a mano** (`fc01238`): el artefacto no se tocó; el selector iba pegado al borde y el margen se puso en el
  montaje. Despliegue comprobado por contenido en `ringworld.vercel.app`.

## Lo que se aprende

- La corrida quedó ESCALADA sin que fallara ninguna prueba: la suite e2e completa ya tarda 15,0 min y el arnés la
  corta a los 900 s (`F-297`). Repetida a mano, 216 de 216.
- Donde el aprobado y la spec discrepan, la spec: el aviso del mock de MSG-02-C describe a la empresa que salió
  leyendo el hilo, y con D-3 esa empresa no lee nada.
- Un fallo de CI propio: la capa de datos se subió sin la suite completa y la regla de cobro (`admin-billing`) cazó la
  lectura de `suspended_since`. Arreglado en el commit siguiente; la suite completa va antes del commit, no después.

## Números

Dos migraciones por base (`0093`, `0094`; 95 en cada una). Banco 21 verde con todos. Vitest 3.386 en verde; e2e
216/216. Coder: 0,035 $ en tres intentos, 0 líneas tocadas a mano.

## Por la noche: lo que quedaba fuera

- **Solo lectura sin acciones** (`f845f86`): un hilo cerrado tampoco ofrece los botones de las tablas de negociación.
- **e2e con un círculo ACTIVO** (Sonnet 5.5, `thread-scope-circulo.spec.ts`): el círculo se crea con service role; la
  salida va por `leave_circle`. Dos correcciones de Sonnet antes del verde: esperar a que el hilo exista antes de ir a
  la lista, y no confundir el botón «Mercado» del filtro con una etiqueta de fila. 4 de 4 y sin restos en la base.
- **Veredicto del arnés sin volver a llamar al Coder**: el plazo por comando se sube con `HARNESS_PLAZO_COMANDO`. Tres
  pasadas: la primera con dos subagentes a la vez (C1 rojo por carga), la segunda pisándose con la CI de `f845f86` en
  la base de e2e (C2 212/216, y la CI roja por lo mismo), la tercera con la base libre: **4 de 4 en verde**.
- La `circle-thread-scope#3` pasa a la 4.6: su entrada es la ficha de la línea y depende de la 4.3.

Lo que se aprende: la base de e2e es una sola y la usan la CI y el arnés; un push con una C2 en marcha estropea las
dos medidas (`F-297`).

Al cierre, el PO aprueba la C5 de la 4.2 y decide el plazo de C2: 1.800 s por comando, con 2.400 s por paso en
`run.py` para que quepa (`F-297`).
