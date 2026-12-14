# Ringworld · días 19 y 20 · 13 y 14-dic-2026

Continúa la sesión de Opus 5.5 del día 18 con el mismo `/goal`. El PO hizo la C5 de las pantallas de pedidos, eligió
anular adjuntos en vez de borrarlos y dio el visto bueno para archivar los dos changes. Se archivaron el 14-dic.

## Lo hecho

- **C5 de pedidos.** El PO revisó las cuatro pantallas en su localhost, contra producción. Comentó:
  - el «Pedido hecho» como texto suelto;
  - el margen y el scroll de PED-01 y PED-02;
  - la leyenda de la barra azul;
  - el aviso de frescura, que salía porque la sesión de Nordwälz iba en ventana privada;
  - que un adjunto equivocado no se podía quitar.

  Revisión a mano: `947b0fd`, con mensaje emergente (`shell/Toast`), scroll propio y confirmación al adjuntar. Tests
  de Sonnet en `ca71fb7`.
- **Anular adjunto** (decisión del PO del 13-dic, «anular es la opcion»): `0105` y banco 29 (`84e79d1`), aplicada en
  e2e y producción. Tests de Sonnet en `3d36cd0`. C5 aprobada después: «todo probado y todo correcto».
- **`add-trade-circles`**:
  - **5.1, VERA con círculos (`2dc4932`):** ámbito en `listar_mis_hilos`, Socios en `navegar` y `estado_precio_socio`,
    que da solo el estado y nunca el importe.
  - **5.2 y la e2e de T-39 (`6dd4663`).**
  - **Trazabilidad:** 119 CUBIERTO y 1 PARCIAL (`610a768`, `6330c5e`).
  - **Spec de `circle-price-storage`:** corregida al diseño de `0088` (PO, «Sí, corrígela»; `bddd9fa`).
- **Archivo (14-dic):** los dos changes, con sus deltas en `openspec/specs` (12 de 12 en `--strict`) y sus matrices
  fundidas en `openspec/v1/trazabilidad.csv`. Fable y el correo siguen abiertos y aplazados.

## Lo que salió mal

- **La CI de `bddd9fa` falló en dos e2e:**
  - `circulo-tiempo-real-salida.spec.ts` cerraba sesión con `signOut()`, que revoca TODAS las sesiones de la cuenta,
    también la de Playwright. Se arregló con `scope: 'local'` (`9f48e84`).
  - Una CI cancelada dejó en e2e un círculo de `partners.spec` a medio formar, con ALPHA dentro, e INV-08 mostraba su
    aviso. Se dejó a mano como acaban esos círculos: DISUELTO y con las socias en SALIDA.
- **La matriz central admite una sola prueba por fila.** Sonnet unió varias con ` + `. Al fundir, la primera queda en
  `prueba` y el resto en la nota; dos filas antiguas con « + » en el título se restauraron.
- **El número de escenario se cuenta por posición en la spec y el check no compara el texto.** Sonnet numeró «anular»
  como `#7` en vez de `#5` y nadie lo vio hasta fundir la matriz. Renumerado.
