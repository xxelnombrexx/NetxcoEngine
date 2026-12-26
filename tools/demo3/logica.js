// Ayudas para escribir la lógica de la demo. Todo queda como bloques normales: se abren y se cambian en la pestaña Lógica.
import * as THREE from 'three';
import { defaultData } from '../../js/core/gameobject.js';
import { emptyLogic, addNode } from '../../js/core/logic.js';
import { ponerLogica } from '../../js/core/elementos.js';

export const c = (t, p = {}, x = {}) => ({ k: 'cuando', t, p, ...x });
export const h = (t, p = {}, target, x = {}) => ({ k: 'hacer', t, p, target, ...x });
export const f = (t, p = {}, x = {}) => ({ k: 'flujo', t, p, ...x });
export const dato = (t, p = {}, x = {}) => ({ k: 'dato', t, p, ...x });
/** si… sí / no: cada rama es una lista de bloques. `cond` es texto o { dato, salida } para unirlo con un cable */
export const si = (cond, siB = [], noB = []) => ({ k: 'flujo', t: 'si', p: typeof cond === 'string' ? { cond } : {}, cables: typeof cond === 'string' ? {} : { cond: [cond.dato, cond.salida] }, ramas: { 'Sí': siB, 'No': noB } });
export const azar = (...r) => ({ k: 'flujo', t: 'azar', p: {}, ramas: Object.fromEntries(r.map((b, i) => ['ABC'[i], b])) });
export const veces = (n, cada, b, fin = []) => ({ k: 'flujo', t: 'repetir', p: { veces: String(n), cada: String(cada) }, ramas: { 'Cada vez': b, 'Al terminar': fin } });

/** arma un grafo: cada fila es una cadena que parte en un CUANDO. cables: { entrada: [bloque, 'Salida'] } */
export function grafo(filas, { vars = [], G = emptyLogic() } = {}) {
  const hechos = new Map();
  let y = G.nodes.length ? Math.max(...G.nodes.map(n => n.y)) + 230 : 20;
  const poner = (b, x, yy) => {
    if (hechos.has(b)) return hechos.get(b);
    const n = addNode(G, b.k, b.t, x, yy); Object.assign(n.p, b.p || {}); if (b.target) n.target = b.target; hechos.set(b, n);
    let q = 0; for (const [ent, [src, sal]] of Object.entries(b.cables || {})) { const s = poner(src, x - 130 + 40 * q, yy + 190 + 150 * q); q++; G.links.push({ f: [s.id, sal], t: [n.id, ent] }); hondo = Math.max(hondo, s.y); }
    return n;
  };
  let hondo = 0;
  const cadena = (lista, x, yy, prev, sal) => {
    for (const b of lista) {
      const n = poner(b, x, yy); hondo = Math.max(hondo, yy);
      if (prev) G.links.push({ f: [prev.id, sal], t: [n.id, 'in'] });
      prev = n; sal = '▶'; x += 260;
      if (b.ramas) { let i = 0; for (const [s, l] of Object.entries(b.ramas)) { if (l.length) cadena(l, x, i ? hondo + 200 : yy, n, s); i++; } return; }
    }
  };
  for (const fila of filas) { hondo = y; cadena(fila, 20, y, null, '▶'); y = hondo + 230; }
  if (vars.length) G.vars = vars;
  return G;
}


/** inclinación y giro (grados) → la rotación XYZ que usan los objetos, con el horizonte derecho */
export function derecha(cabeceo, giro) {
  const g = Math.PI / 180, e = new THREE.Euler(cabeceo * g, giro * g, 0, 'YXZ').reorder('XYZ');
  return [e.x / g, e.y / g, e.z / g];
}
export function crear(mats) {
  const ents = [], add = (d) => { ents.push(d); return d; };
  const malla = (name, mesh, pos = [0, 0, 0], rotY = 0, x = {}) => add(defaultData('malla', { name, mesh, mats, pos, rot: [0, rotY, 0], solid: true, tag: 'Pared', ...x }));
  const viva = (name, mesh, pos, rotY = 0, x = {}) => malla(name, mesh, pos, rotY, { tag: 'Interactuable', ...x });
  const vacio = (name, pos, x = {}) => add(defaultData('vacio', { name, pos, ...x }));
  const llegada = (name, pos, yaw = 0) => vacio(name, pos, { rot: [0, yaw, 0], tag: 'Llegada' });
  const usar = (name, pos, scl, logic, x = {}) => add(defaultData('trigger', { name, pos, scl, tag: 'Trigger', logic, ...x }));
  const luz = (name, pos, color, intensity, distance, x = {}) => add(defaultData('luz', { name, pos, color, light: { intensity, distance }, ...x }));
  const zona = (name, pos, scl) => add(defaultData('vacio', { name, pos, scl, tag: 'Zona' }));
  const camara = (name, pos, mira, zone, fov = 62) => {
    const dx = mira[0] - pos[0], dy = mira[1] - pos[1], dz = mira[2] - pos[2];
    return add(defaultData('camara', { name, pos, rot: derecha(Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI, Math.atan2(-dx, -dz) * 180 / Math.PI), cam: { fov, zone, hiRes: true, detail: true } }));
  };
  const plano = (n, x0, z0, x1, z1, pos, mira, fov, y0 = -0.5, y1 = 3.5) => { zona('Zona ' + n, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0]); camara('Cámara ' + n, pos, mira, 'Zona ' + n, fov); };
  const objeto = (name, id, qty, pos, x = {}) => add(defaultData('objeto', { name, item: { id, qty }, pos, scl: [0.5, 0.5, 0.5], ...x }));
  const sonido = (name, pos, src, volume, range) => vacio(name, pos, { tag: 'Audio', audio: { src: 'proc:' + src, volume, loop: true, spatial: true, range, playOnStart: true } });

  /** puerta que lleva a otra escena. cond: texto de condición; si no se cumple muestra `cerrada` */
  const paso = (name, pos, scl, escena, llega, { cond = '', cerrada = 'Está cerrada.', antes = [] } = {}) => {
    const ir = [...antes, h('sonido', { sonido: 'puerta', volumen: '1' }, 'jugador'), f('esperar', { seg: '0.35' }), h('escena', { escena, llegada: llega })];
    return usar(name, pos, scl, grafo([cond ? [c('usar'), si(cond, ir, [h('sonido', { sonido: 'error', volumen: '0.6' }, 'jugador'), h('mensaje', { texto: cerrada })])] : [c('usar'), ...ir]]));
  };

  /**
   * El zombi: un enemigo del motor con su grafo original a la vista y unos bloques más.
   * Sin bolas de fuego; se queja, oye los ruidos, a veces se vuelve a levantar.
   */
  const ROPA = [['#5a5648', '#2b2c31'], ['#3f5560', '#2a2a2a'], ['#6b4a3a', '#30343c'], ['#4c5a45', '#25282c'], ['#77705c', '#3b3126']]; let nz = 0;
  const zombi = (name, pos, yaw = 0, { vida = 4, vel = 0.85, dano = 14, ve = 9, oye = 11, vuelve = false, mas = [], colores, scl = 1, x = {} } = {}) => {
    const [ropa, pantalon] = colores || ROPA[nz++ % ROPA.length];
    const d = defaultData('enemigo', { name, pos, rot: [0, yaw, 0], scl: [scl, scl, scl], tag: 'Zombi', ...x });
    d.enemy = { hp: vida, speed: vel, damage: dano, range: ve, cuerpo: 'persona', voz: 'zombi', ropa, pantalon, piel: '#8d9a7c', pelo: '#2a2620' };
    ponerLogica(d);
    const G = d.logic, fuera = G.nodes.find(n => n.t === 'e_lanzar').id;
    G.nodes = G.nodes.filter(n => n.id !== fuera); G.links = G.links.filter(l => l.f[0] !== fuera && l.t[0] !== fuera);
    const vida0 = dato('salud', { de: 'self' }), vive = dato('comparar', { op: '>', b: '0' }, { cables: { a: [vida0, 'Salud'] } });
    const filas = [
      [c('oye', { value: String(oye) }), h('e_perseguir', {}, 'self')],
      [c('cada', { value: String(8 + (nz % 4) * 2) }), si({ dato: vive, salida: 'Sí/No' }, [h('sonido', { sonido: 'zombi_grito', volumen: '0.35' }, 'self')])],
      ...mas,
    ];
    if (vuelve) {   // el que cae y se vuelve a levantar, una sola vez
      const cae = G.nodes.find(n => n.t === 'e_morir'), y = cae.y;
      const una = addNode(G, 'flujo', 'una_vez', cae.x + 270, y), esp = addNode(G, 'flujo', 'esperar', cae.x + 540, y), sube = addNode(G, 'hacer', 'e_levantar', cae.x + 810, y), ve2 = addNode(G, 'hacer', 'e_perseguir', cae.x + 1080, y);
      esp.p.seg = '14'; sube.p.valor = '2';
      G.links.push({ f: [cae.id, '▶'], t: [una.id, 'in'] }, { f: [una.id, '▶'], t: [esp.id, 'in'] }, { f: [esp.id, '▶'], t: [sube.id, 'in'] }, { f: [sube.id, '▶'], t: [ve2.id, 'in'] });
    }
    grafo(filas, { G }); return add(d);
  };
  return { ents, add, malla, viva, vacio, llegada, usar, luz, zona, camara, plano, objeto, sonido, paso, zombi };
}
