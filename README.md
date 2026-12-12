# Nextco Engine

**Sigue la corriente.** Nextco ("siguiente río") es un motor 3D hecho en el celular, para el celular: crea juegos para celulares y para PC desde el navegador. Antes se llamaba Doom Editor.

# DOOM EDITOR v0.6 — motor gráfico personal para FPS indie retro

## Novedades v0.9.1 — gizmo de vista 3D / 2D
- Gizmo en la esquina del visor (como el de Unity): toca un eje para ver desde arriba, abajo, frente, atrás o los costados (giro suave). Toca el cubo central o la etiqueta "◁ Persp / ≡ Iso" para alternar perspectiva y vista ortográfica. Arrastra el gizmo con el dedo para girar la cámara.
- Pestaña **3D / 2D**: en 2D la vista es ortográfica desde arriba (plano), no se rota y un dedo desplaza; los ejes del gizmo cambian entre planta, frente y costados sin salir de 2D.
- Teclado numérico: 7 arriba, 1 frente, 3 derecha, 9 abajo, 5 perspectiva/ortográfica (Ctrl = vista opuesta).
- La vista ortográfica usa un teleobjetivo: la selección, el gizmo de mover, los niveles de detalle, los pinceles del editor de mundos y el cielo funcionan igual; al jugar la cámara vuelve a la normal.

## Novedades v0.9 — Editor de mundos (🖌 en la barra)
Funciona sobre los mapas OSM (de una zona y por chunks) y sobre el nuevo objeto **Terreno esculpible** (16–512 m). Usa el panel derecho (como las herramientas de terreno de Unity) y una barra flotante en el visor con pestañas, radio, fuerza, ✋ navegar y ↶ deshacer. Un dedo = pincel, dos dedos = cámara.
- **⛰ Esculpir** (estilo modo esculpir de Blender): Subir, Bajar, Suavizar, Aplanar, Nivelar a altura (con cuentagotas), Ruido, Terrazas y Afilar crestas; radio, fuerza y 5 curvas de caída. Subir/Bajar/Ruido siguen actuando con el dedo quieto. Cruza bordes de chunks sin escalones.
- **🎨 Pintar**: 12 materiales (pasto, pasto seco, tierra, roca, arena, adoquín, asfalto, cemento, baldosa, musgo, nieve, barro), color libre y "Borrar" (vuelve al suelo original); opacidad, dureza del borde y escala de textura.
- Deshacer de trazos (25) y guardado automático en el teléfono (también al pasar la app a segundo plano). En mapas por chunks cada chunk guarda sus retoques.
- **◇ Malla**: nuevo objeto "Malla editable". Selección por vértice, arista o cara (con "sumar"), gizmo para mover/rotar/escalar la selección, Extruir, Inset, Subdividir, Rellenar cara, Unir vértices, Duplicar, Voltear normales y Borrar (atajos E, I, F, M, X, A, 1/2/3). Cualquier objeto primitivo se convierte en malla editable. Las mallas tienen colisión por cara en el juego.
- **🏛 Arquitectura**: pared (con vano de puerta o ventana), piso/losa, escalera, columna, arco, techo a dos aguas, baranda, marco de puerta/ventana y habitación completa; todo paramétrico y editable después. "Paredes a mano": tocas esquinas sobre el suelo y se levantan las paredes (abiertas o cerradas).

## Novedades v0.8.6 — importar mapas, editar edificios y quads
- **Importar desde la galería** (Editor de mapas › 📥): exportaciones de OpenStreetMap (.osm), Google Earth y My Maps (.kml/.kmz), GeoJSON, y **imágenes**: capturas de mapas (estilo OSM o Google), dibujos propios con leyenda de colores (negro = edificio, blanco = calle, amarillo = avenida, naranjo = escalera, azul = agua, verde = parque) y fotos aéreas (se usan como suelo). Se detectan los edificios, se pintan calles y veredas, el agua queda bajo el mar y salen árboles en las áreas verdes. Opcional: imagen de alturas en grises. En el explorador: "🗺 Usar como mapa".
- **Ajustes de edificios** (Inspector del mapa › 🏢): resolución de textura de 32 a 256 px (con estuco, cortinas, travesaños y calamina sombreada), paleta, altura de piso, multiplicador, pisos en cerros y en el plan, % de calamina, techos a dos aguas, tanques, ventanas encendidas y distancia de detalle.
- **Editar un edificio**: "✏ Editar un edificio" y tócalo en la vista; cambia pisos, altura de piso, colores, material, techo u ocúltalo. Se guarda por posición y en los mapas por chunks solo se reconstruye su chunk.
- **Quads**: nuevo objeto "Quad (imagen)" de doble cara con recorte de transparencia y opción de mirar a la cámara. Integrados: árbol, palmera, arbusto, cartel, reja, ropa tendida y grafiti (Recursos › Integrado › Quads); cualquier imagen de la galería se coloca con "＋ Quad".
- Corregido: árboles y PNG con transparencia se veían con fondo negro (el estilo PS1 no pasaba el canal alfa).

## Novedades v0.8.5 — mapa por chunks (streaming)
- Los mapas nuevos se dividen en **chunks de 240 m** que se descargan de OpenStreetMap y se construyen alrededor del jugador (en el editor, alrededor del punto que miras). Al generar se bajan los 3×3 del centro; el resto llega mientras caminas.
- **Prioridad por dirección**: al frente se carga más lejos que atrás; lo que queda detrás se libera antes y esa memoria se usa en **objetos jugables** repartidos en veredas, escaleras y plazas de cada chunk (lo recogido no reaparece en la partida).
- **Caché en el teléfono**: cada chunk descargado se guarda (IndexedDB) y vuelve a cargar sin internet. Una descarga a la vez, con reintento si se cae la conexión.
- **Sin trabas**: la construcción se reparte en franjas de ~8 ms; una máscara hace que el relieve lejano y las casas lejanas desaparezcan donde ya hay chunks reales; casas lejanas en 8 sectores (las de atrás no se dibujan); objetos a más de 50 m no se dibujan.
- Corregido: los niveles de detalle medían la distancia al centro del mapa y no a cada bloque (lejos del centro todo se dibujaba al máximo). Ahora: ~55 mil triángulos y ~70 llamadas de dibujo con 14 chunks cargados.
- Corregido: el jugador aparecía mirando la pared de la estación del ascensor.
- El mundo "de prueba" ahora es infinito y se genera por chunks, igual que el real.
- Consola: `chunks`, `chunks radio 2`, `chunks objetos 10`. Inspector del mapa: radio de carga, objetos por chunk, estado y "Borrar chunks guardados".
- Los mapas de la v0.8 (una sola zona) siguen funcionando igual.

## Novedades v0.8 — Valparaíso desde OpenStreetMap
- **Editor de mapas (🗺 en la barra)**: eliges la zona en un mapa (Cerro Concepción y otros cerros de atajo), y con "Descargar y generar" se baja OpenStreetMap (edificios, calles, escaleras, ascensores, plazas, árboles) y el relieve real (Terrain Tiles de AWS). "Cerro de prueba" genera un cerro creíble sin internet. El mapa se guarda en Recursos › Assets/Mapas y queda como objeto "Mapa OSM" del proyecto.
- **Optimización para ver lejos**: terreno en bloques de 64 m con 3 niveles de detalle y faldones; edificios fusionados por bloques de 128 m con versión lejana en caja; relieve lejano de 6 km en una malla; miles de casas lejanas instanciadas (1 draw call); calles, escaleras y sombras pintadas en textura; colisiones con cuadrícula espacial.
- **Detalle simulado**: ventanas que se encienden de noche, textura de detalle cercana, techos a dos aguas, tanques de agua, postes con faroles y el enredo de cables, ascensores con su carro en movimiento.
- **Estilo PS1** (Mundo y cielo): vértices temblorosos, texturas afines y color de 15 bits, para todo el motor.
- **Camanchaca**: niebla costera baja que tapa el plan y el mar, y esconde la distancia.
- **Cámaras fijas prerenderizadas (estilo Resident Evil)**: objeto "Cámara fija" + zona. Al entrar, la escena estática se dibuja una vez en alta calidad con decorado extra (balcones, aires acondicionados, maceteros, bolsas de basura, cables) y solo lo dinámico se dibuja encima, con la profundidad horneada. Te ves en tercera persona con controles relativos a la cámara. El generador crea planos automáticos en las escaleras.
- Consola: `ps1`, `camanchaca [on|off] [m]`, `distancia [m]`.
- Datos de mapa © colaboradores de OpenStreetMap (ODbL).

## Novedades v0.7 — editor con diseño tipo Unity
- **Barra de herramientas** bajo el menú: mover/rotar/escalar/imán · deshacer/rehacer · enfocar/duplicar/eliminar · ▶ Jugar al centro · crear, recursos, mundo, animación y consola. ☰ y ⓘ en los extremos abren o cierran los paneles.
- **Jerarquía (izquierda)**: árbol con la escena como raíz y carpetas por tipo (Geometría, Jugador y enemigos, Objetos, Luces, Efectos y lógica, Modelos). Toque = seleccionar, doble toque = enfocar, mantener = menú (renombrar, duplicar, ocultar, eliminar), 👁 = visible. Búsqueda, botón ＋▾ para crear y ▤ para ver lista plana.
- **Inspector (derecha)**: encabezado con casilla de activo, nombre, tag y "oculto en editor"; cada componente es una sección plegable (▾ Transform, Renderer, Collider…). 🔒 bloquea el inspector en un objeto.
- En horizontal los paneles empujan la vista 3D y se redimensionan arrastrando su borde (doble toque en el borde = restablecer). En vertical son cajones que se deslizan sobre la escena.
- Las demás ventanas (Mundo, Recursos, Eventos…) flotan abajo, en el centro, entre los dos paneles.

## Novedades v0.6
- **Guantes blancos** en primera persona (reemplazan la escopeta): empiezas sin nada. Sprites pixel art con poses (relajado, puño, abierto, garra, señalar, pulgar arriba, pinza, palma) y animaciones por acción: golpes alternados, corte, estocada, golpe pesado, disparo, recoger, lanzar, usar, curarse, potenciador, examinar, equipar, gesto de lentes, daño, dash, trepar, aterrizar, escalar, victoria, muerte y saludo.
- **Inventario tipo lentes inteligentes**: botón ◉ (o I / Tab). Los guantes tocan el marco de los lentes, la escena se desenfoca y aparece un círculo oscuro con 12 ranuras que saltan con pop-up. Usar / equipar / activar / lanzar / soltar. El mundo sigue en cámara lenta mientras eliges.
- **48 objetos** en 7 categorías: armas cortopunzantes y contundentes (y una escopeta rara), potenciadores temporales, consumibles, llaves, arrojadizos, curiosidades interactuables y munición. Ids con el comando `items`.
- **HUD de lentes**: paneles flotantes con perspectiva 3D que se inclinan con tus movimientos, recuadro AR sobre lo que miras (nombre, categoría, distancia), notificaciones, potenciadores activos con su tiempo y arma equipada.
- **Fuente DoomPixel**: fuente bitmap original 5×9 (css/font.css), nítida en 10/20/30 px.
- Editor: tipo **Objeto recogible**, carpeta "Objetos recogibles" en el explorador, acciones de evento Dar/Quitar objeto, objetos iniciales y "Recoger al pasar" en Mundo › Jugador. Variables `item_<id>` disponibles en condiciones.
- Consola: `give <id> [n]`, `items`, `inv`, `clearinv`, `anim <nombre>`.


## Novedades v0.5
- **Controlador del jugador** (Inspector del Spawn): perfiles Clásico (DOOM), Ágil, Peso e inercia (tipo Lorn's Lure) y Realista, con todos los valores editables: aceleración, frenado, control en el aire, gravedad de caída, tiempo coyote, memoria de salto, deslizamiento, trepar bordes, escalar paredes con estamina, salto en pared, dash, doble salto, daño por caída y cámara (suavizado, sensibilidad, balanceo, inclinación, FOV, peso).
- **Mirar mientras disparas**: arrastra el dedo sobre ✸, ⤒ o ⤓ y la cámara sigue girando. El retroceso ya no te mueve la mira.
- **Controles nuevos**: ⤓ agacharse / deslizarse corriendo · » correr (en el aire: dash) · empuja contra una pared en el aire para agarrarte · ⤒ en la pared = salto en pared. PC: C agacharse, Q dash.
- **Efectos**: impactos con polvo y chispas, sangre, fogonazo, polvo al aterrizar y deslizar, sacudida de cámara, líneas de velocidad y efectos de pantalla (viñeta, líneas CRT, grano, filtros de color). 10 preajustes de partículas nuevos (electricidad, nieve, hojas, burbujas, luciérnagas, vapor, cenizas, portal, confeti, cascada).
- **Explorador de recursos** (📁 en la paleta): carpetas propias, paquetes integrados (texturas, sprites, sonidos, partículas, objetos, cielos, efectos, movimiento), búsqueda global, filtros, miniaturas 3D, vista previa giratoria, mover/renombrar/borrar y **prefabs** (Inspector › Guardar como prefab). "Colocar" + tocar la escena para ubicar cualquier recurso.
- Consola: `move`, `preset agil|inercia|clasico|realista`.


## Novedades v0.4
- **Sonido (Web Audio)**: 21 sonidos generados por código (disparo, pasos, salto, aterrizaje, dolor, demonios, bola de fuego, recoger, puertas, explosión, interruptor, trueno, fuego, lluvia, viento, zumbido y 2 músicas ambientales). No necesitan archivos.
- **Audio 3D** (se escucha según distancia y dirección) con paneo liviano para gama baja; máximo 20 voces simultáneas.
- **Componente "Fuente de audio"** (Añadir componente… › Fuente de audio) y acción **Reproducir sonido** en Eventos y Máquina de estados.
- **Sonidos automáticos del juego**: pasos sincronizados con el balanceo de la cámara, disparo, salto, aterrizaje, daño, enemigos, puertas, recoger objetos, lluvia que suena más bajo bajo techo y truenos con retraso tras el relámpago.
- **Música y volúmenes** por proyecto (Mundo y cielo › Audio): general, efectos, ambiente y música. Importa tus propios mp3/ogg/wav en Assets.
- **Deshacer / rehacer**: Edición › Deshacer (Ctrl+Z) y Rehacer (Ctrl+Y / Ctrl+Shift+Z), o los botones ↶ ↷ de la paleta. Guarda hasta 60 pasos y solo reconstruye los objetos que cambian.
- Consola: `sound [nombre]`, `volume 0.5`, `mute`.


## Novedades v0.3
- **Interfaz Macintosh clásico**: barra de menús (◆ Archivo Edición Objeto Ventana Juego), paleta de herramientas, ventanas con barras rayadas, casillas con ✕, menús emergentes. Atajos en PC: W/E/R, F, Ctrl+S, Ctrl+D, Ctrl+R, Supr.
- **Inspector por componentes** (como Unity) + "Añadir componente…": Física, Partículas, Animación, Eventos, Máquina de estados.
- **Skybox**: color, degradado, procedural (sol, estrellas y nubes pixeladas ligadas al día/noche), imagen 360° y cubo de 6 imágenes.
- **Partículas**: emisores con preajustes (fuego, humo, chispas, polvo, magia, lluvia local, explosión, salpicadura) y vista previa en el editor.
- **Animación**: clips con fotogramas clave y línea de tiempo; botón ● Grabar para crear claves moviendo el objeto con el gizmo.
- **Sprites**: hojas animadas (propias o procedurales: fuego, antorcha, moneda, demonio caminando) y orientación DOOM (gira solo en Y).
- **Eventos programables**: CUANDO (entrar/salir de zona, usar, disparo, muerte, tiempo, evento global, condición) → SI (variable) → HACER (mostrar, ocultar, mover, animar, partículas, impulso, variables, comandos…). Zonas de evento invisibles.
- **Física ligera**: cajas y esferas dinámicas o cinemáticas, el jugador las empuja, los disparos las golpean, se "duermen" en reposo.
- **Perfil de rendimiento** (Mundo y cielo › Rendimiento o comando `quality baja`): resolución, cantidad de partículas y física a 30 Hz para gama baja.
- El demo nuevo "Demo DOOM v0.3" se crea solo la primera vez: llave que abre la salida, cajas y pelota con física, brasero con fuego y humo, zona que trae la lluvia, barriles explosivos y anillo animado.


HTML/CSS/JS + Three.js r187 incluido en `lib/` (sin internet, sin build). Se ejecuta en Acode con ▶ (por localhost, no con file://).

## Programa vs. proyectos
- **El motor** es Doom Editor. **Cada juego es un proyecto** (📁 Proyectos): crear vacío o desde el demo, duplicar, renombrar, exportar/importar JSON.
- El **demo DOOM** es solo un proyecto más (`js/demo/doomlevel.js`), separado del motor.
- La primera vez se migra la escena de la v0.1 como "Mi escena (v0.1)".

## Máquinas de estados
- **Programa** (fuera del juego): editor ↔ juego.
- **Partida** (dentro del juego): jugando · pausa · muerto · victoria.
- **Enemigos**: idle → persecución → ataque / herido → muerto.
- **Objetos** (Inspector › Comportamiento): estados con acciones (mover, volver, girar, ocultar, mostrar, color, mensaje, emitir evento, ejecutar comando) y transiciones por eventos (usar, disparo, cerca, lejos, tiempo, evento global, hora). Plantillas: puerta, interruptor de clima, giratorio, destructible, plataforma móvil, sensor.

## Consola (⌨ o tecla `)
`help` · `time 18` · `timescale 30` · `daynight on` · `weather lluvia|tormenta|nieve|niebla|nublado|despejado` · `hp 100` · `god` · `stamina inf` · `ammo inf` · `noclip` · `fov 90` · `kill` · `event nombre` · `state` · `fsm` · `tp x y z` · `raycast off` · `retro on` …
Varios comandos en una línea con `;`. Autoexec por proyecto en ☀ Mundo.

## Jugar
Joystick izquierdo · arrastrar a la derecha para mirar · ✸ disparar · ⤒ saltar · » sprint (alterna) · ✋ usar (aparece al mirar algo usable) · ❚❚ pausa.
PC: WASD, ratón, Shift sprint, E usar, Espacio saltar, Esc pausa.
Cámara con inercia, balanceo al caminar, inclinación lateral, golpe al aterrizar, respiración y FOV de sprint. El raycast central muestra nombre, tag, distancia y estado de lo que miras.

## Figuras
Cubo, plano, cilindro, esfera, cono, pirámide, prisma, cápsula, toroide, icosaedro, rampa (caminable), escalera (peldaños configurables) y arco (se puede atravesar).

## v1.0 — Coordenadas reales y exportación GLB
- **📍 Coordenadas reales** (inspector, cuando hay un mapa): latitud/longitud/altura, "Ir a coordenadas", "Pegar…" (desde Google Maps/OSM), "Copiar", "Apoyar en el suelo". Se guarda en `d.geo`.
- **Editor de mapas**: "Llevar la selección al centro del cuadro".
- **Archivo › 📦 Exportar GLB (Blender/Unity)**: toda la escena, selección, solo mapa o arquitectura. Incluye mallas editables, terreno esculpido con su pintura, modelos, quads y luces. Instancias como mallas o GPU; tamaño máximo de textura. El origen lat/lon queda en los extras del archivo. Se guarda en Recursos › Exportados.
- **Recursos**: acción "⬇ Descargar" para cualquier recurso propio.
- Blender: Archivo › Importar › glTF 2.0 · Unity: glTFast (o Blender → FBX) · Godot: directo.

## v1.1 — Hub de proyectos, escenas y Lienzo UI (Canvas / TextMeshPro)
- **Hub de proyectos** al iniciar (como Unity Hub): miniaturas, buscar, crear desde plantillas (Vacío, Juego con menú, FPS DOOM, Mapa OSM), renombrar, duplicar, exportar, borrar. Se desactiva con la casilla "Mostrar el Hub al iniciar" (o `?directo` en la URL). Archivo › Hub de proyectos.
- **Escenas**: cada proyecto tiene varias escenas (menús y niveles). Archivo/Escena › Escenas: orden del juego, escena ★ inicial, incluir/excluir, crear, duplicar, renombrar. El título de la barra (Proyecto › Escena) abre el menú de escenas. Los proyectos antiguos se convierten solos en "Nivel 1".
- **▣ Lienzo UI** (botón de la barra): editor 2D sobre el mundo 3D. Tocar para seleccionar, arrastrar para mover, tiradores para redimensionar, cuadrícula 4/8/16, vista 16:9 · 19.5:9 · 4:3 · 9:16, ver por pantalla (HUD, pausa, muerte, victoria).
  - Elementos: Panel, Imagen, Texto, Botón, Deslizador, Casilla, Barra de progreso, Grupo (diseño vertical/horizontal/cuadrícula).
  - Rect Transform: anclas con presets 4×4, pivote, posición, tamaño, rotación, escala, opacidad. Canvas Scaler: resolución de referencia y coincidir ancho↔alto.
  - Imagen: color + degradado, imagen importada (estirar, contener, cubrir, mosaico, 9 partes), esquinas, borde, sombra, vidrio esmerilado, recorte.
  - Texto tipo TMP: fuentes (incluye importar .ttf/.otf/.woff), auto-tamaño, degradado, contorno, sombra, brillo, espaciado, alineación 3×3, desborde, máquina de escribir, efectos (onda, temblor, arcoíris, pulso), etiquetas `<b> <color> <size> <wave> <sprite=…>` y valores en vivo `{salud} {municion} {var:x}`…
  - Botones con acciones: cargar escena, siguiente, reiniciar, continuar, mostrar/ocultar elemento, evento, variable, sonido, comando, salir. Navegación con flechas + Enter.
  - Deslizadores/casillas/barras enlazables: salud, estamina, volumen, música, efectos, retro, PS1, FPS, pantalla completa, variables. Las opciones del jugador se guardan entre escenas.
  - Animaciones de entrada y en bucle. Plantillas: menú principal, pausa, HUD, muerte, victoria, diálogo, carga.
- **Juego**: escenas de tipo Menú se juegan sin jugador (cámara que gira sobre el mundo). Pausa/muerte/victoria propias reemplazan a las integradas. Salud, inventario y variables pasan de una escena a otra. Juego › Jugar desde la escena inicial.
- Eventos nuevos: Cargar escena, Lienzo UI mostrar/ocultar, cambiar texto. Consola: `escena [nombre]`, `ui alternar <elemento>`.
- **v1.1.1**: el texto del Lienzo UI ya no se escribe al revés en Android/Acode. El cuadro de texto se aplica al salir del campo o con "✓ Aplicar" (también "✎ Editar en ventana"), y el lienzo no se recalcula mientras el teclado está abierto.

## v1.2 — HUD del jugador editable
- En el Lienzo UI aparece **🕶 HUD del jugador** (jerarquía e inspector), con vista previa del HUD real de lentes dentro del marco (botón 🕶 de la barra).
- Cada parte (salud y estamina, reloj y objetivos, arma, potenciadores, notificaciones, mira, recuadro AR, borde, guantes, botones táctiles) se puede mostrar u ocultar. Los paneles se mueven arrastrándolos en la vista previa y tienen tamaño propio.
- Aspecto global: color del texto, brillo y bordes, color de la barra de salud, escala, opacidad, inclinación 3D (0 = plano), estilo y color de la mira (lentes, punto, cruz, círculo), opacidad de los botones táctiles.
- **🔁 Convertir en lienzo editable**: recrea el HUD con elementos del lienzo (paneles de vidrio, `{salud}`, barras enlazadas, `{hora}`, `{arma}`, `{cargador}`, ícono del arma con "Imagen dinámica", mira) y oculta los paneles integrados equivalentes.
- "Aplicar a todas las escenas" copia el HUD al resto del proyecto. Nuevos valores de texto: `{arma}`, `{cargador}`.

## v1.3 — Controles táctiles editables, botones nuevos y sprites de guantes
- Lienzo UI › 🕶 HUD del jugador › **🎮 Controles táctiles**: el joystick y los botones (disparo, salto, correr, agacharse, usar, inventario, pausa) aparecen en la vista previa y se **arrastran** a su lugar. Posición en % de pantalla, tamaño, ícono, color, imagen (sprite) y visible.
- **Joystick**: flotante (aparece donde tocas, con zona ajustable) o fijo (siempre visible; arrastrarlo lo deja fijo), tamaño, color, imagen del aro y de la perilla.
- **Botones nuevos**: "＋ Botón nuevo" con acción: disparar o agacharse (mantener), saltar, correr, dash, usar, inventario, linterna, o cualquier acción del lienzo (cargar escena, mostrar panel, evento, variable, comando, sonido…).
- **Guantes**: sprite propio por pose (puño, relajada, abierta, garra, apuntar, pulgar, pinza, palma) o una imagen para todas, tamaño, y ⬇ plantilla original de 48×60 para pintarla.
- **Duplicados**: "Convertir en lienzo editable" ya no apila copias (reemplaza la anterior). El lienzo avisa si hay elementos repetidos y "🧹 Quitar duplicados" los limpia.

## v1.4 — Mundo abierto: "Valparaíso Libre"
- **Hub › Nuevo › 🚓 Valparaíso Libre**: arma un juego tipo GTA completo usando solo herramientas del motor. Con internet baja calles y edificios reales de Valparaíso (Plaza Sotomayor ↔ Cerro Concepción, 900 m); sin internet, usa un cerro sintético.
  - Escenas: **Menú principal** (la ciudad de fondo al atardecer) → **Valparaíso** (nivel).
  - 8 vehículos estacionados (deportivo, autos, taxi colectivo, camioneta, micro, patrulla), 5 misiones encadenadas, armas iniciales, HUD de mundo abierto, pausa, "ESTÁS FRITO" y victoria.
- Objetos nuevos (Crear › Mundo abierto):
  - **🚗 Vehículo**: 6 modelos low-poly PS1; física arcade (cerros, choques, freno de mano, turbo, daño y explosión). ✋/E sube y baja; joystick = acelerar y doblar; ✸ = freno de mano; ⤒ = bocina; » = turbo.
  - **🏙 Ciudad viva**: tráfico por la derecha sobre las calles del mapa, peatones por veredas y escaleras (huyen, se pueden atropellar), billetes en la calle y policía (patrullas con sirena que persiguen, embisten y disparan).
    - **★ Búsqueda**: sube con delitos y baja si no te ven. Si te quedas quieto junto a una patrulla, te detienen y pagas fianza.
    - Se pueden robar autos del tráfico.
  - **❗ Misión**: llegar, llegar en vehículo, escapar de la policía o juntar dinero, con recompensa, tiempo límite y orden. Emite el evento global "mision_N".
- Lienzo UI:
  - Elemento **🧭 Minimapa**: calles, edificios y mar del mapa; misión, policía, autos y billetes; gira con el jugador.
  - Plantilla "HUD de mundo abierto".
  - Textos `{dinero} {estrellas} {mision} {distancia} {tiempoMision} {velocidad} {vehiculo}`; barras "Salud del vehículo" y "Nivel de búsqueda".
- Sonidos nuevos: motor (cambia con la velocidad), sirena, bocina, choque, moneda.


## v2.1 — Exportación (proyectos, recursos y juego compilado)

**El problema:** el navegador integrado de Acode es un WebView de Android. Ahí cualquier descarga
(`blob:`) se pasa al DownloadManager de Android, que solo acepta http/https, y Acode se cierra
(`IllegalArgumentException: Can only download HTTP/HTTPS URIs`). No es un error de Nextco: ninguna
página puede descargar archivos desde ese navegador.

**La solución:** Nextco ya no descarga nunca dentro de Acode. Cada exportación abre *Exportar archivo*:
- **Compartir…** (si el WebView lo permite) · **Guardar en Recursos › Exportados**
- **Enviar por portapapeles**: el archivo se comprime y se divide en partes; en Nextco abierto en
  Chrome usa *Hub › 📥 Recibir* y pega cada parte. Los proyectos se importan solos.
- **Abrir Nextco en Chrome**: copia la dirección; en Chrome se instala como app (PWA, funciona sin
  conexión y sin Acode) y ahí las descargas funcionan normal.

**Nuevo en Archivo:** Exportar proyecto completo (.nextco: escenas, recursos y terreno editado),
Importar (.nextco / .json / juego .zip), Recibir por portapapeles, Compilar juego web (.zip listo
para itch.io o cualquier hosting; arranca en la escena inicial sin editor), Instalar app.
`build-manifest.json` lista los archivos del motor que van en el compilado: regenerar al agregar archivos.

## v2.0 — Nextco Engine: nueva identidad y gestos táctiles
- **Identidad**:
  - Nombre Nextco Engine, lema "Sigue la corriente" y logo de gota con corrientes de río (js/core/brand.js).
  - El logo aparece en la pantalla de carga, el Hub, la barra de menús, "Acerca de" y como ícono de la pestaña.
  - Los proyectos y ajustes guardados se conservan tal cual.
- **Gestos** (◆ › Gestos táctiles…; se pueden desactivar):
  - **Visor:** toque con 2 dedos = deshacer; toque con 3 dedos = rehacer (en el editor de mundos deshace la pincelada).
  - **Doble toque:** sobre un objeto lo enfoca; en vacío encuadra toda la escena.
  - **Mantener presionado:** sobre un objeto abre su menú (enfocar, duplicar, ocultar, renombrar, inspector, eliminar); sobre el suelo, "Crear aquí".
  - **Paneles:** deslizar desde el borde izquierdo o derecho abre la Jerarquía o el Inspector; deslizar un panel hacia su borde lo cierra.
  - **Ventanas:** arrastrar la barra de la ventana inferior cambia su alto; muy abajo la cierra y arriba la maximiza.
- **Paneles ajustables**: tiradores más anchos para el dedo; también en modo cajón (celular vertical).
