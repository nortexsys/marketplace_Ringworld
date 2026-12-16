# Cuestionario para las empresas del círculo piloto

**Borrador del 3-dic-2026, aprobado por el PO el 4-dic-2026** (`DECISIONES-V1.md`, 4-dic). Tarea 7.1 de `PLAN-LANZAMIENTO-RINGWORLD.md`. Lo
rellena cada empresa candidata, en una entrevista o por escrito, **antes** de empezar el piloto. Responde a las
incógnitas de `ESTADO-V1.md` §6 («qué ERP usan las empresas del primer círculo piloto, ni cuál es ese círculo») y
a las preguntas que el PRD deja abiertas (`PRD-RINGWORLD-v0.1.md` §10).

Ninguna pregunta pide precios, márgenes ni datos de clientes: el cuestionario se guarda en el repositorio.

---

## A · La empresa

1. Nombre, CIF y persona de contacto para el piloto (cargo, correo, teléfono).
2. ¿Es distribuidora de rodamientos, o es taller, fabricante o cliente final?
3. ¿Cuántas personas comprarían o venderían en la plataforma? ¿Quién sería el ADMIN?
4. ¿Con qué otras empresas del círculo propuesto compra o vende hoy? ¿Con qué frecuencia (pedidos al mes, más o
   menos)?

## B · Cómo trabaja hoy con sus socios

5. ¿Cómo pregunta hoy stock y precio a esas empresas: teléfono, correo, WhatsApp, Excel, portal propio?
6. ¿Cuánto tarda, de media, en tener respuesta a una consulta de stock y precio?
7. ¿Tiene una tarifa distinta para cada cliente o grupo de clientes? ¿Cuántas tarifas mantiene, más o menos?
8. ¿Con qué frecuencia cambia esa tarifa y cómo la comunica hoy?
9. Cuando acuerda una venta, ¿qué documentos genera (pedido, confirmación, albarán, factura) y desde dónde?

## C · ERP y datos

10. ¿Qué ERP usa (nombre, versión, si está en la nube o en un servidor propio)? ¿Quién lo mantiene (personal propio
    o proveedor externo)?
11. ¿Puede exportar el stock a Excel o CSV? ¿Con qué columnas (referencia, marca, cantidad, almacén)?
12. ¿Cuántas líneas de stock tiene, más o menos? ¿En cuántos almacenes?
13. ¿Puede exportar la tarifa de un cliente o grupo a Excel o CSV, por referencia y marca?
14. ¿El ERP tiene API, conector o envío automático de ficheros por correo? ¿Lo usa hoy con alguien?
15. ¿Cada cuánto actualizaría el stock en la plataforma: en tiempo real, a diario o a demanda?
16. Al recibir un pedido, ¿lo teclearía en el ERP a mano o necesita que entre solo? (El puente lo dejará como fichero
    en una carpeta: ¿su ERP puede importarlo?)

## D · Pedidos

17. ¿Su número de pedido de compra y su número de albarán o factura bastarían para cruzar el pedido con el ERP?
18. ¿Necesita adjuntar documentos al pedido (orden de compra, albarán, factura)? ¿En qué formato?
19. ¿Cómo gestiona hoy las devoluciones y las cancelaciones entre socios?

## E · Seguridad y privacidad

20. ¿Tiene política interna sobre dónde se pueden guardar precios y datos de clientes?
21. ¿Necesita firmar un contrato de encargo de tratamiento (RGPD) antes del piloto? ¿Quién lo firmaría?
22. ¿Usan un gestor de contraseñas o doble factor? (Se exigirá doble factor en las cuentas ADMIN: `PLAN` 7.6.)
23. Se le explica el modelo: el servidor no ve precio, plazo ni transporte, **y sí ve la referencia, la marca y la
    cantidad** (ADR-002 D-3; corregido el 16-dic, `F-311`), pero **en v1 un operador
    malintencionado del servidor sí podría llegar a leerlos** (A-1, opción 2). ¿Es aceptable para el piloto?

## F · Expectativas y compromiso

24. ¿Qué tendría que pasar en dos semanas para que el piloto le parezca un éxito?
25. ¿Qué le haría dejar de usarlo?
26. ¿Está dispuesta a cargar su stock y su tarifa del círculo en la primera semana?
27. Tras el piloto, ¿pagaría un complemento por círculo? ¿Qué rango le parecería razonable al año?
28. ¿Qué disponibilidad tiene para una sesión de formación de una hora y una revisión a mitad del piloto?

---

## Qué se hace con las respuestas

- Las de la sección C deciden el formato de importación del stock y de la tarifa (INV-08) y si hace falta la
  integración antes de lo previsto en ADR-003.
- Las de la F alimentan las métricas del piloto (`PRD-RINGWORLD-v0.1.md` §8) y la pregunta del precio (§10).
- Las respuestas se archivan fuera del repositorio si incluyen datos personales; aquí solo un resumen sin ellos.
