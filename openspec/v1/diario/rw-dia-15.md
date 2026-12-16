# Ringworld · días 20 (tarde) a 22 · 14 a 16-dic-2026

Sesión de Opus 5.5. Cierra la fase 4 con el recorrido del PO y construye lo que el PO vio en él.

## Lo hecho

- **14-dic, tarde.** Las preguntas abiertas del relevo, con el sí del PO:
  - no se escribe a una empresa suspendida en la plataforma (`0106`, `1216378`);
  - `partners.spec` barre los círculos que deja una CI cancelada (`F-306`, `4bf34e4`);
  - `pedidos-directo.spec.ts` sale de `test.skip` (`81a1a2f`).
- **15-dic, fase 4.** `recorrido-fase4.spec.ts`, el guion del PO y `npm run dev:e2e-project` (`8b43c96`).
- **`F-307`.** Vercel rechazaba al autor de los commits. El PO no pudo asociar la cuenta; se despliega sin `.git`
  (`987f2ba`).
- **Recorrido del PO**, en localhost contra e2e: «Todas las pruebas han sido realizadas y son correctas». Pidió dos cosas:
  - los avisos de Socios al final (`f396bf0`);
  - avisar al proveedor de los pedidos que superan su stock (`0107`, `f2c7533`).
- **`F-309`**, destapado por sus datos: «Precios para socios» enseñaba un círculo disuelto (`0108`, `0c833a8`).

## Lo que salió mal

- **La CI de `f2c7533` falló por los datos del recorrido.** Antes de lanzar el e2e solo se miró si quedaban círculos
  vivos, no pedidos, y en local se corrieron dos specs en vez de la puerta entera. El guion ya pide avisar al acabar.
- **`0107` se dio por completa sin contar los pedidos que nacen de una oferta** (`F-308`). Salió al cerrar, al comprobar
  el relevo contra el catálogo. Los tests solo sembraban pedidos directos.
- **El comentario de `0108` afirmaba algo sin comprobar** («otras once funciones con su propio filtro»): once eran las
  líneas de un `grep`. Son una función y cuatro políticas, y no filtran. Corregido.
- **Al PO se le dijeron 14 comprobaciones SQL nuevas en `0107`; son 12.**
- **`npx @fission-ai/openspec@latest` no sirve para validar**: la 2.4.1 suspende ocho elementos por avisos nuevos. La
  instalada es la 1.4.1 (`openspec`).
