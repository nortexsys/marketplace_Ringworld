## MODIFIED Requirements

### Requirement: directory-table
El sistema SHALL presentar en MSG-05 una tabla con una fila por cada
organización en estado ACTIVE que el miembro puede ver (su propia
organización, las de su mercado visible, sus socias y las contrapartes de
hilos que puede leer), mostrando las columnas Nombre (enlace a su ficha
MSG-04), País, Teléfono de contacto público, Email de contacto público y
Favoritos (recuento), accesible desde el menú principal al mismo nivel que
Búsqueda y Alertas.
[Origen: Módulo 04 v1.5, sección 8.5.1; Portal de socios, «Qué falta», punto 2;
add-trade-circles `design.md` §5]

#### Scenario: carga del directorio sin filtros
- GIVEN un miembro autenticado que accede a MSG-05 desde el menú principal
- WHEN la pantalla carga
- THEN se muestra una fila por cada organización en estado ACTIVE que puede ver
- AND las columnas visibles son exactamente: Nombre, País, Teléfono de
  contacto público, Email de contacto público, Favoritos
- AND la dirección postal completa no aparece en esta tabla

#### Scenario: organizaciones no ACTIVE excluidas
- GIVEN organizaciones en estado SUSPENDED o PENDING_REVIEW
- WHEN se carga la tabla del directorio
- THEN ninguna de ellas aparece como fila en MSG-05

#### Scenario: navegación a la ficha desde el nombre
- GIVEN un miembro visualizando la tabla del directorio
- WHEN pulsa el nombre de una organización
- THEN se abre la ficha pública de esa organización (MSG-04)

#### Scenario: organizaciones fuera del mercado
- GIVEN una organización ACTIVE sin permiso de mercado, sin círculo ni hilo con
  la organización del miembro
- WHEN se carga la tabla del directorio, o se pide su ficha MSG-04 por su id
- THEN no aparece ni se obtiene, igual que si no existiera
