# PROYECTO MARKETPLACE_RINGWORLD

## 1. Explicación general del proyecto
A partir del desarrollo de Bearingworld.io y justo en el estado en que se encuentra a día 20 de Noviembre de 2026, el PO ha decidido hacer un spin off del mismo con la intención de crear un nuevo proyecto.
El nuevo proyecto tiene un alcance mucho más límitado pues acota la aplicación a un grupo de 2 o más empresas que suelen tener un contacto frecuente de compra venta entre las mismas. Esta aplicación les facilita la comunicación permitiendo acceder a sus inventarios a través de la misma o de su arquitectuta vía API, MCP. Se mantiene la filosofía y la idea del proyecto Bearingworld.io pero se "acercan" sus funcionalidades a clientes del **mercado español** con los que habrá un contacto directo para explicar y vender la plataforma.
## 2. ¿Qué le falta a la aplicación desde el punto en donde nos encontramos?
En el documento ADR-003 se ha explicado toda la arquitectura adicional que se necesita para dotar a la aplicación de las funcionalidades necesarias para poder desarrollar el proyecto. Todo el front, back y base de datos de bearingworld.io nos vale para la aplicación pero será en todo caso necesario que toda su infraestructura sea clonada pues a partir de este momento, los proyectos avanzarán a distinto ritmo y funciones.

## 2. primeros pasos
1. Está creada la carpeta local: "C:\Users\admin\proyectos\06_01_MarketPlace_RingWorld". A partir de ahora todo lo relativo a este proyecto estará en la misma.
2. En GitHub se ha creado: https://github.com/nortexsys/marketplace_Ringworld. Será aquí en donde se hagan los commits, por parte de Haiku tal y como se hace en bearingworld.io.
3. Deberás traspasar toda la información necesaria entre "C:\Users\admin\proyectos\Bearing.io" y nuestra nueva carpeta y hacer el commit a GitHub de lo que haya resultado.
4. respecto a la metodología que usamos en bearingworld.io para hacer test y desarrollar la aplicación, seguiremos exactamente lo mismo que en ese proyecto. No hay cambios. 

## 3. Nuevas funcionalidades a desarrollar
Dado que este proyecto tiene un mayor alcance que bearingworld.io, se han definido las siguientes funcionalidades a desarrollar:
1. Pedidos de compra y venta
Una vez que una oferta ha sido aceptada por el cliente, bearingworld.io no avanza en el flujo de proceso. Deja a los actores a que decidan como se va a materializar la transacción. Es decir, a partir de la aceptación, nos olvidamos de lo que pueda ocurrir a posteriori. En este marketplace, añadimos funcionalidad de compras.
1.1. Paso de aceptación a compra
Una vez el cliente acepta la oferta del proveedor, el sistema automáticamente crea una compra/venta, compra desde el lado del cliente y venta desde el lado de proveedor. La oferta queda como Aceptada pero se le vincula un nuevo registro que refleja la transacción de compra/venta.
1.2. Creación de pedidos de compra
Desde el lado del cliente, se le genera un registro de Compra en el que se indica la referencia, cantidad, precio, transporte y plazo. El estatus asignado es "En curso".
1.3. Creación de pedidos de venta
Desde el lado del proveedor, se le genera un registro de Venta en el que se indica la referencia, cantidad, precio, transporte y plazo. El estatus asignado es "En curso".
1.4. Cambio de estatus de "En curso" a "Enviado". Una vez que el proveedor desde su sistema o desde la app, indica que ha generado ya el el albarán de venta y/o factura en el que reconoce la preparación y entrega de la mercacnía, el sistema cambia el estatus a "Enviado".
1.5. Se contará con un campo desde el lado del Comprador (Cliente) que permita indicarle el número de pedido. Asimismo, el vendedor (proveedor) será notificado con dicho número de pedido.
1.6. El proveedor contará con un campo Envío Número que podrá ser su pedido de venta o albarán o factura de entrega y dicho campo será también visible por el Cliente.
1.7. Último estatus. Para la plataforma, el flujo muere en el estado "Enviado". No se creará ningún estatus posterior.
2. Funcionalidad front end
Se crea una nueva página en el menú, denominada Pedidos. Contará con dos pestañas. Soy Cliente y Soy proveedor. La pestaña se ubicará entre Vendiendo e Inventario.
La pestaña Soy Cliente mostrará una barra de búsqueda en la parte superior con el estandar de la aplicación. Dicha barra permitirá buscar por empresa (proveedora), referencia comprada o número de pedido. Los resultados de la búsqueda podrán ser uno o varios y se mostrarán en la tabla de abajo. 
La tabla de la parte inferior, mostará la identificación de la empresa proveedora así como todos los campos relativos a la transacción de compra mencionados antes. La tabla también permitirá filtros y ordenación, al estilo de las de Soy Cliente de Hilos.
la pestaña Soy Proveedor  mostrará una barra de búsqueda en la parte superior con el estandar de la aplicación. Dicha barra permitirá buscar por empresa (cliente), referencia vendida o número de pedido. Los resultados de la búsqueda podrán ser uno o varios y se mostrarán en la tabla de abajo. 
La tabla de la parte inferior, mostará la identificación de la empresa cliente así como todos los campos relativos a la transacción de venta mencionados antes. La tabla también permitirá filtros y ordenación, al estilo de las de Soy Proveedor de Hilos.
Las tablas contarán con un campo que dé acceso al adjunto. En el caso del Cliente, puede ser una orden de compra y en el caso del proveedor un albarán y/o factura, permitiéndose al usuario descargarlos al hacer click.
3. Panel
Se creará un nuevo bloque al estilo de los anteriores que recoja la situación de los Pedidos tanto de Compra como de Venta.En el bloque del resumen del mes se incorporarán las compras y las ventas realizadas.
4. Usuarios
Cualquier usuario podrá realizar compras y ventas, no prevemos perfilación.
5. VERA
Debe asisitir en los procesos de compra y venta de la misma manera que asiste en el resto de funcionalidades.






