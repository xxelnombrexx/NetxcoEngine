# Reglas para no romper Nextco en un celular

Nextco se escribe en el celular y corre en el celular. Lo que en un computador es
gratis, en un celular puede tumbar el contexto gráfico y dejar la pantalla en blanco.
Estas reglas salen de caídas reales (v3.8 a v3.10) y valen para toda función nueva.

## Cómo piensa la GPU de un celular

- **Dibuja por mosaicos.** Parte la pantalla en cuadritos y pinta cada uno en una
  memoria diminuta dentro del chip. Lo caro no es calcular: es mover memoria.
- **Comparte la RAM con el procesador.** No hay "memoria de video" aparte; si el
  navegador se pasa de su cuota, el sistema le corta el contexto.
- **Cambiar de render target vacía los mosaicos** a la RAM. Muchos cambios por
  cuadro = mucho tráfico de memoria.
- **Leer píxeles de vuelta (`readPixels`) detiene el chip entero** hasta que termina
  todo lo pendiente. Miles de lecturas seguidas = miles de frenazos.
- **La media precisión (half float) para dibujar no siempre existe**, y en algunos
  controladores existe a medias. Las GPU PowerVR (como la del Moto G56) son las
  más delicadas.
- **Compilar sombreadores es lento** y gasta memoria del controlador. Cambiar un
  ajuste global (sombras, niebla, mapeo de tonos) recompila todos los materiales.
- **Se calienta y baja su velocidad.** Lo que anda 10 segundos puede caerse a los 60.

## Reglas para cada función nueva

1. **Pregunta antes al dispositivo.** Todo lo caro consulta `engine.pol` (el nivel
   del dispositivo: alto, medio, bajo o seguro) y tiene un camino barato para los
   niveles bajos. El proyecto pide; el dispositivo pone el techo.
2. **Nunca leer de la GPU en un bucle.** Si hay que calcular algo una vez
   (horneados), se hace en la CPU, en un Worker, como la oclusión desde la v3.10.
3. **Nada de render targets de media precisión en niveles bajo y seguro.** Para la
   luz del cielo se usan armónicos esféricos (9 colores calculados en la CPU).
4. **Lo que se crea, se destruye.** Cada render target, textura o geometría nueva
   tiene su `dispose()` en el mismo lugar donde se apaga la función.
5. **Lo compartido no se toca.** Los materiales se comparten por id entre muchos
   objetos: un cambio por malla va en una copia (fallo del blanco total, v3.8).
6. **Todo cambio de estado del render va dentro de `try … finally`**, y en el
   `finally` se repone tal cual estaba (fondo, niebla, espacio de color, color de borrado).
7. **No regenerar cada vez que se mueve un deslizador.** Comparar con una firma y
   poner freno de tiempo (el entorno del cielo se regenera como mucho cada 4 s en
   celulares).
8. **Presupuesto antes que ambición.** Toda operación en lote tiene tope (renders,
   celdas, triángulos) y respira entre tandas para que el sistema no la mate.
9. **Encendida por el usuario, apagada por defecto.** Una técnica nueva entra
   desactivada en los proyectos viejos; así un proyecto que andaba sigue andando.
10. **No cambiar la "forma" de la escena para apagar algo.** Quitar la niebla,
    apagar `castShadow` o cambiar cuántas luces hay obliga a compilar de nuevo el
    sombreador de TODOS los materiales, y three.js guarda cada variante. Para
    apagar algo sin recompilar: niebla con densidad 0, sombra con `intensity = 0`,
    luz con intensidad 0. (Así se llegó a 81 sombreadores en un celular, v3.10.1.)
11. **Sin topes silenciosos.** Si algo se recorta por rendimiento (cajas de
    colisión, partículas), se avisa; un tope callado hace que el inspector diga
    una cosa y el juego haga otra (colisión de mallas grandes, v3.11).
12. **Lo por defecto no se edita.** El material por defecto es de todo objeto
    nuevo: pintarlo o cambiarle la textura le da al objeto su propia copia.
13. **Que deje rastro.** Las operaciones caras se anotan en la caja negra
    (`window.nxLog('qué', 'detalle')`): si el celular se cae, el siguiente arranque
    muestra qué fue lo último que se hizo.
14. **Cada herramienta tiene un espacio dueño.** Un panel o editor a pantalla completa
    (malla, UV, pintura, nodos, lógica, lienzo, mapa) pertenece a un espacio de trabajo
    (`DUENO` en `workspaces.js`). Al entrar a un espacio, `limpiar(k)` cierra todo lo que
    no le pertenece, sin importar desde dónde se venía ni por qué camino se abrió. Una
    herramienta nueva se agrega a `DUENO` y a `estado()`; nunca se cierra "a mano" solo
    al salir de su espacio. Cerrar es inmediato (esconder primero, guardar después) y
    una pregunta pendiente se cancela si su espacio se cierra.
15. **Todo se puede hacer con mando.** Cada herramienta nueva debe funcionar con uno de los tres
    modos del mando (Vista, Paneles o Puntero) o tener su propia manera, y decir en la barra de estado qué
    hace cada botón (`app.pad.hints()`). Los botones de la pantalla deben ser `button` o tener `tabindex`
    para que la cruceta los alcance. Los íconos de los botones son dibujos propios (`iconoPad`), nunca
    logos ni nombres de marcas.

## Antes de publicar una versión

- `node -c` en cada archivo JS.
- Probar con el disfraz de G56 (Chrome de Android + GPU PowerVR) además del modo
  escritorio, y contar operaciones: render targets nuevos, lecturas de píxeles,
  mapas de entorno, sombreadores compilados.
- Recorrer las dos demos de punta a punta (Kagura y Camanchaca).
- Correr la prueba de toques al azar entre espacios (`paneles.mjs`): al volver a
  Escena no debe quedar nada abierto ni franjas vacías.
- Correr las pruebas con mando simulado (`mando1-4.mjs`, `mandofuzz.mjs`).
- Si una función esconde o simplifica cosas, comprobar desde la cámara real que
  no esconde nada que se vea.
