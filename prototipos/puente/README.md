# Prototipo del puente (4B.1)

Enseña el recorrido de `docs/ADR-006_Puente_y_principal_tecnico.md`: alta, lectura de una oferta cifrada y retirada. Datos
inventados, base desechable en Docker. **No toca producción ni e2e, no se despliega y no es el código de la 4B.4.**

## Probarlo

Hace falta Docker arrancado y Node 24. La primera vez:

```powershell
npm --prefix prototipos/puente install
```

Cada vez:

```powershell
npm --prefix prototipos/puente start
```

Abre la web en `http://127.0.0.1:5190` y el puente en `http://127.0.0.1:5191`, una al lado de la otra.

1. En la web, como Ana, pulsa **Añadir un puente**. Copia el código en la pantalla del puente y pulsa **Enviar**.
2. El puente enseña su huella. Escribe una equivocada en la web: la rechaza. Escribe la buena: queda `ACTIVO`.
3. Como Blas, pulsa **Cifrar y enviar**. En un par de segundos el puente enseña la oferta con su precio.
4. Como Ana, pulsa **Retirar este puente**.
5. Como Blas, envía otra oferta con otra referencia. Ana la lee; el puente no, y conserva la que ya había abierto.

`Ctrl+C` lo para y borra la base.

## Pruebas

```powershell
npm --prefix prototipos/puente test
```

## Qué es de verdad y qué no

| De verdad | Simulado o ausente |
|---|---|
| Las migraciones del repositorio y `create_offer` sin tocar | La sesión de Ana y la de Blas: no hay contraseña |
| El cifrado: `app/src/lib/crypto.ts`, el mismo de la aplicación | Las claves de las personas salen de una semilla escrita en el código |
| Las claves del puente, sus firmas y el rol de base sin tablas | Las claves del puente están en claro en `.datos/` |
| El puente en un proceso aparte, que solo hace peticiones hacia fuera | Contraseña reciente, avisos, mandatos, tarifas, pedidos, instalador |

`esquema.sql` no es una migración: la 4B.2 escribe las suyas cuando el PO apruebe el ADR.
