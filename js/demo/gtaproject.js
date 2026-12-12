// "Valparaíso Libre": proyecto de demostración de mundo abierto tipo GTA, armado solo con las
// herramientas del motor (Mapa OSM, Ciudad viva, Vehículos, Misiones, Escenas, Lienzo UI, HUD,
// controles táctiles). Con internet usa calles y edificios reales de Valparaíso; sin internet,
// un cerro sintético.
import * as THREE from 'three';
import { defaultData } from '../core/gameobject.js';
import { assets } from '../core/assets.js';
import { downloadMap, syntheticMap } from '../map/geo.js';
import { BLD_DEFAULTS } from '../map/city.js';
import { UI_TEMPLATES } from '../ui/model.js';
import { LIFE_DEFAULTS } from '../play/citylife.js';
import { VEHICLE_KINDS, CAR_COLORS } from '../game/vehicles.js';

const isCar = (k) => ['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street'].includes(k);
const RW = { trunk: 12, primary: 11, secondary: 9, tertiary: 8, residential: 6, unclassified: 6, living_street: 5 };
const r2 = (v) => Math.round(v * 100) / 100;
// Plaza Sotomayor ↔ Cerro Concepción: el plan, los cerros y el puerto en un solo cuadro
export const GTA_CENTER = { lat: -33.0418, lon: -71.6272, size: 900 };

function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('sin respuesta')), ms))]); }

// puntos sobre calles de autos (posición en el carril derecho + dirección)
function roadSpots(city) {
  const out = [];
  for (const r of city.data.roads || []) {
    if (!isCar(r.kind) || r.pts.length < 2) continue;
    const w = r.w || RW[r.kind] || 6;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az); if (L < 8) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let t = 4; t < L - 4; t += 14) {
        const x = ax + dx * t, z = az + dz * t;
        out.push({ x, z, dx, dz, w, kind: r.kind, y: city.heightAt(x, z) });
      }
    }
  }
  return out.filter(s => s.y > 0.4);
}

export async function createGTAProject(app, { name = 'Valparaíso Libre', real = true } = {}, log = () => {}) {
  // 1) el mapa
  let data = null;
  if (real) {
    try {
      log('Descargando calles y edificios reales de Valparaíso (OpenStreetMap)…');
      data = await withTimeout(downloadMap({ ...GTA_CENTER, name: 'Valparaíso' }, log), 150000);
    } catch (e) { log('Sin conexión con OpenStreetMap (' + e.message + '): uso un cerro sintético'); data = null; }
  }
  if (!data) data = syntheticMap({ name: 'Valparaíso (sintético)', size: 760 });
  const json = JSON.stringify(data);
  const mapAsset = await assets.add(new File([json], `${data.name}.mapa.json`, { type: 'application/json' }), 'Assets/Mapas');
  log(`Mapa guardado (${Math.round(json.length / 1024)} KB)`);

  // 2) proyecto y escena del nivel
  await app.newProject(name, 'vacio');
  for (const g of [...app.objects.values()]) { const d = g.userData.entity; if (['plano', 'luz', 'spawn'].includes(d.type)) app.removeEntity(d.id); }
  app.renameScene(app.sceneId, 'Valparaíso');
  log('Construyendo la ciudad…');
  const mapOpts = { asset: mapAsset.id, far: true, fill: true, cables: true, trees: true, lod: 1, bld: { ...BLD_DEFAULTS }, over: {} };
  const mg = await app.addEntity(defaultData('mapa', { name: data.name, map: { ...mapOpts } }), { silent: true });
  const city = mg.userData.city;
  if (!city) throw new Error('No se pudo construir el mapa');
  log(`${city.buildings.length} edificios · ${data.roads?.length || 0} calles`);

  // 3) punto de inicio: vereda de una calle cerca del centro
  const spots = roadSpots(city);
  if (spots.length < 12) throw new Error('El mapa tiene muy pocas calles para autos');
  const coll = city.collide;
  const free = (x, y, z) => !coll?.insideBuilding?.(x, y + 1, z);
  spots.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  let start = spots.find(s => { const o = s.w / 2 + 1.6, x = s.x + s.dz * o, z = s.z - s.dx * o; return free(x, city.heightAt(x, z), z); }) || spots[0];
  const so = start.w / 2 + 1.6, sx = start.x + start.dz * so, sz = start.z - start.dx * so;
  const sp = [r2(sx), r2(city.heightAt(sx, sz) + 0.2), r2(sz)];
  const spawnYaw = Math.atan2(start.dz, -start.dx) * 180 / Math.PI;   // mirando hacia la calle
  await app.addEntity(defaultData('spawn', { pos: sp, rot: [0, Math.round(spawnYaw), 0] }), { silent: true });
  const S = new THREE.Vector3(sp[0], sp[1], sp[2]);
  const dist = (s) => Math.hypot(s.x - S.x, s.z - S.z);

  // 4) vehículos estacionados (carril derecho, mirando según la calle)
  log('Estacionando vehículos…');
  const placed = [];
  const parkAt = async (s, kind, color = '') => {
    const lane = Math.min(2.4, s.w / 4 + 0.6), x = s.x - s.dz * lane, z = s.z + s.dx * lane;
    const yaw = Math.atan2(-s.dx, -s.dz) * 180 / Math.PI;
    placed.push(s);
    const d = defaultData('vehiculo', { name: VEHICLE_KINDS[kind].label, pos: [r2(x), r2(city.heightAt(x, z)), r2(z)], rot: [0, Math.round(yaw), 0] });
    d.vehicle.kind = kind; d.vehicle.color = color;
    return app.addEntity(d, { silent: true });
  };
  const farFromPlaced = (s, m) => placed.every(p => Math.hypot(p.x - s.x, p.z - s.z) > m);
  const near = spots.filter(s => dist(s) > 8 && dist(s) < 140).sort((a, b) => dist(a) - dist(b));
  const first = near.find(s => dist(s) > 10 && farFromPlaced(s, 8)) || near[0];
  const sports = await parkAt(first, 'deportivo', '#e0a22a');
  const fleet = [['sedan', CAR_COLORS[1]], ['taxi', ''], ['camioneta', CAR_COLORS[5]], ['sedan', CAR_COLORS[0]], ['micro', ''], ['policia', ''], ['sedan', CAR_COLORS[9]]];
  for (const [kind, color] of fleet) { const s = near.find(x => farFromPlaced(x, 22)); if (s) await parkAt(s, kind, color); }

  // 5) misiones (en orden): caminar al auto, manejar al mirador, escapar, juntar plata, llegar al puerto
  log('Escribiendo las misiones…');
  const ring = spots.filter(s => dist(s) > 200 && dist(s) < 340);
  const mirador = (ring.length ? ring : spots).reduce((a, b) => (b.y > a.y ? b : a));
  const puerto = spots.filter(s => Math.hypot(s.x - mirador.x, s.z - mirador.z) > 180).reduce((a, b) => (b.y < a.y ? b : a), spots[0]);
  const M = async (order, title, text, kind, s, extra = {}) => {
    const pos = s ? [r2(s.x), r2(city.heightAt(s.x, s.z)), r2(s.z)] : sp;
    const d = defaultData('mision', { name: `Misión ${order}: ${title}`, pos });
    Object.assign(d.mission, { order, title, text, kind, ...extra });
    return app.addEntity(d, { silent: true });
  };
  const sv = sports.position;
  await M(1, 'Bienvenido a Valparaíso', 'Camina hasta el deportivo amarillo', 'llegar', { x: sv.x, z: sv.z }, { radius: 4, reward: 50 });
  await M(2, 'El encargo', 'Maneja hasta el mirador del cerro antes de que se acabe el tiempo', 'conducir', mirador, { radius: 7, reward: 300, time: 150 });
  await M(3, 'Calor en el plan', 'Los pacos te vieron. ¡Piérdelos!', 'escapar', mirador, { stars: 2, reward: 500, radius: 3 });
  await M(4, 'Pa\' la micro', 'Junta $1.500 recogiendo billetes por la ciudad', 'dinero', null, { goal: 1500, reward: 250, radius: 3 });
  await M(5, 'El último viaje', 'Llega al puerto en un vehículo', 'conducir', puerto, { radius: 8, reward: 1000, time: 180, final: true });

  // 6) ciudad viva, armas y ajustes del mundo
  await app.addEntity(defaultData('vida', { name: 'Ciudad viva', pos: [sp[0], sp[1] + 3, sp[2]], life: { ...LIFE_DEFAULTS, traffic: 14, peds: 26, money: 22, startMoney: 100 } }), { silent: true });
  const s = app.settings;
  s.drawDistance = 1600; s.fogDensity = 0.0012; s.fog = '#b9c6d2';
  if (s.skybox.mode === 'color') s.skybox.mode = 'procedural';
  s.ps1 = { ...s.ps1, on: true }; s.camanchaca = { ...s.camanchaca, on: true, top: 20, thick: 38, dens: 0.0035 };
  s.game = { ...s.game, startItems: 'bate:1, escopeta:1, cartuchos:30, botiquin_obj:2, linterna:1', startHour: 16.5 };
  await app.applySettings();

  // 7) lienzo del nivel: HUD de mundo abierto + pausa + "estás frito" + victoria; HUD de lentes simplificado
  log('Diseñando la interfaz…');
  const death = UI_TEMPLATES.muerte.make(); const dt = death.find(e => e.name === 'Muerte · título'); if (dt) dt.text.value = 'ESTÁS FRITO';
  const win = UI_TEMPLATES.victoria.make(); const wt = win.find(e => e.name === 'Victoria · título'); if (wt) wt.text.value = '¡VALPARAÍSO ES TUYO!';
  const wb = win.find(e => e.type === 'boton'); if (wb) { wb.text.value = 'Volver al menú'; wb.button.actions = [{ do: 'escena', p: { escena: 'Menú principal' } }]; }
  const pause = UI_TEMPLATES.pausa.make(); const pq = pause.find(e => e.text?.value === 'Menú / salir'); if (pq) { pq.text.value = 'Menú principal'; pq.button.actions = [{ do: 'escena', p: { escena: 'Menú principal' } }]; }
  app.sceneUI.elements = [...UI_TEMPLATES.hudMundo.make(), ...pause, ...death, ...win];
  app.sceneUI.hud.show.info = false;    // el reloj/objetivos de los lentes no aplican aquí
  app.emit('ui');
  // cámara del editor sobre el inicio
  app.editor.orbit.target.copy(S); app.engine.camera.position.set(S.x + 60, S.y + 70, S.z + 80); app.editor.orbit.update();
  app.changed(); app.saveLocal(true);

  // 8) escena de menú: la misma ciudad de fondo, al atardecer, con la cámara girando sobre la bahía
  log('Creando el menú principal…');
  app.storeScene();
  const lvl = app.currentScene();
  const menuEnts = [structuredClone(lvl.entities.find(e => e.type === 'mapa'))];
  const menuUI = { menuCam: 'girar', elements: UI_TEMPLATES.menuPrincipal.make({ firstLevel: 'Valparaíso', title: 'VALPARAÍSO LIBRE' }) };
  const sub = menuUI.elements.find(e => e.name === 'Subtítulo'); if (sub) { sub.text.value = '<i>un mundo abierto hecho en el celular · Nextco Engine</i>'; sub.pos = [44, -112]; sub.size = [560, 24]; sub.text.size = 14; }
  const tit = menuUI.elements.find(e => e.name === 'Título'); if (tit) { tit.size = [600, 80]; tit.pos = [40, -28]; Object.assign(tit.text, { size: 56, auto: true, min: 24, max: 56, wrap: false }); }
  const menu = { id: 's' + Date.now().toString(36) + 'm', name: 'Menú principal', kind: 'menu', inBuild: true,
    settings: { ...structuredClone(lvl.settings), game: { ...lvl.settings.game, startHour: 17.8 } }, entities: menuEnts, ui: menuUI,
    view: { pos: [r2(S.x + 140), r2(S.y + 120), r2(S.z + 160)], target: [r2(mirador.x), r2(mirador.y), r2(mirador.z)] } };
  app.proj.scenes.unshift(menu); app.proj.start = menu.id;
  app.saveLocal(true); app.emit('scenes');
  log('¡Listo! ▶ Juego › Jugar desde la escena inicial');
  return { city, spawn: sp, missions: 5 };
}
