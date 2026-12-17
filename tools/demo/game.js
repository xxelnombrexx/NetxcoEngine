// Jugabilidad de la demo: amuletos, enemigos, objetos y toda la lógica con cables (v3.7).
// Cada bloque CUANDO/FLUJO/HACER se crea igual que si se arrastrara en el espacio Lógica.
import { defaultData } from '../../js/core/gameobject.js';
import { emptyLogic, addNode } from '../../js/core/logic.js';

/** ayudante para armar un grafo: n('cuando','tocar',{...}) y después unir con cable */
export function grafo(def) {
  const G = emptyLogic();
  let x = 0;
  const n = (k, t, p = {}, target) => {
    const nodo = addNode(G, k, t, x, 0); x += 250;
    Object.assign(nodo.p, p); if (target) nodo.target = target;
    return nodo;
  };
  const cable = (a, b, salida = '▶') => { G.links.push({ f: [a.id, salida], t: [b.id, 'in'] }); return b; };
  def({ G, n, cable, fila: (y) => { x = 0; return y; } });
  return G;
}
/** cadena simple: cada bloque se engancha al anterior */
export function cadena(bloques) {
  return grafo(({ n, cable }) => {
    let prev = null;
    for (const b of bloques) { const nodo = n(b[0], b[1], b[2] || {}, b[3]); if (prev) cable(prev, nodo); prev = nodo; }
  });
}

export function gameplayEntities(M, T) {
  const ents = [], add = (d) => { ents.push(d); return d; };

  // ---------------------------------------------------------------- amuletos (omamori)
  const sitios = [
    { n: 1, pos: [-12.5, 0, 15], texto: 'Primer omamori. El bambú se queda callado.' },
    { n: 2, pos: [9.5, 0, -17], texto: 'Segundo omamori. Alguien lo dejó tras la posada.' },
    { n: 3, pos: [-6.5, 0, -39], texto: 'Tercer omamori. La puerta del santuario cede.' },
  ];
  for (const s of sitios) {
    const [x, , z] = s.pos;
    add(defaultData('quad', { name: `Amuleto ${s.n}`, texture: T.omamori, pos: [x, 1.25, z], scl: [0.52, 0.72, 1], tag: 'Amuleto',
      quad: { billboard: 'vertical', cutout: 0.5, unlit: true } }));
    add(defaultData('luz', { name: `Brillo del amuleto ${s.n}`, pos: [x, 1.3, z], color: '#ffd98a', light: { intensity: 1.5, distance: 5 }, tag: 'Amuleto' }));
    add(defaultData('trigger', { name: `Omamori ${s.n}`, pos: [x, 1, z], scl: [2.2, 2.4, 2.2], tag: 'Trigger',
      logic: grafo(({ n, cable }) => {
        const t = n('cuando', 'entrar', { once: true });
        const sube = n('hacer', 'variable', { nombre: 'omamori', op: '+', valor: '1' });
        const snd = n('hacer', 'sonido', { sonido: 'pickup', volumen: '1' });
        const esconde1 = n('hacer', 'ocultar', {}, `nombre:Amuleto ${s.n}`);
        const esconde2 = n('hacer', 'ocultar', {}, `nombre:Brillo del amuleto ${s.n}`);
        const msg = n('hacer', 'mensaje', { texto: `御守 {omamori}/3 · ${s.texto}` });
        const si = n('flujo', 'si', { cond: 'omamori >= 3' });
        const abre = n('hacer', 'emitir', { evento: 'abrir_puerta' });
        cable(t, sube); cable(sube, snd); cable(snd, esconde1); cable(esconde1, esconde2); cable(esconde2, msg); cable(msg, si);
        cable(si, abre, 'Sí');
      }) }));
  }

  // ---------------------------------------------------------------- puerta del santuario
  // dos hojas que se corren al recibir el evento global "abrir_puerta"
  for (const [lado, dx] of [['izquierda', -1.75], ['derecha', 1.75]]) {
    add(defaultData('vacio', { name: `Mando puerta ${lado}`, pos: [0, 3.34, -56.1], visible: false, editorHidden: false,
      logic: cadena([
        ['cuando', 'global', { value: 'abrir_puerta', once: true }],
        ['hacer', 'mover', { x: String(dx), y: '0', z: '0', seg: '2.4' }, `nombre:Hoja ${lado}`],
      ]) }));
  }
  // aviso, emboscada y recompensa al abrirse
  add(defaultData('vacio', { name: 'Guion del santuario', pos: [0, 3, -56], visible: false,
    logic: grafo(({ n, cable }) => {
      const t = n('cuando', 'global', { value: 'abrir_puerta', once: true });
      const msg = n('hacer', 'mensaje', { texto: '¡La puerta se abre! Algo despierta dentro del recinto…' });
      const grito = n('hacer', 'sonido', { sonido: 'demonio_grito', volumen: '1' });
      const esp = n('flujo', 'esperar', { seg: '0.6' });
      const show = n('hacer', 'mostrar', {}, 'tag:Emboscada');
      const esp2 = n('flujo', 'esperar', { seg: '2.6' });
      const msg2 = n('hacer', 'mensaje', { texto: 'Entra al honden para terminar el camino.' });
      cable(t, msg); cable(msg, grito); cable(grito, esp); cable(esp, show); cable(show, esp2); cable(esp2, msg2);
    }) }));

  // ---------------------------------------------------------------- guion de apertura y ambiente
  add(defaultData('vacio', { name: 'Guion de inicio', pos: [0, 1, 30], visible: false,
    logic: grafo(({ n, cable }) => {
      const t = n('cuando', 'inicio');
      const m1 = n('hacer', 'mensaje', { texto: '神楽山 · Monte Kagura' });
      const e1 = n('flujo', 'esperar', { seg: '3' });
      const m2 = n('hacer', 'mensaje', { texto: 'Junta los tres omamori y abre el santuario.' });
      const e2 = n('flujo', 'esperar', { seg: '3.5' });
      const m3 = n('hacer', 'mensaje', { texto: 'La katana está junto al torii. Recógela antes de subir.' });
      cable(t, m1); cable(m1, e1); cable(e1, m2); cable(m2, e2); cable(e2, m3);
      // viento cada tanto, para que el bosque no quede mudo
      const t2 = n('cuando', 'cada', { value: '13' });
      const v = n('hacer', 'sonido', { sonido: 'viento', volumen: '0.5' });
      cable(t2, v);
    }) }));

  // los faroles se encienden al caer la tarde (una sola vez, con un solo bloque por etiqueta)
  add(defaultData('vacio', { name: 'Encendido de faroles', pos: [0, 1, 20], visible: false,
    logic: cadena([
      ['cuando', 'tiempo', { value: '6' }],
      ['hacer', 'mensaje', { texto: 'Se encienden los faroles del sandō.' }],
      ['hacer', 'sonido', { sonido: 'interruptor', volumen: '0.6' }],
    ]) }));

  // ---------------------------------------------------------------- enemigos (yōkai)
  const yokai = (nombre, tipo, x, z, extra = {}) => add(defaultData('enemigo', {
    name: nombre, pos: [x, tipo === 'oni' ? 1.25 : 1.0, z],
    scl: tipo === 'oni' ? [1.5, 1.5, 1] : [1.5, 1.9, 1],
    asset: tipo === 'oni' ? T.oniId : T.karakasaId,
    sprite: { proc: '', cols: 4, rows: 1, frames: 4, fps: tipo === 'oni' ? 5 : 7, loop: true, billboard: 'vertical' },
    enemy: { hp: tipo === 'oni' ? 3 : 2, speed: tipo === 'oni' ? 2.1 : 2.6, damage: 9, range: 15 },
    ...extra,
  }));
  yokai('Karakasa del bambú', 'karakasa', -8.5, 18);
  yokai('Karakasa del sendero', 'karakasa', 6.5, 11.5);
  yokai('Oni de la posada', 'oni', -6, -6);
  yokai('Oni del callejón', 'oni', 7, -15);
  yokai('Karakasa del pasillo', 'karakasa', 1.5, -33);
  for (let i = 0; i < 3; i++) yokai(`Oni del recinto ${i + 1}`, 'oni', -6 + i * 6, -58 + (i % 2) * 3, { pos: [-6 + i * 6, 3.9, -58 + (i % 2) * 3], visible: false, tag: 'Emboscada' });

  // ---------------------------------------------------------------- objetos
  const objeto = (nombre, id, x, y, z) => add(defaultData('objeto', { name: nombre, item: { id, qty: 1 }, pos: [x, y, z], scl: [0.6, 0.6, 0.6] }));
  objeto('Katana', 'katana', 1.6, 0.7, 22);
  objeto('Botiquín del claro', 'botiquin_obj', -14.5, 0.7, 13);
  objeto('Bebida energética', 'energetica', 8.5, 0.7, -13);
  objeto('Bengala', 'bengala', -1.8, 0.7, -31);
  objeto('Botiquín del recinto', 'botiquin_obj', -9.5, 3.4, -51.5);
  objeto('Gema del santuario', 'gema', 8.5, 3.3, -62);
  add(defaultData('pickup', { name: 'Ofrenda de salud', pickup: { kind: 'salud', amount: 25 }, pos: [0, 3.3, -62.5], scl: [0.7, 0.7, 0.7] }));

  return ents;
}
