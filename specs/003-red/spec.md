# Feature Specification: Una red como proyecto

**Feature Branch**: `main`: aquí no se usan ramas por spec

**Created**: 2026-12-29

**Status**: Borrador. Falta que la persona apruebe esta spec y la versión 3 del mockup. Después siguen `plan.md` y `tasks.md`; todavía no hay código.

**Input**: «Quiero que también pueda administrar una infraestructura de red, como la de mi casa: sus equipos, qué hace cada uno, cómo se conectan y qué ha cambiado.» Y después: «Que muestre información básica como la IP, y más compleja», «algo como una ejecución remota» y «quiero tanto la opción A como la B; asegúrate de que muestren lo mismo».

Un proyecto nuevo, de tipo **Red**. Se ve de dos formas, con los mismos datos: **Plano**, la red dibujada, y **Carriles**, una tabla con un renglón por equipo. Desde las dos se comprueba un equipo, se le corren scripts y se le abre una terminal, hasta donde la persona lo permita.

La referencia visual es la versión 3 del mockup, en `.ai-orchestra/mockups/red/`. Si algo se ve distinto ahí, manda esta spec.

## Lo que decidió la persona

1. Se quedan las dos vistas, Plano y Carriles.
2. Las dos enseñan lo mismo. Ninguna omite un dato que la otra sí dice.
3. La tabla «Datos» se queda. La de «Uso y tiempo» se quita: lo que decía pasa a «Datos».
4. Tener varias terminales a la vez se queda, y llega también a los proyectos de software. Eso último está en la spec de Scripts, [001, historia 9](../001-scripts-y-terminal/spec.md).

## Los mismos datos en las dos vistas

Cada renglón es un dato. **A la vista** quiere decir sin tocar nada; **al abrir**, dentro del equipo o de la red, a lo más con dos toques. En las dos vistas sale con las mismas palabras.

### De la red

| Dato | Plano | Carriles |
|---|---|---|
| Rango, salida, DNS, lo que presta el router, internet y VPN | Panel de la red | Renglón de la red, y completo al abrirlo |
| Cuántos equipos hay en casa, afuera y de otros | Panel de la red | Renglón de la red |
| Último cambio, y todos los anteriores con su porqué | Panel de la red | Al abrir el renglón de la red |
| Lo que no se sabe | Panel de la red | Al abrir el renglón de la red |
| Mapa de las 256 direcciones, y la siguiente libre | «Datos» | A la vista |
| Aparatos que contestaron y no están anotados | «Datos» | A la vista |
| Lo que se alcanza desde internet | «Datos» | Al final de la tabla |
| Cómo estaba la red en una fecha | Barra del tiempo o «Cambios» | «Cambios» |

### De cada equipo

| Dato | Plano | Carriles |
|---|---|---|
| Nombre, modelo, IP y estado | A la vista | A la vista |
| Qué hace y quién lo usa | A la vista, con líneas | A la vista, en «Qué hace» |
| Tipo de dirección, VPN, interfaz, MAC, conexión, puertos, sistema, disco y memoria | «Datos», y al abrir | A la vista, y al abrir |
| Red, salida, DNS, nombre, señal, cuánto tarda, huella SSH y cómo entrar | Al abrir, en Red | Al abrir, en Red y sistema |
| Procesador, uso, kernel, encendido, temperatura, actualizaciones y certificado | Al abrir, en Sistema | Al abrir, en Red y sistema |
| Desde cuándo hace lo que hace, qué hizo antes y qué proyectos dependen de él | Al abrir, en Hoy | Al abrir, en Hoy y antes |
| Qué puede hacer ahí la aplicación | Al abrir, y en permisos | A la vista, y al abrir |
| Lo último que corrió | Al abrir, en Correr | Al abrir, en Correr |

En una ventana angosta una columna puede no caber. Entonces ese dato sale al abrir el equipo; nunca se pierde.

## User Scenarios & Testing

### User Story 1 - Anotar mi red y verla (Priority: P1)

Creo un proyecto de red, anoto lo que tengo y lo veo dibujado o en una tabla, con la IP de cada equipo.

**Why this priority**: sirve sola, sin conectarse a nada.

**Independent Test**: anotar ocho equipos, cerrar, abrir y cambiar de vista.

**Acceptance Scenarios**:

1. **Given** el inicio, **When** escojo «Red» y le pongo nombre, **Then** empieza con esta computadora y nada más. No se conecta a nada.
2. **Given** un dato que no sé, **When** lo dejo vacío, **Then** la pantalla dice «No se sabe» y no lo inventa.
3. **Given** cualquiera de las dos vistas, **When** cambio a la otra, **Then** encuentro los mismos datos y sigue elegido el mismo equipo.
4. **Given** un proyecto de red, **When** lo abro, **Then** no salen secciones que no le sirven, como Pruebas.

---

### User Story 2 - Comprobar qué hay de verdad (Priority: P1)

Permito comprobar un equipo y sé si responde, su MAC, sus puertos, su sistema y cuánto disco le queda.

**Why this priority**: es la información que más faltaba.

**Independent Test**: comprobar un Linux, una Mac, un router sin SSH y un equipo apagado.

**Acceptance Scenarios**:

1. **Given** un equipo solo anotado, **When** permito comprobarlo, **Then** no se conecta hasta que lo pido.
2. **Given** que respondió, **When** lo abro, **Then** lo leído va aparte de lo anotado y dice cuándo se leyó.
3. **Given** un equipo sin SSH, **When** lo compruebo, **Then** dice si responde y sus puertos, y que lo demás no se sabe.
4. **Given** uno que no responde, **When** lo abro, **Then** dice desde cuándo, qué se supo la última vez y qué revisar. No dice por qué si no lo sabe.
5. **Given** un disco al 90 % o más, **When** se lee, **Then** se avisa en las dos vistas y en Problemas.

---

### User Story 3 - Las direcciones (Priority: P2)

Veo quién tiene cada dirección, cuál queda libre y si hay aparatos que no conozco.

**Independent Test**: buscar en una red con un aparato sin anotar y otro que cambió de IP.

**Acceptance Scenarios**:

1. **Given** la red, **When** toco «Buscar en la red», **Then** dice a cuántas direcciones va a preguntar y espera a que acepte.
2. **Given** un aparato sin anotar, **When** contesta, **Then** sale con su IP y su MAC, y puedo anotarlo.
3. **Given** un equipo que contesta en otra IP, **When** su MAC es la misma, **Then** lo dice y ofrece anotar la nueva. Mientras, no se corre nada en él.

---

### User Story 4 - Correr un script en mis equipos (Priority: P1)

Escojo un script del proyecto y en qué equipos corre. Veo qué se manda, acepto y sigo cómo va en cada uno.

**Why this priority**: es la ejecución remota que se pidió.

**Independent Test**: correr uno en tres equipos, con uno que falla y otro apagado.

**Acceptance Scenarios**:

1. **Given** un script, **When** pido correrlo, **Then** veo la orden exacta para cada equipo. Si es la primera vez o cambió, también su contenido completo.
2. **Given** uno delicado, **When** lo pido, **Then** dice qué servicios se pueden cortar y quién los usa, y Enter no lo corre.
3. **Given** que acepté, **When** corre en varios, **Then** hay una pestaña con todos y cada equipo dice cómo va, también en el Plano y en Carriles.
4. **Given** que falla en uno, **When** los demás siguen, **Then** no se detienen, y del que falló puedo abrir su terminal, copiar el error o correrlo otra vez solo ahí.
5. **Given** que no quiero hacer un script, **When** escribo una orden, **Then** se revisa y corre igual.
6. **Given** que pide una contraseña, **When** es un script, **Then** se detiene y lo dice. Ninguna se escribe ni se guarda.

---

### User Story 5 - Varias terminales (Priority: P2)

Abro una terminal en un equipo, otra en otro, y dos en el mismo si hace falta.

**Independent Test**: tener abiertas dos en un equipo, una en otro y un script corriendo.

**Acceptance Scenarios**:

1. **Given** una terminal abierta, **When** toco «+», **Then** escojo en qué equipo abrir otra y las dos siguen vivas.
2. **Given** dos en el mismo equipo, **When** las veo, **Then** sus pestañas se distinguen.
3. **Given** cualquiera de las dos vistas o la sección Scripts, **When** abro la terminal, **Then** son las mismas pestañas.
4. **Given** una con algo corriendo, **When** la cierro, **Then** pregunta una vez y dice qué se detiene.

---

### User Story 6 - Qué cambió (Priority: P2)

Anoto que un equipo dejó de hacer algo y empezó con otra cosa, y puedo ver cómo estaba antes.

**Independent Test**: pasar la Raspberry de DNS a Git y volver a la fecha anterior en las dos vistas.

**Acceptance Scenarios**:

1. **Given** un equipo, **When** anoto un cambio, **Then** pregunta quién queda con lo que deja y quién usa lo nuevo. «No sé» se vale.
2. **Given** el cambio a medias, **When** lo escribo, **Then** la vista abierta ya lo enseña, marcado como sin guardar.
3. **Given** una fecha, **When** la escojo, **Then** veo qué hacía cada equipo entonces, y dice que es lo anotado, no lo comprobado.
4. **Given** un proyecto de software que usa algo que no está anotado, **When** abro la red, **Then** lo avisa y dice de qué archivo sale.

---

### User Story 7 - Hasta dónde llega la aplicación (Priority: P1)

Decido por equipo si solo se muestra, si se comprueba o si también se actúa en él. Lo quito cuando quiera.

**Why this priority**: sin esto no se puede conectar a nada.

**Independent Test**: permitir solo terminal en un equipo y tratar de correr un script en él.

**Acceptance Scenarios**:

1. **Given** un equipo nuevo, **When** no he permitido nada, **Then** solo se muestra lo anotado.
2. **Given** «Actuar», **When** lo permito, **Then** marco por separado correr scripts, abrir una terminal y reiniciar cada servicio.
3. **Given** algo que no está permitido, **When** lo pido, **Then** pregunta solo por eso, ahí mismo.
4. **Given** un permiso, **When** lo quito, **Then** se cierra lo que lo estaba usando.

---

### User Story 8 - Reiniciar un servicio (Priority: P3)

Reinicio lo que marqué y sé si volvió.

**Acceptance Scenarios**:

1. **Given** un servicio permitido, **When** pido reiniciarlo, **Then** veo la orden, qué se detiene mientras y cómo se va a comprobar.
2. **Given** que no volvió, **When** termina, **Then** enseña lo que contestó el equipo y no intenta nada más.
3. **Given** que se cortó la conexión, **When** pasa, **Then** dice que no se sabe si reinició y no manda la orden otra vez.

### Edge Cases

| Caso | Qué pasa |
|---|---|
| La huella SSH de un equipo cambió | No se conecta. Dice la de antes y la de ahora, y espera a que la persona decida fuera de la aplicación. |
| No hay sesión SSH para ese equipo | Lo dice y enseña la orden para probarla a mano. No pide contraseña ni llave. |
| Se cierra la ventana con algo corriendo | Pregunta una vez, como en Scripts. Si ya se mandó y no se puede detener allá, lo dice. |
| Dos equipos con la misma IP anotada | Se avisa en Problemas y no se corre nada en ninguno. |
| Un servicio de otros, como Vercel | No se puede actuar en él: no es un equipo de la persona. |
| El navegador o el teléfono | Enseñan la red. No comprueban, no corren y no abren terminales. |
| Red mayor que `/24` | El mapa enseña un bloque de 256 a la vez, y dice cuál. |

## Requirements

### Functional Requirements

**Las dos vistas**

- **FR-001**: Plano y Carriles DEBEN salir de los mismos datos, y enseñar todos los de «Los mismos datos en las dos vistas».
- **FR-002**: Un dato nuevo DEBE agregarse a las dos vistas en el mismo cambio, y a esa tabla. Una prueba DEBE compararlas.
- **FR-003**: Al cambiar de vista DEBEN seguir igual el equipo elegido, la fecha, la terminal y lo que corre.
- **FR-004**: NO DEBE haber una tabla de «Uso y tiempo».

**Lo que se sabe**

- **FR-005**: Lo anotado y lo leído DEBEN ir aparte. Lo leído dice su fecha.
- **FR-006**: Lo que no se sabe DEBE decirse así. Lo que se deduce, como el fabricante por la MAC, dice de dónde sale.
- **FR-007**: Cualquier dirección, MAC o huella DEBE poder copiarse con un toque.

**Conectarse**

- **FR-008**: DEBE conectarse solo a los equipos permitidos, y cuando la persona lo pide. Nunca al abrir el proyecto ni cada cierto tiempo.
- **FR-009**: DEBE usar la sesión SSH que la computadora ya tiene. NO DEBE pedir, enseñar ni guardar contraseñas o llaves.
- **FR-010**: Comprobar NO DEBE cambiar nada en el equipo, y DEBE enseñar con qué órdenes lee.
- **FR-011**: Los permisos DEBEN guardarse solo en esa computadora, por equipo y por acción.

**Correr**

- **FR-012**: Un script DEBE seguir las reglas de la spec 001: se lee la primera vez y si cambió, y se confirma siempre.
- **FR-013**: DEBE enseñarse la orden exacta de cada equipo antes de mandarla. El script NO DEBE quedarse copiado allá.
- **FR-014**: Nada DEBE correr en otro equipo porque lo pida un agente. Puede proponerlo; la persona lo acepta cada vez.
- **FR-015**: Un script que corre en varios equipos DEBE decir cómo terminó en cada uno.

**Terminal**

- **FR-016**: DEBE poder haber varias terminales a la vez, también en el mismo equipo, y ser las mismas en todo el proyecto.
- **FR-017**: Lo que se escribe en ella NO DEBE guardarse. Una contraseña que pida el equipo no se ve en la pantalla.

**Guardar**

- **FR-018**: Lo anotado DEBE vivir en `.ai-orchestra/` del proyecto. Un cambio se agrega; lo anterior no se borra.
- **FR-019**: Antes de guardar DEBE avisar que lleva direcciones de la red y que no conviene un repositorio público.

### Key Entities

- **Red**: su rango, salida, DNS, lo que presta el router, internet, VPN y lo que se abre hacia afuera.
- **Equipo**: nombre, qué es, dirección, cómo la tiene, cómo se conecta y con qué usuario se entra.
- **Servicio**: lo que un equipo hace, desde cuándo, hasta cuándo y quién lo usa.
- **Lectura**: lo que un equipo contestó y cuándo. Se queda en esa computadora.
- **Permiso**: qué puede hacer la aplicación en un equipo. Se queda en esa computadora.

## Success Criteria

- **SC-001**: Todos los datos de la tabla salen en las dos vistas, con los mismos valores. Lo comprueba una prueba, no la vista.
- **SC-002**: La IP de cualquier equipo se ve sin tocar nada, y cualquier otro dato suyo, con dos toques o menos.
- **SC-003**: Correr un script ya leído en tres equipos toma dos acciones: Correr y confirmar.
- **SC-004**: Sin permisos, abrir y recorrer una red no hace ninguna conexión.
- **SC-005**: Después de correr un script y de escribir una contraseña inventada en una terminal, no aparece en ningún archivo.
- **SC-006**: Se lee completo a 1440 × 900 y a 900 × 600, en claro y en oscuro.

## Reglas que tendrían que cambiar

Solo con permiso de la persona, y al construirlo:

| Regla de `REGLAS.md` | Cómo quedaría |
|---|---|
| «Solo se conecta a internet para dos cosas» | Se suma una tercera: los equipos de un proyecto de red, por SSH, solo los que la persona permitió y cuando lo pide. |
| «Un proyecto se abre en solo lectura. Nada se escribe en él sin aprobación» | Se suma: en un equipo de la red tampoco cambia nada sin que la persona vea la orden y la acepte. En su terminal escribe ella. |
| «Un script del proyecto corre solo desde la ventana y cuando una persona lo pide, o un agente si ella lo permitió» | Se suma: en otro equipo, solo la persona. Un agente puede proponerlo. |

## Assumptions

- Las propuse yo; se corrigen si no son lo que la persona quiere.
- Se abre en la última vista que se usó en ese proyecto; la primera vez, en Plano.
- Red es la primera categoría nueva. Se deja lugar para otras, sin diseñarlas.
- Primero desde Linux. Los equipos pueden ser Linux o Mac; de Windows, solo si responde.

## Fuera de esta spec

Simular una red, configurar el router, vigilarla todo el tiempo, avisos fuera de la aplicación, programar scripts a una hora y entrar a cuentas de servicios de otros.
