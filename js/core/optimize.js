// Nextco Engine — técnicas de optimización para celulares
// Reúne en un solo lugar lo que se decide CADA CUADRO: qué se dibuja, con cuánto
// detalle y a qué resolución. El precálculo (oclusión, carteles, luz horneada)
// vive en core/bake.js y aquí solo se consume.
import * as THREE from 'three';
import { assets } from './assets.js';

// Valores por omisión: todo apagado salvo lo que ya hacía el motor, para que un
// proyecto viejo se vea igual hasta que su autor encienda las técnicas.
export const PERF_DEFAULTS = {
  preset: 'pc',
  backface: 'auto',        // auto (respeta el material) | una (fuerza una cara) | ambas (dibuja las dos)
  frustum: true,           // descarte por campo de visión
  occlusion: false,        // usa la cuadrícula horneada
  cell: 8,                 // tamaño de celda de esa cuadrícula, en metros
  lod: false,              // niveles de detalle por distancia
  lodNear: 0.45, lodFar: 0.7,   // fracciones de la distancia de dibujo
  impostor: false,         // cartel con textura como último nivel
  cullPx: 0,               // oculta lo que mida menos de N píxeles en pantalla (0 = no)
  maxLights: 0,            // luces encendidas a la vez (0 = sin tope)
  maxShadow: 0,            // de esas, cuántas proyectan sombra (0 = sin tope)
  adaptive: false,         // resolución adaptativa
  adaptiveFps: 30,         // cuadros por segundo a sostener
  adaptiveMin: 0.5,        // resolución mínima como fracción de la nominal
  maxFps: 0,               // tope de cuadros al jugar (0 = libre)
  vertexLight: false,      // usar la luz horneada en los vértices
};

// Un toque y queda configurado para su destino.
export const PERF_PRESETS = {
  pc: { label: 'PC / gama alta', v: { backface: 'auto', frustum: true, occlusion: false, lod: false, impostor: false, cullPx: 0, maxLights: 0, maxShadow: 0, adaptive: false, maxFps: 0, vertexLight: false } },
  android: { label: 'Android (recomendado)', v: { backface: 'una', frustum: true, occlusion: true, lod: true, lodNear: 0.45, lodFar: 0.7, impostor: true, cullPx: 8, maxLights: 6, maxShadow: 1, adaptive: true, adaptiveFps: 30, adaptiveMin: 0.5, maxFps: 60, vertexLight: true } },
  android_bajo: { label: 'Android de gama baja', v: { backface: 'una', frustum: true, occlusion: true, lod: true, lodNear: 0.3, lodFar: 0.55, impostor: true, cullPx: 14, maxLights: 3, maxShadow: 0, adaptive: true, adaptiveFps: 30, adaptiveMin: 0.4, maxFps: 30, vertexLight: true } },
};

export function normalizePerf(p) {
  const out = { ...PERF_DEFAULTS, ...(p || {}) };
  out.lodNear = Math.min(0.9, Math.max(0.05, +out.lodNear || 0.45));
  out.lodFar = Math.min(0.95, Math.max(out.lodNear + 0.05, +out.lodFar || 0.7));
  out.adaptiveMin = Math.min(1, Math.max(0.25, +out.adaptiveMin || 0.5));
  out.cell = Math.min(25, Math.max(3, +out.cell || 8));
  out.cullPx = Math.min(40, Math.max(0, +out.cullPx || 0));
  return out;
}

// Tipos que se mueven o que el juego controla: nunca se simplifican ni se
// agrupan, porque su posición o su forma cambia mientras se juega.
export const MOVIBLES = ['enemigo', 'npc', 'objeto', 'pickup', 'particulas', 'sprite', 'video', 'spawn', 'vehiculo', 'vida', 'mision'];

export function esEstatico(d) {
  if (!d || MOVIBLES.includes(d.type)) return false;
  if (d.physics?.enabled || d.fsm?.enabled || d.particles) return false;
  if (d.animator?.clips?.length) return false;
  return true;
}

// ---------------------------------------------------------------- simplificar
// Agrupación de vértices: se redondean las posiciones a una cuadrícula, los
// vértices que caen en la misma celda se funden en uno y los triángulos que
// quedan con dos esquinas repetidas se descartan. Es tosco de cerca y perfecto
// de lejos, que es justo donde se usa. Respeta los grupos de material.
export function simplifyGeometry(geo, cell) {
  const pos = geo.getAttribute('position');
  if (!pos || !(cell > 0)) return null;
  const nor = geo.getAttribute('normal'), uv = geo.getAttribute('uv'), col = geo.getAttribute('color');
  const idx = geo.getIndex();
  const tri = idx ? idx.count : pos.count;
  if (tri < 12) return null;

  const mapa = new Map();
  const dest = new Int32Array(pos.count).fill(-1);
  const P = [], N = [], U = [], C = [], W = [];
  const clave = (i) => `${Math.round(pos.getX(i) / cell)},${Math.round(pos.getY(i) / cell)},${Math.round(pos.getZ(i) / cell)}`;
  const juntar = (i) => {
    if (dest[i] >= 0) return dest[i];
    const k = clave(i);
    let j = mapa.get(k);
    if (j === undefined) {
      j = W.length; mapa.set(k, j);
      P.push(0, 0, 0); W.push(0);
      if (nor) N.push(0, 0, 0);
      if (uv) U.push(0, 0);
      if (col) C.push(0, 0, 0);
    }
    P[j * 3] += pos.getX(i); P[j * 3 + 1] += pos.getY(i); P[j * 3 + 2] += pos.getZ(i);
    if (nor) { N[j * 3] += nor.getX(i); N[j * 3 + 1] += nor.getY(i); N[j * 3 + 2] += nor.getZ(i); }
    if (uv) { U[j * 2] += uv.getX(i); U[j * 2 + 1] += uv.getY(i); }
    if (col) { C[j * 3] += col.getX(i); C[j * 3 + 1] += col.getY(i); C[j * 3 + 2] += col.getZ(i); }
    W[j]++;
    dest[i] = j;
    return j;
  };

  const grupos = geo.groups.length ? geo.groups : [{ start: 0, count: tri, materialIndex: 0 }];
  const indices = [], nuevos = [];
  for (const g of grupos) {
    const desde = indices.length;
    const fin = Math.min(g.start + g.count, tri);
    for (let t = g.start; t + 2 < fin; t += 3) {
      const a = juntar(idx ? idx.getX(t) : t), b = juntar(idx ? idx.getX(t + 1) : t + 1), c = juntar(idx ? idx.getX(t + 2) : t + 2);
      if (a === b || b === c || a === c) continue;   // triángulo aplastado: fuera
      indices.push(a, b, c);
    }
    if (indices.length > desde) nuevos.push({ start: desde, count: indices.length - desde, materialIndex: g.materialIndex || 0 });
  }
  if (!indices.length || indices.length >= tri * 0.92) return null;   // no valió la pena

  const out = new THREE.BufferGeometry();
  const vp = new Float32Array(W.length * 3);
  for (let j = 0; j < W.length; j++) { const w = W[j] || 1; vp[j * 3] = P[j * 3] / w; vp[j * 3 + 1] = P[j * 3 + 1] / w; vp[j * 3 + 2] = P[j * 3 + 2] / w; }
  out.setAttribute('position', new THREE.BufferAttribute(vp, 3));
  if (nor) {
    const vn = new Float32Array(W.length * 3);
    for (let j = 0; j < W.length; j++) {
      const x = N[j * 3], y = N[j * 3 + 1], z = N[j * 3 + 2], L = Math.hypot(x, y, z) || 1;
      vn[j * 3] = x / L; vn[j * 3 + 1] = y / L; vn[j * 3 + 2] = z / L;
    }
    out.setAttribute('normal', new THREE.BufferAttribute(vn, 3));
  }
  if (uv) {
    const vu = new Float32Array(W.length * 2);
    for (let j = 0; j < W.length; j++) { const w = W[j] || 1; vu[j * 2] = U[j * 2] / w; vu[j * 2 + 1] = U[j * 2 + 1] / w; }
    out.setAttribute('uv', new THREE.BufferAttribute(vu, 2));
  }
  if (col) {
    const vc = new Float32Array(W.length * 3);
    for (let j = 0; j < W.length; j++) { const w = W[j] || 1; vc[j * 3] = C[j * 3] / w; vc[j * 3 + 1] = C[j * 3 + 1] / w; vc[j * 3 + 2] = C[j * 3 + 2] / w; }
    out.setAttribute('color', new THREE.BufferAttribute(vc, 3));
  }
  out.setIndex(indices);
  for (const g of nuevos) out.addGroup(g.start, g.count, g.materialIndex);
  if (!nor) out.computeVertexNormals();
  out.computeBoundingSphere(); out.computeBoundingBox();
  out.userData.simplificada = true;
  return out;
}

export function contarTris(o) {
  let n = 0;
  o.traverse((m) => { if (m.isMesh && m.geometry) { const g = m.geometry, i = g.getIndex(); n += (i ? i.count : (g.getAttribute('position')?.count || 0)) / 3; } });
  return Math.round(n);
}

// ---------------------------------------------------------------- optimizador
export class Optimizer {
  constructor(app) {
    this.app = app;
    this.p = normalizePerf(app.settings.perf);
    this.items = [];          // { g, d, mallas:[], r, centro, lod:[geo0,geo1], cartel, nivel }
    this.luces = [];
    this.lados = [];          // materiales tocados por el descarte de caras traseras
    this.pvs = null;
    this.visibles = null;     // Set de ids que la cuadrícula deja ver, o null
    this.celdaActual = -1;
    this.cuadro = 0;
    this.prNominal = 1;
    this.prFactor = 1;
    this.fpsAcc = 0; this.fpsN = 0;
    this.stats = { lod: 0, ocultos: 0, cartel: 0, celda: '—', pr: 1, luces: 0 };
    this._v = new THREE.Vector3();
  }

  // ------------------------------------------------------------------ arranque
  async init(root, camera) {
    const p = this.p, app = this.app;
    this.root = root; this.camera = camera;
    this.prNominal = app.engine.renderer.getPixelRatio();
    app.engine.setResFactor(1);

    for (const g of root.children) {
      const d = g.userData.entity;
      if (!d) continue;
      if (d.type === 'luz') { this.luces.push(g); continue; }
      if (!esEstatico(d)) continue;
      const mallas = [];
      g.traverse((m) => { if (m.isMesh && !m.userData.editorOnly) mallas.push(m); });
      if (!mallas.length) continue;
      const caja = new THREE.Box3().setFromObject(g);
      if (caja.isEmpty()) continue;
      const centro = caja.getCenter(new THREE.Vector3());
      const r = Math.max(0.05, caja.getSize(new THREE.Vector3()).length() / 2);
      this.items.push({ g, d, mallas, r, centro, nivel: 0, lod: null, cartel: null, tris: contarTris(g) });
    }

    this.aplicarCaras();
    this.aplicarFrustum();
    if (p.occlusion) this.cargarPVS();
    if (p.impostor) await this.cargarCarteles();
    if (p.vertexLight) this.aplicarLuzHorneada();
    if (p.maxFps > 0) this.app.engine.setFrameCap(p.maxFps);
    return this;
  }

  // 1 · descarte de caras traseras -------------------------------------------
  // Dibujar las dos caras duplica el trabajo del procesador gráfico en cada
  // polígono. "una" fuerza una sola cara en todo lo que sea opaco; lo recortado
  // (hojas, rejas, vidrios) se deja como está o se ve hueco.
  aplicarCaras() {
    const modo = this.p.backface;
    if (modo === 'auto') return;
    const lado = modo === 'ambas' ? THREE.DoubleSide : THREE.FrontSide;
    const visto = new Set();
    this.root.traverse((m) => {
      if (!m.isMesh || m.userData.editorOnly) return;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) {
        if (!mat || visto.has(mat.uuid)) continue;
        visto.add(mat.uuid);
        // un material recortado o transparente necesita sus dos caras
        if (modo === 'una' && (mat.transparent || mat.alphaTest > 0)) continue;
        this.lados.push([mat, mat.side]);
        mat.side = lado;
        mat.needsUpdate = true;
      }
    });
  }

  // 3 · descarte por campo de visión -----------------------------------------
  // Lo hace la biblioteca de render por cada malla, pero solo si la malla tiene
  // su esfera envolvente calculada; las mallas editables se arman a mano y a
  // veces no la tienen, así que aquí se asegura.
  aplicarFrustum() {
    const on = this.p.frustum !== false;
    this.root.traverse((m) => {
      if (!m.isMesh) return;
      m.frustumCulled = on;
      if (on && m.geometry && !m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    });
  }

  // 2 · oclusión por cuadrícula ----------------------------------------------
  cargarPVS() {
    const b = this.app.currentScene()?.bake?.pvs;
    if (!b || !b.celdas || !b.ids?.length) return;
    this.pvs = b;
  }

  celdaDe(pos) {
    const b = this.pvs;
    const ix = Math.floor((pos.x - b.min[0]) / b.cell);
    const iy = Math.floor((pos.y - b.min[1]) / b.cell);
    const iz = Math.floor((pos.z - b.min[2]) / b.cell);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= b.dims[0] || iy >= b.dims[1] || iz >= b.dims[2]) return -1;
    return (iy * b.dims[2] + iz) * b.dims[0] + ix;
  }

  // Se suma lo que ven las seis celdas pegadas: cuesta unos pocos objetos de
  // más y evita el único error que importa, esconder algo que sí se ve.
  listaConVecinas(c) {
    const b = this.pvs, [nx, ny, nz] = b.dims;
    const ix = c % nx, resto = (c - ix) / nx, iz = resto % nz, iy = (resto - iz) / nz;
    const out = new Set();
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const x = ix + dx, y = iy + dy, z = iz + dz;
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
      const lista = b.celdas[(y * nz + z) * nx + x];
      if (lista) for (const i of lista) out.add(b.ids[i]);
    }
    return out.size ? out : null;
  }

  // 5 · carteles --------------------------------------------------------------
  async cargarCarteles() {
    const imp = this.app.currentScene()?.bake?.imp;
    if (!imp) return;
    for (const it of this.items) {
      const ref = imp[it.d.id];
      if (!ref) continue;
      const tex = await assets.texture(String(ref).replace(/^img:/, '')).catch(() => null);
      if (tex) { const t = tex.clone(); t.needsUpdate = true; it.cartelTex = t; }
    }
  }

  // 6 · luz horneada en los vértices -----------------------------------------
  // La luz estática deja de calcularse en cada cuadro: queda guardada como color
  // por vértice y el material solo la multiplica.
  aplicarLuzHorneada() {
    const vl = this.app.currentScene()?.bake?.vlight;
    if (!vl) return;
    let n = 0;
    this.luzTocadas = [];
    for (const it of this.items) {
      const datos = vl[it.d.id];
      if (!datos) continue;
      const bytes = b64aBytes(datos);
      if (!bytes) continue;
      let off = 0;
      for (const m of it.mallas) {
        const cuenta = m.geometry.getAttribute('position')?.count || 0;
        if (!cuenta || bytes.length < (off + cuenta) * 3) { off += cuenta; continue; }
        const arr = new Float32Array(cuenta * 3);
        for (let i = 0; i < cuenta * 3; i++) arr[i] = (bytes[off * 3 + i] / 255) ** 2.2;
        off += cuenta;
        m.geometry.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        // Los materiales se comparten por id entre muchos objetos. Encender
        // vertexColors en el material compartido dejaría SIN color por vértice a
        // todas las otras mallas que lo usan, y una malla sin ese atributo se
        // dibuja en blanco. Por eso aquí cada malla recibe su propia copia.
        const copia = (mat) => { const c = mat.clone(); c.vertexColors = true; c.userData = { ...mat.userData, copiaLuz: true }; return c; };
        this.luzTocadas.push([m, m.material, m.geometry]);
        m.material = Array.isArray(m.material) ? m.material.map(copia) : copia(m.material);
        n++;
      }
    }
    this.stats.horneadas = n;
  }

  // ------------------------------------------------------------------ cada cuadro
  update(dt) {
    const p = this.p, cam = this.camera;
    // los tirones sueltos (cargar algo, hornear una cámara fija) no cuentan:
    // miden el momento, no el ritmo que el celular puede sostener
    if (dt < 0.08) { this.fpsAcc += dt; this.fpsN++; }
    if (p.adaptive) this.resolucionAdaptativa();

    // con cámara fija el fondo estático ya está horneado en una imagen: no hay
    // nada que ocultar ni que simplificar, y tocarlo pelearía con ese horneado
    if (this.app.play?.fixed?.active) return;

    // los carteles miran a la cámara en el eje vertical, como cualquier plano billboard
    if (this.carteles) for (const q of this.carteles) {
      if (!q.visible) continue;
      q.getWorldPosition(this._v);
      q.rotation.y = Math.atan2(cam.position.x - this._v.x, cam.position.z - this._v.z) - this.giroPadre(q);
    }

    if ((this.cuadro++ % 3) !== 0) return;   // 20 veces por segundo alcanza y sobra
    const lejos = Math.max(50, this.app.settings.drawDistance || 600);
    const alto = this.app.engine.renderer.domElement.height || 720;
    const fovR = (cam.fov * Math.PI) / 180;

    // oclusión: ¿en qué celda estoy?
    if (p.occlusion && this.pvs) {
      const c = this.celdaDe(cam.position);
      if (c !== this.celdaActual) {
        this.celdaActual = c;
        this.visibles = c >= 0 ? this.listaConVecinas(c) : null;
        this.stats.celda = c >= 0 ? String(c) : 'fuera';
      }
    } else { this.visibles = null; this.stats.celda = '—'; }

    let nLod = 0, nOcultos = 0, nCartel = 0;
    const dNear = lejos * p.lodNear, dFar = lejos * p.lodFar;

    for (const it of this.items) {
      if (it.d.visible === false) continue;
      const dist = this._v.copy(it.centro).distanceTo(cam.position);

      // ¿la cuadrícula dice que desde aquí no se ve?
      if (this.visibles && !this.visibles.has(it.d.id) && dist > this.pvs.cell * 1.5) {
        if (it.g.visible) { it.g.visible = false; it.ocultoPorNos = true; }
        nOcultos++; continue;
      }

      // ¿mide menos que un puñado de píxeles?
      if (p.cullPx > 0) {
        const px = (it.r / Math.max(0.1, dist)) * (alto / (2 * Math.tan(fovR / 2))) * 2;
        if (px < p.cullPx) {
          if (it.g.visible) { it.g.visible = false; it.ocultoPorNos = true; }
          nOcultos++; continue;
        }
      }

      if (it.ocultoPorNos) { it.g.visible = true; it.ocultoPorNos = false; }

      // 4 y 5 · nivel de detalle
      if (p.lod) {
        const quiere = dist < dNear ? 0 : dist < dFar ? 1 : (it.cartelTex && p.impostor ? 3 : 2);
        if (quiere !== it.nivel) this.ponerNivel(it, quiere);
      }
      if (it.nivel === 1 || it.nivel === 2) nLod++;
      if (it.nivel === 3) nCartel++;
    }

    this.stats.lod = nLod; this.stats.ocultos = nOcultos; this.stats.cartel = nCartel;
    if (p.maxLights > 0 || p.maxShadow > 0) this.limitarLuces(cam);
  }

  // Cambia la malla por su versión simplificada, o por el cartel.
  ponerNivel(it, nivel) {
    if (!it.lod) {
      it.lod = it.mallas.map((m) => {
        const g = m.geometry;
        if (!g || g.userData.shared) return [g, null, null];
        const r = g.boundingSphere?.radius || (g.computeBoundingSphere(), g.boundingSphere?.radius) || 1;
        return [g, simplifyGeometry(g, r * 0.06), simplifyGeometry(g, r * 0.2)];
      });
    }
    if (nivel === 3 && it.cartelTex) {
      if (!it.cartel) it.cartel = this.hacerCartel(it);
      if (it.cartel) {
        for (const m of it.mallas) m.visible = false;
        it.cartel.visible = true;
        it.nivel = 3; return;
      }
      nivel = 2;
    }
    if (it.cartel) it.cartel.visible = false;
    it.mallas.forEach((m, i) => {
      m.visible = true;
      const alt = it.lod[i]?.[Math.min(nivel, 2)] || it.lod[i]?.[0];
      if (alt && m.geometry !== alt) m.geometry = alt;
    });
    it.nivel = nivel;
  }

  hacerCartel(it) {
    const tex = it.cartelTex;
    if (!tex) return null;
    const caja = new THREE.Box3().setFromObject(it.g);
    const t = caja.getSize(new THREE.Vector3());
    const q = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(t.x, t.z), t.y),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, depthWrite: true, side: THREE.DoubleSide, fog: true }));
    q.userData.cartel = true;
    q.position.copy(it.g.worldToLocal(caja.getCenter(new THREE.Vector3())));
    it.g.add(q);
    // mira a la cámara solo en el eje vertical
    this.carteles ||= [];
    this.carteles.push(q);
    return q;
  }

  giroPadre(q) {
    let y = 0, o = q.parent;
    while (o) { y += o.rotation.y; o = o.parent; }
    return y;
  }

  // Topes de luces: se encienden las más cercanas y el resto se apaga. Cada luz
  // con sombra son seis vistas extra del mundo, así que el tope de sombras es el
  // que más se nota en un celular.
  limitarLuces(cam) {
    const p = this.p;
    const vivas = this.luces.filter(g => g.userData.entity.visible !== false);
    const orden = vivas.map(g => ({ g, d: g.position.distanceTo(cam.position) })).sort((a, b) => a.d - b.d);
    let n = 0;
    for (const { g } of orden) {
      const dentro = p.maxLights <= 0 || n < p.maxLights;
      g.traverse((o) => {
        if (o.isLight) {
          if (o.userData.i0 === undefined) { o.userData.i0 = o.intensity; o.userData.s0 = o.castShadow; }
          o.intensity = dentro ? o.userData.i0 : 0;
          o.castShadow = dentro && (p.maxShadow <= 0 ? !!o.userData.s0 : n < p.maxShadow && !!o.userData.s0);
        }
      });
      if (dentro) n++;
    }
    this.stats.luces = n;
  }

  // Resolución adaptativa: si no se sostienen los cuadros pedidos se baja la
  // resolución de a poco, y se sube de vuelta cuando sobra holgura.
  resolucionAdaptativa() {
    if (this.fpsAcc < 1 || this.fpsN < 10) return;
    const fps = this.fpsN / this.fpsAcc;
    this.fpsAcc = 0; this.fpsN = 0;
    const meta = this.p.adaptiveFps, min = this.p.adaptiveMin;
    let f = this.prFactor;
    if (fps < meta * 0.92) f = Math.max(min, f - 0.1);
    else if (fps > meta * 1.15 && f < 1) f = Math.min(1, f + 0.1);
    if (Math.abs(f - this.prFactor) > 0.001) {
      this.prFactor = f;
      this.app.engine.setResFactor(f);
    }
    this.stats.pr = +(this.app.engine.renderer.getPixelRatio()).toFixed(2);
    this.stats.fps = Math.round(fps);
  }

  dispose() {
    for (const [mat, lado] of this.lados) { if (mat) { mat.side = lado; mat.needsUpdate = true; } }
    this.lados = [];
    for (const it of this.items) {
      if (it.ocultoPorNos) { it.g.visible = true; it.ocultoPorNos = false; }
      if (it.lod) {
        it.mallas.forEach((m, i) => { m.visible = true; const o = it.lod[i]?.[0]; if (o && m.geometry !== o) m.geometry = o; });
        for (const trio of it.lod) for (const g of trio.slice(1)) g?.dispose();
      }
      if (it.cartel) { it.cartel.geometry.dispose(); it.cartel.material.dispose(); it.cartel.parent?.remove(it.cartel); }
    }
    // devolver los materiales originales y quitar el color por vértice: si esto
    // se queda puesto, al volver al editor la escena se ve en blanco
    for (const [m, mat, geo] of (this.luzTocadas || [])) {
      for (const c of (Array.isArray(m.material) ? m.material : [m.material])) if (c?.userData?.copiaLuz) c.dispose();
      m.material = mat;
      geo.deleteAttribute('color');
    }
    this.luzTocadas = [];
    for (const g of this.luces) g.traverse((o) => { if (o.isLight && o.userData.i0 !== undefined) { o.intensity = o.userData.i0; o.castShadow = !!o.userData.s0; } });
    this.app.engine.setResFactor(1);
    this.app.engine.setFrameCap(0);
    this.items = []; this.luces = []; this.carteles = null;
  }
}

export function b64aBytes(s) {
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

export function bytesAB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
  return btoa(s);
}
