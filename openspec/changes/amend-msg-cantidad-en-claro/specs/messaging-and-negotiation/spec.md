## MODIFIED Requirements

### Requirement: e2ee-content-encryption
El sistema SHALL cifrar de extremo a extremo el texto de los mensajes libres, el comentario de las consultas y las
cifras comerciales de las ofertas (precio, divisa, plazo, transporte y validez) con sus notas, usando las claves X25519
del miembro, de forma que el servidor únicamente almacene y reenvíe ciphertext de ese contenido, sin que ninguna
transición de estado del hilo requiera descifrarlo. La cantidad de una consulta o de una oferta SHALL ser un metadato
en claro, visible para el servidor, igual que el estado y las marcas de tiempo.
[Origen: Módulo 04 v1.5, sección 1; RNG-MSG-01, RNG-MSG-02; CA-MSG-11; enmendado por ADR-002 D-3, `F-311`]

#### Scenario: inspección de servidor no revela contenido
- GIVEN cualquier elemento almacenado en el hilo
- WHEN se inspecciona directamente la base de datos del servidor
- THEN no es posible reconstruir el texto plano de un mensaje libre, el comentario de una consulta, ni el precio,
  la divisa, el plazo, el transporte, la validez o las notas de una tarjeta de oferta

#### Scenario: la cantidad es un metadato que el servidor ve
- GIVEN una consulta o una oferta de 40 unidades almacenada en el hilo
- WHEN se inspecciona directamente la base de datos del servidor
- THEN la cantidad 40 se lee en claro

#### Scenario: contenido cifrado sin passphrase activa
- GIVEN un usuario autenticado cuya passphrase no está activa en la sesión actual
- WHEN visualiza MSG-01 o MSG-02
- THEN ve el indicador "Contenido cifrado — introduce tu frase de seguridad
  para ver" en lugar del contenido real
