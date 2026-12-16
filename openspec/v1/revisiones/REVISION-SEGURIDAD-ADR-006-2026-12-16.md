> Revisión de seguridad de la **primera versión** de `docs/ADR-006_Puente_y_principal_tecnico.md` (`e45e905`), hecha el 16-dic-2026 por
> un agente Opus 5.5 aparte, que no escribió el ADR, a petición del PO («Revisa con Opus 5.5»). Solo lectura, más pruebas en un
> Postgres local desechable. Aquí va condensada. Claude Code reprodujo por su cuenta los hallazgos 2, 8 y 18 y el permiso de `service_role`
> del 3, y contrastó con el código el 4, 6, 7, 10 y 22. Qué se hizo con cada uno: ADR-006 §9.1. No sustituye a la de Fable 5.2.

# Revisión de seguridad · ADR-006, puente y principal técnico

**Veredicto: no aprobar todavía.** La arquitectura es buena y no hay que rehacerla; los fallos se corrigen en el texto. Ninguna crítica,
porque no hay nada construido en producto.

## Altas

1. **La huella de 80 bits da unos 40 frente al servidor.** Incluye `org_id` y `principal_id`, que el servidor da al puente después de
   recibir sus claves. Puede buscar un id para el puente y otro para el navegador con la misma huella (unos 2⁴⁰ resúmenes). El coste es
   cálculo, no ejecutado. Cambio: solo las dos públicas.
2. **El disparador de aceptar se fía de un `auth.uid()` falsificable y no cubre el INSERT.** Como `ringworld_api`, con
   `set_config('request.jwt.claim.sub', …)` y una función `api` de prueba, la oferta se aceptó y nació el pedido a nombre de Ana. Insertar
   una oferta ya `Aceptada` como dueño también funciona. Cambio: mirar `session_user`, cubrir crear y modificar, y que el núcleo
   compartido no lea `auth.uid()`.
3. **Pedido directo, votos, rotación, altas y mandatos no tienen el cierre que D-4 les atribuye.** `service_role` inserta en `orders`
   (`0099`) y `guard_order_row` solo cubre modificar. Cambio: disparadores propios, listados en el esquema.
4. **Una máquina compradora puede acabar con un pedido sin nadie de su empresa.** Consulta, contraoferta y la proveedora acepta; desde
   `0110` la cliente es quien consultó. Cambio: su contraoferta espera a una persona, o pregunta expresa al PO.
5. **Las claves de tarifa se entregan solas a quien diga el servidor.** Es T-03 sin su control, que es el voto. Plausible. Cambio: la
   entrega la empresa dueña, con confirmación de un ADMIN la primera vez.
6. **Un agente sí puede escribir texto libre a otra empresa**: comentario de consulta, números de pedido y envío (64 caracteres,
   `0099`), referencia y marca del stock (`0002:75`). Cambio: quitárselos a la clase AGENTE.
7. **Firmar URL de adjuntos exige la clave de servicio.** Las políticas del almacén son `to authenticated` (`0101`). Quien lo construya la
   pondría en Vercel y caería el argumento de D-13. Cambio: firmador aparte con permiso de un solo uso.

## Medias

8. **«No falta ningún puente» no se cumple escribiendo directamente** en `thread_items` como `authenticated`.
9. **Lo que se firma no está definido**: el prototipo firmaba la ruta sin su consulta, y faltaban servidor e `Idempotency-Key`.
10. **Una empresa puede parar los pedidos directos del círculo** marcando rotaciones por robo (`0100`).
11. **Interbloqueo entre empresas** si dos puentes se ofertan a la vez. Plausible.
12. **El compromiso de tarifa tiene huecos**: una empresa recién admitida no tendría hasta la siguiente rotación.
13. **La contraseña reciente protege solo el alta del puente**, no credenciales, mandatos, agentes ni tarifa. Sin caducidades.
14. **La API comprometida suplanta a cualquiera.** Cambio: que la base compare el resumen del secreto.
15. **Esquema incompleto**: `validate_thread_item` (`0003:188`), `circle_prices.updated_by_member_id` (`0088`), la guardia de
    integridad (`0055`), los avisos de pedido (`0099`) y las envolturas en `order_from_offer` (`0110`).
16. **No se dice quién de la propia empresa lee lo que emite un principal**; hoy el reparto parte de `auth.uid()` (`0055`).

## Bajas

17. La envoltura con contexto no autentica al emisor: quien controle la base fabrica una oferta entera.
18. Una pública X25519 de orden bajo hace fallar el cifrado hacia esa empresa, y el alta no la rechazaba.
19. Las notas de la oferta y el comentario de la consulta sí llegan al puente (`thread-detail.ts:64`).
20. D-10 no decía nada de cancelar, rechazar ni contestar «Sin stock».
21. I-P2 está probado en Postgres 16 sin la plataforma de Supabase.
22. `derivePriceKey` devuelve una clave no extraíble (`circle-crypto.ts:357`): envolverla pide una función nueva.

## Comprobado y correcto

Los saltos de guardia de §1 y las 70 políticas; la tabla propia frente al miembro técnico; no usar sesiones `authenticated`; la carrera
entre retirar y ofertar; las públicas inmutables y `REVOCADO` terminal; el cifrado reutilizado. El prototipo demostraba lo que decía §9.2,
salvo los matices de los hallazgos 2 y 9.

---

## Segunda pasada, sobre la versión corregida (16-dic-2026)

Otro agente Opus 5.5 (PO: «haz la revisión de momento con Opus 5.5»). Dieciséis hallazgos nuevos, N-1 a N-16, con su gravedad y dónde quedan
en ADR-006 §9.2. Veredicto: aprobable con condiciones. N-1 y N-4 se reprodujeron después con dos pruebas nuevas de `prototipos/puente`, que
fallaban antes de corregir el esquema y pasan después (17 de 17). N-2, N-3 y N-5 a N-16 salen de leer código y texto; no se han ejecutado aparte.
