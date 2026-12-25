// Nextco Engine — monitor de rendimiento (v3.11)
// Una línea en la barra de estado y, al tocarla, un panel con el detalle: cuánto
// calcula el programa por cuadro, cuánto dibuja, cuánta memoria ocupa y cuántos
// elementos hay. Sirve para ver venir un problema antes de que el celular se caiga.
import { h } from './dom.js';
import { cajaNegra, CajaNegra, memoriaLienzos } from '../core/cajanegra.js';
import { NIVELES, resumenGPU, sombreadoEnUso } from '../core/gpu.js';

const MB = (b) => b / 1048576;
const f1 = (n) => (Math.round(n * 10) / 10).toLocaleString('es-CL');
const miles = (n) => n >= 1e6 ? f1(n / 1e6) + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : String(Math.round(n));
const MAPAS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'matcap', 'lightMap', 'specularMap', 'bumpMap', 'displacementMap'];

/** Recorre la escena y suma lo que vive en la GPU. Es una estimación: el navegador
 *  no dice cuánta memoria de video usa, pero cada textura y cada geometría ocupan
 *  un tamaño conocido. */
export function medirEscena(app) {
  const e = app.engine, r = e.renderer, sc = e.scene;
  const geos = new Set(), texs = new Set();
  let bGeo = 0, bTex = 0, bRT = 0, mallas = 0, luces = 0, lucesSombra = 0, vertsGPU = 0;
  const sumarTex = (t) => {
    if (!t || texs.has(t)) return; texs.add(t);
    const im = t.image, w = im?.width || 0, hh = im?.height || 0;
    bTex += w * hh * 4 * (t.generateMipmaps !== false && !t.isRenderTargetTexture ? 1.33 : 1);
  };
  sc.traverse(o => {
    if (o.isLight) {
      luces++;
      if (o.castShadow && o.shadow?.map) { lucesSombra++; const m = o.shadow.map; bRT += m.width * m.height * 4 * (o.isPointLight ? 6 : 1); }
    }
    if (o.geometry && !geos.has(o.geometry)) {
      geos.add(o.geometry);
      const at = o.geometry.attributes;
      for (const k in at) bGeo += at[k].array?.byteLength || 0;
      if (o.geometry.index) bGeo += o.geometry.index.array.byteLength;
      vertsGPU += at.position?.count || 0;
    }
    if (o.isMesh || o.isPoints || o.isSprite) mallas++;
    for (const m of [].concat(o.material || [])) if (m) for (const k of MAPAS) sumarTex(m[k]);
  });
  if (sc.background?.isTexture) sumarTex(sc.background);
  // el lienzo mismo: color + profundidad del tamaño real en píxeles
  const W = r.domElement.width, H = r.domElement.height; bRT += W * H * 8;

  // elementos del proyecto
  const porTipo = {}; let vEdit = 0, cEdit = 0;
  for (const g of app.objects.values()) {
    const d = g.userData.entity; porTipo[d.type] = (porTipo[d.type] || 0) + 1;
    if (d.type === 'malla' && d.mesh) { vEdit += d.mesh.v.length / 3; cEdit += d.mesh.f.length; }
  }
  // memoria del lado de JavaScript
  const pm = performance.memory;
  let histMB = 0; for (const x of app.history?.stack || []) histMB += MB((x?.length || 0) * 2);
  let pinMB = 0; for (const u of app.worldEd?.tp?.doc?.undo || []) pinMB += MB((u.before?.data?.length || 0) + (u.after?.data?.length || 0));
  return {
    gpuMB: MB(bGeo + bTex + bRT), geoMB: MB(bGeo), texMB: MB(bTex), rtMB: MB(bRT),
    geos: geos.size, texs: texs.size, mallas, luces, lucesSombra, vertsGPU,
    jsMB: pm ? MB(pm.usedJSHeapSize) : null, jsTopeMB: pm ? MB(pm.jsHeapSizeLimit) : null,
    histMB, hist: app.history?.stack?.length || 0, pinMB, lz2d: memoriaLienzos(),
    objetos: app.objects.size, porTipo, vEdit, cEdit,
    colisiones: app.playing ? app.play?.colliders?.length || 0 : null,
    pantalla: `${W}×${H}`,
  };
}

export class Monitor {
  constructor(app) {
    this.app = app; this.abierto = false; this.m = null; this._t = 0;
    this.panel = h('div', { id: 'monitor', class: 'hidden', role: 'dialog', 'aria-label': 'Monitor de rendimiento' });
    document.getElementById('editor-ui').append(this.panel);
    // se mide la escena cada 1,5 s (recorrerla es barato, pero no hace falta en cada cuadro)
    app.engine.updaters.add((dt) => { this._t -= dt; if (this._t > 0) return; this._t = 1.5; this.m = medirEscena(app); if (this.abierto) this.pintar(); });
  }
  toggle() { this.abierto = !this.abierto; this.panel.classList.toggle('hidden', !this.abierto); if (this.abierto) { this.m = medirEscena(this.app); this.pintar(); } }

  /** presupuesto del cuadro: a 60 fps hay 16,7 ms; a 30, 33 ms */
  estado() {
    const e = this.app.engine, ms = (e.msLogica || 0) + (e.msDibujo || 0);
    const presupuesto = 1000 / Math.max(30, Math.min(60, e.frameCap || 60));
    const uso = ms / presupuesto;
    return { ms, presupuesto, uso, color: uso < 0.5 ? '#4ad07a' : uso < 0.85 ? '#ffb02a' : '#ff6a4a' };
  }

  /** la línea de la barra de estado */
  compacto() {
    const e = this.app.engine, i = e.renderer.info.render, m = this.m, st = this.estado();
    const partes = [e.reposo ? 'en reposo' : `${e.fps || 0} FPS`, `${f1(st.ms)} ms`, `${i.calls} dib`, `${miles(i.triangles)} tri`];
    if (m?.jsMB != null) partes.push(`JS ${Math.round(m.jsMB)} MB`);
    if (m) partes.push(`GPU≈${Math.round(m.gpuMB)} MB`);
    return { texto: partes.join(' · '), color: st.color };
  }

  pintar() {
    const app = this.app, e = app.engine, r = e.renderer, i = r.info, m = this.m || medirEscena(app), st = this.estado();
    const info = e.gpuInfo || {}, pol = e.pol || {};
    const fila = (k, v, aviso) => h('div', { class: 'mn-f' + (aviso ? ' mn-ojo' : '') }, h('span', {}, k), h('b', {}, v));
    const sec = (t, ...filas) => h('section', {}, h('h4', {}, t), ...filas);
    const tipos = Object.entries(m.porTipo).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${n} ${t}`).join(' · ');
    const graf = h('canvas', { width: 300, height: 46, class: 'mn-graf', 'aria-label': 'Tiempo de cada cuadro' });
    this.panel.replaceChildren(
      h('div', { class: 'mn-cab' }, h('b', {}, 'Monitor de rendimiento'), h('button', { class: 'mn-x', onclick: () => this.toggle(), 'aria-label': 'Cerrar' }, '✕')),
      sec('Cálculo por cuadro',
        fila('Cuadros por segundo', e.reposo ? 'en reposo (editor quieto)' : String(e.fps || 0)),
        fila('Lógica · dibujo', `${f1(e.msLogica || 0)} ms · ${f1(e.msDibujo || 0)} ms`),
        app.playing && app.play.events ? fila('Bloques de lógica', `${(app.play.events.ms).toFixed(2)} ms · ${app.play.events.bloques} por cuadro`, app.play.events.ms > 2) : null,
        app.playing && app.play.events ? h('div', { class: 'mn-nota' }, this.masBloques()) : null,
        fila('Uso del presupuesto', `${Math.round(st.uso * 100)}% de ${f1(st.presupuesto)} ms`, st.uso > 0.85),
        graf,
        h('div', { class: 'mn-nota' }, 'La raya marca el presupuesto. Barras rojas = cuadros que no alcanzaron; si se repiten, el celular se calienta y baja su velocidad.')),
      sec('Dibujo',
        fila('Llamadas de dibujo', String(i.render.calls), i.render.calls > 300),
        fila('Triángulos', miles(i.render.triangles), i.render.triangles > 300000),
        fila('Sombreadores compilados', String(i.programs?.length ?? '—'), (i.programs?.length || 0) > 60),
        fila('Luces · con sombra', `${m.luces} · ${m.lucesSombra}`, m.lucesSombra > 1 && e.nivel !== 'alto'),
        fila('Resolución', `${m.pantalla} (${f1(r.getPixelRatio())}×)`)),
      sec('Memoria',
        fila('JavaScript', m.jsMB != null ? `${Math.round(m.jsMB)} de ${Math.round(m.jsTopeMB)} MB` : 'el navegador no lo informa', m.jsMB != null && m.jsMB / m.jsTopeMB > 0.6),
        fila('GPU (estimada)', `${f1(m.gpuMB)} MB`, m.gpuMB > 400),
        fila('  texturas · geometría · lienzos', `${f1(m.texMB)} · ${f1(m.geoMB)} · ${f1(m.rtMB)} MB`),
        fila('Deshacer', `${m.hist} copias · ${f1(m.histMB)} MB`),
        fila('Pintura (deshacer)', `${f1(m.pinMB)} MB`, m.pinMB > 80),
        fila('Lienzos 2D (pintura, dibujo)', `${m.lz2d.n} · ${m.lz2d.mb} MB`, m.lz2d.mb > 160)),
      sec('Elementos',
        fila('Objetos', String(m.objetos)),
        h('div', { class: 'mn-nota' }, tipos || '—'),
        fila('Mallas dibujadas', String(m.mallas)),
        fila('Geometrías · texturas', `${m.geos} · ${m.texs}`),
        fila('Vértices en la GPU', miles(m.vertsGPU)),
        fila('Mallas editables', `${miles(m.vEdit)} vértices · ${miles(m.cEdit)} caras`),
        m.colisiones != null ? fila('Cajas de colisión', String(m.colisiones)) : null),
      sec('Dispositivo',
        h('div', { class: 'mn-nota' }, resumenGPU(info)),
        fila('Nivel · sombreado', `${NIVELES[e.nivel]?.etiqueta || e.nivel}${window.__nxSeguro ? ' (seguro)' : ''} · ${sombreadoEnUso(pol) === 'simple' ? 'simple' : 'físico'}`),
        fila('Núcleos · memoria', `${info.nucleos || '?'} · ${info.memoria ? info.memoria + ' GB' : '?'}`)),
      h('div', { class: 'bar' },
        h('button', { class: 'abtn mini', onclick: () => this.copiar() }, 'Copiar informe'),
        h('button', { class: 'abtn mini', onclick: () => app.ui.verCajaNegra?.() }, 'Caja negra')));
    this.grafica(graf, st.presupuesto);
  }

  /** los objetos cuya lógica más trabaja */
  masBloques() {
    const E = this.app.play.events, l = [];
    for (const [id, pr] of E.grafos) { let v = 0; for (const c of pr.nodos.values()) v += c.veces; if (v) l.push([this.app.objects.get(id)?.userData.entity.name || id, v / Math.max(1, E.time)]); }
    return l.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, v]) => `${n}: ${miles(v)} bloques/s`).join(' · ') || 'Ningún bloque se ha ejecutado';
  }

  grafica(cv, presupuesto) {
    const x = cv.getContext('2d'), W = cv.width, H = cv.height, d = this.app.engine.histMs || [];
    x.clearRect(0, 0, W, H);
    const tope = Math.max(presupuesto * 2, ...d);
    const bw = W / 90;
    d.forEach((v, k) => {
      const hh = Math.max(1, (v / tope) * (H - 2));
      x.fillStyle = v > presupuesto ? '#ff6a4a' : v > presupuesto * 0.6 ? '#ffb02a' : '#4ad07a';
      x.fillRect(k * bw, H - hh, Math.max(1, bw - 1), hh);
    });
    const y = H - (presupuesto / tope) * (H - 2);
    x.strokeStyle = '#ffffffaa'; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke();
  }

  copiar() {
    const m = this.m || medirEscena(this.app), e = this.app.engine, i = e.renderer.info, st = this.estado();
    cajaNegra.medir();
    const lineas = [
      `Nextco ${this.app.version} — monitor (${new Date().toLocaleString('es-CL')})`,
      `GPU: ${resumenGPU(e.gpuInfo)} · nivel ${e.nivel}`,
      `Cálculo: ${e.fps} FPS · lógica ${f1(e.msLogica || 0)} ms · dibujo ${f1(e.msDibujo || 0)} ms (${Math.round(st.uso * 100)}% del presupuesto)`,
      `Dibujo: ${i.render.calls} llamadas · ${i.render.triangles} triángulos · ${i.programs?.length} sombreadores · ${m.luces} luces (${m.lucesSombra} con sombra)`,
      `Memoria: JS ${m.jsMB != null ? Math.round(m.jsMB) + '/' + Math.round(m.jsTopeMB) + ' MB' : '?'} · GPU≈${f1(m.gpuMB)} MB (texturas ${f1(m.texMB)}, geometría ${f1(m.geoMB)}, lienzos ${f1(m.rtMB)}) · deshacer ${f1(m.histMB)} MB · pintura ${f1(m.pinMB)} MB · lienzos 2D ${m.lz2d.n} (${m.lz2d.mb} MB)`,
      `Elementos: ${m.objetos} objetos · ${m.mallas} mallas dibujadas · ${m.geos} geometrías · ${m.texs} texturas · ${m.vertsGPU} vértices`,
      '', CajaNegra.informe({ fecha: Date.now(), motivo: 'consulta desde el monitor', ops: cajaNegra.ops, memoria: cajaNegra.memoria }),
    ];
    navigator.clipboard?.writeText(lineas.join('\n')).then(() => this.app.ui.toast('Informe copiado')).catch(() => this.app.ui.toast('No se pudo copiar'));
  }
}
