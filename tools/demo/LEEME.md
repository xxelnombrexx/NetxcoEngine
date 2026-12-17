# Kagura · demo de Nextco Engine

FPS retro ambientado en un santuario japonés, **construido con el motor y por código**: estos
archivos crean el proyecto completo (texturas, materiales, modelos, nivel, lógica, lienzos UI y
música) usando los mismos módulos que usa el editor. Sirve de ejemplo y para rehacer la demo.

## Cómo se arma

Abre `tools/demo/construir.html` con el motor servido (por ejemplo `python3 -m http.server`).
Crea el proyecto "Kagura · demo de Nextco" y lo deja como proyecto actual: vuelve a `index.html`
y ya está en el Hub.

| Archivo | Qué hace |
|---|---|
| `tex.js` | Texturas: 6 horneadas con el **editor de nodos** (piedra, madera bermellón, madera oscura, grava, tierra, tatami) y el resto pintadas a mano (teja, shoji, agua, bambú, sakura, pino, noren, carteles, omamori y los yōkai). |
| `props.js` | Modelos en formato de **malla editable**: torii, farol de piedra, farol de poste, santuario, casa, puente, komainu, caja de ofrendas, fuente, escalinata y muro. `instanciar()` junta copias en una sola malla. |
| `level.js` | El nivel: suelo, camino, arroyo, bosque, pueblo, pasillo de torii, recinto, luces, partículas y sonido ambiente. |
| `game.js` | Amuletos, puerta del santuario, emboscada, enemigos, objetos y toda la **lógica con cables**. |
| `ui.js` | Lienzos UI: menú, HUD con el contador 御守, pausa y victoria. |
| `musica.js` | Música sintetizada (koto por Karplus-Strong, shakuhachi y taiko) guardada como WAV. |
| `build.js` | Junta todo y crea el proyecto. |
| `preview.html` / `props.html` | Páginas para mirar las texturas y los modelos sueltos. |

## Presupuesto de rendimiento (medido en el juego publicado)

- 145 objetos · **128–209 llamadas de dibujo** · 11 000–12 500 triángulos
- 31 texturas de 128 px o menos · distancia de dibujado 118 m con niebla
- El follaje, los faroles y las piezas repetidas no proyectan sombra; las copias van fusionadas en una malla
