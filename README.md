Nextco ("siguiente río") es un motor y editor 3D hecho en el celular, para el celular: crea juegos para celulares y para PC que se juegan en el navegador.

- Escrito en HTML, CSS y JavaScript, sin compilar y sin dependencias externas: Three.js viene incluido en `lib/`.
- Se desarrolla y se edita dentro de Acode, en Android, y está pensado para celulares de gama baja.
- Cada juego es un **proyecto** con varias **escenas**. El editor es el programa, y el demo incluido es solo un proyecto más.

**Versión actual: 3.20**

---

## Cómo usarlo

**Instalado como app (recomendado).** Abre la página del proyecto en Chrome y toca **⋮ › Instalar app**. Nextco queda con su propio ícono, se abre en pantalla completa, funciona sin internet y puede exportar archivos.


**En PC.** Sirve la carpeta con cualquier servidor estático, por ejemplo `python3 -m http.server`.

---

## Qué incluye

### Editor
- **Interfaz de escritorio adaptada al dedo:**
  - Jerarquía a la izquierda e Inspector por componentes a la derecha.
  - Ventanas flotantes abajo y una barra de herramientas para mover, rotar, escalar y jugar.
  - En horizontal los paneles empujan la vista; en vertical son cajones.
- **Espacios de trabajo:** barra de páginas abajo (Escena, Malla, UV, Pintura, Material, Lienzo UI, Lienzo 2D, Mapas, Lógica, Animación, Render, Jugar; F1–F9). Cada espacio es una capa a pantalla completa con sus herramientas y recuerda su distribución de paneles.
- **Paneles movibles:** arrastra el título de la Jerarquía o del Inspector para dejarlo flotante, acoplarlo a un borde o juntarlo con el otro como pestañas.
- **Materiales:** cada malla nace con un material; se comparten entre objetos y se editan como un BSDF principal (color, metálico, rugosidad, especular, normal, emisión, alfa, capa transparente, brillo de tela, transmisión) con mapas de imagen y vista previa. Una malla puede tener varias ranuras y cada cara elige la suya.
- **Render e iluminación:** reflejos del cielo o de estudio, mapeo de tonos (Neutro, AgX, ACES) y exposición, en Mundo y cielo.
- **Sombras y modos de vista:** el sol proyecta sombras que siguen a la cámara (calidad, distancia y suavidad en Mundo y cielo; cada objeto decide si proyecta o recibe). Tres modos de vista como en los programas 3D: Sólido (arcilla gris), Material (materiales con reflejos de estudio) y Render (como en el juego).
- **Lógica con cables:** cada objeto arma su comportamiento uniendo bloques: CUANDO pasa algo → SI / ESPERAR / REPETIR / AL AZAR → HACER acciones. Funciona con el dedo (arrastrar desde ● y soltar en otro bloque o en el vacío) y con ratón y teclado.
- **Estampado y capas:** la herramienta Estampar (C) copia una zona de la textura a otra con la forma y el grano del pincel; el origen puede ser otra capa u otra imagen. Las capas se copian y pegan entre texturas de distintos materiales y mallas.
- **Nodos de material:** el espacio Material une bloques (texturas procedurales, imágenes, rampas, mezclas, matemática) con el BSDF principal; el resultado se hornea a imágenes que usan el juego y el APK.
- **Pintura de texturas:** el espacio Pintura muestra la imagen en 2D con las UV encima y la vista 3D al lado. Capas con opacidad, mezcla y bloqueo de transparencia; pinceles suave, duro, lápiz, aerógrafo, acuarela, tiza, carboncillo, pincel seco, esponja y salpicadura; borrador, difuminar, cubeta (por color o por isla UV) y gotero; presión del lápiz. Se pinta color, rugosidad, metálico, emisión u oclusión.
- **Barra de estado:** abajo del todo muestra qué hace cada botón del ratón, tecla o gesto con la herramienta actual (y durante mover, rotar o escalar), los avisos recientes y los datos de la escena.
- **Ajustes de la interfaz (⚙):** tema claro, oscuro o de alto contraste; escala; íconos; letra; color de acento; orden de los espacios; gestos; vista 3D y rendimiento. Se pueden exportar e importar.
- **Hub de proyectos:** miniaturas, plantillas, duplicar, exportar e importar.
- **Escenas:** cada proyecto tiene varias escenas (menús y niveles), con una escena inicial y el orden del juego.
- **Gestos táctiles:**
  - Toque con 2 dedos = deshacer; con 3 dedos = rehacer.
  - Doble toque = enfocar.
  - Mantener presionado = menú del objeto o "Crear aquí".
  - Deslizar desde un borde abre un panel.
- **Gizmo de vista 3D / 2D:** vistas de planta, frente y costado; perspectiva u ortográfica. Se mueve arrastrando ⠿⠿; si lo deslizas fuera de un borde se esconde y queda una pestaña 🧭 para traerlo (doble toque en ⠿⠿ lo devuelve a su lugar).
- **Jerarquía con padres e hijos:**
  - Vista de árbol (🌳) o agrupada por tipo (▤). Los grupos se pliegan con ▸.
  - Arrastra con ⠿: al centro de otra fila lo hace hijo; arriba o abajo lo mueve antes o después; sobre el nombre de la escena lo deja en la raíz.
  - Mantén presionado un objeto para: crear hijo vacío, agrupar en un objeto vacío, hacer hijo de…, soltar del padre o seleccionar varios.
  - Los hijos siguen al padre al moverlo, girarlo o escalarlo (también durante el juego). Ocultar, duplicar o borrar un padre afecta a todo el grupo.
  - Con padre, el Inspector muestra la posición, rotación y escala locales (relativas al padre).
- **Deshacer y rehacer** hasta 60 pasos.

### Modelado y mundo
- **Editor de malla (🖌 o Tab):** área de trabajo a pantalla completa con cuatro modos (Esculpir, Pintar, Malla y Arquitectura), herramientas a la izquierda y panel de propiedades a la derecha (⚙ o N).
- **Teclado y ratón:** se detectan solos. Botón central = girar la vista; Mayús + central = desplazar; rueda = zoom; izquierdo = seleccionar o pintar. Abajo aparece una barra con los atajos del modo.
  - Malla: G/R/S mover, rotar y escalar siguiendo el ratón (X/Y/Z fija el eje y se puede escribir el valor), E extruir y deslizar, I inset, Ctrl+R corte en bucle (la rueda cambia la cantidad), Ctrl+B biselar (el ancho sigue al ratón o se escribe), K cuchillo (traza una línea y corta), Alt+clic bucle, B o arrastrar = caja, A/Alt+A todo/nada, Ctrl+I invertir, L conectado, X borrar, F rellenar, M unir, Mayús+D duplicar, 1/2/3 vértice/arista/cara.
  - Esculpir y pintar: F radio, Mayús+F fuerza, [ ] radio, 1-8 pincel, Ctrl invierte (subir/bajar), Mayús suaviza mientras se mantiene.
- **UV (🗺 o U):** menú desplegable con Desplegar (corta por las costuras y aplana cada isla sin deformar), Proyección inteligente, cúbica, cilíndrica, esférica, desde la vista y Restablecer; Marcar/Quitar costura (Ctrl+E), costuras automáticas por ángulo y Quitar UV. Las costuras se ven en rojo.
  - **Editor UV en 2D** junto a la vista 3D: fondo de cuadros o la textura de la malla; tocar elige (los puntos del mismo vértice van juntos), arrastrar mueve, arrastrar en vacío = caja, dos dedos acercan. Botones para todo, isla, rotar 90°, voltear, escalar y empaquetar. Con teclado: G R S, A, L.
  - Las UV se conservan al cortar, biselar, usar el cuchillo y con los modificadores.
- **Modificadores (🔧 en el Inspector de una malla):** Espejo (eje X/Y/Z: modelas una mitad y la otra se actualiza sola), Subdivisión suave (1–3 niveles) y Grosor. Se apilan, se ordenan con ↑↓, se apagan sin borrarlos y "Aplicar" los vuelve permanentes. El juego y las colisiones usan la forma final.
- **Selección múltiple en el celular:** botones de caja, bucle y "sumar"; además corte en bucle, bisel, cuchillo, suavizar, espejo X/Y/Z y unir por distancia.
- **Figuras:** cubo, plano, cilindro, esfera, cono, pirámide, prisma, cápsula, toroide, icosaedro, rampa, escalera y arco.
- **Malla editable:**
  - Selección por vértice, arista o cara.
  - Extruir, inset, subdividir, rellenar, unir, duplicar, voltear normales y borrar.
- **Arquitectura paramétrica:** paredes con vanos, losas, escaleras, columnas, arcos, techos, barandas y habitaciones completas.
- **Terreno esculpible:**
  - 8 pinceles (subir, bajar, suavizar, aplanar, nivelar, ruido, terrazas y crestas) y 12 materiales para pintar.
  - Se guarda solo en el teléfono.
- **Mapas reales desde OpenStreetMap:**
  - Edificios, calles, escaleras, ascensores, plazas y árboles, más el relieve real.
  - El mapa se carga por chunks alrededor del jugador y queda guardado para usarlo sin internet.
  - También se puede importar desde .osm, .kml/.kmz, GeoJSON o imágenes de mapas.
- **Edificios ajustables:** pisos, texturas, paleta, techos y ventanas encendidas de noche, editables uno por uno.
- **Quads (imágenes con transparencia):** árboles, carteles, rejas, ropa tendida y grafitis.
- **Coordenadas reales:** latitud, longitud y altura de cada objeto.
- **Estilo retro 32 bits:** vértices temblorosos, color de 15 bits y niebla costera.
- **Cámaras fijas prerenderizadas** con controles relativos a la cámara.

### Juego
- **Controlador de primera persona con perfiles:** clásico, ágil, con inercia y realista, todos editables.
  - Coyote time, dash, doble salto, trepar bordes, salto en pared y daño por caída.
- **Guantes en primera persona:** sprites pixel art con más de 20 animaciones.
- **Inventario de lentes inteligentes:** 48 objetos en 7 categorías.
- **HUD de lentes** con paneles inclinados en 3D y un recuadro de realidad aumentada.
- **Enemigos y objetos con máquinas de estados.**
- **Eventos sin código:** CUANDO → SI → HACER.
- **Física ligera:** cajas y esferas que se empujan, se golpean y se duermen en reposo.
- **Efectos:** partículas, día y noche, clima (lluvia, tormenta, nieve, niebla) y efectos de pantalla.
- **Audio 3D:** 21 sonidos generados por código, música y fuentes de audio por objeto.
- **Mundo abierto:**
  - Vehículos con física arcade.
  - Ciudad viva con tráfico, peatones y policía con nivel de búsqueda.
  - Misiones encadenadas y minimapa.

### Lienzo UI
Un editor 2D de interfaces sobre el mundo 3D.
- **Elementos:** panel, imagen, texto, botón, deslizador, casilla, barra de progreso, grupo y minimapa.
- **Posición y escala:** anclas, pivote y escalado por resolución de referencia.
- **Texto enriquecido:**
  - Fuentes propias y auto-tamaño.
  - Degradado, contorno, sombra y brillo; máquina de escribir y animaciones.
  - Valores en vivo: `{salud}`, `{dinero}`, `{var:x}`…
- **Guías con medidas (📏):** al mover un elemento, un botón o una pieza del HUD se ven las distancias a los bordes y a los vecinos, y el tamaño. Los elementos se alinean solos con bordes y centros cercanos.
- **Botones con acciones:** cargar escena, mostrar u ocultar, eventos, variables y sonidos.
- **HUD del jugador editable:** joystick fijo o flotante, botones táctiles que se arrastran a su lugar, botones nuevos con acciones propias y sprites propios para los guantes.
- **Plantillas:** menú principal, pausa, HUD, muerte, victoria, diálogo, carga y mundo abierto.

### Consola (⌨ o tecla `)
`help` · `time 18` · `weather lluvia` · `god` · `noclip` · `fov 90` · `tp x y z` · `escena nombre` · `chunks` · `retro32` · `quality baja` · `give <id>` · `items` …
Se pueden poner varios comandos en una línea separados por `;`, y cada proyecto puede tener su propio autoexec.

---

## Controles

**Celular:**
- Joystick a la izquierda; arrastra a la derecha para mirar.
- Botones: ✸ disparar · ⤒ saltar · » correr o dash · ⤓ agacharse · ✋ usar · ◉ inventario · ❚❚ pausa.

**PC:** WASD y ratón · Espacio saltar · Shift correr · C agacharse · Q dash · E usar · I o Tab inventario · Esc pausa.

**Vehículos:** ✋/E subir y bajar · joystick acelerar y doblar · ✸ freno de mano · » turbo.

---

## Exportar

Todo se hace desde **Archivo**:

| Opción | Qué genera |
|---|---|
| Exportar proyecto completo | `.nextco`: escenas, recursos y terreno editado |
| Importar proyecto | acepta `.nextco`, `.json` o un juego `.zip` |
| Compilar juego web | `.zip` listo para un sitio de juegos web o cualquier hosting; arranca en la escena inicial, sin editor |
| Compilar APK (Android) | app instalable del juego, o de Nextco completo; se arma y se firma dentro del celular, sin internet |
| Exportar GLB | escena, selección, mapa o arquitectura para usarlos en otros programas 3D |
| Recibir de otra app | recibe proyectos y archivos desde otra copia de Nextco en el mismo celular |

**Por qué no se descarga dentro de Acode.** El navegador integrado de Acode es un WebView de Android: le pasa cada descarga al gestor de descargas del sistema, que solo acepta direcciones http/https, y Acode se cierra (`IllegalArgumentException: Can only download HTTP/HTTPS URIs`).

Por eso, dentro de Acode, Nextco nunca descarga. Al exportar te ofrece:
- **Compartir**, si el sistema lo permite.
- **Guardar** en Recursos › Exportados.
- **Pasar directo a otra app:** copias un código, lo pegas en la otra app de Nextco (Hub › 📥 Recibir), copias su respuesta y la pegas de vuelta. El archivo viaja directo dentro del celular, sin internet y sin importar el tamaño.
- **Enviar por portapapeles:** el archivo se comprime y se divide en partes. En la app instalada, toca Hub › 📥 Recibir y pega cada parte. Sirve para archivos chicos.
- **Abrir Nextco en Chrome**, donde se puede instalar y descargar normalmente.

**APK (Android).** En la ventana *Compilar juego web*, la sección **📱 Compilar APK** arma una app Android con el juego (o con Nextco completo). Elige el nombre, el paquete (por ejemplo `com.nextco.mijuego`), la orientación y el ícono.
- Cada juego tiene su propia firma, guardada en el proyecto. **Expórtala y guárdala:** sin ella no se puede actualizar una app ya instalada.
- La versión sube sola en cada compilación.
- Dentro de la app de Nextco para Android aparece **📲 Instalar ahora**; en el navegador, el APK se descarga y se abre desde Descargas.
- La plantilla Android está en `android/`. GitHub Actions la compila y la prueba (`.github/workflows/apk.yml`) y la deja en `apk/`.

**Para desarrolladores:** `build-manifest.json` lista los archivos del motor que entran en el juego compilado y en el caché sin conexión. Regenéralo cuando agregues archivos.

---

## Historial de versiones

| Versión | Cambios |
|---|---|
| **3.0** | Editor UV: menú U con desplegar por costuras, proyecciones y costuras; editor UV en 2D; las UV se conservan al modelar. |
| **3.1** | Editor UV: fijar puntos (el despliegue los respeta), relajar, coser, separar islas y alinear. Pintar texturas directo sobre la malla o en el editor UV (pincel, borrar, difuminar, gotero, rellenar), guardadas como imagen en Recursos. |
| **3.2** | Espacios de trabajo (Escena, Malla, UV, Pintura, Lienzo UI, Mapas, Lógica, Jugar) con barra de páginas; UV en vista dividida; Lógica como bloques conectados; paneles que flotan, se acoplan y forman pestañas; ventana de Ajustes de la interfaz. |
| **3.3** | Barra de estado abajo del todo (botones del ratón, teclas o gestos de la herramienta actual, avisos y datos de la escena); las vistas ortográficas ya no quedan cubiertas por la niebla; el orientador de vistas no queda bajo los paneles. |
| **3.4** | Sistema de materiales (metálico, rugosidad, especular, normal, emisión, alfa, capa transparente, tela, vidrio) con ranuras por cara; reflejos del entorno y mapeo de tonos; editor de pintura de texturas 2D con capas, modos de mezcla y diez pinceles (de suaves a ásperos), presión del lápiz y relleno por isla UV; sombreado suave. |
| **3.5** | Sombras del sol (y opcionales en luces), sol fijo sin ciclo de día; modos de vista Sólido, Material y Render (Mayús+Z); editor de nodos de material en el nuevo espacio Material (texturas de ruido, Voronoi, ondas, cuadros, ladrillos, degradado, imagen, rampa de color, mezclas, matemática y relieve), horneado a imágenes; pintura en celular vertical con pestañas y hoja inferior. |
| **3.6** | Estampado (clonar) en el editor de texturas: origen en la misma capa, en la imagen visible, en otra capa o en otra imagen, con modos alineado, fijo y misma posición; copiar, pegar y enviar capas entre mapas, materiales y mallas; imagen como capa; simetría al pintar. Barra de íconos contextual, distribuciones de paneles con nombre, sombras solo en la vista Render (más fluido) y sin rayas en techos, aviso al desplegar una malla cerrada sin costuras. |
| **3.6.1** | Los menús largos (como ＋ Crear en la Jerarquía) se deslizan con el dedo y no se salen de la pantalla; grupo "Más usados" con objeto vacío, cubo, plano, cápsula, esfera, quad, sprite, luz, cámara y malla editable; video en Efectos. |
| **3.7** | Lógica con cables: bloques CUANDO, FLUJO y HACER que se unen arrastrando (soltar en el vacío crea el bloque siguiente). Flujo: si / si no, esperar, repetir (N veces o siempre), al azar y solo una vez. Disparadores nuevos: cada N segundos, tecla, botón del Lienzo UI, el jugador lo toca, se acerca, se aleja, lo ve, otro objeto entra en la zona, cambia una variable y termina una animación. Condiciones con "y" / "o" y variables a ambos lados; textos con {variable}; operaciones × ÷ y al azar. Los eventos antiguos pasan solos a bloques. |
| **3.20** | **Botón central del mando = volver a la mira**, desde cualquier modo (Puntero, Paneles, menú rápido, un menú abierto, una hoja como «Crear objeto»): cierra lo que haya y deja la mira al centro. L3 sigue haciendo lo mismo fuera de la Vista. **Todos los paneles se pueden recorrer con la cruceta:** se revisaron uno por uno los paneles de cada espacio. **Editor de malla:** → abre y entra al panel «Editor de malla» aunque esté cerrado; ← herramientas, ↑ barra del editor. **Barras horizontales** (barra del editor, barra del Lienzo 2D, barra de los nodos, barra del Lienzo UI, barra de Pintura): ←→ recorren la barra y los deslizadores, números y listas se cambian con ↑↓, así ya no tapan lo que viene después. En las columnas (inspector) sigue al revés, y el cartelito dice «L2/R2: control al lado» para llegar al botón que queda junto a un deslizador. **Lienzo 2D:** la cruceta lleva a las barras igual que en la Vista (← herramientas, → opciones, ↑ barra de arriba con Nuevo, Guardar, zoom…); el tamaño del pincel y el zoom pasan a **R1 + cruceta**; L1/R1 tocados cambian de herramienta. **Crear objeto con el mando:** L1+△ abre la hoja con el foco ya adentro; al elegir, la hoja se cierra y se vuelve a la mira con el objeto nuevo listo para moverlo con R1. Al cambiar de espacio se empieza en el modo de siempre (la mira), no encerrado en un panel. **Vista 3D en negro / contexto gráfico:** Pintura podía quedar abierta encima de otro espacio (el Lienzo 2D) y la vista 3D quedaba en negro; ahora Pintura no se abre si ya se salió del editor de malla y el motor cierra solo cualquier herramienta que quede fuera de su espacio. Al salir de Pintura se sueltan sus capas de la memoria de video (ya guardadas; al volver se recargan), que en el celular competían con la vista 3D. **Rendimiento:** el monitor (barra de estado, y △ › Rendimiento) ahora muestra también la memoria de los lienzos 2D y de la pintura abierta, y la caja negra la anota cada 10 s para el informe si se pierde el contexto. **Arreglos:** en barras apretadas la cruceta ya no se salta un botón que queda medio montado (Juego en la barra de menús); lo que va dentro de un botón (la muestra de un pincel) ya no cuenta como un control aparte. |
| **3.19** | **L3 vuelve al inicio.** Desde el Puntero, los Paneles, el menú rápido o un menú o diálogo abierto, L3 cierra lo que haya, suelta todo lo que se estaba manteniendo y vuelve a la mira al centro (en el Lienzo 2D vuelve a Dibujo). En la Vista, L3 sigue siendo la cámara rápida. **Los estados ya no se mezclan:** cada botón se suelta en el modo donde se apretó, aunque el modo cambie entre medio (antes un ✕ apretado en el Puntero podía quedar pegado al volver a la Vista); un roce o el dedo apoyado en el panel táctil ya no cambian de la mira al puntero (hay que deslizar de verdad), y tocar el panel en la Vista elige lo que está en la mira sin cambiar de modo; el clic del panel táctil ya no alterna el puntero si al mismo tiempo llegó un toque; un trazo a medias del Lienzo 2D se termina al cambiar de modo o abrir el menú rápido. **L1 tocado = pestaña siguiente** del editor que se ve: Esculpir/Pintar/Malla/Arquitectura, las pestañas de Render, Hoja/Curvas/Capas/Huesos en Animación y las de Pintura; en Escena, donde no hay pestañas, sigue saltando al objeto siguiente. **L1 + palanca izquierda sube y baja la cámara** (antes era la cruceta, que ahora lleva a los paneles). **Con mando se esconde la barra del objeto elegido** (la de abajo con nombre, material, visible, borrar…): todo eso está en △. **Lienzo 2D:** L1 mantenido + cruceta entra a las herramientas (←), las opciones del dibujo (→) y la barra de arriba (↑); dentro de las opciones ↑↓ bajan fila por fila (secciones, colores, capas); L1 tocado sigue cambiando de herramienta. **Cables con el mando en el editor de nodos del material:** con el foco o el puntero sobre un bloque, mantener R1 saca un cable desde su salida (o desde la salida elegida); la cruceta o la palanca saltan entre las entradas de los otros bloques, marcadas en naranja; al soltar R1 queda conectado y ○ lo cancela. Mantener R1 sobre una entrada ya conectada suelta ese cable para llevarlo a otra. **Números:** ajustar con ←→ ya no deja colas de decimales (1.9000000000 → 1.9). |
| **3.18** | **Paneles laterales con la cruceta, como en el menú de apps del sistema.** En Vista, la cruceta lleva a los paneles: → al Inspector, ← a la Jerarquía (se abren solos si estaban cerrados), ↑ a las herramientas y ↓ a los espacios. Dentro del panel, el foco queda encerrado en ese panel: ↑↓ bajan fila por fila sin saltarse ninguna (también los títulos de las secciones, que ✕ abre o cierra), ←→ recorren la fila o cambian el valor de deslizadores, números y listas, y empujar hacia la vista (o ○) vuelve a la vista. El panel recuerda dónde quedaste, y si el inspector se vuelve a dibujar al cambiar un valor, el foco sigue en el mismo control. **Cartelito de acción:** junto al control elegido aparece qué hace ✕ y si la cruceta lo ajusta, con el nombre del control («Metálico: ajustar», «Color base: elegir color»), como el aviso «Pulse para editar» del sistema. **Selector de color con mando:** los cuadros de color abren una paleta de 25 colores más Tono, Saturación y Brillo; empieza en el color más parecido al actual, el cambio se ve en vivo, «Listo» lo guarda y ○ o «Cancelar» lo deja como estaba. Con esto se puede elegir un bloque, ir al inspector, ponerle un material y ajustar su color, metálico, rugosidad y texturas sin tocar la pantalla. **Cruceta según el editor:** en Malla, □ cambia entre vértice, arista y cara, y la cruceta va a las herramientas de la izquierda (←), la vista (→) y la barra de arriba (↑). Con el Puntero: sobre un panel, la cruceta entra a ese panel en el control que está debajo; sobre UV mueve lo elegido de a poco y con R1 lo gira (←→) o escala (↑↓); sobre Textura, ↑↓ cambian el tamaño del pincel y ←→ la herramienta. En Animación la cruceta sigue moviendo los fotogramas y L1 + cruceta va a los paneles. El menú rápido suma «Inspector» y «Jerarquía». **Arreglos:** el aviso de Android «Para mostrar el cursor, cambia de app…» ya no aparece (se quitó el bloqueo del puntero); el marco del foco ahora se ve encima de las listas grandes y diálogos del mando. |
| **3.17** | **Sistema de comandos del mando.** Los botones ya no se mezclan: SHARE deshace y OPTIONS rehace al tocarlos; mantener OPTIONS abre Paneles y mantener SHARE abre el Puntero. △ abre el menú rápido al soltarlo; △ mantenido + L1/R1 cambia de espacio, y △ + cruceta da las vistas de cámara (arriba, frente, lado, perspectiva u ortográfica). En Vista, L1 mantenido es la capa de comandos: + ✕ duplicar, + ○ borrar, + □ imán, + △ crear; L1 tocado salta al siguiente objeto y la cruceta ←→ al anterior o siguiente. En Malla, la cruceta cambia entre vértice, arista y cara; R1 + ✕/□/△/○ mueve, gira, escala o extruye, la cruceta fija el eje X/Y/Z, ✕ confirma y ○ cancela; L1 + botón elige todo, nada, invertir o conectado. La barra de estado cambia a la capa que se está manteniendo, y △ › Comandos (o Ajustes › Mando) muestra la hoja completa. **Un solo cursor:** el puntero del panel táctil del sistema se esconde y lo que hace el dedo mueve el puntero del motor, como el panel táctil de un portátil (tocar = tocar donde está el puntero). **Panel táctil como segundo panel:** opción en Ajustes › Mando, en el panel de Malla y en el menú rápido de Malla: en Vista un dedo gira la cámara, dos dedos la desplazan, pellizcar acerca y tocar elige. **El puntero sabe dónde está:** sobre UV, Textura, Nodos, Lógica o Lienzo 2D, la palanca derecha mueve la vista suave hacia cualquier lado, L2/R2 alejan y acercan alrededor del puntero y R3 muestra todo; sobre la vista 3D, la palanca derecha gira y L2/R2 hacen zoom; sobre un panel, la palanca derecha desplaza y L2/R2 saltan entre sus botones. R1 mantenido es Mayús (sumar a la selección) y L1 mantenido hace el puntero fino. Con el puntero, los menús y diálogos se tocan con el puntero y ○ los cierra. **Paneles:** L2/R2 recorren los controles del inspector en orden y L1/R1 cambian de panel; la barra de estado dice en qué panel estás y qué hará ✕ (tocar, abrir lista, escribir, marcar). **Arreglos:** antes, la palanca derecha en UV y Textura hacía zoom a saltos y hacia los lados alejaba la vista; mover un objeto justo después de crearlo dejaba un paso de deshacer a medias. |
| **3.16** | **Mando.** El motor detecta el mando al apretar cualquier botón y entra en «modo mando»: la barra de estado muestra los botones con íconos propios (cruz, círculo, cuadrado, triángulo, gatillos, palancas, cruceta y panel táctil, dibujados como figuras simples, sin logos ni marcas; en mandos con letras se dibujan A B X Y). Al tocar la pantalla o escribir en el teclado, todo vuelve a los íconos de dedo o ratón. **Editor, tres maneras de usarlo:** *Vista*: la palanca izquierda mueve la cámara, la derecha la gira, L2/R2 hacen zoom, ✕ elige lo que está en la mira, ○ suelta, □ cambia entre mover, girar y escalar, R1 mantenido mueve el objeto con las palancas, L1 salta al siguiente objeto y la cruceta sube, baja, deshace y rehace. *Paneles* (OPTIONS): la cruceta salta entre botones, menús, listas y deslizadores; ✕ toca, ○ vuelve, izquierda/derecha cambian valores, la palanca derecha desplaza, L1/R1 cambian de espacio y L2/R2 saltan de panel; las listas se abren en una lista grande. Los menús y diálogos toman el foco solos. *Puntero* (panel táctil o SHARE): un puntero libre que toca, arrastra, hace clic derecho y central y gira la rueda; sirve en Pintura, UV, Material, Lógica, Lienzo UI y Mapas. **△ abre el menú rápido del espacio**: crear, duplicar, borrar, enfocar, deshacer, imán, jugar y cambiar de espacio. En Malla también mover, rotar, escalar, extruir y biselar; en Animación, clave, Auto y reproducir; en Render, renderizar; en Pintura, las herramientas. **Animación:** la cruceta avanza el fotograma, ↑ pone clave y ↓ reproduce. **Lienzo 2D:** la palanca mueve el pincel, R2 dibuja con presión, L2 borra, la cruceta cambia el tamaño y el zoom, L1/R1 la herramienta, □ toma el color, ○ deshace y △ abre la rueda de herramientas, colores y capas. **Letras:** se pintan cuadro por cuadro y L1/R1 cambian de letra. **Juego:** caminar, mirar, ✕ saltar, □ usar, ○ agacharse, R2 disparar, L2 correr, L1/R1 cambiar de arma, △ o el panel táctil abren el inventario (se elige con la palanca), y OPTIONS pausa (los menús se recorren con la cruceta). En el auto, R2 acelera y L2 frena. El mando vibra al recibir daño y al disparar. Con mando se esconden los botones de la pantalla, aparece una leyenda con los íconos y el aviso «□ Usar». En Ajustes › Mando se eligen los íconos, la sensibilidad, la zona muerta, invertir el eje vertical y la vibración. **Arreglo:** después de jugar, entrar a Malla o Pintura daba error, porque la pestaña Escena/Juego pisaba al orientador de vistas. |
| **3.15** | **Claves visibles y espacio nuevo Lienzo 2D.** **Claves:** en el modo Huesos ahora aparecen también la fila Resumen y la del objeto, así que las claves del objeto se ven aunque estés en ese modo. La regla muestra un rombo amarillo en cada fotograma con clave. Al abrir, la línea de tiempo se ajusta bien al ancho. Cada clave avisa en qué fotograma quedó, puesta a mano (◆) o grabada sola (● Auto). **Lienzo 2D (dibujo):** documentos con hasta 24 capas de píxeles o de texto, cada una visible u oculta, con opacidad y mezcla (multiplicar, pantalla, superponer, sumar, oscurecer, aclarar, diferencia, color). Se pueden ordenar, duplicar, combinar con la de abajo y borrar. Herramientas: lápiz de píxel duro, pincel suave con dureza, borrador, relleno con tolerancia, gotero, línea, rectángulo y elipse (con o sin relleno), mover, texto y mano. Hay paleta con colores recientes, zoom y desplazamiento con dos dedos, rejilla de píxeles al acercar y deshacer con tope de memoria según el aparato. Se guarda en Archivos › Lienzos con sus capas. «A Archivos» deja un PNG que sirve de textura o sprite: con cada nueva exportación se actualiza solo en los objetos que lo usan. También se puede descargar o poner el último render debajo como guía. **Textos con estilo:** fuente, tamaño, negrita, cursiva, alineación, interlineado, espaciado, contorno, sombra, degradado, brillo y pixelado; se pueden pasar a píxeles para pintarles encima. **Componer video:** en Render › Salida › Lienzo encima, el lienzo se dibuja sobre la imagen y sobre cada fotograma de la animación, sin deformarse. Cada capa tiene un tramo de tiempo (desde, hasta, fundido) para títulos que entran y salen. **Fuentes:** importar .ttf, .otf, .woff o .woff2 desde la lista de fuentes del texto. El modo Fuente sirve para dibujar tus letras (mayúsculas, minúsculas con ñ, números, signos y acentos) en una rejilla de 8 a 32 px, con ancho, línea base, espacio, copiar, pegar, espejo, mover y «calcar» desde otra fuente. Al guardar, el motor arma un archivo .ttf de verdad, que queda en Archivos › Fuentes y aparece en Lienzo UI y en los textos del lienzo. Los .lienzo y .fuente se abren desde Archivos. |
| **3.14** | **Editor de animación nuevo, con su propio espacio de trabajo (Animación).** Es un panel abajo de la vista 3D que se puede agrandar o arrastrar, con cuatro modos. **Hoja:** hoja de claves con fila de resumen, el objeto y cada hueso; las claves se pueden elegir, mover arrastrando (se ajustan al fotograma), copiar, pegar en el cursor, borrar y elegir todas. Las pistas que no cambian muestran una barra. **Curvas:** el valor de cada eje (X, Y, Z) en el tiempo; las claves se arrastran en tiempo y valor, libre o trabado a un eje, con zoom y desplazamiento. **Capas:** varios clips que se mezclan o se suman, con peso, desfase, silencio y solo; las tiras se arrastran en el tiempo y el juego puede reproducir todas las capas al iniciar. **Huesos:** esqueleto propio para cualquier objeto con mallas (crear, agregar hueso o cadena, renombrar, cambiar padre, mover cabeza y cola). La piel se calcula sola por cercanía. También sirven los huesos de los modelos importados. La pose se hace con deslizadores o con el gizmo de rotación, y se graban claves de hueso. **Línea de tiempo:** regla en fotogramas (12 a 60 fps), cabezal arrastrable, zoom con dos dedos o rueda, saltar al inicio, al fin, de fotograma en fotograma y de clave en clave, reproducir en bucle y grabación automática (● Auto) al mover con el gizmo. Cada clave tiene su propia interpolación: lineal, suave, acelera, frena, acelera y frena, se pasa y vuelve, rebote, elástico o constante. **Render de animación:** pestaña Animación en Render (rango, fps, paso, cámara fija que encuadra todo el recorrido). Puede salir como video WebM, armado en el motor con el codificador del navegador y el tiempo exacto de cada fotograma, como secuencia de PNG en .zip o como hoja de sprites. El video se guarda en Archivos y con un toque se vuelve un objeto de video del juego. Los proyectos anteriores siguen funcionando igual. |
| **3.13** | **Render por imagen, con su propio espacio de trabajo (Render).** A la izquierda queda el resultado y los ajustes; a la derecha, la vista 3D con un cuadro naranja que marca lo que va a salir. **Cámara:** puede renderizar el objeto seleccionado (solo, con fondo vacío), la escena completa o la vista 3D. La lente puede ser perspectiva (distancia focal en mm), ortográfica (escala) o panorámica 360° (sale una imagen 2:1 lista para usar de cielo). Tiene encuadre automático con margen, desplazamiento X/Y, recorte de inicio y fin, y dirección (frente, atrás, lados, arriba, abajo, isométrica o como la vista 3D) con giro y elevación. **Salida:** resolución, porcentaje, proporción ajustada al objeto o fija, y 1, 4, 9 o 16 muestras de suavizado. **Película:** exposición y fondo transparente, del mundo o de color, con o sin niebla. **Sombreado:** luz de la escena, de estudio (con rotación y brillo especular), MatCap (arcilla, oscuro, cera, rojo, jade, cromo y normales) o plana. El color puede venir del material, la textura, los vértices, un color fijo o un color al azar por objeto. Hay opciones para ocultar caras traseras, contorno (color y ancho) y cavidad. **Pasadas:** color, albedo, mapa normal (OpenGL o DirectX), alfa y profundidad. **Giro:** N vistas alrededor del objeto juntas en una hoja de sprites. **Resultado:** visor con zoom y arrastre; se puede guardar en Archivos › Renders o descargar en PNG. **Cartel:** convierte el objeto en un plano con su color y su mapa normal (mira a la cámara, fijo, cruzado o estrella; recorte, tramado o mezcla). Puede quedar al lado del original, reemplazar ese objeto o reemplazar todas sus copias; los originales quedan ocultos, no se borran. Los materiales ganan el modo de alfa *Tramado*. **Pensado para el celular:** se dibuja por mosaicos según el nivel del aparato, con un solo render target de 8 bits que se destruye al terminar. Los objetos se aíslan con una capa de cámara y los materiales de la escena reusan el mismo sombreador del editor, así que no se compilan variantes nuevas. Todo se repone en cada mosaico, y si algo se recorta por memoria aparece un aviso. |
| **3.12** | **Paneles que no se corrompen al cambiar de espacio.** Cada herramienta (editor de malla, UV, pintura, nodos, lógica, lienzo y mapa) tiene ahora un espacio de trabajo dueño, y al entrar a un espacio se cierra todo lo que no le pertenece, sin importar de dónde se venía ni si la herramienta se abrió desde la barra, el menú Ventana o un atajo. Antes solo se limpiaba el espacio del que se salía, así que el Editor de mapas quedaba pegado en Escena, la lógica tapaba la malla y el inspector seguía mostrando el panel del editor de malla. Abrir una herramienta desde el menú ahora cambia al espacio que le corresponde, y tocar **Escena** siempre deja la escena limpia. Los cambios rápidos uno encima de otro ya no se pisan: si llega otro cambio mientras un espacio se está abriendo, lo que alcanzó a abrir se cierra. El editor de nodos y la pintura se esconden de inmediato y guardan después, y la pregunta de material compartido se cancela si sales de Pintura sin contestarla. Probado con cientos de toques al azar entre espacios: 0 fallas. |
| **3.11** | **Monitor de rendimiento en la barra de estado.** La barra muestra en vivo FPS, milisegundos por cuadro, llamadas de dibujo, triángulos, memoria JS y una estimación de la memoria de GPU, con un punto verde, amarillo o rojo según el presupuesto del cuadro. Al tocarla se abre el monitor: gráfico de los últimos 90 cuadros (lógica + dibujo), memoria por partes (geometría, texturas, sombras, lienzo, deshacer, pintura), elementos por tipo, vértices y caras de mallas editables, cajas de colisión al jugar y datos del aparato; *Copiar informe* junta todo con la caja negra. **Las mallas y materiales ya no se duplican**: convertir a malla transforma el mismo objeto (mismo id, materiales, lógica y colisión) en vez de crear una copia; el material por defecto ya no se edita ni se pinta directamente (se hace una copia propia del objeto) y un material compartido pregunta antes de pintarse. Abrir pintura o UV varias veces vuelve siempre al mismo material y al mismo archivo. **Colisión de mallas editadas**: había un tope oculto de 400 cajas, y en una malla subdividida las caras restantes quedaban sin colisión aunque el inspector dijera que sí. Ahora se cubren todas las caras y las cajas planas que se tocan se fusionan (un muro de 1.536 caras pasa de 1.536 cajas a 6). Los techos bajos ya no empujan al jugador de lado y un teletransporte que cae dentro de algo busca el lugar libre más cercano. |
| **3.10.1** | Tras un informe de la caja negra (la página se cerró de golpe después de casi 10 minutos, con 70 a 81 sombreadores compilados): **en nivel bajo los materiales usan sombreado simple** (Phong) en vez del físico, que es el sombreador más pesado de la biblioteca; se puede fijar a mano en Mundo y cielo › Dispositivo. **La niebla ya no se quita de la escena** en el editor sino que queda con densidad cero, y la sombra se apaga con intensidad cero en vez de con `castShadow`: antes cada cambio de vista y cada Jugar compilaba un juego completo nuevo de sombreadores; ahora cambiar de vista no compila nada y el total queda en la mitad. Menos copias para deshacer en celulares (20 en nivel bajo), y la caja negra ahora anota la memoria cada 10 s (JS, geometrías, texturas, sombreadores, deshacer y pintura) y el aparato también en las caídas silenciosas. |
| **3.10** | **El motor ahora sabe en qué aparato corre.** Al arrancar mira la GPU (PowerVR, Mali, Adreno o de escritorio), si puede dibujar en media precisión y cuánta memoria hay, y decide un nivel (alto, medio, bajo o seguro) que pone techo a lo que el proyecto pida. En nivel bajo la luz del cielo va en **armónicos esféricos calculados en la CPU** en vez de mapas de entorno (que usaban render targets de media precisión y eran lo que tumbaba el contexto en la GPU del G56), las sombras topan en 512 px, las luces puntuales no proyectan sombra y la vista previa de materiales usa un sombreador mínimo. El editor quieto **dibuja 4 veces por segundo en vez de 90**. La **oclusión se hornea en la CPU, en un hilo aparte**, sin leer nada de la GPU, y se comprobó desde la cámara real que no esconde nada visible. **Caja negra**: anota las últimas operaciones caras de la GPU; si el celular se cae, el siguiente arranque entra en modo seguro y muestra el informe para copiarlo. Si Chrome niega WebGL al arrancar, se pide con opciones más livianas y, si aun así no, se explica cómo desbloquearlo. Las reglas para no romper el motor en celulares quedaron en `REGLAS-MOVIL.md`. |
| **3.9.1** | Contra el fallo de quedarse sin memoria de video en el celular: el horneado de la oclusión ahora tiene **presupuesto de dibujos** (de 21.000 renders seguidos a unos 3.000) y respira en cada celda, porque colgar el procesador gráfico tanto rato hace que el sistema le corte el contexto; si aun así se pierde, el motor **guarda el proyecto solo**, muestra un aviso con botón de recargar e intenta rehacer los entornos cuando el contexto vuelve. Además, las pestañas Escena/Juego ya no tapan el objetivo del HUD, y el optimizador y las cámaras fijas vuelven a usar la cámara del juego (se habían quedado con la del editor al separar las dos vistas). |
| **3.9** | **Vista Escena y vista Juego separadas**, como en los editores de escritorio: dos cámaras de verdad, así que puedes mirar y editar la escena mientras el juego sigue corriendo, y la cámara del editor no se mueve nunca. Dos pestañas sobre la vista mientras juegas. Y el arreglo del **fallo que dejaba todo en blanco**: la luz horneada encendía el color por vértice en materiales compartidos, así que las mallas sin ese dato se dibujaban en blanco, y no se deshacía al salir del juego. Ahora cada malla recibe su copia y todo se devuelve al parar. Además, si el celular se queda sin memoria de video el motor lo detecta y lo dice, en vez de quedarse en blanco sin explicación. |
| **3.8** | Técnicas de optimización para Android, todas en Mundo y cielo › ⚡ Optimización, con perfiles de un toque (PC / Android / Android de gama baja). Descarte de caras traseras, descarte por campo de visión, **oclusión por celdas precalculada** (se mira desde el centro y las ocho esquinas de cada celda y se anota qué se ve), **niveles de detalle** por agrupación de vértices, **carteles** con la foto del objeto para la lejanía, ocultar lo que mida menos de N píxeles, tope de luces encendidas y de luces con sombra, **luz estática horneada en los vértices** con sus sombras, resolución adaptativa y tope de cuadros. Panel nuevo de **Rendimiento y diagnóstico** con medición en vivo y avisos de qué está costando caro. Y en el material, un botón para **generar el mapa de normales desde la textura de color**. |
| **3.7.2** | Mejoras de cámara fija que salieron de construir la demo "Camanchaca": las luces ahora se hornean en el fondo estático, así que los interiores de noche se ven; las luces que se encienden o apagan vuelven a hornear la toma; cuando hay zonas de cámara una dentro de otra gana la más chica, para que un cuarto no se pierda dentro de una zona exterior; y con cámara fija los objetos se pueden usar por cercanía en vez de por el centro de la pantalla. Incluye el código de la demo en `tools/demo2/`. |
| **3.7.1** | Tres correcciones que salieron de construir la demo "Kagura": el cielo ya no desaparece cuando la distancia de dibujado es corta; los paquetes .nextco y los juegos publicados ahora incluyen las texturas de los materiales y los audios (antes el juego salía todo blanco); y las rampas y puentes ya no tienen muros invisibles. Incluye el código de la demo en `tools/demo/`. |
| **2.9** | Modificadores no destructivos en las mallas: espejo, subdivisión suave y grosor. |
| **2.8** | Bisel de aristas (con tapas en las esquinas) y cuchillo (corte por la línea que trazas), con ratón y con el dedo. |
| **2.7** | Editor de malla a pantalla completa, soporte de teclado y ratón con barra de atajos, selección con caja y por bucle, corte en bucle, G/R/S con ejes y valores, suavizar, espejo y unir por distancia. |
| **2.6** | Guías con medidas en el Lienzo UI y el HUD; orientador de vistas arrastrable y escondible deslizándolo. |
| **2.5** | Jerarquía con padres e hijos, objetos vacíos para agrupar, arrastrar y soltar, selección múltiple y valores locales en el Inspector. Juegos publicados sin el botón de pausa ni la consola del motor. |
| **2.4** | Compilador de APK dentro del celular: plantilla Android propia, manifiesto, íconos, alineado y firma v2 hechos en el navegador. |
| **2.3** | Pasar directo a otra app: transferencia local de proyectos grandes (por ejemplo, de Acode a la app instalada) con dos códigos. |
| **2.2** | Nombres definitivos de Nextco en todo el programa, sin referencias a marcas de terceros. Los datos guardados se migran solos. |
| **2.1** | Exportación segura (sin descargas dentro de Acode), paquetes `.nextco`, compilador de juego web, transferencia por portapapeles y app instalable con funcionamiento sin conexión. |
| **2.0** | Nueva identidad del Proyecto Nextco, gestos táctiles y paneles ajustables. |
| **1.4** | Mundo abierto: vehículos, ciudad viva, policía, misiones, minimapa y el demo "Valparaíso Libre". |
| **1.3** | Controles táctiles editables, botones nuevos y sprites de guantes propios. |
| **1.2** | HUD del jugador editable y conversión a lienzo. |
| **1.1** | Hub de proyectos, varias escenas por proyecto y Lienzo UI. En la 1.1.1 se corrigió el texto que se escribía al revés en Android. |
| **1.0** | Coordenadas reales y exportación GLB. |
| **0.9** | Editor de malla (esculpir, pintar, malla editable, arquitectura) y gizmo de vista 3D / 2D. |
| **0.8** | Mapas reales desde OpenStreetMap, carga por chunks, importación de mapas, estilo retro 32 bits, niebla costera y cámaras fijas. |
| **0.7** | Interfaz con jerarquía, inspector y barra de herramientas. |
| **0.6** | Guantes en primera persona, inventario de lentes, 48 objetos y fuente pixel propia. |
| **0.5** | Controlador del jugador con perfiles, efectos y explorador de recursos con prefabs. |
| **0.4** | Audio 3D generado por código y deshacer / rehacer. |
| **0.3** | Inspector por componentes, cielos, partículas, animación, eventos y física ligera. |

---

## Créditos y licencias de terceros

- **Three.js**: © autores de three.js, licencia MIT. Va incluido en `lib/`.
- **Datos de mapas**: © colaboradores de OpenStreetMap, licencia ODbL. Si un juego usa mapas reales, debe mostrar este crédito.
- **Relieve**: Terrain Tiles (Mapzen / AWS Open Data).
- La fuente pixel, los sprites, los sonidos y los modelos integrados son originales del Proyecto Nextco.

Los nombres de otros programas, formatos o servicios que se mencionan (por ejemplo, al describir la compatibilidad de los archivos exportados) pertenecen a sus respectivos dueños. El Proyecto Nextco no está afiliado a ellos ni cuenta con su respaldo.

© Proyecto Nextco. Todos los derechos reservados (ver `LICENSE`). Three.js conserva su propia licencia MIT en `lib/three/LICENSE`.
