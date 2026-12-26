// Caminos (v3.27): por dónde se puede caminar y cómo llegar a un punto rodeando lo que estorba.
// - Mundo: las mismas cajas, rampas y mapa con que chocan los personajes, repartidas en cuadros para consultar solo lo cercano.
//   No guarda resultados: una puerta que se abre o una caja que se mueve cuenta de inmediato.
// - Busqueda: A* sobre celdas de 40 cm que se miran a medida que hacen falta. Se reparte entre cuadros (TANDA).
// - Guia: lo que lleva cada personaje. Mientras el paso directo está libre no busca nada.
// - Caminos: la cola de búsquedas y los viajes del bloque "Ir a".
// Mismos límites que al caminar: sube escalones de 45 cm y no baja más de 1,2 m de una vez.
import * as THREE from 'three';
import { JUGADOR } from '../core/logicdata.js';
import { meshColliders, evaluate as evalMesh } from '../world/meshdata.js';

export const CELDA = 0.4;
const PASO = 0.45, CAIDA = 1.2, CABEZA = 0.3, PIE = 0.2;   // PASO y CABEZA: iguales a los de play.js
const CUADRO = 3, MARGEN = 1.3, GRANDE = 64;               // cuadros de 3 m; una caja que ocupa más de 64 va a una lista aparte
const TANDA = 100, TOPE = 6000, MS = 1.5;                            // celdas por cuadro (entre todos) y por búsqueda; y nunca más de 1,5 ms por cuadro
const LADOS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]], DIAG = Math.SQRT2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const gira = (de, a, k) => { const d = Math.atan2(Math.sin(a - de), Math.cos(a - de)); return de + d * k; };
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
const _sale = { x: 0, z: 0, y: 0 };

/** Cajas de colisión de un objeto fijo: una por pieza (escaleras y arcos funcionan), una por modelo, o por cara en las mallas.
 *  Las usan el juego y la vista de caminos del editor, así las dos ven lo mismo. */
export function colisionesDe(g, d, noChocan, out) {
  if (d.type === 'malla' && d.solid !== false && d.mesh) {
    const cajas = []; for (const b of meshColliders(g, evalMesh(d))) { out.colliders.push(b); out.boxOwner.set(b, g); cajas.push([b, b.clone()]); }
    out.mallas.push({ g, cajas, pos: g.position.toArray() });
  } else if (d.solid && !noChocan.includes(d.type)) {
    const parts = [];
    if (d.type === 'modelo') parts.push(g);
    else g.traverse(o => { if (o.isMesh && !o.userData.editorOnly) parts.push(o); });
    for (const o of parts) {
      const b = new THREE.Box3().setFromObject(o);
      if (b.isEmpty()) continue;
      out.colliders.push(b); out.boxOwner.set(b, g);
      out.dynamic.push({ box: b, obj: o, g });   // se recalcula solo si el objeto se mueve
    }
  }
  if (d.type === 'rampa' && d.solid) {
    out.ramps.push({ g, inv: g.matrixWorld.clone().invert() });
    out.colliders.push(new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, -0.44)).applyMatrix4(g.matrixWorld));
  }
}

// ======================= el mundo =======================
export class Mundo {
  /** src: { colliders, ramps, boxOwner, city, life } (la partida, o lo que arma la vista del editor) */
  constructor(src) {
    this.src = src; this.y = 0; this.cuadros = new Map(); this.grandes = []; this.vivas = []; this._v = new Set(); this.autos = [];
    for (const b of src.colliders) {
      if (src.boxOwner.get(b)?.userData.body) { this.movio(b); continue; }   // cuerpos con física
      if (b.isEmpty()) continue;   // oculta: si aparece, avisa con movio()
      const x0 = Math.floor((b.min.x - MARGEN) / CUADRO), x1 = Math.floor((b.max.x + MARGEN) / CUADRO), z0 = Math.floor((b.min.z - MARGEN) / CUADRO), z1 = Math.floor((b.max.z + MARGEN) / CUADRO);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > GRANDE) { this.grandes.push(b); continue; }
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i * 65536 + j, l = this.cuadros.get(k); if (l) l.push(b); else this.cuadros.set(k, [b]); }
    }
  }
  /** esta caja cambió de lugar: desde ahora se mira siempre */
  movio(b) { if (!this._v.has(b)) { this._v.add(b); this.vivas.push(b); } }
  /** autos de la ciudad viva que están detenidos (se anotan al empezar cada búsqueda) */
  verAutos() {
    const L = this.src.life; if (!L) return; this.autos.length = 0;
    for (const v of L.parked) this.autos.push(v); for (const v of L.wrecks) this.autos.push(v);
  }
  /** altura del suelo en un punto, mirando desde `tope` hacia abajo (−Infinity si no hay) */
  suelo(x, z, tope, omite = null) {
    const S = this.src; let best = S.city ? S.city.groundAt(x, z, PIE, tope) : -Infinity;
    const ve = (l) => { if (l) for (let i = 0; i < l.length; i++) { const b = l[i], y = b.max.y; if (y > tope || y <= best || x + PIE < b.min.x || x - PIE > b.max.x || z + PIE < b.min.z || z - PIE > b.max.z) continue; if (omite && S.boxOwner.get(b) === omite) continue; best = y; } };
    ve(this.cuadros.get(Math.floor(x / CUADRO) * 65536 + Math.floor(z / CUADRO))); ve(this.grandes); ve(this.vivas);
    for (const r of S.ramps) {
      _p.set(x, r.g.position.y, z).applyMatrix4(r.inv); if (Math.abs(_p.x) > 0.5 || Math.abs(_p.z) > 0.5) continue;
      const y = r.g.position.y + (0.5 - _p.z) * r.g.scale.y; if (y <= tope && y > best) best = y;
    }
    return best;
  }
  /** ¿hay una pared a menos de `r` de un cuerpo parado en `pie`? */
  tapado(x, z, pie, r, alto, omite = null) {
    const S = this.src, r2 = r * r, bajo = pie + PASO, sobre = pie + alto - CABEZA;
    const ve = (l) => {
      if (l) for (let i = 0; i < l.length; i++) {
        const b = l[i]; if (b.max.y <= bajo || b.min.y >= sobre) continue;
        const dx = x - clamp(x, b.min.x, b.max.x), dz = z - clamp(z, b.min.z, b.max.z);
        if (dx * dx + dz * dz < r2 && !(omite && S.boxOwner.get(b) === omite)) return true;
      }
      return false;
    };
    if (ve(this.cuadros.get(Math.floor(x / CUADRO) * 65536 + Math.floor(z / CUADRO))) || ve(this.grandes) || ve(this.vivas)) return true;
    for (const v of this.autos) if (Math.hypot(x - v.pos.x, z - v.pos.z) < r + v.r * 0.85 && Math.abs(v.pos.y - pie) < 2) return true;
    if (!S.city) return false;
    _q.set(x, pie, z); S.city.collide(_q, r, pie, alto); return Math.abs(_q.x - x) + Math.abs(_q.z - z) > 0.005;
  }
  /** altura a la que se queda quien camina hasta aquí desde la altura `y`; NaN si no puede */
  piso(x, z, y, r, alto, omite) {
    const s = this.suelo(x, z, y + PASO, omite); if (s < y - CAIDA) return NaN;
    return this.tapado(x, z, s, r, alto, omite) ? NaN : s;
  }
  /** como piso(), pero al subir revisa el trayecto de a 8 cm: por el costado de una escalera no se sube aunque el peldaño quede cerca */
  tramo(x0, z0, y, x, z, r, alto, omite) {
    const s = this.piso(x, z, y, r, alto, omite); if (s !== s || s - y < 0.12) return s;
    const n = Math.ceil(Math.hypot(x - x0, z - z0) / 0.08);
    for (let i = 1; i <= n; i++) {
      const px = x0 + (x - x0) * i / n, pz = z0 + (z - z0) * i / n; if (this.tapado(px, pz, y, r, alto, omite)) return NaN;
      const q = this.suelo(px, pz, y + PASO, omite); if (q < y - CAIDA) return NaN; y = q;
    }
    return y;
  }
  /** ¿se llega caminando derecho? Deja en this.y la altura del final */
  recto(x0, z0, y, x1, z1, r, alto, omite) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 0.25));
    let ax = x0, az = z0;
    for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; y = this.tramo(ax, az, y, x, z, r, alto, omite); if (y !== y) return false; ax = x; az = z; }
    this.y = y; return true;
  }
  /** desde (x, z), el lugar más cercano en que cabe el cuerpo, corrido a lo más `max` metros (para puertas angostas) */
  corrido(x, z, y, r, alto, omite, max) {
    const S = this.src; let px = x, pz = z;
    for (let it = 0; it < 3; it++) {
      const l0 = this.cuadros.get(Math.floor(x / CUADRO) * 65536 + Math.floor(z / CUADRO));
      for (const l of [l0, this.vivas]) if (l) for (const b of l) {
        if (b.max.y <= y + PASO || b.min.y >= y + alto - CABEZA || (omite && S.boxOwner.get(b) === omite)) continue;
        const dx = px - clamp(px, b.min.x, b.max.x), dz = pz - clamp(pz, b.min.z, b.max.z), d = Math.hypot(dx, dz);
        if (d >= r) continue; if (d < 1e-5) return null;
        const k = (r - d + 0.004) / d; px += dx * k; pz += dz * k;
      }
    }
    if (px === x && pz === z || Math.hypot(px - x, pz - z) > max) return null;
    const s = this.piso(px, pz, y, r, alto, omite); if (s !== s) return null;
    _sale.x = px; _sale.z = pz; _sale.y = s; return _sale;
  }
  /** el lugar libre más cercano a un punto, para ir "hasta" algo sólido (una mesa, un auto). null si no hay */
  libre(x, y, z, r, alto, obj = null, medio = 0, desde = null) {
    const s = this.suelo(x, z, y + PASO, obj); if (s === -Infinity || s < y - 4) return null;
    if (!this.tapado(x, z, s, r, alto)) return new THREE.Vector3(x, s, z);
    let res = null, min = Infinity;   // del primer anillo con lugar, el lado que mira a quien viene
    const max = Math.min(14, medio + 2.5), paso = Math.max(0.3, max / 14);
    for (let R = paso; R <= max; R += paso) {
      const n = Math.max(8, Math.ceil(R * 6));
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R, q = this.piso(px, pz, s, r, alto); if (q !== q) continue; const d = desde ? Math.hypot(px - desde.x, pz - desde.z) : 0; if (d < min) { min = d; res = new THREE.Vector3(px, q, pz); } }
      if (res) return res;
    }
    return null;
  }
}

// ======================= búsqueda =======================
const clave = (i, j, y) => (Math.round(y * 10) + 32768) * 4294967296 + (i + 32768) * 65536 + (j + 32768);

/** celdas vecinas que se pisan caminando. Sirve a la búsqueda y a la vista del editor. */
export class Rejilla {
  constructor(M, x, y, z, r, alto, omite = null) {
    this.M = M; this.r = r; this.alto = alto; this.omite = omite; this.vistas = new Map();
    this.x = x; this.z = z; this.inicio = { i: 0, j: 0, x, y, z, k: clave(0, 0, y), g: 0, f: 0, de: null, fin: false, corrida: false };
    this.nodos = new Map([[this.inicio.k, this.inicio]]);
  }
  /** la celda (i, j) vista desde la altura y: su nodo o null */
  celda(i, j, y) {
    const v = clave(i, j, y), ya = this.vistas.get(v); if (ya !== undefined) return ya;
    const M = this.M; let x = this.x + i * CELDA, z = this.z + j * CELDA, s = M.piso(x, z, y, this.r, this.alto, this.omite), corrida = false;
    if (s !== s) { const c = M.corrido(x, z, y, this.r, this.alto, this.omite, CELDA * 0.62); if (c) { x = c.x; z = c.z; s = c.y; corrida = true; } }
    let n = null;
    if (s === s) { const k = clave(i, j, s); n = this.nodos.get(k); if (!n) this.nodos.set(k, n = { i, j, x, y: s, z, k, g: Infinity, f: 0, de: null, fin: false, corrida }); }
    this.vistas.set(v, n); return n;
  }
  /** llama a fn(vecina, distancia) con cada celda a la que se puede pasar desde n */
  vecinas(n, fn) {
    const M = this.M, L = [null, null, null, null];
    for (let q = 0; q < 8; q++) {
      const [a, b] = LADOS[q], v = this.celda(n.i + a, n.j + b, n.y); if (q < 4) L[q] = v; if (!v || v.fin) continue;
      // en diagonal junto a una esquina, o si la celda está corrida, o si hay que subir, se mira también lo que hay en medio
      if (n.corrida || v.corrida || v.y - n.y > 0.12 || (q > 3 && (!L[q - 4] || !L[(q - 3) % 4]))) { if (!M.recto(n.x, n.z, n.y, v.x, v.z, this.r, this.alto, this.omite) || Math.abs(M.y - v.y) > PASO) continue; }
      fn(v, n.corrida || v.corrida ? Math.hypot(v.x - n.x, v.z - n.z) : q > 3 ? CELDA * DIAG : CELDA);
    }
  }
}

class Busqueda extends Rejilla {
  constructor(M, de, a, r, alto, omite) {
    super(M, de.x, de.y, de.z, r, alto, omite);
    M.verAutos(); this.a = a.clone(); this.lista = [this.inicio]; this.n = 0; this.termino = false; this.llego = this.tope = false; this.camino = null;
    this.mejor = this.inicio; this.min = this.falta(this.inicio); this.inicio.f = this.min;
  }
  falta(n) { const x = Math.abs(n.x - this.a.x), z = Math.abs(n.z - this.a.z); return Math.max(x, z) + 0.4142 * Math.min(x, z) + Math.max(0, Math.abs(n.y - this.a.y) - 0.5); }
  mete(n) { const l = this.lista; let i = l.length; l.push(n); while (i) { const p = (i - 1) >> 1; if (l[p].f <= n.f) break; l[i] = l[p]; i = p; } l[i] = n; }
  saca() {
    const l = this.lista, r = l[0], u = l.pop(), N = l.length;
    if (N) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= N) break; if (c + 1 < N && l[c + 1].f < l[c].f) c++; if (l[c].f >= u.f) break; l[i] = l[c]; i = c; } l[i] = u; }
    return r;
  }
  /** mira hasta `n` celdas más; devuelve cuántas miró */
  avanza(n) {
    let q = 0;
    while (q < n && !this.termino) {
      if (!this.lista.length) { this.cierra(false); break; }
      const c = this.saca(); if (c.fin) continue; c.fin = true; q++;
      if (Math.abs(c.x - this.a.x) < CELDA * 0.75 && Math.abs(c.z - this.a.z) < CELDA * 0.75 && Math.abs(c.y - this.a.y) < 0.7) { this.mejor = c; this.cierra(true); break; }
      if (++this.n > TOPE) { this.tope = true; this.cierra(false); break; }
      this.vecinas(c, (v, d) => {
        const g = c.g + d; if (g >= v.g - 1e-6) return;
        const h = this.falta(v); v.g = g; v.de = c; v.f = g + h * 1.12; this.mete(v);
        if (h < this.min) { this.min = h; this.mejor = v; }
      });
    }
    return q;
  }
  cierra(si) {
    this.termino = true; this.llego = si; const l = []; for (let n = this.mejor; n; n = n.de) l.push(new THREE.Vector3(n.x, n.y, n.z)); l.reverse();
    if (si) l.push(this.a.clone()); this.camino = l; this.lista = this.vistas = this.nodos = null;
  }
}

// ======================= el guía de cada personaje =======================
export class Guia {
  constructor(C, r, alto, omite = null) {
    this.C = C; this.r = r - 0.02; this.alto = alto; this.omite = omite;
    this.x = this.z = this.y = 0; this.modo = 'recto'; this.pts = null; this.i = 0; this.parcial = false; this.t = 0; this.espera = 0; this.castigo = 1.5; this.edad = 0; this.directo = true; this.cuando = 0;
    this.para = new THREE.Vector3(Infinity, 0, 0); this.pide = null; this.turno = C.guias.size % 10; C.guias.add(this);
  }
  /** hacia dónde caminar ahora (x, z) para llegar a (x, y, z). false: no hay cómo acercarse más */
  hacia(pos, y0, x, y, z, dt, largo = 0) {
    const M = this.C.M, r = this.r, H = this.alto; this.t -= dt; this.espera -= dt; this.edad += dt; this.visto = this.C.cuadro; this.desde = pos;
    if (this.espera > 1.5 && this.C.cambios !== this.vio) this.espera = 1.5;   // algo se movió (quizá una puerta): vale la pena mirar antes
    this.vio = this.C.cambios;
    if (this.t <= 0) {
      this.t = this.edad < 0.1 ? 0.2 + this.turno * 0.02 : 0.3;   // cada uno revisa en su cuadro, no todos juntos
      const cambio = Math.hypot(x - this.para.x, z - this.para.z) + Math.abs(y - this.para.y) > 0.6;
      if (M.suelo(pos.x, pos.z, y0 + PASO, this.omite) === -Infinity) { this.olvida(); this.modo = 'recto'; this.directo = true; }   // sin suelo debajo no hay celdas: camina derecho
      // deja el camino solo si pasa derecho con holgura: si no, duda en cada esquina
      else if ((this.directo = M.recto(pos.x, pos.z, y0, x, z, r - 0.03, H, this.omite) && Math.abs(M.y - y) < 0.8) && (this.modo === 'recto' || M.recto(pos.x, pos.z, y0, x, z, r + 0.03, H, this.omite))) { this.olvida(); this.modo = 'recto'; this.castigo = 1.5; }
      else {
        const p = this.pts?.[this.i], sirve = p && M.recto(pos.x, pos.z, y0, p.x, p.z, r - 0.05, H, this.omite);
        if (!sirve && this.pts) { this.pts = null; this.espera = Math.min(this.espera, 0.2); }
        if (!this.pide && this.espera <= 0 && (!sirve || cambio || (this.edad > 4 && this.C.cambios !== this.cuando))) { this.cuando = this.C.cambios; this.pide = this.C.pedir(this, pos, y0, x, y, z); this.para.set(x, y, z); if (this.modo === 'recto') this.modo = 'busca'; }
      }
    }
    if (this.modo === 'recto') { this.x = x; this.z = z; return true; }
    if (this.pts) {
      const p = this.pts[this.i];
      if (Math.hypot(p.x - pos.x, p.z - pos.z) < Math.max(0.12, largo * 1.1)) { if (this.i + 1 < this.pts.length) this.i = this.lejos(pos, y0, this.i + 1); else { this.pts = null; if (!this.parcial) this.modo = 'recto'; } }
      if (this.pts) { this.x = this.pts[this.i].x; this.z = this.pts[this.i].z; return true; }
    }
    return false;
  }
  /** el punto más adelantado del camino al que se llega derecho: así no camina en zigzag */
  lejos(pos, y, i) {
    const l = this.pts, M = this.C.M;
    for (const s of [24, 16, 10, 6, 4, 2, 1]) { const j = Math.min(l.length - 1, i + s); if (j > i && M.recto(pos.x, pos.z, y, l[j].x, l[j].z, this.r, this.alto, this.omite) && Math.abs(M.y - l[j].y) < 0.6) return j; }
    return i;
  }
  /** camino completo de una vez, sin repartirlo entre cuadros (para el editor) */
  static camino(M, de, a, r, alto, omite) {
    const b = new Busqueda(M, de, a, r - 0.02, alto, omite); b.avanza(TOPE + 1);
    const G = { pts: b.camino, C: { M }, r: r - 0.02, alto, omite }, l = [b.camino[0]];
    for (let i = 0; i < b.camino.length - 1;) { const s = Guia.prototype.lejos.call(G, l[l.length - 1], l[l.length - 1].y, i); i = s > i ? s : i + 1; l.push(b.camino[i]); }
    return { pts: l, llego: b.llego, celdas: b.n };
  }
  listo(b, pos, y0) {
    this.pide = null; this.edad = 0; this.parcial = !b.llego;
    this.modo = b.llego ? 'camino' : 'sin'; this.pts = b.camino.length > 1 ? b.camino : null; this.i = 0; if (this.pts) this.i = this.lejos(pos, y0, 1);
    if (!b.llego && b.min > b.falta(b.inicio) - 1) this.pts = null;   // no gana nada con moverse: así no va y viene entre dos rincones
    if (b.llego) this.castigo = 1.5; else { this.espera = this.castigo; this.castigo = Math.min(12, this.castigo * 2); if (b.tope) this.C.avisarTope(); }
  }
  /** el cuerpo no avanza aunque el camino parecía libre: buscar otro */
  falla() { this.pts = null; this.modo = 'busca'; this.t = 0; this.edad = 9; }
  olvida() { this.pts = null; if (this.pide) { this.pide.nula = true; this.pide = null; } }
  suelta() { this.olvida(); this.C.guias.delete(this); }
}

// ======================= la partida =======================
const NO_ANDAN = ['luz', 'trigger', 'mapa', 'terreno', 'vida', 'mision', 'spawn'];

export class Caminos {
  constructor(P) { this.P = P; this._M = null; this.cola = []; this.guias = new Set(); this.viajes = new Map(); this.cuadro = 0; this.celdas = 0; this.cambios = 0; }
  /** se arma la primera vez que alguien lo necesita */
  get M() { return this._M ||= new Mundo(this.P); }
  movio(b) { this._M?.movio(b); this.cambios++; }
  pedir(guia, pos, y, x, y1, z) { const q = { guia, pos, de: new THREE.Vector3(pos.x, y, pos.z), a: new THREE.Vector3(x, y1, z), b: null, nula: false }; this.cola.push(q); return q; }
  /** dónde está parado el jugador, corrido de la pared si hace falta (así saltar o pegarse a un muro no cambia el camino) */
  jugador(r, alto) {
    const P = this.P, M = this.M, p = P.pos, j = this._j ||= new THREE.Vector3(), s = M.suelo(p.x, p.z, p.y + PASO); j.set(p.x, s < p.y - 4 ? p.y : s, p.z);
    if (M.tapado(j.x, j.z, j.y, r - 0.02, alto)) { const c = M.corrido(j.x, j.z, j.y, r - 0.02, alto, null, 0.6); if (c) j.set(c.x, c.y, c.z); }
    return j;
  }
  avisarTope() { if (this._av) return; this._av = true; this.P.app.console?.log?.(`⚠ Caminos: un recorrido es demasiado largo o enredado (más de ${TOPE} celdas). El personaje llega hasta lo más cerca que encontró.`, 'warn'); }
  update(dt) {
    this.cuadro++; let n = TANDA; this.celdas = 0; if (!this.cola.length && !this.viajes.size) return;
    const t0 = performance.now();
    while (n > 0 && this.cola.length && performance.now() - t0 < MS) {
      const q = this.cola[0], G = q.guia; if (q.nula) { this.cola.shift(); continue; }
      q.b ||= new Busqueda(this.M, q.de, q.a, G.r, G.alto, G.omite);
      const h = q.b.avanza(Math.min(n, 20)); n -= Math.max(1, h); this.celdas += h;
      if (q.b.termino) { this.cola.shift(); G.listo(q.b, q.pos, q.de.y); }
    }
    for (const v of this.viajes.values()) if (!v.n && !v.quieto) this.paso(v, dt);   // los NPC avanzan en su propio turno
  }

  // ---------------- bloque "Ir a" ----------------
  /** a: un objeto, el jugador o un punto [x, y, z] */
  ir(g, a, vel, llega) {
    const d = g.userData.entity, P = this.P, n = d.type === 'npc' ? g.userData.rt : null;
    if (NO_ANDAN.includes(d.type)) return this.aviso(`"${d.name}" no puede caminar.`);
    if (!a || a === g) return this.aviso(`el bloque "Ir a" de "${d.name}" no dice a dónde.`);
    const punto = Array.isArray(a), ya = this.viajes.get(g);
    if (ya && !ya.quieto && !ya.fin && (punto ? ya.punto && ya.punto.distanceTo(_p.fromArray(a)) < 0.05 : ya.a === a) && (!n || n.estado === 'va')) { ya.vel = Math.max(0, vel); ya.llega = llega; return; }   // ya va para allá
    ya?.guia.suelta();
    let r = 0.32, alto = 1.7, pie = 0;
    if (d.type === 'enemigo') { r = 0.4; alto = 1.6; }
    else if (!n) { const b = new THREE.Box3().setFromObject(g); if (!b.isEmpty()) { r = clamp(Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2, 0.25, 1.2); alto = clamp(b.max.y - b.min.y, 0.6, 3); pie = g.position.y - b.min.y; } }
    const v = { g, n, a: punto ? null : a, punto: punto ? new THREE.Vector3().fromArray(a) : null, vel: Math.max(0, vel), llega: Math.max(0.1, llega), guia: new Guia(this, r, alto, n || d.type === 'enemigo' ? null : g), r, alto, pie,
      meta: null, visto: new THREE.Vector3(Infinity, 0, 0), t: 0, atasco: 0, fallos: 0, sin: 0, quieto: false, fin: false };
    this.viajes.set(g, v); P.rutas.parar(g); n?.ir('va');
  }
  aviso(t) { (this._dichos ||= new Set()).has(t) || (this._dichos.add(t), this.P.app.console?.log?.('⚠ Lógica: ' + t, 'warn')); }
  parar(g) { const v = this.viajes.get(g); if (!v) return; v.quieto = true; v.guia.olvida(); if (v.n?.estado === 'va') v.n.ir('quieto'); }
  /** devuelve true si había un viaje detenido que seguir */
  seguir(g) { const v = this.viajes.get(g); if (!v) return false; if (v.quieto || v.n && v.n.estado !== 'va') { v.quieto = false; v.sin = v.atasco = v.fallos = 0; v.n?.ir('va'); } return true; }
  terminar(v, evento) {
    v.fin = true; v.guia.suelta(); this.viajes.delete(v.g); if (v.n?.estado === 'va') v.n.ir('quieto');
    v.g.userData.viaje = { a: v.a, punto: (v.punto || v.meta || v.g.position).clone() }; this.P.events.trigger(v.g, evento);
  }
  /** un paso del NPC (lo pide npcs.js cuando su estado es "va") */
  pasoNpc(n, dt) { const v = this.viajes.get(n.g); if (v && !v.quieto) this.paso(v, dt); else n.ir('quieto'); }
  paso(v, dt) {
    const P = this.P, g = v.g, e = g.userData.entity.type === 'enemigo' ? g.userData.rt : null;
    if (g.userData.hidden || (!g.visible && !g.userData.fondo) || (e && !e.sm.is('idle'))) return;   // si te persigue, el viaje espera
    const o = v.a, q = v.punto || (o === JUGADOR ? P.pos : o.position);
    if (o && o !== JUGADOR && o.userData.hidden) return this.terminar(v, 'ir_no');
    if ((v.t -= dt) <= 0 && (!v.meta || q.distanceToSquared(v.visto) > 0.16 || v.sin > 0)) {
      v.t = 0.25; v.visto.copy(q); let medio = 0;
      if (o && o !== JUGADOR) { const b = o.userData.caja ||= new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); medio = isFinite(b.x) ? Math.max(b.x, b.z, 0) / 2 : 0; }
      v.meta = this.M.libre(q.x, q.y, q.z, v.guia.r, v.alto, o && o !== JUGADOR ? o : null, medio, g.position);
      if (!v.meta) { if ((v.sin += 0.25) > 1) this.terminar(v, 'ir_no'); return; }
    }
    if (!v.meta) return;
    const L = v.vel * dt, pie = g.position.y - v.pie, m = v.meta, G = v.guia, hay = G.hacia(g.position, pie, m.x, m.y, m.z, dt, L), dm = Math.hypot(m.x - g.position.x, m.z - g.position.z), dq = Math.hypot(q.x - g.position.x, q.z - g.position.z);
    if (G.directo && Math.abs(m.y - pie) < 0.9 && (dq <= v.llega || dm <= Math.max(0.1, L))) return this.terminar(v, 'ir_llega');
    if (!hay) { if (G.modo === 'sin') this.terminar(v, 'ir_no'); return; }
    if (G.modo === 'sin') return this.terminar(v, 'ir_no');
    const dx = G.x - g.position.x, dz = G.z - g.position.z; let bien;
    if (v.n) { v.n.vel = v.vel; bien = v.n.andar(dx, dz, dt); }
    else if (e) bien = pasoEnemigo(P, g, dx, dz, L, dt);
    else bien = this.pasoLibre(v, dx, dz, L, dt);
    v.atasco = bien ? 0 : v.atasco + dt; v.fallos = Math.max(0, v.fallos - dt * 0.15);
    if (v.vel > 0 && (v.t3 = (v.t3 || 0) + dt) > 3) {   // da vueltas sin avanzar (alguien tapa el paso): buscar de nuevo
      v.t3 = 0; if (v.de3 && v.de3.distanceTo(g.position) < Math.min(0.5, v.vel * 0.6)) v.atasco = 9; (v.de3 ||= new THREE.Vector3()).copy(g.position);
    }
    if (v.atasco > 1) { v.atasco = 0; G.falla(); if (++v.fallos > 3) this.terminar(v, 'ir_no'); }
  }
  /** autos, modelos y figuras: van por el camino sin empujarse contra su propia caja */
  pasoLibre(v, dx, dz, L, dt) {
    const g = v.g, d = Math.hypot(dx, dz); if (d < 1e-4 || !L) return true;
    const k = Math.min(1, L / d), x = g.position.x + dx * k, z = g.position.z + dz * k, y = g.position.y - v.pie, s = this.M.piso(x, z, y, Math.max(0.1, v.guia.r - 0.06), v.alto, g);
    g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-6 * dt));
    if (s !== s) return false;
    g.position.set(x, s + v.pie, z); if (g.userData.rt?.K) g.userData.rt.yaw = g.rotation.y; g.userData.moved = true; return true;
  }
  /** hacia dónde huir: de 12 direcciones, la que deja más lejos al que asusta sin toparse con una pared */
  salida(pos, y, r, alto, de) {
    const M = this.M; let mejor = -Infinity, bx = pos.x, bz = pos.z;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let h = y, l = 0;
      while (l < 5) { const q = M.piso(pos.x + c * (l + 0.5), pos.z + s * (l + 0.5), h, r - 0.02, alto); if (q !== q) break; h = q; l += 0.5; }
      if (!l) continue;
      const x = pos.x + c * l, z = pos.z + s * l, dx = pos.x - de.x, dz = pos.z - de.z, t = clamp(-(dx * c + dz * s), 0, l), pasa = Math.hypot(dx + c * t, dz + s * t);   // qué tan cerca del jugador pasaría
      const nota = Math.hypot(x - de.x, z - de.z) + Math.min(pasa, 2) * 1.5; if (nota > mejor) { mejor = nota; bx = x; bz = z; }
    }
    return mejor > -Infinity ? [bx, bz] : null;
  }
}

/** un paso de enemigo hacia (dx, dz), chocando con las paredes. Devuelve false si casi no avanzó */
export function pasoEnemigo(P, g, dx, dz, L, dt) {
  const d = Math.hypot(dx, dz); if (d < 1e-4 || !L) return true;
  const y = g.position.y, k = Math.min(1, L / d), p = _p.set(g.position.x + dx * k, y, g.position.z + dz * k), x0 = g.position.x, z0 = g.position.z;
  g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-6 * dt));
  P.collide(p, 0.4, y, 1.6); const x = p.x, z = p.z, gy = P.groundAt(x, z, 0.25, y + PASO);
  g.position.set(x, gy > -Infinity ? gy : y, z); g.userData.moved = true;
  return Math.hypot(x - x0, z - z0) > Math.min(L, d) * 0.3;
}

// ======================= dibujo =======================
const VERDE = [0.35, 1, 0.45], ROJO = [1, 0.35, 0.3], SEG = 1500;
/** líneas del recorrido de cada personaje mientras se juega (Juego › Ver caminos al jugar) */
export class VerCaminos {
  constructor(P) {
    this.P = P; this.t = 0; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEG * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SEG * 6), 3)); g.setDrawRange(0, 0);
    this.o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, fog: false, toneMapped: false })); this.o.frustumCulled = false; this.o.renderOrder = 50; this.o.userData.editorOnly = true;
    P.app.engine.scene.add(this.o);
  }
  update(dt) {
    if ((this.t -= dt) > 0) return; this.t = 0.1;
    const g = this.o.geometry, a = g.attributes.position.array, c = g.attributes.color.array, C = this.P.caminos; let n = 0;
    const linea = (x0, y0, z0, x1, y1, z1, col) => { if (n >= SEG) return; a.set([x0, y0 + 0.15, z0, x1, y1 + 0.15, z1], n * 6); c.set(col, n * 6); c.set(col, n * 6 + 3); n++; };
    for (const G of C.guias) {
      if (!G.desde || C.cuadro - G.visto > 2) continue; const p = G.desde, col = G.modo === 'sin' ? ROJO : VERDE; let x = p.x, y = p.y, z = p.z;
      if (G.pts) for (let i = G.i; i < G.pts.length; i++) { const q = G.pts[i]; linea(x, y, z, q.x, q.y, q.z, col); x = q.x; y = q.y; z = q.z; }
      else if (G.modo === 'recto') linea(x, y, z, G.x, y, G.z, col);
      else { linea(x - 0.3, y, z - 0.3, x + 0.3, y, z + 0.3, col); linea(x - 0.3, y, z + 0.3, x + 0.3, y, z - 0.3, col); }
    }
    g.setDrawRange(0, n * 2); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
  }
  dispose() { this.o.removeFromParent(); this.o.geometry.dispose(); this.o.material.dispose(); }
}
