// Nextco Engine — precálculo de optimización
// Todo lo que se puede resolver UNA vez, en el editor, para que el celular no lo
// tenga que resolver 60 veces por segundo: qué se ve desde dónde (oclusión), el
// cartel de cada objeto lejano y la luz estática guardada en los vértices.
import * as THREE from 'three';
import { assets } from './assets.js';
import { esEstatico, bytesAB64, contarTris } from './optimize.js';

const nada = () => {};
const esperar = () => new Promise(r => setTimeout(r, 0));
// dejar pasar un cuadro completo: le da aire al procesador gráfico entre tandas
const cuadro = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 12)));

// Reúne las piezas estáticas y las movibles de la escena abierta.
function repartir(app) {
  const estaticos = [], movibles = [];
  for (const g of app.engine.root.children) {
    const d = g.userData.entity;
    if (!d || d.visible === false) continue;
    const mallas = [];
    g.traverse((m) => { if (m.isMesh && !m.userData.editorOnly) mallas.push(m); });
    if (!mallas.length) continue;
    (esEstatico(d) ? estaticos : movibles).push({ g, d, mallas });
  }
  return { estaticos, movibles };
}

// ============================================================ 2 · OCLUSIÓN
// Se divide el nivel en una cuadrícula. Desde el centro de cada celda se mira en
// las seis direcciones con un render diminuto en el que cada objeto se pinta de
// un color único; los colores que aparecen son los objetos que se ven desde ahí.
// Al jugar basta con mirar en qué celda está el jugador y dibujar solo esa lista.
// ¿La textura tiene píxeles transparentes de verdad? (se mira una vez por imagen)
const _huecos = new WeakMap();
function conHuecos(tex) {
  const img = tex?.image;
  if (!img || !(img.width > 0)) return false;
  if (_huecos.has(img)) return _huecos.get(img);
  let r = true;   // si no se puede mirar, se asume que tiene: más vale no tapar
  try {
    const w = Math.min(64, img.width), h = Math.min(64, img.height);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const a = x.getImageData(0, 0, w, h).data;
    let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i] < 128) n++;
    r = n > (w * h) * 0.02;
  } catch { r = true; }
  _huecos.set(img, r);
  return r;
}

// Elige el método según el dispositivo: en celulares, nunca leer de la GPU.
export async function bakeOcclusion(app, opt = {}) {
  const metodo = opt.metodo || (app.engine.pol?.bakeGPU === false ? 'cpu' : 'gpu');
  return metodo === 'cpu' ? bakeOcclusionCPU(app, opt) : bakeOcclusionGPU(app, opt);
}

// ------------------------------------------------------------ oclusión en la CPU
// Misma cuadrícula y mismo formato que la versión de GPU, así que al jugar no
// cambia nada. El trabajo pesado corre en js/core/oclusion.worker.js.
export async function bakeOcclusionCPU(app, opt = {}) {
  window.nxLog?.('hornear', 'oclusión en la CPU');
  const cell = Math.max(2, +opt.cell || 8);
  const tope = Math.max(64, Math.min(20000, +opt.tope || 3000));
  const avisar = opt.onProgress || nada;
  const { estaticos } = repartir(app);
  if (estaticos.length < 4) throw new Error('Hacen falta al menos 4 objetos estáticos para que la oclusión sirva de algo');

  const cajas = estaticos.map(it => new THREE.Box3().setFromObject(it.g));
  const huellas = cajas.map(b => { const t = b.getSize(new THREE.Vector3()); return Math.max(t.x, t.z); }).sort((a, b) => a - b);
  const mediana = huellas[Math.floor(huellas.length / 2)] || 1;
  const limite = Math.max(14, mediana * 6);
  const caja = new THREE.Box3();
  for (const b of cajas) { const t = b.getSize(new THREE.Vector3()); if (Math.max(t.x, t.z) <= limite) caja.union(b); }
  if (caja.isEmpty()) for (const b of cajas) caja.union(b);
  caja.expandByScalar(cell * 0.75);
  let celda = cell, dims, total;
  for (let i = 0; i < 12; i++) {
    const tam = caja.getSize(new THREE.Vector3());
    dims = [Math.max(1, Math.ceil(tam.x / celda)), Math.max(1, Math.ceil(tam.y / celda)), Math.max(1, Math.ceil(tam.z / celda))];
    total = dims[0] * dims[1] * dims[2];
    if (total <= tope) break;
    celda = Math.ceil(celda * 1.4);
  }
  if (total > tope) throw new Error(`Ni con celdas de ${celda} m cabe la cuadrícula (${total} celdas).`);

  // Solo TAPA lo que es opaco y grande: un muro, una casa, el cerro. Una caña de
  // bambú, una reja o un vidrio no pueden esconder lo que hay detrás.
  // El motor pone alphaTest a todo material con textura, tenga huecos o no: por
  // eso se mira la imagen misma, una sola vez, para saber si de verdad los tiene.
  // Se decide POR MATERIAL, no por objeto: en una casa las paredes tapan y el
  // papel de las ventanas no. Un objeto muy delgado (caña, poste) no tapa nada.
  const grande = (b) => { const t = b.getSize(new THREE.Vector3()), d = [t.x, t.y, t.z].sort((a, c) => c - a); return d[1] >= 1.0; };
  const opaco = (x) => !!x && !x.transparent && x.opacity >= 0.99 && !(x.alphaTest > 0 && conHuecos(x.map));
  const tri = [];
  let nTri = 0;
  const v = new THREE.Vector3();
  estaticos.forEach((it, i) => {
    if (!grande(cajas[i])) return;
    for (const m of it.mallas) {
      const g = m.geometry, pos = g.getAttribute('position'); if (!pos) continue;
      const idx = g.getIndex(), n = idx ? idx.count : pos.count;
      const mats = [].concat(m.material);
      const grupos = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
      m.updateMatrixWorld(true);
      for (const gr of grupos) {
        if (!opaco(mats[gr.materialIndex ?? 0] ?? mats[0])) continue;
        const fin = Math.min(n, gr.start + gr.count);
        for (let k = gr.start; k + 2 < fin && nTri < 400000; k += 3) {
          for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, idx ? idx.getX(k + j) : k + j).applyMatrix4(m.matrixWorld); tri.push(v.x, v.y, v.z); }
          nTri++;
        }
      }
    }
  });
  // Tamaño del cubito. Cada cubito tocado por un triángulo cuenta como lleno, así
  // que un muro de 20 cm "engorda" hasta el tamaño del cubito: cubitos grandes
  // esconderían cosas que asoman por el borde. Fino, mientras quepa en memoria.
  const tam = new THREE.Vector3(dims[0] * celda, dims[1] * celda, dims[2] * celda);
  let vox = Math.min(0.8, Math.max(0.25, celda / 14));
  while ((tam.x / vox) * (tam.y / vox) * (tam.z / vox) > 16e6) vox *= 1.2;

  const cajasF = new Float32Array(estaticos.length * 6);
  cajas.forEach((b, i) => cajasF.set([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z], i * 6));
  // hasta 28 puntos de la superficie de cada objeto, repartidos entre sus vértices
  const pts = [], inicio = new Int32Array(estaticos.length + 1);
  estaticos.forEach((it, i) => {
    inicio[i] = pts.length / 3;
    const todos = [];
    for (const m of it.mallas) { const pos = m.geometry.getAttribute('position'); if (!pos) continue; m.updateMatrixWorld(true); for (let k = 0; k < pos.count; k++) todos.push([m, k]); }
    const paso = Math.max(1, Math.floor(todos.length / 28));
    for (let k = 0; k < todos.length && (pts.length / 3 - inicio[i]) < 28; k += paso) { const [m, j] = todos[k]; v.fromBufferAttribute(m.geometry.getAttribute('position'), j).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z); }
    const c = cajas[i].getCenter(new THREE.Vector3()); pts.push(c.x, c.y, c.z);
  });
  inicio[estaticos.length] = pts.length / 3;
  const puntos = new Float32Array(pts);
  const tris = new Float32Array(tri.length >= 9 ? tri.length - (tri.length % 9) : 0);
  tris.set(tri.slice(0, tris.length));

  const res = await new Promise((ok, mal) => {
    const w = new Worker(new URL('./oclusion.worker.js', import.meta.url));
    w.onmessage = (e) => {
      if (e.data.progreso) { avisar(e.data.progreso[0], e.data.progreso[1]); return; }
      if (e.data.listo) { w.terminate(); ok(e.data); }
    };
    w.onerror = (e) => { w.terminate(); mal(new Error('El hilo de la oclusión falló: ' + (e.message || 'sin detalle'))); };
    w.postMessage({ tris, cajas: cajasF, puntos, inicio, min: [caja.min.x, caja.min.y, caja.min.z], dims, celda, vox }, [tris.buffer, cajasF.buffer, puntos.buffer, inicio.buffer]);
  });
  window.nxLog?.('hornear', `oclusión lista en ${res.stats.ms} ms · ${res.stats.rayos} rayos`);
  const ids = estaticos.map(it => it.d.id);
  const llenas = Object.keys(res.celdas).length;
  const prom = llenas ? Object.values(res.celdas).reduce((a, l) => a + l.length, 0) / llenas : 0;
  return {
    pvs: { cell: celda, min: [caja.min.x, caja.min.y, caja.min.z], dims, ids, celdas: res.celdas },
    info: { metodo: 'cpu', celdas: total, celda, conDatos: llenas, objetos: ids.length, promedio: Math.round(prom), ahorro: ids.length ? Math.round(100 - (prom / ids.length) * 100) : 0, ms: res.stats.ms, rayos: res.stats.rayos, enterradas: res.stats.enterradas, tapan: nTri, vox: +vox.toFixed(2) },
  };
}

export async function bakeOcclusionGPU(app, opt = {}) {
  window.nxLog?.('hornear', 'oclusión en la GPU');
  const cell = Math.max(2, +opt.cell || 8);
  const res = Math.max(24, Math.min(96, +opt.res || 32));
  let muestras = Math.max(1, Math.min(9, +opt.muestras || 9));
  const tope = Math.max(64, Math.min(20000, +opt.tope || 4000));
  // Presupuesto de dibujos. Cada celda son muestras×6 renders de TODA la escena;
  // sin un tope, un nivel mediano pide decenas de miles seguidos y el celular
  // cuelga el procesador gráfico tanto rato que el sistema le corta el contexto
  // y la pantalla queda en blanco. Más vale una oclusión algo más gruesa.
  const presupuesto = Math.max(400, Math.min(40000, +opt.presupuesto || 5000));
  const avisar = opt.onProgress || nada;

  const { estaticos, movibles } = repartir(app);
  if (estaticos.length < 4) throw new Error('Hacen falta al menos 4 objetos estáticos para que la oclusión sirva de algo');

  // La cuadrícula cubre por donde anda el jugador, no por donde llega la
  // geometría: un mar o un suelo gigantesco estiraría las celdas al vacío. Se
  // deja fuera del encuadre lo que sea muchas veces más grande que el resto.
  const cajas = estaticos.map(it => new THREE.Box3().setFromObject(it.g));
  const huellas = cajas.map(b => { const t = b.getSize(new THREE.Vector3()); return Math.max(t.x, t.z); }).sort((a, b) => a - b);
  const mediana = huellas[Math.floor(huellas.length / 2)] || 1;
  const limite = Math.max(14, mediana * 6);
  const caja = new THREE.Box3();
  for (const b of cajas) { const t = b.getSize(new THREE.Vector3()); if (Math.max(t.x, t.z) <= limite) caja.union(b); }
  if (caja.isEmpty()) for (const b of cajas) caja.union(b);
  caja.expandByScalar(cell * 0.75);

  // si aun así saldrían demasiadas celdas, se agranda la celda hasta que quepan
  let celda = cell, dims, total;
  for (let i = 0; i < 12; i++) {
    const tam = caja.getSize(new THREE.Vector3());
    dims = [Math.max(1, Math.ceil(tam.x / celda)), Math.max(1, Math.ceil(tam.y / celda)), Math.max(1, Math.ceil(tam.z / celda))];
    total = dims[0] * dims[1] * dims[2];
    if (total <= tope) break;
    celda = Math.ceil(celda * 1.4);
  }
  if (total > tope) throw new Error(`Ni con celdas de ${celda} m cabe la cuadrícula (${total} celdas). El nivel es demasiado grande para la oclusión por celdas.`);

  // ajustar al presupuesto: primero se bajan las muestras por celda, y si aun
  // así no alcanza, se agrandan las celdas
  // Primero se agrandan las celdas; las muestras por celda se tocan al final y
  // nunca bajan de 5, porque mirar solo desde el centro deja el punto enterrado
  // bajo el suelo y entonces se esconde lo que sí se ve.
  for (let i = 0; i < 10 && total * muestras * 6 > presupuesto && celda < 22; i++) {
    celda = Math.ceil(celda * 1.4);
    const tam = caja.getSize(new THREE.Vector3());
    dims = [Math.max(1, Math.ceil(tam.x / celda)), Math.max(1, Math.ceil(tam.y / celda)), Math.max(1, Math.ceil(tam.z / celda))];
    total = dims[0] * dims[1] * dims[2];
  }
  if (total * muestras * 6 > presupuesto) muestras = 5;

  // cada objeto, su color
  const ids = estaticos.map(it => it.d.id);
  const guardados = [];
  const pintar = new Map();
  estaticos.forEach((it, i) => {
    const n = i + 1;
    const col = new THREE.Color((n & 255) / 255, ((n >> 8) & 255) / 255, 0);
    const mat = new THREE.MeshBasicMaterial({ color: col, fog: false, side: THREE.DoubleSide, toneMapped: false });
    pintar.set(it.d.id, mat);
    for (const m of it.mallas) { guardados.push([m, m.material]); m.material = mat; }
  });
  // lo que se mueve no puede tapar nada: mañana ya no está ahí
  const escondidos = [];
  for (const it of movibles) if (it.g.visible) { escondidos.push(it.g); it.g.visible = false; }
  // ni la esfera del cielo ni las ayudas del editor: la esfera va centrada en la
  // cámara del editor y desde otra celda se metería DELANTE de medio nivel
  for (const o of app.engine.scene.children) {
    if (o === app.engine.root || o.isLight || !o.visible) continue;
    escondidos.push(o); o.visible = false;
  }
  app.engine.root.traverse((o) => { if (o.userData.editorOnly && o.visible) { escondidos.push(o); o.visible = false; } });
  const fondoPrevio = app.engine.scene.background;
  const nieblaPrevia = app.engine.scene.fog;
  const espacioPrevio = app.engine.renderer.outputColorSpace;
  app.engine.scene.background = new THREE.Color(0x000000);
  app.engine.scene.fog = null;
  // los identificadores viajan como color: cualquier conversión los estropearía
  app.engine.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  let rt = null;
  const cam = new THREE.PerspectiveCamera(90, 1, 0.05, Math.max(200, celda * dims[0] + celda * dims[2]));
  const pix = new Uint8Array(res * res * 4);
  const ren = app.engine.renderer;
  const rtPrevio = ren.getRenderTarget();
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  // Se mira desde el centro de la celda Y desde sus ocho esquinas: el centro
  // solo puede quedar enterrado bajo el suelo o dentro de un muro, y desde ahí
  // no se ve nada. La unión de los nueve puntos cubre toda la celda.
  const OFF = [[0, 0, 0],
    [-0.42, -0.42, -0.42], [0.42, -0.42, -0.42], [-0.42, 0.42, -0.42], [0.42, 0.42, -0.42],
    [-0.42, -0.42, 0.42], [0.42, -0.42, 0.42], [-0.42, 0.42, 0.42], [0.42, 0.42, 0.42]];

  const celdas = {};
  const centro = new THREE.Vector3();
  let hechas = 0, llenas = 0;

  try {
    rt = new THREE.WebGLRenderTarget(res, res, { depthBuffer: true });
    for (let iy = 0; iy < dims[1]; iy++) {
      for (let iz = 0; iz < dims[2]; iz++) {
        for (let ix = 0; ix < dims[0]; ix++) {
          const idc = (iy * dims[2] + iz) * dims[0] + ix;
          const vistos = new Set();
          for (let s = 0; s < muestras; s++) {
            centro.set(caja.min.x + (ix + 0.5 + OFF[s][0]) * celda, caja.min.y + (iy + 0.5 + OFF[s][1]) * celda, caja.min.z + (iz + 0.5 + OFF[s][2]) * celda);
            cam.position.copy(centro);
            for (const dir of DIRS) {
              cam.lookAt(centro.x + dir[0], centro.y + dir[1], centro.z + dir[2]);
              cam.updateMatrixWorld();
              ren.setRenderTarget(rt);
              ren.clear(true, true, false);
              ren.render(app.engine.scene, cam);
              ren.readRenderTargetPixels(rt, 0, 0, res, res, pix);
              for (let q = 0; q < pix.length; q += 4) {
                const n = pix[q] + (pix[q + 1] << 8);
                if (n > 0 && n <= ids.length) vistos.add(n - 1);
              }
            }
          }
          // si el punto cae dentro de la caja de un objeto, ese objeto se ve sí o sí
          centro.set(caja.min.x + (ix + 0.5) * celda, caja.min.y + (iy + 0.5) * celda, caja.min.z + (iz + 0.5) * celda);
          cajas.forEach((b, i) => { if (b.distanceToPoint(centro) < celda) vistos.add(i); });
          if (vistos.size) { celdas[idc] = [...vistos].sort((a, b) => a - b); llenas++; }
          hechas++;
          // respirar en cada celda: si el procesador gráfico no suelta nunca,
          // el sistema operativo lo reinicia y se pierde el contexto
          await esperar();
          if ((hechas % 10) === 0) { avisar(hechas, total); await cuadro(); }
        }
      }
    }
  } finally {
    ren.setRenderTarget(rtPrevio);
    rt?.dispose();
    for (const [m, mat] of guardados) m.material = mat;
    for (const mat of pintar.values()) mat.dispose();
    for (const g of escondidos) g.visible = true;
    app.engine.scene.background = fondoPrevio;
    app.engine.scene.fog = nieblaPrevia;
    app.engine.renderer.outputColorSpace = espacioPrevio;
  }

  const prom = llenas ? Object.values(celdas).reduce((a, l) => a + l.length, 0) / llenas : 0;
  return {
    pvs: { cell: celda, min: [caja.min.x, caja.min.y, caja.min.z], dims, ids, celdas },
    info: { celdas: total, celda, muestras, renders: total * muestras * 6, conDatos: llenas, objetos: ids.length, promedio: Math.round(prom), ahorro: ids.length ? Math.round(100 - (prom / ids.length) * 100) : 0 },
  };
}

// ============================================================ 5 · CARTELES
// Cada objeto se fotografía de frente, solo, sobre fondo transparente. De lejos
// ese plano con la foto pasa por el objeto entero: un polígono en vez de miles.
export async function bakeImpostors(app, opt = {}) {
  window.nxLog?.('hornear', 'carteles');
  const res = Math.max(32, Math.min(256, +opt.res || 128));
  const minTris = Math.max(0, +opt.minTris || 60);
  const avisar = opt.onProgress || nada;

  const { estaticos } = repartir(app);
  const elegidos = estaticos.filter(it => contarTris(it.g) >= minTris);
  if (!elegidos.length) throw new Error(`Ningún objeto estático pasa de ${minTris} triángulos: los carteles no harían diferencia`);

  const ren = app.engine.renderer;
  const rtPrevio = ren.getRenderTarget();
  const clearPrevio = ren.getClearColor(new THREE.Color()).getHex();
  const alphaPrevio = ren.getClearAlpha();
  const rt = new THREE.WebGLRenderTarget(res, res);
  const escena = new THREE.Scene();
  const luzA = new THREE.AmbientLight(0xffffff, 0.75);
  const luzD = new THREE.DirectionalLight(0xffffff, 1.1); luzD.position.set(0.5, 1, 0.8);
  escena.add(luzA, luzD);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  const pix = new Uint8Array(res * res * 4);
  const imp = {};
  let n = 0;

  try {
    for (const it of elegidos) {
      const padre = it.g.parent, indice = padre ? padre.children.indexOf(it.g) : -1;
      const pos = it.g.position.clone(), rot = it.g.rotation.clone();
      escena.add(it.g);
      it.g.position.set(0, 0, 0); it.g.rotation.set(0, 0, 0);
      it.g.updateMatrixWorld(true);
      const caja = new THREE.Box3().setFromObject(it.g);
      const tam = caja.getSize(new THREE.Vector3()), c = caja.getCenter(new THREE.Vector3());
      const ancho = Math.max(tam.x, tam.z) / 2 || 0.5, alto = tam.y / 2 || 0.5;
      cam.left = -ancho; cam.right = ancho; cam.top = alto; cam.bottom = -alto;
      cam.near = 0.01; cam.far = Math.max(20, tam.length() * 4);
      cam.position.set(c.x, c.y, c.z + Math.max(2, tam.length()));
      cam.lookAt(c); cam.updateProjectionMatrix(); cam.updateMatrixWorld();

      ren.setRenderTarget(rt);
      ren.setClearColor(0x000000, 0);
      ren.clear(true, true, false);
      ren.render(escena, cam);
      ren.readRenderTargetPixels(rt, 0, 0, res, res, pix);

      // devolver el objeto a su lugar antes de tocar nada más
      escena.remove(it.g);
      if (padre) { padre.children.splice(Math.max(0, indice), 0, it.g); it.g.parent = padre; }
      it.g.position.copy(pos); it.g.rotation.copy(rot); it.g.updateMatrixWorld(true);

      let opacos = 0;
      for (let q = 3; q < pix.length; q += 4) if (pix[q] > 8) opacos++;
      if (opacos < res * res * 0.01) continue;   // salió casi vacío: no sirve

      const cv = document.createElement('canvas'); cv.width = res; cv.height = res;
      const g2 = cv.getContext('2d');
      const img = g2.createImageData(res, res);
      for (let y = 0; y < res; y++) {        // el render viene de abajo hacia arriba
        const o = (res - 1 - y) * res * 4, p2 = y * res * 4;
        for (let x = 0; x < res * 4; x++) img.data[p2 + x] = pix[o + x];
      }
      g2.putImageData(img, 0, 0);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const meta = await assets.add(new File([blob], `cartel_${(it.d.name || 'objeto').slice(0, 20)}.png`, { type: 'image/png' }), 'Carteles (lejanía)');
      imp[it.d.id] = 'img:' + meta.id;
      n++;
      avisar(n, elegidos.length);
      if ((n % 6) === 0) await cuadro(); else await esperar();
    }
  } finally {
    ren.setRenderTarget(rtPrevio);
    ren.setClearColor(clearPrevio, alphaPrevio);
    rt.dispose();
    luzA.dispose?.(); luzD.dispose?.();
  }
  return { imp, info: { hechos: n, candidatos: elegidos.length, res } };
}

// ============================================================ 6 · LUZ HORNEADA
// Equivale a un mapa de luz, pero guardado en los vértices en vez de en una
// textura: no hace falta un segundo juego de UV y en el celular sale gratis.
// La sombra se resuelve con una rejilla de ocupación recorrida paso a paso, que
// es miles de veces más rápido que lanzar rayos contra cada triángulo.
export async function bakeVertexLight(app, opt = {}) {
  window.nxLog?.('hornear', 'luz en vértices');
  const vox = Math.max(0.2, +opt.voxel || 0.6);
  const avisar = opt.onProgress || nada;
  const { estaticos } = repartir(app);
  if (!estaticos.length) throw new Error('No hay objetos estáticos que hornear');

  // ---- rejilla de ocupación
  const caja = new THREE.Box3();
  for (const it of estaticos) caja.expandByObject(it.g);
  caja.expandByScalar(vox * 2);
  const tam = caja.getSize(new THREE.Vector3());
  const nx = Math.ceil(tam.x / vox), ny = Math.ceil(tam.y / vox), nz = Math.ceil(tam.z / vox);
  if (nx * ny * nz > 40e6) throw new Error('El nivel es muy grande para esta resolución: sube el tamaño del vóxel');
  const ocupa = new Uint8Array(nx * ny * nz);
  const idxDe = (ix, iy, iz) => (iy * nz + iz) * nx + ix;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();

  const marcar = (v) => {
    const ix = Math.floor((v.x - caja.min.x) / vox), iy = Math.floor((v.y - caja.min.y) / vox), iz = Math.floor((v.z - caja.min.z) / vox);
    if (ix >= 0 && iy >= 0 && iz >= 0 && ix < nx && iy < ny && iz < nz) ocupa[idxDe(ix, iy, iz)] = 1;
  };
  for (const it of estaticos) {
    for (const m of it.mallas) {
      const geo = m.geometry, pos = geo.getAttribute('position'); if (!pos) continue;
      const id = geo.getIndex(), nt = id ? id.count : pos.count;
      m.updateMatrixWorld(true);
      for (let t = 0; t + 2 < nt; t += 3) {
        a.fromBufferAttribute(pos, id ? id.getX(t) : t).applyMatrix4(m.matrixWorld);
        b.fromBufferAttribute(pos, id ? id.getX(t + 1) : t + 1).applyMatrix4(m.matrixWorld);
        c.fromBufferAttribute(pos, id ? id.getX(t + 2) : t + 2).applyMatrix4(m.matrixWorld);
        const pasos = Math.min(24, Math.max(2, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), a.distanceTo(c)) / vox)));
        for (let u = 0; u <= pasos; u++) for (let v = 0; v + u <= pasos; v++) {
          const w = pasos - u - v;
          p.set((a.x * u + b.x * v + c.x * w) / pasos, (a.y * u + b.y * v + c.y * w) / pasos, (a.z * u + b.z * v + c.z * w) / pasos);
          marcar(p);
        }
      }
    }
    await esperar();
  }

  // ---- luces de la escena
  const s = app.settings;
  const luces = [];
  for (const g of app.engine.root.children) {
    const d = g.userData.entity;
    if (d?.type !== 'luz' || d.visible === false) continue;
    g.updateMatrixWorld(true);
    luces.push({ pos: g.getWorldPosition(new THREE.Vector3()), col: new THREE.Color(d.color || '#ffffff'), inten: d.light?.intensity ?? 3, dist: d.light?.distance ?? 14 });
  }
  const sol = app.world?.sun;
  const solDir = sol && sol.intensity > 0.01 ? sol.position.clone().normalize() : null;
  const solCol = sol ? new THREE.Color().copy(sol.color).multiplyScalar(Math.min(2, sol.intensity)) : null;
  const amb = Math.max(0.05, s.ambient ?? 0.6);

  // ¿hay algo entre estos dos puntos? recorrido de la rejilla
  const libre = (desde, hacia) => {
    const dx = hacia.x - desde.x, dy = hacia.y - desde.y, dz = hacia.z - desde.z;
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return true;
    const pasos = Math.min(220, Math.ceil(L / (vox * 0.9)));
    for (let i = 2; i < pasos; i++) {       // los dos primeros pasos son la propia cara
      const f = i / pasos;
      const ix = Math.floor((desde.x + dx * f - caja.min.x) / vox);
      const iy = Math.floor((desde.y + dy * f - caja.min.y) / vox);
      const iz = Math.floor((desde.z + dz * f - caja.min.z) / vox);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) continue;
      if (ocupa[idxDe(ix, iy, iz)]) return false;
    }
    return true;
  };

  const vlight = {};
  const wp = new THREE.Vector3(), wn = new THREE.Vector3(), lejos = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let hechos = 0, vertices = 0;

  for (const it of estaticos) {
    let bytes = null, off = 0, cuenta = 0;
    for (const m of it.mallas) cuenta += m.geometry.getAttribute('position')?.count || 0;
    if (!cuenta) continue;
    bytes = new Uint8Array(cuenta * 3);
    for (const m of it.mallas) {
      const geo = m.geometry, pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
      if (!pos) continue;
      m.updateMatrixWorld(true);
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        wp.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (nor) wn.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); else wn.set(0, 1, 0);
        wp.addScaledVector(wn, vox * 0.35);    // despegar la cara para no sombrearse a sí misma
        let r = amb * 0.5, v = amb * 0.52, az = amb * 0.6;   // ambiente con un tinte de cielo
        if (solDir && solCol) {
          const nl = Math.max(0, wn.dot(solDir));
          if (nl > 0) {
            lejos.copy(wp).addScaledVector(solDir, 400);
            if (libre(wp, lejos)) { r += solCol.r * nl; v += solCol.g * nl; az += solCol.b * nl; }
          }
        }
        for (const L of luces) {
          const d2 = wp.distanceTo(L.pos);
          if (d2 > L.dist) continue;
          lejos.copy(L.pos).sub(wp).normalize();
          const nl = Math.max(0, wn.dot(lejos));
          if (nl <= 0) continue;
          const at = Math.max(0, 1 - d2 / L.dist) ** 2;
          if (!libre(wp, L.pos)) continue;
          const k = nl * at * L.inten * 0.35;
          r += L.col.r * k; v += L.col.g * k; az += L.col.b * k;
        }
        const q = (x) => Math.max(0, Math.min(255, Math.round((x ** (1 / 2.2)) * 255)));
        bytes[off++] = q(Math.min(1.6, r)); bytes[off++] = q(Math.min(1.6, v)); bytes[off++] = q(Math.min(1.6, az));
        vertices++;
      }
    }
    vlight[it.d.id] = bytesAB64(bytes);
    hechos++;
    avisar(hechos, estaticos.length);
    await esperar();
  }

  return { vlight, info: { objetos: hechos, vertices, luces: luces.length, voxel: vox, peso: Math.round(vertices * 3 / 1024) } };
}

// ============================================================ 7 · NORMALES
// Mapa de normales a partir de la textura de color: se toma el brillo como si
// fuera altura y se mide su pendiente. Da relieve sin un solo polígono más.
export async function normalDesdeColor(refTextura, fuerza = 1.6, nombre = 'normal') {
  const id = String(refTextura || '').replace(/^img:/, '');
  const tex = await assets.texture(id);
  const img = tex?.image;
  if (!img) throw new Error('No se pudo leer la textura de color');
  const w = img.width, h = img.height;
  const src = document.createElement('canvas'); src.width = w; src.height = h;
  src.getContext('2d').drawImage(img, 0, 0);
  const sd = src.getContext('2d').getImageData(0, 0, w, h).data;
  const alt = new Float32Array(w * h);
  for (let i = 0, j = 0; i < sd.length; i += 4, j++) alt[j] = (sd[i] * 0.299 + sd[i + 1] * 0.587 + sd[i + 2] * 0.114) / 255;

  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  const od = ctx.createImageData(w, h);
  const en = (x, y) => alt[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Sobel: la pendiente del brillo en cada eje es la inclinación de la cara
    const dx = (en(x + 1, y - 1) + 2 * en(x + 1, y) + en(x + 1, y + 1)) - (en(x - 1, y - 1) + 2 * en(x - 1, y) + en(x - 1, y + 1));
    const dy = (en(x - 1, y + 1) + 2 * en(x, y + 1) + en(x + 1, y + 1)) - (en(x - 1, y - 1) + 2 * en(x, y - 1) + en(x + 1, y - 1));
    let nxv = -dx * fuerza, nyv = -dy * fuerza, nzv = 1;
    const L = Math.hypot(nxv, nyv, nzv) || 1;
    nxv /= L; nyv /= L; nzv /= L;
    const q = (y * w + x) * 4;
    od.data[q] = Math.round((nxv * 0.5 + 0.5) * 255);
    od.data[q + 1] = Math.round((nyv * 0.5 + 0.5) * 255);
    od.data[q + 2] = Math.round((nzv * 0.5 + 0.5) * 255);
    od.data[q + 3] = 255;
  }
  ctx.putImageData(od, 0, 0);
  const blob = await new Promise(r => out.toBlob(r, 'image/png'));
  const meta = await assets.add(new File([blob], `${nombre}_normal.png`, { type: 'image/png' }), 'Mapas de normales');
  return 'img:' + meta.id;
}

export function resumenBake(escena) {
  const b = escena?.bake || {};
  return {
    oclusion: b.pvs ? `${Object.keys(b.pvs.celdas || {}).length} celdas de ${b.pvs.cell} m` : null,
    carteles: b.imp ? `${Object.keys(b.imp).length} objetos` : null,
    luz: b.vlight ? `${Object.keys(b.vlight).length} objetos` : null,
  };
}
