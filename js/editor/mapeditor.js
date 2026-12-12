// Ventana "Editor de mapas (OSM)": elegir zona en un mapa 2D, descargar OpenStreetMap + relieve y
// generar la ciudad como un objeto "Mapa OSM" del proyecto. También genera un cerro de prueba sin internet.
import * as THREE from 'three';
import { h, cell, group, footer, btn, bar, select, num, chk } from './dom.js';
import { PLACES, ATTRIBUTION, OSM_TILE, lon2x, lat2y, x2lon, y2lat, TILE, downloadStreamMeta, syntheticStreamMeta } from '../map/geo.js';
import { suggestSpawn, stairShots, BLD_DEFAULTS } from '../map/city.js';
import { defaultData } from '../core/gameobject.js';
import { assets } from '../core/assets.js';
import { importVector, importImage } from '../map/importer.js';
import { mapRef } from '../map/georef.js';

const RADII = [{ value: '1', label: 'Cerca (3×3 chunks)' }, { value: '1.5', label: 'Normal' }, { value: '2', label: 'Lejos (gama alta)' }, { value: '2.5', label: 'Muy lejos' }];
const tileCache = new Map();
function tileImg(z, x, y, onload) {
  const k = `${z}/${x}/${y}`;
  let im = tileCache.get(k);
  if (!im) { im = new Image(); im.crossOrigin = 'anonymous'; im.onload = onload; im.onerror = () => { im.failed = true; onload(); }; im.src = OSM_TILE(z, x, y); tileCache.set(k, im); }
  return im;
}

export const MapEditorUI = {
  mapState() {
    if (!this._map) this._map = { lat: PLACES.concepcion.lat, lon: PLACES.concepcion.lon, zoom: 16, size: TILE * 3, radius: 1.5, items: 6, place: 'concepcion', newProject: true, far: true, fill: true, cables: true, trees: true, autoCams: true, ps1: true, camanchaca: true, log: [] };
    return this._map;
  },
  render_mapa(body) {
    const S = this.mapState();
    const cv = h('canvas', { class: 'osm-canvas' });
    const draw = () => this.drawOsm(cv);
    const coords = h('span', { class: 'val' });
    const upd = () => { coords.textContent = `${S.lat.toFixed(5)}, ${S.lon.toFixed(5)}`; draw(); };
    // arrastrar para mover el mapa
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, lat: S.lat, lon: S.lon }; try { cv.setPointerCapture(e.pointerId); } catch {} });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const z = S.zoom, cx = lon2x(drag.lon, z) * 256 - (e.clientX - drag.x), cy = lat2y(drag.lat, z) * 256 - (e.clientY - drag.y);
      S.lon = x2lon(cx / 256, z); S.lat = y2lat(cy / 256, z); S.place = ''; upd();
    });
    cv.addEventListener('pointerup', () => { drag = null; });
    const zoomBtns = h('div', { class: 'osm-zoom' }, btn('＋', () => { S.zoom = Math.min(18, S.zoom + 1); draw(); }, 'mini'), btn('－', () => { S.zoom = Math.max(12, S.zoom - 1); draw(); }, 'mini'));
    const mapBox = h('div', { class: 'osm-box' }, cv, zoomBtns, h('div', { class: 'osm-attr' }, '© OpenStreetMap'));
    body.append(group('📍 Zona',
      h('div', { class: 'chips' }, ...Object.entries(PLACES).map(([k, p]) => btn(p.name, () => { S.lat = p.lat; S.lon = p.lon; S.place = k; this.refresh(); }, 'mini' + (S.place === k ? ' blue' : '')))),
      mapBox,
      cell('Centro', coords),
      (() => { const g = this.app.objects.get(this.app.selected), ref = g && !['mapa', 'terreno'].includes(g.userData.entity.type) && mapRef(this.app);
        return ref ? bar(btn(`📍 Llevar "${g.userData.entity.name}" al centro del cuadro`, () => {
          const d = g.userData.entity, w = ref.toWorld(S.lat, S.lon), b = new THREE.Box3().setFromObject(g), off = b.isEmpty() ? 0 : g.position.y - b.min.y;
          d.pos = [w.x, w.y + off, w.z].map(v => Math.round(v * 100) / 100); d.geo = { lat: +S.lat.toFixed(6), lon: +S.lon.toFixed(6), alt: 0 };
          this.app.updateEntity(d.id); this.app.changed();
          const o = this.app.editor.orbit, delta = w.clone().sub(o.target); o.target.add(delta); this.app.engine.camera.position.add(delta); o.update();
          this.toast('Movido a ' + S.lat.toFixed(5) + ', ' + S.lon.toFixed(5));
        })) : null; })(),
      cell('Radio de carga', select(RADII, String(S.radius), (v) => { S.radius = +v; })),
      cell('Objetos por chunk', num(S.items, (v) => { S.items = Math.max(0, Math.min(30, Math.round(v))); }, 1)),
      footer(`El mapa se carga por chunks de ${TILE} m alrededor del jugador. Al generar se bajan los 3×3 del centro; el resto llega mientras caminas y queda guardado en el teléfono.`)));
    body.append(group('⚙ Generación',
      cell('Proyecto nuevo', chk(S.newProject, (v) => { S.newProject = v; })),
      cell('Relieve lejano (6 km)', chk(S.far, (v) => { S.far = v; })),
      cell('Casas lejanas', chk(S.fill, (v) => { S.fill = v; })),
      cell('Postes y cables', chk(S.cables, (v) => { S.cables = v; })),
      cell('Árboles', chk(S.trees, (v) => { S.trees = v; })),
      cell('Cámaras fijas en escaleras', chk(S.autoCams, (v) => { S.autoCams = v; })),
      cell('Estilo PS1', chk(S.ps1, (v) => { S.ps1 = v; })),
      cell('Camanchaca', chk(S.camanchaca, (v) => { S.camanchaca = v; })),
      bar(btn('⬇ Descargar y generar', () => this.generateMap(false), 'blue'), btn('🧪 Cerro de prueba (sin internet)', () => this.generateMap(true)))));
    // ---- importar desde la galería ----
    const srcs = [...assets.list('geo'), ...assets.list('image')];
    if (S.importId && !assets.get(S.importId)) S.importId = '';
    const sel = assets.get(S.importId);
    const fileIn = h('input', { type: 'file', accept: '.osm,.kml,.kmz,.geojson,image/*', style: 'display:none', onchange: async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try { const a = await assets.add(f, 'Assets/Mapas'); S.importId = a.id; this.refresh(); } catch (err) { this.toast(err.message, 3000); }
    } });
    const imgOpts = sel?.kind === 'image' ? [
      cell('Tipo de imagen', select([{ value: 'auto', label: 'Mapa (detectar estilo)' }, { value: 'osm', label: 'Captura de OpenStreetMap' }, { value: 'google', label: 'Captura de mapa estilo Google' }, { value: 'dibujo', label: 'Dibujo propio (leyenda de colores)' }, { value: 'satelital', label: 'Foto satelital / aérea' }], S.imgStyle || 'auto', (v) => { S.imgStyle = v; this.refresh(); })),
      cell('Ancho real de la imagen', num(S.imgWidth || 500, (v) => { S.imgWidth = Math.max(50, Math.min(3000, v)); }, 10), h('span', { class: 'val' }, 'm')),
      (S.imgStyle || 'auto') !== 'satelital' ? cell('Detectar edificios', chk(S.imgBld !== false, (v) => { S.imgBld = v; })) : null,
      S.imgStyle === 'dibujo' ? h('div', { class: 'gf' }, 'Leyenda: negro/gris oscuro = edificio · blanco = calle · amarillo = avenida · naranjo = escalera · azul = agua · verde = parque. Lo demás es suelo.') : null,
    ] : [];
    const hmOpts = sel ? [
      cell('Imagen de alturas', select([{ value: '', label: sel.kind === 'image' ? '— plano —' : '— relieve real (internet) —' }, ...assets.list('image').filter(a => a.id !== S.importId).map(a => ({ value: a.id, label: a.name }))], S.hmId || '', (v) => { S.hmId = v; this.refresh(); })),
      S.hmId ? cell('Altura máxima', num(S.hmMax || 100, (v) => { S.hmMax = Math.max(1, v); }, 5), h('span', { class: 'val' }, 'm')) : null,
    ] : [];
    body.append(group('📥 Importar archivo o imagen',
      cell('Origen', select([{ value: '', label: srcs.length ? '— elige de la galería —' : '— la galería no tiene mapas ni imágenes —' }, ...srcs.map(a => ({ value: a.id, label: (a.kind === 'geo' ? '🌐 ' : '🖼 ') + a.name }))], S.importId || '', (v) => { S.importId = v; this.refresh(); }), btn('Subir…', () => fileIn.click(), 'mini'), fileIn),
      ...imgOpts, ...hmOpts,
      sel ? bar(btn('⬇ Generar desde ' + (sel.kind === 'geo' ? 'el archivo' : 'la imagen'), () => this.importMap(), 'blue')) : null,
      footer('Lee exportaciones de OpenStreetMap (.osm), Google Earth y My Maps (.kml/.kmz), GeoJSON, y capturas, dibujos o fotos aéreas de mapas. Ojo: las capturas de Google Maps/Earth tienen términos de uso que no permiten extraer sus datos; para algo que vayas a publicar usa OpenStreetMap o tus propios dibujos.')));
    const log = h('pre', { class: 'maplog' }, S.log.slice(-14).join('\n') || 'Listo para generar.');
    this._mapLog = log;
    body.append(group('📜 Registro', log), footer(ATTRIBUTION));
    upd();
    requestAnimationFrame(draw);
  },
  drawOsm(cv) {
    const S = this.mapState(), W = cv.clientWidth || 300, H = cv.clientHeight || 200, dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = '#d8d4cc'; x.fillRect(0, 0, W, H);
    const z = S.zoom, cx = lon2x(S.lon, z) * 256, cy = lat2y(S.lat, z) * 256;
    const x0 = cx - W / 2, y0 = cy - H / 2;
    let failed = 0;
    for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + H) / 256); ty++)
      for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + W) / 256); tx++) {
        const im = tileImg(z, tx, ty, () => { if (cv.isConnected) this.drawOsm(cv); });
        const px = tx * 256 - x0, py = ty * 256 - y0;
        if (im.complete && !im.failed && im.naturalWidth) x.drawImage(im, px, py);
        else { x.strokeStyle = '#bbb'; x.strokeRect(px, py, 256, 256); if (im.failed) failed++; }
      }
    if (failed) { x.fillStyle = '#333'; x.font = '11px Geneva,Verdana,sans-serif'; x.fillText('Sin conexión: el mapa base no carga (igual puedes generar el cerro de prueba)', 8, 16); }
    // cuadro de la zona
    const mpp = 156543.03392 * Math.cos(S.lat * Math.PI / 180) / 2 ** z, s = S.size / mpp, ts = TILE / mpp;
    x.strokeStyle = 'rgba(51,51,153,.35)'; x.lineWidth = 1;
    for (let k = -6; k <= 6; k++) {
      const o = (k + 0.5) * ts;
      x.beginPath(); x.moveTo(W / 2 + o, 0); x.lineTo(W / 2 + o, H); x.moveTo(0, H / 2 + o); x.lineTo(W, H / 2 + o); x.stroke();
    }
    x.fillStyle = 'rgba(51,51,153,.12)'; x.fillRect(W / 2 - s / 2, H / 2 - s / 2, s, s);
    x.strokeStyle = '#333399'; x.lineWidth = 2; x.strokeRect(W / 2 - s / 2, H / 2 - s / 2, s, s);
    x.beginPath(); x.moveTo(W / 2 - 6, H / 2); x.lineTo(W / 2 + 6, H / 2); x.moveTo(W / 2, H / 2 - 6); x.lineTo(W / 2, H / 2 + 6); x.stroke();
  },
  mapLog(t) {
    const S = this.mapState(); S.log.push(t);
    if (this._mapLog?.isConnected) { this._mapLog.textContent = S.log.slice(-14).join('\n'); this._mapLog.scrollTop = 1e6; }
  },
  async generateMap(offline) {
    const S = this.mapState();
    if (this._genBusy) return this.toast('Ya se está generando un mapa…');
    this._genBusy = true; S.log = [];
    const name = (S.place && PLACES[S.place]?.name) || 'Valparaíso';
    try {
      let meta;
      if (offline) { this.mapLog('Mundo de prueba sin internet (infinito, por chunks)…'); meta = syntheticStreamMeta({ name: name + ' (prueba)', lat: S.lat, lon: S.lon }); }
      else { this.mapLog(`Preparando ${name}: relieve lejano…`); meta = await downloadStreamMeta({ lat: S.lat, lon: S.lon, name }, (t) => this.mapLog(t)); }
      await this.setupMapProject(meta, { radius: S.radius, items: S.items });
    } catch (err) { this.mapFail(err); } finally { this._genBusy = false; }
  },
  async importMap() {
    const S = this.mapState(), a = assets.get(S.importId);
    if (!a) return this.toast('Elige un archivo o imagen');
    if (this._genBusy) return this.toast('Ya se está generando un mapa…');
    this._genBusy = true; S.log = [];
    try {
      this.mapLog(`Leyendo ${a.name}…`);
      const buf = await assets.buffer(a.id), heightBuf = S.hmId ? await assets.buffer(S.hmId) : null;
      const opts = { name: a.name.replace(/\.[^.]+$/, ''), heightBuf, maxH: S.hmMax || 100 };
      const data = a.kind === 'geo' ? await importVector(buf, a.name, opts, (t) => this.mapLog(t))
        : await importImage(buf, a.name, { ...opts, style: S.imgStyle || 'auto', widthM: S.imgWidth || 500, buildings: S.imgBld !== false, center: { lat: S.lat, lon: S.lon } }, (t) => this.mapLog(t));
      await this.setupMapProject(data, {});
    } catch (err) { this.mapFail(err); } finally { this._genBusy = false; }
  },
  mapFail(err) { console.error(err); this.mapLog('Error: ' + err.message); this.toast('No se pudo generar: ' + err.message, 4000); },
  async setupMapProject(data, extra) {
    const app = this.app, S = this.mapState(), stream = !!data.stream;
    const json = JSON.stringify(data);
    const a = await assets.add(new File([json], `${data.name}.mapa.json`, { type: 'application/json' }), 'Assets/Mapas');
    this.mapLog(`Guardado en Recursos › Assets/Mapas (${Math.round(json.length / 1024)} KB)`);
    if (S.newProject) {
      await app.newProject(data.name, 'vacio');
      for (const g of [...app.objects.values()]) { const d = g.userData.entity; if (d.type === 'plano' || d.type === 'luz') app.removeEntity(d.id); }
    } else {
      for (const g of [...app.objects.values()]) { const d = g.userData.entity; if (d.type === 'mapa' || d.props?.autoMapa) app.removeEntity(d.id); }
    }
    const t0 = performance.now();
    this.mapLog('Construyendo terreno, edificios y detalles…');
    const g = await app.addEntity(defaultData('mapa', { name: data.name, map: { asset: a.id, far: S.far, fill: S.fill, cables: S.cables, trees: S.trees, lod: 1, bld: { ...BLD_DEFAULTS }, over: {}, ...extra } }), { select: false });
    const city = g.userData.city;
    if (!city) throw new Error('No se pudo construir el mapa');
    if (stream) { this.mapLog('Bajando y construyendo los 3×3 chunks del centro…'); await city.preload(1, new THREE.Vector3(), (t) => this.mapLog(t)); }
    this.mapLog(`${city.buildings.length} edificios listos en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    const sp = suggestSpawn(city);
    let spawn = [...app.objects.values()].find(o => o.userData.entity.type === 'spawn');
    if (!spawn) spawn = await app.addEntity(defaultData('spawn'), { silent: true });
    const sd = spawn.userData.entity; sd.pos = sp.pos.map(v => Math.round(v * 100) / 100); sd.rot = [0, Math.round(sp.yaw), 0]; app.updateEntity(sd.id);
    if (S.autoCams) {
      const shots = stairShots(city, 8);
      for (const [i, sh] of shots.entries()) {
        const z = await app.addEntity(defaultData('trigger', { name: `Zona plano ${i + 1}`, pos: sh.zone.pos, rot: sh.zone.rot, scl: sh.zone.scl, props: { autoMapa: '1' } }), { silent: true });
        await app.addEntity(defaultData('camara', { name: `Cámara plano ${i + 1}`, pos: sh.cam.pos, rot: sh.cam.rot, cam: { fov: 58, zone: z.userData.entity.id, hiRes: true, detail: true }, props: { autoMapa: '1' } }), { silent: true });
      }
      if (shots.length) this.mapLog(`${shots.length} cámara(s) fija(s) en escaleras`);
    }
    const s = app.settings;
    s.drawDistance = 1800; s.fogDensity = 0.0011; s.fog = '#b9c6d2';
    if (s.skybox.mode === 'color') s.skybox.mode = 'procedural';
    s.ps1 = { ...s.ps1, on: S.ps1 }; s.camanchaca = { ...s.camanchaca, on: S.camanchaca, top: 20, thick: 38, dens: 0.0045 };
    await app.applySettings();
    app.emit('scene'); app.changed(); app.saveLocal(true);
    const e = app.editor, tp = new THREE.Vector3(...sd.pos);
    e.orbit.target.copy(tp);
    const cp = tp.clone().add(new THREE.Vector3(70, 0, 90));
    cp.y = Math.max(tp.y + 55, city.heightAt(cp.x, cp.z) + 45);
    for (const b of city.buildings) cp.y = Math.max(cp.y, Math.hypot(b.cx - cp.x, b.cz - cp.z) < 25 ? b.top + 15 : 0);
    app.engine.camera.position.copy(cp); e.orbit.update();
    if (city.onStatus) city.onStatus = null;
    this.mapLog(stream ? '¡Listo! Al jugar, los chunks se cargan a tu alrededor.' : '¡Listo! Pulsa ▶ para recorrerlo.');
    this.toast(`${data.name} generado`);
  },
};
