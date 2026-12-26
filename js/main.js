// NEXTCO ENGINE — "siguiente río": motor 3D hecho en el celular, para el celular. Punto de entrada.
import { migrateStorage } from './core/migrate.js';   // primero: pasa los datos antiguos a los nombres de Nextco
import { bindLibrary, setSombreado, materialAlCrear, copiarMateriales } from './core/materials.js';
import { sombreadoEnUso } from './core/gpu.js';
import { EnvLight, RENDER_DEFAULTS } from './core/envlight.js';
import { ViewShading } from './editor/shading.js';
import { Workspaces } from './editor/workspaces.js';
import { PadEditor } from './editor/padeditor.js';
import { applyPrefs, frameGate } from './editor/prefs.js';
import * as THREE from 'three';
import { Engine } from './core/engine.js';
import { assets } from './core/assets.js';
import { buildObject, buildVisual, applyTransform, disposeObject, uid, defaultData, TYPES } from './core/gameobject.js';
import { StateMachine } from './core/fsm.js';
import { World, WEATHERS } from './core/world.js';
import { SKY_DEFAULTS } from './core/skybox.js';
import { ParticleManager } from './core/particles.js';
import { updateSprites } from './core/gameobject.js';
import { QUALITY } from './core/engine.js';
import { normalizePerf } from './core/optimize.js';
import { audio, AUDIO_SETTINGS, PROC_SOUNDS } from './core/audio.js';
import { Clases } from './editor/reutil.js';
import { VerCaminar } from './editor/vercaminar.js';
import { Calles } from './game/callesmalla.js';
import { TrazaCalles } from './editor/trazacalles.js';
import { History } from './core/history.js';
import { anotar, clases, enlazar, foto, reponer, sincronizar } from './core/reutilizar.js';
import { ITEMS } from './game/items.js';
import { CONTROLLER_PRESETS, controllerFromPreset } from './play/controller.js';
import { GameConsole } from './core/console.js';
import { projects, DEFAULT_GAME } from './core/projects.js';
import { Editor } from './editor/editor.js';
import { UI, toast } from './editor/ui.js';
import { PlayMode } from './play/play.js';
import { escenaPrueba } from './play/pruebalogica.js';
import { demoScene } from './demo/fpsdemo.js';
import { R32, applyR32Settings } from './map/retro32.js';
import { CITY_CFG, tickCities } from './map/city.js';
import { tickStreamers } from './map/stream.js';
import { WorldEditor } from './world/worldeditor.js';
import { ViewGizmo } from './editor/viewgizmo.js';
import { CtxBar } from './editor/ctxbar.js';
import { BRAND, setFavicon } from './core/brand.js';
import { Gestures } from './editor/gestures.js';
import { loadBundledGame } from './core/package.js';
import { deliver } from './core/deliver.js';
import { SceneTree } from './core/tree.js';
import { normalizeUI, UI_TEMPLATES } from './ui/model.js';
import { UIEditor } from './editor/uieditor.js';
import { ProjectHub } from './editor/hub.js';
import { registerFonts } from './ui/canvas.js';
import { CajaNegra, cajaNegra } from './core/cajanegra.js';
const _fwd = new THREE.Vector3();

export const VERSION = '3.28';
const DEFAULT_SETTINGS = { sky: '#1d2430', skyImage: '', fog: '#1d2430', fogDensity: 0.01, ambient: 0.6, retro: true, showFps: false, fogInEditor: false, quality: 'media', previewFx: true };

class App {
  constructor() {
    // ¿la sesión anterior se cayó? Entonces esta arranca en modo seguro, ANTES de
    // pedir el contexto gráfico, para no repetir lo mismo que la tumbó.
    this.caidaAnterior = CajaNegra.revisarAnterior();
    if (this.caidaAnterior) { sessionStorage.setItem('nx_seguro_sesion', '1'); CajaNegra.olvidarCaida(); }
    if (sessionStorage.getItem('nx_safe') === '1') sessionStorage.setItem('nx_seguro_sesion', '1');
    window.__nxSeguro = sessionStorage.getItem('nx_seguro_sesion') === '1';
    this.engine = new Engine(document.getElementById('viewport'));
    this.engine.app = this;   // para avisar si se pierde el contexto gráfico
    this.world = new World(this.engine);
    this.env = new EnvLight(this);   // reflejos del cielo o de estudio, mapeo de tonos, sombras
    this.shading = new ViewShading(this);   // modos de vista Sólido / Material / Render
    this.particles = new ParticleManager(this.engine);
    this.history = new History(this, this.engine.pol?.deshacer || 60);
    // el sombreado se decide antes de crear el primer material del proyecto
    setSombreado(sombreadoEnUso(this.engine.pol));
    cajaNegra.anota('sombreado', sombreadoEnUso(this.engine.pol));
    this.tree = new SceneTree(this);
    this.version = VERSION;
    this.objects = new Map();
    this.settings = this.normalizeSettings({});
    this.selected = null;
    this.playing = false;
    this.projectId = null;
    this.proj = null;          // proyecto completo: { scenes:[…], start, current }
    this.sceneId = null;       // escena abierta en el editor
    this.playSceneId = null;   // escena que se está jugando
    this.sceneUI = normalizeUI(null);   // lienzo UI de la escena actual
    this._handlers = {};
    this._loadToken = 0;
  }
  on(ev, fn) { (this._handlers[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const fn of this._handlers[ev] || []) fn(...a); }
  normalizeSettings(s) {
    const out = { ...DEFAULT_SETTINGS, ...(s || {}), game: { ...DEFAULT_GAME, ...(s?.game || {}) } };
    // migración: proyectos sin skybox usan su color / imagen de cielo anterior
    const legacy = s?.skybox ? {} : (out.skyImage ? { mode: 'imagen', image: out.skyImage } : { mode: 'color', horizon: out.sky });
    out.skybox = { ...SKY_DEFAULTS, ...legacy, ...(s?.skybox || {}) };
    out.skybox.cube = [...(out.skybox.cube || []), '', '', '', '', '', ''].slice(0, 6);
    out.audio = { ...AUDIO_SETTINGS, ...(s?.audio || {}) };
    out.fx = { vignette: 0.3, scanlines: 0, grain: 0, grade: 'ninguno', shake: 1, speedLines: true, impacts: true, ...(s?.fx || {}) };
    out.r32 = { on: false, snap: 120, affine: 0.35, dither: true, ...(s?.r32 || {}) };
    out.camanchaca = { on: false, top: 40, thick: 45, dens: 0.012, color: '#c9d3dc', ...(s?.camanchaca || {}) };
    out.drawDistance = +(s?.drawDistance) || 600;
    out.render = { ...RENDER_DEFAULTS, ...(s?.render || {}) };
    out.perf = normalizePerf(s?.perf);
    return out;
  }

  async init() {
    const step = (t) => window.nxStep?.(t);
    step('Revisando datos guardados…');
    await migrateStorage();
    step('Cargando recursos…');
    try { await assets.init(); } catch (e) { console.warn(e); toast('IndexedDB no disponible: no se podrán guardar assets', 4000); }
    this.console = new GameConsole();
    this.editor = new Editor(this);
    this.play = new PlayMode(this);
    // Máquina de estados del PROGRAMA (fuera del juego)
    this.mode = new StateMachine(this, { editor: {}, juego: {} }, 'editor', 'programa');
    this.ui = new UI(this); this.reutil = new Clases(this); this.verCaminar = new VerCaminar(this); this.calles = new Calles(this); this.traza = new TrazaCalles(this);
    this.worldEd = new WorldEditor(this);
    this.view = new ViewGizmo(this);
    this.ctxbar = new CtxBar(this);
    this.gestures = new Gestures(this);
    setFavicon();
    this.uiEd = new UIEditor(this);
    frameGate(this.engine);
    this.ui.ws = new Workspaces(this);
    this.hub = new ProjectHub(this);
    this.pad = new PadEditor(this);   // mando (v3.16)
    registerFonts().catch(() => {});
    assets.onChange(() => registerFonts().catch(() => {}));
    registerCommands(this);

    const fpsEl = document.getElementById('fps');
    this.engine.updaters.add((dt) => {
      // vista Render = como en el juego (luces, niebla y sombras reales); Sólido y Material usan la luz pareja del editor
      this.world.editorView = !this.playing && !this.settings.fogInEditor && this.shading?.active !== 'render';
      const running = this.playing && this.play.fsm?.is('jugando');
      this.world.update(dt, running, this.engine.camera.position);
      // sistemas visibles también en el editor (vista previa)
      const objs = this.objects.values();
      updateSprites(this.objects.values(), this.engine.camera, this.playing && !running ? 0 : dt);
      this.particles.paused = this.playing ? !running : !this.settings.previewFx;
      this.particles.sync(objs);
      this.particles.update(dt, this.engine.camera, this.engine.renderer);
      // estilo retro 32 bits, camanchaca, noche (ventanas y faroles) y animación de la ciudad
      applyR32Settings(this.settings, this.engine.camera.aspect);
      if (this.view?.ortho && !this.playing) R32.cam.value.w = 0;   // sin camanchaca en vista ortográfica (la cámara está lejos)
      R32.night.value = this.world.dayNight ? 1 - (this.world.dayFactor ?? 1) : 0;
      R32.time.value += dt;
      tickCities(this.playing && !running ? 0 : dt);
      // mapas por chunks: siguen al jugador (en juego) o al punto que mira el editor
      {
        const cam = this.engine.camera, fwd = _fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
        const focus = this.playing && this.play?.pos ? this.play.pos : (this.editor?.orbit?.target || cam.position);
        tickStreamers(dt, focus, fwd);
      }
      fpsEl.classList.toggle('hidden', !this.settings.showFps);
      if (this.settings.showFps) fpsEl.textContent = `${this.engine.fps} FPS · ${this.objects.size} obj · ${this.world.clock()}`;
    });
    this.console.onToggle = (open) => {
      if (!this.playing) return;
      if (open && this.play.fsm.is('jugando')) { this.play.pause(false); this._consolePause = true; }
      else if (!open && (this._consolePause || (this.play.fsm.is('pausa') && document.getElementById('pause-menu').classList.contains('hidden') && !this.play.canvas.hasState('pausa')))) { this._consolePause = false; this.play.resume(); }
    };

    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window._nxInstall = e; });
    // app instalable (PWA): funciona sin conexión y permite exportar desde Chrome
    if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.NextcoNative) navigator.serviceWorker.register('sw.js').catch(() => {});
    // ¿es un juego compilado? (game/nextco.json junto al motor) → modo jugador, sin editor
    step('Preparando proyectos…');
    if (await loadBundledGame(this)) { document.getElementById('boot')?.remove(); return; }
    const safe = sessionStorage.getItem('nx_safe'); sessionStorage.removeItem('nx_safe');
    // proyectos: migración de v0.1 y demo inicial
    if (!projects.list().length) {
      let old = null; try { old = JSON.parse(localStorage.getItem('nextco_v01_escena') || 'null'); } catch { old = null; }
      if (old?.entities?.length) projects.create('Mi escena (v0.1)', old);
      projects.currentId = projects.create('Demo FPS retro', demoScene());
      localStorage.setItem('nextco_demo_v4', '1'); localStorage.setItem('nextco_demo_v6', '1');
    }
    // nuevo demo de la v0.3 (una sola vez): muestra skybox, partículas, física, eventos y animación
    if (!localStorage.getItem('nextco_demo_v6')) {
      projects.currentId = projects.create('Demo v0.6 (guantes e inventario)', demoScene());
      for (const k of ['nextco_demo_v3', 'nextco_demo_v4', 'nextco_demo_v6']) localStorage.setItem(k, '1');
    }
    const id = projects.get(projects.currentId) ? projects.currentId : projects.list()[0].id;
    // primero el Hub: selector de proyectos (se puede desactivar)
    step('Abriendo…');
    if (safe || (localStorage.getItem('nextco_hub') !== '0' && !new URLSearchParams(location.search).has('directo'))) this.hub.show(true);
    else await this.openProject(id, false);
    document.getElementById('boot').remove();
    sessionStorage.removeItem('nx_rec');
    if (safe) toast('Modo seguro: elige un proyecto en el Hub');
    if (this.caidaAnterior) this.ui.informeCaida?.(this.caidaAnterior);
    else if (window.__nxSeguro) toast('Modo seguro: sin sombras, sin entornos y a menor resolución. Sal desde Mundo y cielo › Dispositivo.', 6000);
    watchUpdates();
  }

  // ---------------- proyectos ----------------
  get projectName() { return projects.get(this.projectId)?.name || 'Sin proyecto'; }
  async openProject(id, notify = true) {
    if (this.playing) await this.stopPlay();
    if (this.uiEd?.active) this.uiEd.close();
    if (this.projectId && this.projectId !== id) { this.captureThumb(); this.saveLocal(true); }
    const data = projects.load(id);
    if (!data) { toast('No se pudo abrir el proyecto'); return false; }
    this.projectId = id; projects.currentId = id;
    this.proj = normalizeProject(data);
    bindLibrary(this.proj); enlazar(this.proj);   // materiales, funciones, mensajes y clases del proyecto
    this.sceneId = null;
    await this.openScene(this.proj.current, false);
    if (notify) toast(`Proyecto: ${this.projectName}`);
    return true;
  }
  async newProject(name, template = 'vacio') {
    const data = projectTemplate(template, name);
    const id = projects.create(name || 'Proyecto nuevo', data);
    await this.openProject(id);
    return id;
  }
  captureThumb() {
    if (!this.projectId || this.playing) return;
    try {
      const r = this.engine.renderer, src = r.domElement;
      r.render(this.engine.scene, this.engine.camera);
      const c = document.createElement('canvas'); c.width = 192; c.height = 108;
      const k = Math.min(src.width / 192, src.height / 108), sw = 192 * k, sh = 108 * k;
      c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, 192, 108);
      projects.setThumb(this.projectId, c.toDataURL('image/jpeg', 0.6));
    } catch (e) { console.warn('miniatura', e); }
  }

  // ---------------- escenas (orden del juego y escena inicial) ----------------
  get scenes() { return this.proj?.scenes || []; }
  get buildScenes() { return this.scenes.filter(s => s.inBuild !== false); }
  get sceneName() { return this.currentScene()?.name || ''; }
  currentScene() { return this.scenes.find(s => s.id === (this.playing ? this.playSceneId : this.sceneId)) || null; }
  sceneById(ref) {
    if (!ref) return null;
    const r = String(ref).trim().toLowerCase();
    return this.scenes.find(s => s.id === ref) || this.scenes.find(s => s.name.toLowerCase() === r) || null;
  }
  storeScene() {   // vuelca la escena abierta en el proyecto (no durante el juego)
    if (this.playing || !this.proj || !this.sceneId) return;
    const sc = this.scenes.find(s => s.id === this.sceneId); if (!sc) return;
    if (clases().length) for (const g of this.objects.values()) if (g.userData.entity.clase) anotar(g.userData.entity);
    const d = this.serialize();
    sc.settings = d.settings; sc.entities = d.entities; sc.ui = d.ui;
    const cam = this.engine.camera, t = this.editor?.orbit?.target;
    if (t) sc.view = { pos: cam.position.toArray().map(v => +v.toFixed(2)), target: t.toArray().map(v => +v.toFixed(2)) };
  }
  serializeProject() { this.storeScene(); return this.proj; }
  async openScene(id, notify = true) {
    if (this.playing) await this.stopPlay();
    const sc = this.sceneById(id) || this.scenes[0]; if (!sc) return;
    if (this.sceneId && this.sceneId !== sc.id) this.storeScene();
    this.sceneId = sc.id; this.proj.current = sc.id;
    await this.loadScene(sc);
    this.history.reset();
    if (sc.view?.target) {
      this.editor.orbit.target.fromArray(sc.view.target); this.engine.camera.position.fromArray(sc.view.pos); this.editor.orbit.update();
    } else this.frameAll();
    this.emit('project'); this.emit('scenes');
    this.saveLocal(true);
    if (notify) toast(`Escena: ${sc.name}`);
  }
  async createScene(name, kind = 'nivel', template = 'vacio') {
    if (!this.proj) return null;
    this.storeScene();
    const base = template === 'copia' ? structuredClone(this.serialize()) : sceneTemplate(template, { firstLevel: this.buildScenes.find(s => s.kind !== 'menu')?.name, title: this.projectName });
    if (template === 'vacio') base.settings.game.rodear = !!this.settings.game.rodear;   // como la escena abierta
    let nm = (name || 'Escena').trim(), k = 2; while (this.scenes.some(s => s.name.toLowerCase() === nm.toLowerCase())) nm = `${(name || 'Escena').trim()} ${k++}`;
    const sc = { id: sid(), name: nm, kind: template === 'menu' ? 'menu' : kind, inBuild: true, settings: base.settings, entities: base.entities, ui: base.ui || null };
    if (template === 'menu') { this.proj.scenes.unshift(sc); this.proj.start = sc.id; } else this.proj.scenes.push(sc);
    await this.openScene(sc.id);
    return sc;
  }
  async deleteScene(id) {
    if (this.scenes.length <= 1) { toast('El proyecto necesita al menos una escena'); return; }
    const i = this.scenes.findIndex(s => s.id === id); if (i < 0) return;
    this.proj.scenes.splice(i, 1);
    if (this.proj.start === id) this.proj.start = this.scenes[0].id;
    if (this.sceneId === id) { this.sceneId = null; await this.openScene(this.scenes[Math.max(0, i - 1)].id, false); }
    else { this.saveLocal(true); this.emit('scenes'); }
  }
  async duplicateScene(id) {
    this.storeScene();
    const s = this.scenes.find(x => x.id === id); if (!s) return;
    const c = structuredClone(s); c.id = sid(); c.name = s.name + ' (copia)';
    this.proj.scenes.splice(this.scenes.indexOf(s) + 1, 0, c);
    this.saveLocal(true); this.emit('scenes');
  }
  renameScene(id, name) { const s = this.scenes.find(x => x.id === id); if (s && name.trim()) { s.name = name.trim(); this.saveLocal(true); this.emit('scenes'); this.emit('project'); } }
  moveScene(id, dir) {
    const a = this.scenes, i = a.findIndex(s => s.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; this.saveLocal(true); this.emit('scenes');
  }
  setSceneProp(id, k, v) { const s = this.scenes.find(x => x.id === id); if (s) { s[k] = v; if (k === 'start') { delete s.start; this.proj.start = id; } this.saveLocal(true); this.emit('scenes'); } }
  // durante el juego: cambiar de escena con fundido (o abrirla, en el editor)
  async gotoScene(ref, { carry = true, llegada = '', partida = null } = {}) {
    const sc = this.sceneById(ref);
    if (!sc) { const m = `No existe la escena "${ref}"`; if (this.playing) this.play.message(m, 2200); else toast(m); return false; }
    if (!this.playing) { await this.openScene(sc.id); return true; }
    if (this._going) return false;
    this._going = true; if (sc.kind === 'menu' && sc.settings?.game?.recordar) carry = false;   // al menú no se lleva la partida: se retoma con "Cargar partida"
    const fade = document.getElementById('scene-fade');
    fade.classList.add('on'); await new Promise(r => setTimeout(r, 260));
    try {
      const keep = partida ? partida.lleva : carry ? this.play.carryState() : null;
      if (partida) this.memoria = structuredClone(partida.memoria); else if (keep) this.play.recuerdo.anotar(); else this.memoria = {};
      if (!carry) this.play._carry = null;   // de vuelta al menú: la partida siguiente empieza sin lo de la anterior
      this.play._memoria = structuredClone(this.memoria || {}); this.play._llegada = partida ? { pos: partida.pos, yaw: partida.yaw } : llegada;
      this.play.stop();
      this.playSceneId = sc.id;
      await this.loadScene(sc);
      this._playData = this.serialize();
      for (const g of this.objects.values()) this.applyVisibility(g);
      this.world.configure(this.settings, this.settings.game);
      await this.applySettings();
      await this.play.start(keep); this.play.recuerdo.llegar(this.play._llegada);
    } catch (e) { console.error(e); toast('Error al cargar la escena: ' + e.message, 4000); }
    fade.classList.remove('on');
    this._going = false;
    return true;
  }
  async nextScene() {
    const list = this.buildScenes, i = list.findIndex(s => s.id === (this.playing ? this.playSceneId : this.sceneId));
    const nx = list[i + 1];
    if (nx) return this.gotoScene(nx.id);
    const st = this.sceneById(this.proj?.start);   // fin de la lista: vuelve a la escena inicial (normalmente el menú)
    if (st && st.id !== this.playSceneId) return this.gotoScene(st.id, { carry: false });
    if (this.playing) this.play.message('Fin del juego', 2400);
    return false;
  }
  async quitGame() {
    if (this.player) { const st = this.sceneById(this.proj?.start); if (st) return this.gotoScene(st.id, { carry: false }); return; }   // juego publicado: "salir" vuelve al inicio
    if (this.playing) await this.stopPlay();
  }

  // ---------------- escena ----------------
  serialize() {
    return { format: 'nextco', version: 2, settings: structuredClone(this.settings), entities: [...this.objects.values()].map(g => structuredClone(g.userData.entity)), ui: structuredClone(this.sceneUI) };
  }
  async loadScene(json) {
    const token = ++this._loadToken;
    this.select(null);
    for (const g of this.objects.values()) { this.engine.root.remove(g); disposeObject(g); }
    this.objects.clear();
    this.settings = this.normalizeSettings(json?.settings);
    this.sceneUI = normalizeUI(json?.ui);
    this.emit('ui');
    await this.applySettings();
    const list = (json?.entities || []).map(d => structuredClone(d));
    const built = await Promise.all(list.map(d => buildObject(d).catch(e => { console.warn('Objeto', d, e); return null; })));
    if (token !== this._loadToken) { built.forEach(g => g && disposeObject(g)); return; }
    for (const g of built) {
      if (!g) continue;
      this.engine.root.add(g);
      this.objects.set(g.userData.entity.id, g);
      this.applyVisibility(g);
    }
    this.tree.resync(); this.calles.armar();
    this.emit('scene');
  }
  frameAll() {
    const box = new THREE.Box3();
    for (const g of this.objects.values()) if (!g.userData.entity.editorHidden) box.expandByObject(g);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
    this.editor.orbit.target.copy(c);
    this.engine.camera.position.copy(c).add(new THREE.Vector3(0.35, 0.85, 0.6).normalize().multiplyScalar(Math.max(6, s * 0.75)));
    this.editor.orbit.update();
  }
  async addEntity(d, { select = false, silent = false, materialPropio = true } = {}) {
    if (!d.id || this.objects.has(d.id)) d.id = uid();
    if (materialPropio) materialAlCrear(d);   // v3.21: todo objeto 3D nuevo trae su propio material
    const g = await buildObject(d);
    this.engine.root.add(g); this.objects.set(d.id, g); this.applyVisibility(g);
    g.updateMatrix(); g.userData._m = g.matrix.clone();
    if (!silent) { this.emit('scene'); this.changed(); }
    if (select) this.select(d.id);
    return g;
  }
  removeEntity(id) {
    const g = this.objects.get(id); if (!g) return;
    for (const cid of [id, ...this.tree.descendants(id)]) {   // borrar un padre borra a sus hijos
      const o = this.objects.get(cid); if (!o) continue;
      if (this.selected === cid) this.select(null);
      this.engine.root.remove(o); disposeObject(o); this.objects.delete(cid);
    }
    this.emit('scene'); this.changed();
  }
  async duplicate(id) {
    if (!this.objects.has(id)) return;
    const sub = new Set([id, ...this.tree.descendants(id)]);
    const ids = [...this.objects.keys()].filter(k => sub.has(k)), map = new Map(ids.map(k => [k, uid()]));
    for (const k of ids) {   // copia el grupo completo (con sus hijos) con ids nuevos
      const d = structuredClone(this.objects.get(k).userData.entity);
      d.id = map.get(k); d.pos[0] += 1;
      if (k === id) d.name += ' (copia)'; else d.parent = map.get(d.parent) || d.parent;
      if (!d.clase) copiarMateriales(d);   // las copias de una clase comparten sus materiales. la copia tiene sus propios materiales (copias con su pintura y sus nodos)
      await this.addEntity(d, { silent: true });
    }
    this.tree.move(map.get(id), id, true);   // la copia queda justo debajo del original
    this.emit('scene'); this.changed(); this.select(map.get(id));
  }
  async updateEntity(id, { rebuild = false } = {}) {
    const g = this.objects.get(id); if (!g) return;
    const d = g.userData.entity;
    if (rebuild) await buildVisual(g, d);
    applyTransform(g, d); this.applyVisibility(g);
    if (this.tree.propagate(id)) this.emit('transform', id);
    for (const cid of this.tree.descendants(id)) { const c = this.objects.get(cid); if (c) this.applyVisibility(c); }
    this.changed(); this.emit('entity', id);
  }
  applyVisibility(g) {
    const d = g.userData.entity;
    g.visible = d.visible !== false && !(d.editorHidden && !this.playing) && !this.tree.hiddenByParent(d.id);
    g.traverse(o => { if (o.userData.editorOnly) o.visible = !this.playing; });
  }
  select(id) {
    this.engine.invalidate();
    this.selected = id && this.objects.has(id) ? id : null;
    if (this.selected) cajaNegra.anota('seleccionar', this.objects.get(this.selected)?.userData.entity?.name || '');
    this.editor?.attach(this.selected ? this.objects.get(this.selected) : null);
    this.emit('select', this.selected);
  }
  async applySettings() {
    cajaNegra.anota('aplicar ajustes del mundo', '');
    const s = this.settings, sc = this.engine.scene, sky = s.skybox;
    this.engine.setQuality(s.quality);
    CITY_CFG.quality = s.quality;
    const cam = this.engine.camera; cam.far = Math.max(200, s.drawDistance || 600); cam.updateProjectionMatrix();
    this.world.fogScale = 600 / Math.max(600, s.drawDistance || 600);
    audio.setVolumes(s.audio);
    this.particles.quality = (QUALITY[s.quality] || QUALITY.media).particles;
    if (sc.background?.isTexture && sc.background.userData.owned) sc.background.dispose();
    sc.background = new THREE.Color(s.sky);
    const token = (this._skyToken = (this._skyToken || 0) + 1);
    if (sky.mode === 'imagen' && sky.image) {
      const t = await assets.texture(sky.image).catch(() => null);
      if (t && token === this._skyToken) { const bt = t.clone(); bt.mapping = THREE.EquirectangularReflectionMapping; bt.userData.owned = true; sc.background = bt; }
    } else if (sky.mode === 'cubo' && sky.cube.every(Boolean)) {
      const urls = await Promise.all(sky.cube.map(id => assets.url(id)));
      if (urls.every(Boolean) && token === this._skyToken) {
        const ct = await new THREE.CubeTextureLoader().loadAsync(urls).catch(() => null);
        if (ct && token === this._skyToken) { ct.colorSpace = THREE.SRGBColorSpace; ct.userData.owned = true; sc.background = ct; }
      }
    }
    if (!this.playing) this.world.configure(s, s.game);
    else this.world.skybox.configure(sky);
    this.engine.setRetro(!!s.retro && this.playing);
    this.env?.configure(s.render);
  }
  /** vuelve a armar los objetos que usan un material (cuando cambia de tipo) */
  async rebuildUsers(matId) {
    for (const g of this.objects.values()) { const d = g.userData.entity; if (d.mats?.includes(matId)) await buildVisual(g, d); }
  }

  // ---------------- guardado ----------------
  changed() {
    this.engine.invalidate();
    if (this.playing) return;
    clearTimeout(this._saveT); this._saveT = setTimeout(() => this.saveLocal(true), 800);
    this.reutil?.tocado();
    this.history.schedule();
  }
  // aplica un estado guardado (deshacer/rehacer) reconstruyendo solo lo que cambió
  async applyState(json) {
    const sel = this.selected;
    if (JSON.stringify(json.reusar ?? null) !== JSON.stringify(foto())) { reponer(json.reusar); sincronizar(this); this.emit('reusar'); }
    const nu = normalizeUI(json.ui);
    if (JSON.stringify(nu) !== JSON.stringify(this.sceneUI)) { this.sceneUI = nu; this.emit('ui'); }
    const ns = this.normalizeSettings(json.settings);
    if (JSON.stringify(ns) !== JSON.stringify(this.settings)) { this.settings = ns; await this.applySettings(); }
    const want = new Map(json.entities.map(d => [d.id, d]));
    for (const [id, g] of [...this.objects]) if (!want.has(id)) { if (this.selected === id) this.select(null); this.engine.root.remove(g); disposeObject(g); this.objects.delete(id); }
    for (const d of json.entities) {
      const g = this.objects.get(d.id);
      if (!g) { const ng = await buildObject(structuredClone(d)); this.engine.root.add(ng); this.objects.set(d.id, ng); this.applyVisibility(ng); }
      else if (JSON.stringify(g.userData.entity) !== JSON.stringify(d)) {
        g.userData.entity = structuredClone(d);
        await buildVisual(g, g.userData.entity); applyTransform(g, g.userData.entity); this.applyVisibility(g);
      }
    }
    this.objects = new Map(json.entities.map(d => [d.id, this.objects.get(d.id)]));
    this.tree.resync();
    clearTimeout(this._saveT); this._saveT = setTimeout(() => this.saveLocal(true), 800);
    this.select(this.objects.has(sel) ? sel : null);
    this.emit('scene');
  }
  async undo() { if (this.playing) return; if (await this.history.undo()) toast('Deshacer'); else toast('Nada que deshacer'); }
  async redo() { if (this.playing) return; if (await this.history.redo()) toast('Rehacer'); else toast('Nada que rehacer'); }
  saveLocal(silent) {
    if (this.playing || !this.projectId) return;
    try { projects.save(this.projectId, this.serializeProject()); if (!silent) { toast('Proyecto guardado ✔'); this.captureThumb(); } }
    catch (e) { toast('Error al guardar: ' + e.message, 4000); }
  }
  exportJSON() {   // (nunca descarga con <a download>: en Acode cerraría la app)
    const blob = new Blob([JSON.stringify(this.proj ? this.serializeProject() : this.serialize(), null, 1)], { type: 'application/json' });
    return deliver(blob, (this.projectName.replace(/[^\w\-áéíóúñ ]/gi, '') || 'proyecto') + '.json', { app: this });
  }

  // ---------------- editor ↔ juego ----------------
  /** Escena o Juego, como las pestañas de los editores de juegos: el juego sigue corriendo
   *  mientras miras la escena, porque cada vista tiene su propia cámara. */
  setView(v) {
    if (!this.playing || this.vistaJuego === v) return;
    this.vistaJuego = v;   // (no es this.view: ese es el orientador de vistas del editor)
    const juego = v === 'juego';
    this.engine.gameView = juego;
    const tabs = document.getElementById('viewtabs');
    for (const b of tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === v);
    tabs.classList.toggle('enescena', !juego);
    document.getElementById('play-ui').classList.toggle('hidden', !juego);
    document.getElementById('editor-ui').classList.toggle('hidden', juego);
    document.body.classList.toggle('editing', !juego);
    this.editor.setEnabled(!juego);
    if (this.play?.input) this.play.input.enabled = juego;
    if (!juego) { this.editor.orbit.update(); this.ui?.toast?.('Vista Escena: el juego sigue corriendo'); }
    this.engine.resize();
  }

  async startPlay(fromStart = false) {
    cajaNegra.anota('jugar', this.sceneName || '');
    if (this.playing || !this.proj) return;
    this.shading?.restoreAll();
    if (this.uiEd?.active) this.uiEd.close();
    this.saveLocal(true);
    this._snapshot = this.serialize();
    this.playSceneId = this.sceneId;
    const startSc = fromStart ? this.sceneById(this.proj.start) : null;
    this._editorCam = { pos: this.engine.camera.position.clone(), target: this.editor.orbit.target.clone() };
    this.select(null); this.ui.close();
    this.playing = true;
    this.vistaJuego = 'juego';
    this.engine.gameView = true;
    const tabs0 = document.getElementById('viewtabs');
    if (tabs0) { tabs0.classList.remove('hidden', 'enescena'); for (const b of tabs0.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === 'juego'); }
    this.editor.setEnabled(false);
    document.getElementById('editor-ui').classList.add('hidden');
    document.getElementById('play-ui').classList.remove('hidden');
    document.body.classList.remove('editing');
    if (startSc && startSc.id !== this.sceneId) { this.playSceneId = startSc.id; await this.loadScene(startSc); }
    this._playData = this.serialize(); this.memoria = {}; this.play._memoria = null; this.play._llegada = '';
    for (const g of this.objects.values()) this.applyVisibility(g);
    this.world.configure(this.settings, this.settings.game);
    await this.applySettings();
    this.mode.go('juego');
    await this.play.start();
  }
  async reloadSnapshot() {
    await this.loadScene(this._playData || this._snapshot);
    for (const g of this.objects.values()) this.applyVisibility(g);
    this.world.configure(this.settings, this.settings.game);
  }
  async stopPlay() {
    cajaNegra.anota('parar', '');
    if (!this.playing) return;
    if (this.player) return this.quitGame();
    this.play.stop();
    this.playing = false;
    this.vistaJuego = 'escena';
    this.engine.gameView = false;
    if (this.play?.input) this.play.input.enabled = true;   // listo para la próxima vez
    document.getElementById('viewtabs')?.classList.add('hidden');
    this._consolePause = false;
    this.playSceneId = this.sceneId;
    document.getElementById('scene-fade')?.classList.remove('on'); this._going = false;
    await this.loadScene(this._snapshot);
    document.getElementById('play-ui').classList.add('hidden');
    document.getElementById('editor-ui').classList.remove('hidden');
    document.body.classList.add('editing');
    this.editor.setEnabled(true);
    const cam = this.engine.camera;
    cam.rotation.order = 'XYZ'; cam.rotation.z = 0;
    cam.position.copy(this._editorCam.pos);
    this.editor.orbit.target.copy(this._editorCam.target);
    this.editor.orbit.update();
    this.mode.go('editor');
    applyPrefs(this);
    this.shading?.apply();
    this.ui.ws?.afterPlay();
  }
}

// ---------------- proyectos v3 (varias escenas) ----------------
let _sn = 0;
function sid() { return 's' + Date.now().toString(36) + (_sn++).toString(36); }
// ---------------- aviso de versión nueva ----------------
// Android deja la app abierta en segundo plano: al volver no recarga y seguiría con la versión vieja.
// Al abrir y al volver a la app se compara con build-manifest.json del servidor.
let lastCheck = 0;
function watchUpdates() {
  if (window.NextcoNative || app.player || !location.protocol.startsWith('http')) return;
  const check = async () => {
    if (Date.now() - lastCheck < 60000 || document.querySelector('.nx-update')) return;
    lastCheck = Date.now();
    try {
      const m = await (await fetch('build-manifest.json?v=' + Date.now(), { cache: 'no-store' })).json();
      if (m.version && m.version !== VERSION) showUpdate(m.version);
    } catch { /* sin conexión */ }
  };
  check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}
function showUpdate(v) {
  const b = document.createElement('div'); b.className = 'nx-update';
  b.innerHTML = `<span>Hay una versión nueva de Nextco: <b>${v}</b> (tienes ${VERSION})</span>`;
  const go = document.createElement('button'); go.textContent = '⟳ Actualizar';
  go.onclick = async () => {
    go.disabled = true; go.textContent = 'Actualizando…';
    try { app.saveLocal?.(true); } catch { /* sigue */ }
    const upTo = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]).catch(() => {});
    await upTo((async () => { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); })(), 4000);
    await upTo((async () => { for (const k of await caches.keys()) await caches.delete(k); })(), 3000);
    location.reload();
  };
  const x = document.createElement('button'); x.textContent = '✕'; x.onclick = () => b.remove();
  b.append(go, x); document.body.append(b);
}

function normalizeProject(data) {
  if (Array.isArray(data?.scenes) && data.scenes.length) {
    const p = { format: 'nextco', version: 3, ...data };
    p.scenes = data.scenes.map(s => ({ kind: 'nivel', inBuild: true, ...s, id: s.id || sid(), name: s.name || 'Escena' }));
    if (!p.scenes.some(s => s.id === p.start)) p.start = p.scenes[0].id;
    if (!p.scenes.some(s => s.id === p.current)) p.current = p.start;
    return p;
  }
  // proyecto antiguo (una sola escena): se convierte en "Nivel 1"
  const s = { id: sid(), name: 'Nivel 1', kind: 'nivel', inBuild: true, settings: data?.settings || {}, entities: data?.entities || [], ui: data?.ui || null };
  return { format: 'nextco', version: 3, scenes: [s], start: s.id, current: s.id };
}
function sceneTemplate(t, ctx = {}) {
  if (t === 'demo') return demoScene();
  if (t === 'menu') {
    const d = demoScene();
    d.settings = { ...(d.settings || {}), game: { ...DEFAULT_GAME, ...(d.settings?.game || {}), startHour: 17.6, weather: 'nublado' } };
    d.ui = { menuCam: 'girar', elements: UI_TEMPLATES.menuPrincipal.make(ctx) };
    return d;
  }
  return emptyScene();
}
function projectTemplate(t, name) {
  if (t === 'menu') {   // juego con menú: Menú principal → Nivel 1 (con pausa, muerte y victoria propias)
    const lvl = demoScene();
    lvl.ui = { elements: [...UI_TEMPLATES.pausa.make(), ...UI_TEMPLATES.muerte.make(), ...UI_TEMPLATES.victoria.make()] };
    const menu = sceneTemplate('menu', { firstLevel: 'Nivel 1', title: (name || 'MI JUEGO').toUpperCase() });
    const a = { id: sid(), name: 'Menú principal', kind: 'menu', inBuild: true, ...menu }, b = { id: sid(), name: 'Nivel 1', kind: 'nivel', inBuild: true, ...lvl };
    return { format: 'nextco', version: 3, scenes: [a, b], start: a.id, current: a.id };
  }
  if (t === 'prueba') return normalizeProject(escenaPrueba());
  return normalizeProject(t === 'demo' ? demoScene() : emptyScene());
}

function emptyScene() {
  return {
    format: 'nextco', version: 2, settings: { game: { ...DEFAULT_GAME, rodear: true } },
    entities: [
      defaultData('plano', { name: 'Suelo', scl: [30, 30, 1], tag: 'Suelo' }),
      defaultData('spawn', { pos: [0, 0, 4] }),
      defaultData('luz', { pos: [0, 4, 0], light: { intensity: 6, distance: 30 } }),
    ],
  };
}

// ======================= COMANDOS DE CONSOLA =======================
function registerCommands(app) {
  const c = app.console, P = () => app.play, W = app.world;
  const needPlay = () => { if (!app.playing) throw new Error('Solo disponible mientras juegas (▶)'); };
  const onoff = (v, cur) => v === undefined ? !cur : ['on', '1', 'si', 'sí', 'true'].includes(v.toLowerCase());

  c.register('help', 'lista de comandos', () => { c.log(c.helpText(), 'sys'); });
  c.register('clear', 'limpia la consola', () => { c.out.replaceChildren(); });
  c.register('time', 'muestra o fija la hora del día (0-24)', ([h]) => {
    if (h === undefined) return `Hora: ${W.clock()} · día/noche ${W.dayNight ? 'activo' : 'apagado'} · x${W.timeScale}`;
    const n = parseFloat(h); if (isNaN(n)) throw new Error('Uso: time 18.5');
    W.dayNight = true; W.setHour(n); return `Hora → ${W.clock()}`;
  }, '[hora]');
  c.register('timescale', 'velocidad del tiempo (1 = normal)', ([x]) => {
    if (x === undefined) return `timescale ${W.timeScale}`;
    W.timeScale = Math.max(0, parseFloat(x) || 0); return `El tiempo corre x${W.timeScale}`;
  }, '[x]');
  c.register('daylength', 'minutos reales que dura un día', ([m]) => { W.dayLength = Math.max(0.2, parseFloat(m) || 12); return `Un día = ${W.dayLength} min`; }, '<min>');
  c.register('daynight', 'activa/desactiva el ciclo día-noche', ([v]) => { W.dayNight = onoff(v, W.dayNight); return `Día/noche ${W.dayNight ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('weather', 'cambia el clima', ([w]) => {
    if (!w) return `Clima: ${W.weather}. Disponibles: ${Object.keys(WEATHERS).join(', ')}`;
    if (!W.setWeather(w.toLowerCase(), !app.playing)) throw new Error('Clima desconocido. Usa: ' + Object.keys(WEATHERS).join(', '));
    return `Clima → ${W.weather}`;
  }, '[nombre]');
  c.register('hp', 'muestra o fija la salud', ([n]) => { needPlay(); if (n !== undefined) P().setHp(parseFloat(n)); return `Salud: ${P().hp}`; }, '[n]');
  c.register('god', 'invulnerable', ([v]) => { needPlay(); P().cheats.god = onoff(v, P().cheats.god); return `Modo dios ${P().cheats.god ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('stamina', 'estamina: inf, normal o un valor', ([v]) => {
    needPlay(); const p = P();
    if (v === undefined) return `Estamina ${Math.round(p.stamina)}/${p.game.staminaMax}${p.cheats.infStamina ? ' (infinita)' : ''}`;
    if (v === 'inf' || v === 'infinita') { p.cheats.infStamina = true; return 'Estamina infinita ON'; }
    if (v === 'normal' || v === 'off') { p.cheats.infStamina = false; return 'Estamina normal'; }
    p.stamina = clampNum(parseFloat(v), 0, p.game.staminaMax); return `Estamina → ${Math.round(p.stamina)}`;
  }, '[inf|normal|n]');
  c.register('ammo', 'cartuchos: agrega n o inf', ([v]) => {
    needPlay(); const p = P();
    if (v === 'inf') p.cheats.infAmmo = true; else if (v !== undefined) { p.cheats.infAmmo = false; p.inventory.add('cartuchos', Math.max(0, parseInt(v) || 0)); }
    return `Cartuchos: ${p.cheats.infAmmo ? '∞' : p.inventory.count('cartuchos')}`;
  }, '[n|inf]');
  c.register('give', 'da un objeto al inventario', ([id, n]) => {
    needPlay(); if (!ITEMS[id]) throw new Error('No existe. Usa: items');
    const k = Math.max(1, parseInt(n) || 1), left = P().inventory.add(id, k);
    P().hudG.note(`+ ${ITEMS[id].name}`, id);
    return left ? `Inventario lleno: faltaron ${left}` : `+ ${ITEMS[id].name} ×${k}`;
  }, '<id> [n]');
  c.register('items', 'lista los ids de objetos', ([cat]) => Object.entries(ITEMS).filter(([, x]) => !cat || x.cat === cat).map(([k, x]) => `${k} (${x.cat})`).join(', '), '[categoría]');
  c.register('inv', 'muestra el inventario', () => { needPlay(); const inv = P().inventory; return inv.slots.map((s, i) => `${i + 1}: ${s ? ITEMS[s.id].name + (s.qty > 1 ? ' ×' + s.qty : '') + (i === inv.equipped ? ' [E]' : '') : '—'}`).join('\n'); });
  c.register('clearinv', 'vacía el inventario', () => { needPlay(); const inv = P().inventory; inv.slots.fill(null); inv.equipped = -1; inv.emit(); return 'Inventario vacío'; });
  c.register('anim', 'reproduce una animación de los guantes', ([n]) => { needPlay(); P().hands.play(n || 'wave'); return `Guantes: ${n || 'wave'}`; }, '[nombre]');
  c.register('noclip', 'atraviesa paredes y vuela', ([v]) => { needPlay(); P().cheats.noclip = onoff(v, P().cheats.noclip); return `Noclip ${P().cheats.noclip ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('fov', 'campo de visión base', ([n]) => { needPlay(); const v = clampNum(parseFloat(n), 40, 120); P().fov = v; return `FOV ${v}`; }, '<grados>');
  c.register('kill', 'elimina a todos los enemigos', () => { needPlay(); let n = 0; for (const e of P().enemies) if (!e.sm.is('muerto')) { e.hp = 0; e.sm.go('muerto'); P().kills++; n++; } P().hud(); return `${n} enemigos eliminados`; });
  c.register('var', 'muestra o fija variables de eventos', ([n, v]) => {
    needPlay(); const vars = P().events.vars;
    if (!n) return Object.keys(vars).length ? Object.entries(vars).map(([k, x]) => `${k} = ${x}`).join('\n') : 'Sin variables';
    if (v !== undefined) P().events.setVar(n, '=', v);
    return `${n} = ${vars[n] ?? 0}`;
  }, '[nombre] [valor]');
  c.register('quality', 'perfil de rendimiento: baja, media o alta', ([q]) => {
    if (!q) return `Calidad: ${app.settings.quality}`;
    if (!QUALITY[q]) throw new Error('Usa: baja, media o alta');
    app.settings.quality = q; app.applySettings(); app.changed(); return `Calidad → ${QUALITY[q].label}`;
  }, '[baja|media|alta]');
  c.register('bodies', 'cuerpos físicos activos', () => { needPlay(); const b = P().physics.bodies; return `${b.length} cuerpos · ${b.filter(x => !x.asleep).length} despiertos`; });
  c.register('volume', 'volumen general (0 a 1)', ([v]) => {
    if (v === undefined) return `Volumen ${app.settings.audio.master}`;
    app.settings.audio.master = Math.max(0, Math.min(1, parseFloat(v) || 0)); audio.setVolumes(app.settings.audio); app.changed();
    return `Volumen → ${app.settings.audio.master}`;
  }, '[0-1]');
  c.register('mute', 'silencia o activa el audio', () => { audio.muted = !audio.muted; audio.applyVolumes(); return audio.muted ? 'Audio silenciado' : 'Audio activo'; });
  c.register('sound', 'reproduce un sonido procedural', ([n]) => {
    if (!n) return 'Sonidos: ' + PROC_SOUNDS.join(', ');
    if (!PROC_SOUNDS.includes(n)) throw new Error('No existe. Usa: sound (sin nombre) para ver la lista');
    audio.play('proc:' + n); return `♪ ${n}`;
  }, '[nombre]');
  c.register('move', 'estado de movimiento del jugador', () => { needPlay(); const p = P(); return `${p.moveState} · vel ${Math.hypot(p.vel.x, p.vel.z).toFixed(2)} m/s · altura ${p.height} · dashes ${p.dashes} · perfil ${p.ctrl.preset}`; });
  c.register('preset', 'cambia el perfil de movimiento en vivo', ([n]) => {
    needPlay(); if (!CONTROLLER_PRESETS[n]) return 'Perfiles: ' + Object.keys(CONTROLLER_PRESETS).join(', ');
    P().ctrl = P().ctrlBase = controllerFromPreset(n); P().dashes = P().ctrl.dashCount; return `Movimiento → ${CONTROLLER_PRESETS[n].label}`;
  }, '[clasico|agil|inercia|realista]');
  c.register('event', 'emite un evento global a las máquinas de estados', ([n]) => { needPlay(); if (!n) throw new Error('Uso: event nombre'); P().emitGlobal(n); return `Evento "${n}" emitido`; }, '<nombre>');
  c.register('state', 'estado del programa y de la partida', () => {
    const lines = [`Programa: ${app.mode.current}`];
    if (app.playing) lines.push(`Partida: ${P().fsm.current} · salud ${P().hp} · estamina ${Math.round(P().stamina)}`);
    lines.push(`Mundo: ${W.clock()} · ${W.weather}`);
    return lines.join('\n');
  });
  c.register('fsm', 'lista las máquinas de estados activas', () => {
    needPlay(); const p = P();
    const rows = [...p.enemies.map(e => `👹 ${e.d.name}: ${e.sm.current}`), ...p.brains.map(b => `🧠 ${b.d.name}: ${b.state}`)];
    return rows.length ? rows.join('\n') : 'No hay máquinas de estados en la escena';
  });
  c.register('raycast', 'muestra la info del raycast central', ([v]) => { P().showRay = onoff(v, P().showRay); return `Raycast info ${P().showRay ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('retro', 'resolución retro al jugar', ([v]) => { app.settings.retro = onoff(v, app.settings.retro); app.engine.setRetro(app.settings.retro && app.playing); app.changed(); return `Retro ${app.settings.retro ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('fps', 'muestra los FPS', ([v]) => { app.settings.showFps = onoff(v, app.settings.showFps); return `FPS ${app.settings.showFps ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('pos', 'posición del jugador', () => { needPlay(); return P().pos.toArray().map(v => v.toFixed(2)).join(' '); });
  c.register('tp', 'teletransporta al jugador', ([x, y, z]) => { needPlay(); P().pos.set(+x || 0, +y || 0, +z || 0); P().vel.set(0, 0, 0); return 'Teletransportado'; }, '<x> <y> <z>');
  c.register('restart', 'reinicia la partida', () => { needPlay(); P().restart(); });
  c.register('play', 'empieza a jugar', () => { app.console.toggle(false); app.startPlay(); });
  c.register('editor', 'vuelve al editor', () => { app.console.toggle(false); app.stopPlay(); });
  c.register('spawn', 'crea un objeto frente a ti (editor: en el centro de la vista)', async ([type]) => {
    if (!TYPES[type]) throw new Error('Tipos: ' + Object.keys(TYPES).join(', '));
    if (app.playing) throw new Error('Por ahora spawn funciona en el editor');
    await app.ui.create(type); return `${type} creado`;
  }, '<tipo>');
  c.register('retro32', 'estilo retro 32 bits (vértices temblorosos, texturas afines, 15 bits)', ([v]) => { app.settings.r32.on = onoff(v, app.settings.r32.on); app.changed(); return `Retro 32 bits ${app.settings.r32.on ? 'ON' : 'OFF'}`; }, '[on|off]');
  c.register('camanchaca', 'niebla costera baja [on|off] [techo m]', ([v, t]) => { const k = app.settings.camanchaca; k.on = onoff(v, k.on); if (t !== undefined) k.top = +t; app.changed(); return `Camanchaca ${k.on ? 'ON' : 'OFF'} · techo ${k.top} m`; }, '[on|off] [m]');
  c.register('chunks', 'estado de la carga por chunks [radio N] [objetos N]', ([k, v]) => {
    const st = [...app.objects.values()].map(g => g.userData.city).find(c => c?.isStreamer);
    if (!st) return 'Este proyecto no tiene un mapa por chunks';
    if (k === 'radio' && v !== undefined) st.opts.radius = Math.max(0.5, +v || 1.5);
    if (k === 'objetos' && v !== undefined) st.opts.items = Math.max(0, +v || 0);
    const s = st.stats(), r = app.engine.renderer.info.render;
    return `Chunks ${s.ready} listos · ${s.loading} en cola · ${s.err} error · ${s.buildings} edificios · radio ${st.opts.radius} · objetos/chunk ${st.opts.items} · ${r.calls} draw calls · ${Math.round(r.triangles / 1000)}k triángulos`;
  }, '[radio|objetos] [n]');
  c.register('distancia', 'distancia de dibujo en metros', ([m]) => { if (m !== undefined) { app.settings.drawDistance = Math.max(200, +m || 600); app.applySettings(); } return `Distancia de dibujo: ${app.settings.drawDistance} m`; }, '[m]');
  c.register('escena', 'abre o carga una escena (sin nombre: lista)', async (args) => {
    const n = args.join(' ').trim();
    if (!n) return app.scenes.map((s, i) => `${i + 1}. ${s.kind === 'menu' ? '🅼' : '🎮'} ${s.name}${s.id === app.proj.start ? ' (inicio)' : ''}${s.inBuild === false ? ' (fuera de la lista)' : ''}${s.id === (app.playing ? app.playSceneId : app.sceneId) ? ' ◀' : ''}`).join('\n');
    const sc = app.sceneById(n) || app.scenes[parseInt(n) - 1]; if (!sc) throw new Error('No existe. Usa: escena');
    app.console.toggle(false); await app.gotoScene(sc.id); return `Escena → ${sc.name}`;
  }, '[nombre|n]');
  c.register('ui', 'lienzo UI: ui mostrar|ocultar|alternar <elemento>', ([cmd, ...n]) => {
    needPlay(); if (!['mostrar', 'ocultar', 'alternar'].includes(cmd)) throw new Error('Uso: ui alternar Panel opciones');
    const k = P().canvas.act(cmd, n.join(' ')); return k ? `UI ${cmd}: ${n.join(' ')}` : 'No hay un elemento con ese nombre';
  }, '<acción> <elemento>');
  c.register('project', 'proyecto actual', () => `${app.projectName} · ${app.objects.size} objetos · ${BRAND.product} v${VERSION}`);
  c.setChips(['help', 'god', 'stamina inf', 'hp 100', 'ammo inf', 'time 12', 'time 21', 'timescale 30', 'weather lluvia', 'weather tormenta', 'weather nieve', 'weather niebla', 'weather despejado', 'noclip', 'fsm', 'state', 'var', 'bodies', 'quality baja', 'sound explosion', 'mute', 'give katana', 'give petardo 3', 'give linterna', 'give botas', 'inv', 'anim wave']);
}
function clampNum(v, a, b) { return Math.max(a, Math.min(b, isNaN(v) ? a : v)); }

const app = new App();
window.app = app;
app.init().catch(e => { console.error(e); if (window.nxBootFail) window.nxBootFail(e.message + (window.__nxStep ? ' · en: ' + window.__nxStep : '')); else { const b = document.getElementById('boot'); if (b) b.textContent = 'Error: ' + e.message; } });
