# Change: amend-msg-cantidad-en-claro

**Estado:** propuesto el 21-dic-2026, sin archivar. `F-311`: la spec contradice a ADR-002 D-3 (PO, 25-ago-2026).
`openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el delta.

## Por qué

`e2ee-content-encryption` dice que del servidor no se puede reconstruir «la cantidad de una tarjeta de consulta». ADR-002
D-3 pasó la cantidad a metadato en claro, y así está construido desde `0020` y `0021` (`thread_items.quantity`) y `0099`
(`orders.quantity`). Manda la decisión del PO; la spec se quedó atrás.

## Qué cambia

- La spec deja de incluir la cantidad en el contenido cifrado y dice que es un metadato que el servidor ve.

## Qué no cambia

- Ni código ni base. Precio, divisa, plazo, transporte, validez, notas y texto de mensaje siguen cifrados.

## Impacto

- Specs: `messaging-and-negotiation` (requisito modificado `e2ee-content-encryption`).
- Al archivar: en `openspec/v1/trazabilidad.csv`, la fila `e2ee-content-encryption#1` puede pasar de `DIVERGE` a
  `CUBIERTO` (su prueba unitaria ya verifica lo demás) y entra la fila del escenario nuevo.
