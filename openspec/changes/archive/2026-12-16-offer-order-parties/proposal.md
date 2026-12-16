# Change: offer-order-parties

**Estado:** propuesto el 16-dic-2026, sin archivar. `F-310`, aprobado por el PO el mismo día (`DECISIONES-V1.md`).
`openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el delta.

## Por qué

`order-from-offer` decía que la empresa que acepta es la cliente y la que ofertó, la proveedora. Una contraoferta la
emite la otra parte, así que si la cliente contraoferta y la proveedora acepta, el pedido nacía invertido: la cliente
en «Soy proveedor» y con la potestad de marcarlo entregado.

## Qué cambia

- **Base (`0110`)**: `app.order_from_offer` toma de cliente a quien envió la consulta de la que nace la negociación y,
  si nace de una oferta directa, de proveedora a quien hizo la primera oferta.

## Qué no cambia

- Una oferta aceptada sin contraoferta de por medio da el mismo pedido que antes.
- Referencia, marca, cantidad, contenido cifrado y claves siguen siendo los de la oferta aceptada.

## Impacto

- Specs: `purchase-orders` (requisito modificado `order-from-offer`).
- Base: `supabase/migrations/0110_partes_del_pedido_de_oferta.sql`; banco
  `supabase/tests/34_pedido_tras_contraoferta.sql`. Sin pedidos de origen OFERTA en producción el 16-dic.
