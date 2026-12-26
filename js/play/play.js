// Modo juego: jugador en primera persona con cámara realista, raycast central, máquinas de estados,
// enemigos, objetos programables (EntityBrain), pickups, salida, pausa y trucos de consola.
import * as THREE from 'three';
import { Input } from './input.js';
import { getSprite } from '../core/textures.js';
import { ItemPlay } from './items-play.js';
import { StateMachine, EntityBrain } from '../core/fsm.js';
import { JUGADOR, aTexto } from '../core/logicdata.js';
import { avisa, controlesJugador, ctrlConCables, iniciarJugador } from '../core/jugador.js';
import { conGrafo } from '../core/elementos.js';
import { Npc } from './npcs.js';
import { Rutas } from './rutas.js';
import { Caminos, Guia, VerCaminos, colisionesDe, pasoEnemigo } from './caminos.js';
import { Recuerdo } from './recuerdo.js';
import { andarPersona, tumbar } from '../game/personas.js';
import { PruebaLogica } from './pruebalogica.js';
import { initController, stepMovement, controllerFromPreset } from './controller.js';
import { PlayFX } from './fx.js';
import { Physics } from '../core/physics.js';
import { EventSystem } from '../core/events.js';
import { Animator } from '../core/animation.js';
import { QUALITY } from '../core/engine.js';
import { Optimizer } from '../core/optimize.js';
import { audio, AUDIO_DEFAULTS } from '../core/audio.js';

const RADIUS = 0.35, HEIGHT = 1.7, EYE = 1.58, STEP = 0.45;
// Lo que empieza en los últimos centímetros sobre la cabeza es techo, no pared: lo
// frena ceilingAt al saltar. Si empujara de lado, un techo un poco bajo (la sala de
// la linterna del faro) expulsaba al jugador de la habitación.
const CABEZA = 0.3;
const GRAVITY = 22, JUMP_V = 6.8, USE_DIST = 2.6, BASE_FOV = 75;
import { FixedCams } from './fixedcam.js';
import { MultiCollision } from '../world/surface.js';
import { UICanvas } from '../ui/canvas.js';
import { CityLife } from './citylife.js';
import { prepararTransito } from './transito.js';
import { applyHud, clearHud } from '../ui/hud.js';
import { applyControls, clearControls, normalizeCtl } from '../ui/controls.js';
import { JOY } from './input.js';
import { PadJuego } from './padplay.js';
import { mando } from '../core/gamepad.js';
import { assets as _assets } from '../core/assets.js';
import { itemIconURL } from '../game/items.js';
import { audio as _audio } from '../core/audio.js';
const OPTS_KEY = 'nextco_opciones';   // opciones del jugador (volumen, retro…) compartidas entre escenas
const _m = [0, 0, 0];
const readOpts = () => { try { return JSON.parse(localStorage.getItem(OPTS_KEY)) || {}; } catch { return {}; } };
export const NON_COLLIDING = ['calle', 'semaforo', 'npc', 'vehiculo', 'vida', 'mision', 'enemigo', 'pickup', 'salida', 'luz', 'spawn', 'vacio', 'sprite', 'video', 'rampa', 'trigger', 'particulas', 'mapa', 'camara', 'terreno', 'quad'];
const CENTER = new THREE.Vector2(0, 0);

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));

export class PlayMode {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.ui = document.getElementById('play-ui');
    this.input = new Input(this.ui);
    this.ray = new THREE.Raycaster();
    const $ = (id) => document.getElementById(id);
    this.el = {
      hp: $('hud-hp'), hpbar: $('g-hpbar'), ammo: $('hud-ammo'), kills: $('hud-kills'), msg: $('msg'), dmg: $('dmg'),
      overlay: $('overlay'), ovTitle: $('ov-title'), ovText: $('ov-text'), cross: $('crosshair'), info: $('look-info'),
      use: $('btn-use'), speed: $('fx-speed'), stam: $('stamina-fill'), stamBox: $('stamina'), clock: $('hud-clock'), pause: $('pause-menu'),
    };
    $('btn-exit').addEventListener('click', () => this.app.stopPlay());
    $('btn-pause').addEventListener('click', () => this.pause(true));
    $('pm-continue').addEventListener('click', () => this.resume());
    $('pm-restart').addEventListener('click', () => this.restart());
    $('pm-console').addEventListener('click', () => { this.el.pause.classList.add('hidden'); this.app._consolePause = true; this.app.console.toggle(true); });
    $('pm-editor').addEventListener('click', () => this.app.stopPlay());
    $('ov-editor').addEventListener('click', () => this.app.stopPlay());
    $('ov-retry').addEventListener('click', () => this.restart());
    window.addEventListener('keydown', (e) => {
      if (this.active && (e.code === 'KeyI' || e.code === 'Tab') && !this.app.console.open && this.fsm?.is('jugando', 'inventario')) { e.preventDefault(); this.toggleInventory(); return; }
      if (this.active && this.fsm?.is('inventario') && e.code === 'Escape') { e.stopImmediatePropagation(); this.toggleInventory(false); return; }
      if (this.active && this.fsm?.is('pausa') && (e.code === 'Escape' || e.code === 'KeyP') && !this.app.console.open) { e.stopImmediatePropagation(); this.resume(); }
    }, true);
    this._update = (dt) => this.update(dt);
    // lienzo UI de la escena (menús, HUD propio, pausa, muerte, victoria)
    this.canvas = new UICanvas($('ui-layer'), { ctx: {
      text: (k, a) => this.uiText(k, a), getValue: (b, v) => this.uiGet(b, v), setValue: (b, x, v) => this.uiSet(b, x, v),
      action: (a, el) => this.uiAction(a, el), pressed: (el) => this.events?.uiButton(el), minimap: () => this.life?.minimap() || null, image: (b) => { if (b !== 'arma') return ''; const id = this.inventory?.weaponId; try { return id ? itemIconURL(id) : ''; } catch { return ''; } }, sound: (s) => { if (s) this.sfx(s, 0.7); }, icon: (id) => { try { return itemIconURL(id); } catch { return ''; } },
    } });
    window.addEventListener('keydown', (e) => {
      if (!this.active || this.app.console.open || !this.fsm) return;
      if (this.fsm.is('menu', 'pausa', 'muerto', 'victoria') && this.canvas.key(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    this.flash = new THREE.PointLight(0xffd080, 0, 9, 1);
    this.cheats = { god: false, infStamina: false, infAmmo: false, noclip: false };
    this.showRay = true;
    this.recuerdo = new Recuerdo(this);   // memoria de escenas y partida guardada (v3.25)
    this.pad = new PadJuego(this);   // mando (v3.16)
  }

  get game() { return this.app.settings.game; }

  // ======================= ciclo de vida =======================
  async start(keep = null) {
    const app = this.app, eng = app.engine, game = this.game;
    this.active = true;
    const sc = app.currentScene();
    this.menuMode = sc?.kind === 'menu';
    this.ui.classList.toggle('menu-mode', this.menuMode);
    applyHud(this.ui, app.sceneUI.hud);
    this.applyPlayerOptions();
    this.colliders = []; this.dynamic = []; this.ramps = []; this.brains = []; this.pickables = []; this.mallas = []; this.rutas = new Rutas(this); this.caminos = new Caminos(this); this._pega = this._quien = null;
    this.enemies = []; this.npcs = []; this.pickups = []; this.exits = []; this._npcP ||= new THREE.Vector3(); this.mixers = []; this.fx = []; this.animators = [];
    this.physics = new Physics();
    this.boxOwner = new Map();
    this.city = null; this.mapCity = null;
    const bodies = [];
    let spawn = null; this.spawnG = null;
    this.transito = null; if (!this.menuMode && app.calles?.armar()) { await prepararTransito(this); if (!this.active) return; }   // autos y peatones de las calles
    eng.root.updateMatrixWorld(true);

    const cityCols = [], lifeVeh = [], lifeMis = []; let lifeCfg = null, lifeG = null;
    for (const g of eng.root.children) {
      const d = g.userData.entity; g.userData.rt = null; if (!d || d.visible === false) continue;
      const hasBrain = !!(d.fsm?.enabled && d.fsm.states?.length);
      // colisiones: una caja por pieza (escaleras/arcos funcionan); modelos = una caja
      const isBody = d.physics && !d.deCalle && !NON_COLLIDING.includes(d.type);
      if (isBody) bodies.push(g);
      else if (!d.deCalle) colisionesDe(g, d, NON_COLLIDING, this);
      if (d.type === 'mapa' || d.type === 'terreno') { const c = g.userData.city; if (c) { c.collide.sync(c.root); cityCols.push(c.collide); if (d.type === 'mapa' && !this.mapCity) this.mapCity = c; } }
      else g.traverse(o => { if ((o.isMesh || o.isSprite) && !o.userData.editorOnly) { o.userData.owner = g; this.pickables.push(o); } });
      if (d.type === 'spawn' && !spawn) { spawn = d; this.spawnG = g; }
      if (d.type === 'vehiculo') lifeVeh.push(g);
      if (d.type === 'mision') lifeMis.push(g);
      if (d.type === 'vida' && !lifeCfg) { lifeCfg = d.life || {}; lifeG = g; }
      if (d.type === 'enemigo') this.enemies.push(g.userData.rt = this.makeEnemy(g, d));
      if (d.type === 'npc') this.npcs.push(g.userData.rt = new Npc(this, g, d));
      if (d.type === 'pickup') this.pickups.push(g.userData.rt = { g, d, baseY: g.position.y, t: Math.random() * 6, taken: false, log: conGrafo(d) });
      if (d.type === 'salida') this.exits.push({ box: new THREE.Box3().setFromObject(g).expandByScalar(0.25), g, log: conGrafo(d), dentro: false });
      if (hasBrain) {
        const brain = new EntityBrain(g, d, {
          message: (t) => this.message(t, 2200),
          emitGlobal: (n) => this.emitGlobal(n),
          command: (c) => this.app.console.exec(c, true),
          animate: (obj, clip) => this.animate(obj, clip),
          particles: (obj, modo) => this.particleCmd(obj, modo),
          sound: (obj, name, vol) => this.sound(obj, name, vol),
        });
        g.userData.brain = brain; this.brains.push(brain);
      }
      if (d.animator?.clips?.length) {
        const an = new Animator(g, d); g.userData.animator = an; this.animators.push(an);
        if (d.animator.autoplay) an.play(d.animator.autoplay);
      }
      const clips = g.userData.clips;
      if (clips?.length) {
        const mixer = new THREE.AnimationMixer(g);
        mixer.clipAction(clips.find(c => c.name === d.anim) || clips[0]).play();
        this.mixers.push(mixer);
      }
      g.userData.video?.play().catch(() => {});
    }
    { const s = this.app.calles?.suelo(); if (s) cityCols.push(s); }   // las calles dibujadas también son suelo
    this.city = cityCols.length > 1 ? new MultiCollision(cityCols) : cityCols[0] || null;

    // física: las cajas fijas son "estáticas"; los cuerpos agregan sus propias cajas al mundo de colisión
    this.physics.reset([...this.colliders], (QUALITY[eng.quality] || QUALITY.media).physicsHz);
    this.physics.heightFn = this.city ? (x, z) => this.city.heightAt(x, z) : null;
    for (const g of bodies) {
      const box = new THREE.Box3();
      g.traverse(o => { if ((o.isMesh || o.isSkinnedMesh) && !o.userData.editorOnly) box.expandByObject(o); });
      if (box.isEmpty()) continue;
      if (this.physics.add(g, g.userData.entity, box)) { this.colliders.push(box); this.boxOwner.set(box, g); }
    }
    // eventos programables
    this.events = new EventSystem({ play: this, app });
    if (app.settings.verCaminos) this.verCam = new VerCaminos(this);
    app.particles.restart();
    // con lógica propia, las partículas y el video esperan a su bloque "Al iniciar la partida"
    for (const g of eng.root.children) { const d = g.userData.entity; if (!d || !conGrafo(d)) continue; if (d.type === 'particulas' && g.userData.emitter) { g.userData.emitter.stop(); g.userData.emitter.pendingBurst = 0; } if (d.type === 'video') g.userData.video?.pause(); }

    // jugador
    this.spawn = spawn;
    this.pos = new THREE.Vector3(...(spawn ? spawn.pos : [0, 0, 0]));
    if (this.city) this.pos.y = Math.max(this.pos.y, this.city.heightAt(this.pos.x, this.pos.z) + 0.05);
    this.vel = new THREE.Vector3();
    this.yaw = this.tYaw = spawn ? THREE.MathUtils.degToRad(spawn.rot[1]) : 0;
    this.pitch = this.tPitch = 0;
    this.vy = 0; this.onGround = true; this.eyeY = this.pos.y + EYE;
    initController(this, spawn?.player || controllerFromPreset('inercia'));
    iniciarJugador(this);
    this.ctrlBase = this.ctrl; this.prevMove = 'suelo';
    this.shake = 0;
    this.fx = this.fx || [];
    this.pfx?.dispose(); this.pfx = new PlayFX(this);
    this.applyScreenFx(true);
    this.hp = game.hpMax; this.ammo = 0; this.kills = 0;
    this.stamina = game.staminaMax; this.stamRest = 0;
    this.fireCd = 0; this.time = 0; this.dmgT = 0; this.weaponT = 0;
    this.bob = 0; this.amp = 0; this.roll = 0; this.land = 0; this.sway = new THREE.Vector2(); this.fov = BASE_FOV;
    this.target = null; this.frame = 0;

    const cam = eng.gameCam;
    cam.rotation.order = 'YXZ';
    eng.scene.add(this.flash);
    this.el.overlay.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.input.reset(); this.input.enabled = true;
    this.input.attach();
    app.world.particlesOn = true;

    // máquina de estados de la PARTIDA (dentro del juego)
    this.fsm = new StateMachine(this, {
      // escena de menú: sin jugador, la cámara muestra el mundo detrás del lienzo UI
      menu: { enter: () => { this.input.enabled = false; this.input.reset(); if (document.pointerLockElement) document.exitPointerLock?.(); }, update: (dt) => this.menuCamera(dt) },
      jugando: { update: (dt) => this.stepGame(dt) },
      // inventario abierto: el mundo sigue en cámara lenta mientras eliges
      inventario: {
        enter: () => { this.input.enabled = false; this.input.reset(); this.applyScreenFx(true, true); if (document.pointerLockElement) document.exitPointerLock?.(); },
        update: (dt) => this.stepGame(dt * 0.15),
        exit: () => { this.applyScreenFx(true, false); },
      },
      pausa: {
        enter: (prev, menu = true) => { this.input.enabled = false; this.input.reset(); if (menu && !this.canvas.hasState('pausa')) this.el.pause.classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock?.(); },
        exit: () => { this.el.pause.classList.add('hidden'); },
      },
      muerto: { enter: () => { this.hands.play('dead'); this.showEnd('HAS MUERTO', 'muerto'); }, update: (dt) => { cam.position.y = damp(cam.position.y, this.pos.y + 0.3, 4, dt); cam.rotation.z = damp(cam.rotation.z, 0.5, 3, dt); } },
      victoria: { enter: () => { this.hands.play('victory'); this.showEnd('¡NIVEL COMPLETADO!', 'victoria'); } },
    }, null, 'partida');
    { const go = this.fsm.go.bind(this.fsm); this.fsm.go = (...a) => { const r = go(...a); this.canvas.setState(this.fsm.current); return r; }; }
    this.canvas.setDoc(structuredClone(app.sceneUI));
    if (this.menuMode) this.initMenuCamera(sc);
    this.fsm.go(this.menuMode ? 'menu' : 'jugando');

    eng.updaters.add(this._update);
    this.hud();
    if (!this.menuMode && !(keep && this.recuerdo.activo)) this.message(spawn ? '¡A jugar!' : 'No hay Spawn: empiezas en el origen', 1600);
    // comandos automáticos del proyecto
    const auto = (game.autoexec || '').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('//'));
    for (const line of auto) this.app.console.exec(line, true);
    if (!this.menuMode) this.placeCamera(0);
    this.startAudio();
    this._entra = keep; if (keep?.vars && this.recuerdo.activo) Object.assign(this.events.vars, structuredClone(keep.vars));   // para que "Al iniciar" ya las vea
    this.events.init([...eng.root.children]);
    this.prueba?.dispose(); this.prueba = null; this._reloj = 0;
    if (game.pruebaLogica) this.prueba = new PruebaLogica(this);
    this.initItems();
    this.applyPlayerControls();
    // ciudad viva (mundo abierto): tráfico, peatones, vehículos, policía, dinero y misiones
    this.life?.dispose(); this.life = null;
    if (!this.menuMode && (lifeCfg || lifeVeh.length || lifeMis.length)) {
      this.life = new CityLife(this, lifeCfg || { traffic: 0, peds: 0, police: false, money: 0 }, lifeVeh, lifeMis, lifeG);
      if (keep?.money !== undefined) this.events.vars.dinero = keep.money;
    }
    this.transito?.arranca();
    if (this.mapCity?.isStreamer) { this.worldPicked = new Set(); this.initWorldItems(this.mapCity); }
    this.fixed?.dispose(); this.fixed = new FixedCams(this);
    if (!this.menuMode) { this.fixed.init(); if (this.fixed.cams.length && !this.recuerdo.activo) this.message(`${this.fixed.cams.length} cámara(s) fija(s) en el nivel`, 1800); }
    // técnicas de optimización: oclusión, niveles de detalle, carteles y topes
    this.opt?.dispose(); this.opt = null;
    if (!this.menuMode) {
      try { this.opt = await new Optimizer(app).init(eng.root, eng.gameCam); }
      catch (e) { console.warn('Optimización:', e); this.opt = null; }
    }
    if (keep) this.restoreCarry(keep);
  }

  // ======================= escenas de menú y lienzo UI =======================
  initMenuCamera(sc) {
    const cam = this.app.engine.gameCam, camEnt = [...this.app.objects.values()].map(g => g.userData.entity).find(d => d.type === 'camara' && d.visible !== false);
    const v = sc?.view;
    if (camEnt) { this.mc = { pos: new THREE.Vector3(...camEnt.pos), target: null, rot: camEnt.rot.map(THREE.MathUtils.degToRad) }; }
    else this.mc = { pos: new THREE.Vector3(...(v?.pos || [8, 6, 8])), target: new THREE.Vector3(...(v?.target || [0, 0, 0])) };
    this.mc.t = 0; this.mc.mode = this.app.sceneUI.menuCam || 'girar';
    cam.rotation.order = 'YXZ';
    this.menuCamera(0);
  }
  menuCamera(dt) {
    const m = this.mc; if (!m) return;
    const cam = this.app.engine.gameCam; m.t += dt;
    if (m.target) {
      const off = m.pos.clone().sub(m.target);
      if (m.mode === 'girar') off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, m.t * 0.05);
      else if (m.mode === 'paneo') off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.sin(m.t * 0.15) * 0.18);
      cam.position.copy(m.target).add(off);
      cam.lookAt(m.target);
    } else {
      cam.position.copy(m.pos);
      cam.rotation.set(m.rot[0], m.rot[1] + (m.mode === 'paneo' ? Math.sin(m.t * 0.15) * 0.12 : m.mode === 'girar' ? m.t * 0.05 : 0), 0, 'YXZ');
    }
    for (const a of this.animators || []) a.update?.(dt);
  }
  uiText(k, arg) {
    const w = this.app.world;
    const lt = this.life?.text(k); if (lt !== undefined) return lt;
    switch (k) {
      case 'cargador': { const b = this.inventory?.weapon?.w?.ammo; return b ? (this.cheats.infAmmo ? '∞' : this.inventory.count(b)) : ''; }
      case 'arma': return (this.inventory?.weapon?.name || 'Puños').toUpperCase();
      case 'salud': return this.hp; case 'saludMax': return this.game.hpMax; case 'estamina': return Math.round(this.stamina);
      case 'municion': return this.cheats.infAmmo ? '∞' : (this.inventory?.count('cartuchos') ?? 0);
      case 'enemigos': return this.kills; case 'total': return this.enemies.length;
      case 'tiempo': return `${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, '0')}`;
      case 'hora': return w.clock(); case 'clima': return w.weather; case 'fps': return this.app.engine.fps;
      case 'escena': return this.app.sceneName; case 'proyecto': return this.app.projectName;
      case 'var': { const v = this.events?.vars?.[arg] ?? 0; return typeof v === 'number' ? v : aTexto(v); }
    }
    return undefined;
  }
  uiGet(b, varName) {
    const s = this.app.settings, A = s.audio;
    switch (b) {
      case 'salud': return this.hp / (this.game.hpMax || 1); case 'estamina': return this.stamina / (this.game.staminaMax || 1);
      case 'volumen': return A.master; case 'musica': return A.music; case 'efectos': return A.sfx;
      case 'mute': return _audio.muted ? 1 : 0; case 'retro': return s.retro ? 1 : 0; case 'r32': return s.r32.on ? 1 : 0; case 'fps': return s.showFps ? 1 : 0;
      case 'pantalla': return document.fullscreenElement ? 1 : 0;
      case 'var:': return +(this.events?.vars?.[varName] ?? 0);
      case 'vehiculo': return this.life?.driving ? Math.max(0, this.life.driving.hp) / 100 : 0;
      case 'buscado': return this.life ? this.life.heat / 5 : 0;
    }
    return undefined;
  }
  uiSet(b, x, varName) {
    const s = this.app.settings, o = readOpts();
    switch (b) {
      case 'volumen': s.audio.master = o.master = x; _audio.setVolumes(s.audio); break;
      case 'musica': s.audio.music = o.music = x; _audio.setVolumes(s.audio); break;
      case 'efectos': s.audio.sfx = o.sfx = x; _audio.setVolumes(s.audio); break;
      case 'mute': _audio.muted = o.muted = !!x; _audio.applyVolumes(); break;
      case 'retro': s.retro = o.retro = !!x; this.app.engine.setRetro(s.retro); break;
      case 'r32': s.r32.on = o.r32 = !!x; break;
      case 'fps': s.showFps = o.fps = !!x; break;
      case 'pantalla': if (x) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen?.(); break;
      case 'var:': if (varName) this.events?.setVar(varName, '=', x); return;
    }
    try { localStorage.setItem(OPTS_KEY, JSON.stringify(o)); } catch {}
  }
  applyPlayerOptions() {
    const o = readOpts(), s = this.app.settings;
    if (o.master !== undefined) s.audio.master = o.master; if (o.music !== undefined) s.audio.music = o.music; if (o.sfx !== undefined) s.audio.sfx = o.sfx;
    if (o.retro !== undefined) { s.retro = o.retro; this.app.engine.setRetro(o.retro); }
    if (o.r32 !== undefined) s.r32.on = o.r32; if (o.fps !== undefined) s.showFps = o.fps;
    if (o.muted !== undefined) { _audio.muted = o.muted; _audio.applyVolumes?.(); }
  }
  uiAction(a, el) {
    const p = a.p || {}, app = this.app;
    switch (a.do) {
      case 'escena': if (p.escena) app.gotoScene(p.escena); else app.nextScene(); break;
      case 'siguiente': app.nextScene(); break;
      case 'cargar_partida': this.recuerdo.cargar(); break;
      case 'reiniciar': this.el.pause.classList.add('hidden'); audio.resume(); this.restart(); break;
      case 'continuar': this.resume(); break;
      case 'pausa': this.pause(true); break;
      case 'mostrar': case 'ocultar': case 'alternar': this.canvas.act(a.do, p.elemento); break;
      case 'evento': if (p.evento) this.emitGlobal(p.evento); break;
      case 'variable': if (p.nombre) this.events?.setVar(p.nombre, p.op || '=', p.valor); break;
      case 'sonido': if (p.sonido) this.sound(null, p.sonido); break;
      case 'comando': if (p.comando) app.console.exec(p.comando, true); break;
      case 'salir': app.quitGame(); break;
    }
  }
  // controles táctiles y guantes configurados en el Lienzo UI (HUD del jugador)
  applyPlayerControls() {
    const hud = this.app.sceneUI.hud || {}, C = normalizeCtl(hud.ctl);
    Object.assign(JOY, { mode: C.joy.mode, size: C.joy.size, zone: C.joy.zone });
    applyControls(this.ui, C, { urlOf: (id) => _assets.url(id), onCustom: (b, down) => this.ctlAction(b, down) });
    this.input.reset();
    const H = hud.hands || {}, ov = {};
    const load = (id) => { const im = new Image(); _assets.url(id).then(u => { if (u) im.src = u; }); return im; };
    if (H.all) ov.all = load(H.all);
    for (const [pose, id] of Object.entries(H.img || {})) if (id) ov[pose] = load(id);
    this.hands.overrides = Object.keys(ov).length ? ov : null; this.hands.scaleMul = H.scale || 1;
  }
  ctlAction(b, down) {
    const a = b.action || {}, I = this.input;
    if (!this.fsm?.is('jugando') && !['continuar', 'pausa', 'inventario'].includes(a.do)) return;
    if (down && b.sound) this.sfx(b.sound, 0.6);
    switch (a.do) {
      case 'disparar': I._fireBtn = down; break;
      case 'agacharse': I._crouchBtn = down; break;
      case 'saltar': if (down) I._jumpQ = true; break;
      case 'usar': if (down) I._useQ = true; break;
      case 'correr': if (down) I._sprintTapQ = true; break;
      case 'dash': if (down) I._dashQ = true; break;
      case 'inventario': if (down) this.toggleInventory(); break;
      case 'linterna': if (down) { const i = this.inventory?.slots.findIndex(s => s?.id === 'linterna'); if (i >= 0) this.useItem(i); else this.message('No tienes linterna', 1200); } break;
      default: if (down) this.uiAction(a, null);
    }
  }
  // lo que pasa de una escena a la siguiente: salud, inventario y variables
  carryState() {
    if (this.menuMode) return this._carry || null;
    return { hp: this.hp, money: this.events?.vars?.dinero, vars: { ...(this.events?.vars || {}) }, slots: this.inventory ? structuredClone(this.inventory.slots) : null, equipped: this.inventory?.equipped ?? -1 };
  }
  restoreCarry(k) {
    this._carry = k;
    if (this.menuMode) return;
    if (k.vars && this.events && !this.recuerdo.activo) Object.assign(this.events.vars, k.vars);
    if (k.hp > 0) this.hp = Math.min(this.game.hpMax, k.hp);
    if (k.slots && this.inventory) { this.inventory.slots = structuredClone(k.slots); this.inventory.equipped = k.equipped; this.inventory.emit(); }
    this.hud();
  }

  // ======================= audio =======================
  startAudio() {
    const app = this.app;
    audio.ensure(); audio.setVolumes(app.settings.audio); audio.resume();
    this.sources = []; this.lastBolt = app.world.boltCount || 0; this.stepPhase = 0; this.hurtSnd = 0;
    for (const g of app.engine.root.children) {
      const d = g.userData.entity, a = d?.audio;
      if (!a || !a.playOnStart || d.visible === false) continue;
      this.playSource(g);
    }
    const mt = app.settings.audio?.musicTrack;
    if (mt) audio.play(mt, { loop: true, bus: 'music', volume: 1 });
    audio.play('lluvia', { loop: true, bus: 'amb', volume: 0 }).then(v => { this.rainVoice = v; });
  }
  async playSource(g) {
    const a = { ...AUDIO_DEFAULTS, ...g.userData.entity.audio };
    const pos = a.spatial ? g.getWorldPosition(new THREE.Vector3()) : null;
    const v = await audio.play(a.src, { volume: a.volume, loop: a.loop, pos, range: a.range, bus: a.loop ? 'amb' : 'sfx' });
    if (v && this.active) { g.userData.voice = v; this.sources.push({ g, v, spatial: a.spatial, vol: a.volume }); } else v?.stop();
  }
  sound(g, name, volume = 1) {
    if (!name) return;
    const src = name.includes(':') ? name : 'proc:' + name;
    audio.play(src, { volume, pos: g ? g.getWorldPosition(new THREE.Vector3()) : null });
  }
  sfx(name, volume = 1, rate = 1) { audio.play('proc:' + name, { volume, rate }); }
  updateAudio(dt) {
    const cam = this.app.engine.gameCam, w = this.app.world;
    audio.updateListener(cam);
    for (const s of this.sources) {
      s.v.g.gain.value = s.g.visible ? s.vol : 0;
      if (!s.spatial || !s.g.visible) continue;
      if (s.g.userData.moved || s.g.userData.body) audio.setPos(s.v, s.g.getWorldPosition(tmpV2));
    }
    if (this.rainVoice) {
      const target = w.mix.rain > 0.05 ? Math.min(1, w.mix.rain) * (w.indoor ? 0.25 : 0.8) : 0;
      this.rainVoice.g.gain.value += (target - this.rainVoice.g.gain.value) * Math.min(1, dt * 2);
    }
    if ((w.boltCount || 0) !== this.lastBolt) {
      this.lastBolt = w.boltCount;
      setTimeout(() => { if (this.active) this.sfx('trueno', w.indoor ? 0.5 : 1, 0.9 + Math.random() * 0.2); }, 200 + Math.random() * 900);
    }
  }

  stop() {
    const eng = this.app.engine;
    this.active = false;
    this.events?.dispose(); this.prueba?.dispose(); this.prueba = null;
    this.transito = null; this.life?.dispose(); this.life = null; this.verCam?.dispose(); this.verCam = null;
    eng.updaters.delete(this._update);
    this.input.detach(); this.pad?.foco.mostrar(false);
    eng.scene.remove(this.flash);
    for (const f of this.fx) { eng.scene.remove(f.obj); f.obj.material.dispose(); }
    this.fx = [];
    for (const m of this.mixers) m.stopAllAction();
    this.mixers = [];
    this.app.world.particlesOn = false;
    eng.gameCam.fov = 70; eng.gameCam.updateProjectionMatrix();
    audio.stopAll(); this.sources = []; this.rainVoice = null;
    this.pfx?.dispose(); this.pfx = null;
    this.stopItems();
    this.fixed?.dispose(); this.fixed = null;
    this.opt?.dispose(); this.opt = null;
    this.applyScreenFx(false);
    this.canvas.setDoc(null); this.mc = null;
    clearControls(this.ui); Object.assign(JOY, { mode: 'flotante', size: 110, zone: 0.45 });
    if (this.hands) { this.hands.overrides = null; this.hands.scaleMul = 1; }
    this.ui.classList.remove('menu-mode', 'custom-hud'); clearHud(this.ui);
  }
  // efectos de pantalla (CSS: muy baratos incluso en gama baja)
  applyScreenFx(on, blur = this.fsm?.is('inventario')) {
    const fx = this.app.settings.fx, canvas = this.app.engine.renderer.domElement;
    const vision = on && this.inventory?.has('vision');
    const GRADES = {
      ninguno: '', calido: 'sepia(.25) saturate(1.25)', frio: 'saturate(.75) hue-rotate(-12deg) brightness(.95)', noir: 'grayscale(1) contrast(1.25)',
      nocturna: 'grayscale(1) sepia(1) hue-rotate(70deg) saturate(3) brightness(1.15)', psx: 'contrast(1.15) saturate(1.35)',
      infierno: 'sepia(.6) saturate(2.4) hue-rotate(-25deg) contrast(1.1)', gameboy: 'grayscale(1) sepia(1) hue-rotate(45deg) saturate(1.6) contrast(1.35) brightness(.9)',
    };
    canvas.style.filter = on ? ((vision ? GRADES.nocturna : (GRADES[fx.grade] || '')) + (blur ? ' blur(3px) brightness(.7)' : '')) : '';
    const hc = document.getElementById('hands'); if (hc) hc.style.filter = on && blur ? 'blur(1px)' : '';
    this.app.world.boost = vision ? 1.2 : 0;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.style.opacity = on ? v : 0; };
    set('fx-vignette', fx.vignette); set('fx-scan', fx.scanlines); set('fx-grain', fx.grain);
  }
  shakeAdd(n) { this.shake = Math.min(1, this.shake + n * (this.app.settings.fx.shake ?? 1)); }
  fxDust(n = 1) { this.pfx?.dust(this.pos, n); }

  async restart() {
    const rec = this.recuerdo.activo, k = rec ? this._entra : null;   // con memoria se vuelve a como se entró en la escena, con lo que se llevaba
    if (rec) this.app.memoria = structuredClone(this._memoria || {});
    this.stop(); await this.app.reloadSnapshot(); await this.start(k); if (rec) this.recuerdo.llegar(this._llegada);
  }
  pause(menu = true) {
    if (!this.fsm?.is('jugando')) return;
    if (this.app.player && menu && !this.canvas.hasState('pausa')) return;   // juego publicado sin pantalla de pausa propia: no se pausa
    this.fsm.go('pausa', menu); audio.suspend();
  }
  resume() {
    if (!this.fsm?.is('pausa')) return;
    audio.resume();
    this.fsm.go('jugando');
    setTimeout(() => { this.input.reset(); this.input.enabled = true; }, 0);
  }
  emitGlobal(name) { for (const b of this.brains) b.event('global', name); this.events?.global(name); }
  animate(g, clip) {
    let an = g.userData.animator;
    if (!an && g.userData.entity?.animator) { an = g.userData.animator = new Animator(g, g.userData.entity); this.animators.push(an); }
    an?.play(clip);
  }
  particleCmd(g, modo = 'rafaga') {
    const em = g.userData.emitter; if (!em) return;
    const m = String(modo).toLowerCase();
    if (m.startsWith('act') || m === 'on') em.play(); else if (m.startsWith('des') || m === 'off') em.stop(); else {
      em.burst();
      if (em.cfg.preset === 'explosion') { this.sound(g, 'explosion', 1); const d = g.position.distanceTo(this.pos); this.shakeAdd(Math.max(0, 0.9 - d * 0.06)); }
    }
  }
  impulse(g, v) { const b = g.userData.body; if (b) this.physics.impulse(b, v); }
  wakeBody(g) { this.physics?.wake(g.userData.body); }

  // ======================= colisión =======================
  collide(p, r, feet, h, raw = false) {
    if (this.city) this.city.collide(p, r, feet, h);
    if (!raw && this.life) this.life.pushOut(p, r, null);
    if (!raw && this.transito) this.transito.empuja(p, r);
    for (let it = 0; it < 3; it++) {
      for (const b of this.colliders) {
        if (b.max.y <= feet + STEP || b.min.y >= feet + h - CABEZA) continue;
        const cx = clamp(p.x, b.min.x, b.max.x), cz = clamp(p.z, b.min.z, b.max.z);
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-10) { const d = Math.sqrt(d2), push = (r - d) / d; p.x += dx * push; p.z += dz * push; }
        else {
          const o = [[p.x - b.min.x, 'x', b.min.x - r], [b.max.x - p.x, 'x', b.max.x + r], [p.z - b.min.z, 'z', b.min.z - r], [b.max.z - p.z, 'z', b.max.z + r]];
          o.sort((a, c) => a[0] - c[0]); p[o[0][1]] = o[0][2];
        }
      }
    }
  }
  groundAt(x, z, r, maxTop) {
    let best = this.city ? this.city.groundAt(x, z, r, maxTop) : -Infinity;
    for (const b of this.colliders) {
      if (b.max.y > maxTop) continue;
      if (x + r < b.min.x || x - r > b.max.x || z + r < b.min.z || z - r > b.max.z) continue;
      if (b.max.y > best) best = b.max.y;
    }
    for (const rp of this.ramps) {   // rampas: altura según la pendiente (rotación solo en Y)
      tmpV.set(x, rp.g.position.y, z).applyMatrix4(rp.inv);
      if (Math.abs(tmpV.x) > 0.5 || Math.abs(tmpV.z) > 0.5) continue;
      const y = rp.g.position.y + (0.5 - tmpV.z) * rp.g.scale.y;
      if (y <= maxTop && y > best) best = y;
    }
    return best;
  }
  ceilingAt(x, z, r, from) {
    let best = this.city ? this.city.ceilingAt(x, z, from) : Infinity;
    for (const b of this.colliders) {
      if (b.min.y < from) continue;
      if (x + r < b.min.x || x - r > b.max.x || z + r < b.min.z || z - r > b.max.z) continue;
      if (b.min.y < best) best = b.min.y;
    }
    return best;
  }
  blocked(a, b) {
    if (this.city && this.city.blocked(a, b)) return true;
    const dir = tmpV2.subVectors(b, a), dist = dir.length(); if (dist < 1e-4) return false;
    this.ray.set(a, dir.divideScalar(dist));
    for (const box of this.colliders) {
      if (box.containsPoint(a)) continue;
      const hit = this.ray.ray.intersectBox(box, tmpV);
      if (hit && hit.distanceTo(a) < dist - 0.05) return true;
    }
    return false;
  }

  // ======================= enemigos (máquina de estados) =======================
  makeEnemy(g, d) {
    const cfg = d.enemy || {}, P = this;
    const e = { g, d, sprite: g.userData.sprite, hp: cfg.hp ?? 3, speed: cfg.speed ?? 2.2, damage: cfg.damage ?? 10, range: cfg.range ?? 16,
      persona: g.children.find(o => o.userData.legs) || null, caido: 0, fase: 0, px: g.position.x, pz: g.position.z, voz: cfg.voz === 'zombi' ? 'zombi' : 'demonio', mudo: false,
      log: conGrafo(d), golpe: 0, cd: 0.8 + Math.random(), los: Math.random() * 0.25, sees: false, hurt: 0, dist: 99, phase: Math.random() * 6, baseSy: g.scale.y, baseColor: new THREE.Color(d.color) };
    e.sm = new StateMachine(e, {
      idle:        { enter() { e.vio = false; }, update() {
        if (e.log) { e.busca = false; if (!e.sees) e.vio = false; P.events.trigger(g, 'e_vigila'); if (e.sees && e.busca && !e.vio && e.sm.is('idle')) { e.vio = true; P.events.trigger(g, 'e_ve'); } return; }
        if (e.sees) { e.sm.go('persecucion'); if (!e.yelled) { e.yelled = true; P.sound(g, e.voz + '_grito', 0.8); } }
      } },
      persecucion: { enter() { e.junto = false; }, update(dt) { P.enemyChase(e, dt); } },
      ataque: {
        enter() { e.cd = 0.3; e.aparte = false; },
        update(dt) {
          e.cd -= dt;
          if (e.log) {
            if (e.cd <= 0) { e.cd = 1.0; if (e.dist < 1.9) P.events.trigger(g, 'e_golpe'); }
            if (e.dist <= 2.1) e.aparte = false; else if (!e.aparte) { e.aparte = true; P.events.trigger(g, 'e_aleja'); }
            return;
          }
          if (e.cd <= 0) { if (e.dist < 1.9) P.damage(e.damage, g); e.cd = 1.0; }
          if (e.dist > 2.1) e.sm.go('persecucion');
        },
      },
      herido:  { enter() { e.hurt = 0.22; P.sound(g, e.voz + '_dolor', 0.8); }, update(dt, t) { if (t > 0.22) { if (!e.log) e.sm.go('persecucion'); else if (e.hurt > -9) { e.hurt = -9; P.events.trigger(g, 'e_repone'); } } } },
      muerto:  { enter() { if (e.sprite) e.sprite.material.color.set(0x553333); if (!e.mudo) P.sound(g, e.voz + '_muere', 1); }, update(dt) { if (!e.persona) g.scale.y = damp(g.scale.y, e.baseSy * 0.22, 10, dt); }, exit() { if (!e.persona) g.scale.y = e.baseSy; } },
    }, 'idle', d.name);
    return e;
  }
  enemyChase(e, dt) {
    if (e.log) {   // con su grafo a la vista: cada paso lo pide un bloque
      this.events.trigger(e.g, 'e_persigue'); if (!e.sm.is('persecucion')) return;
      if (e.mov) { e.mov = false; this.enemyStep(e, dt); }
      if (e.dist >= 1.6) e.junto = false;
      else if (!e.junto) { e.junto = true; this.events.trigger(e.g, 'e_junto'); if (!e.sm.is('persecucion')) return; }
      if (e.lanza) { e.lanza = false; this.enemyShoot(e, dt); }
      return;
    }
    this.enemyStep(e, dt);
    if (e.dist < 1.6) { e.sm.go('ataque'); return; }
    this.enemyShoot(e, dt);
  }
  enemyStep(e, dt) {
    if (this.game.rodear) return this.enemyRodea(e, dt);
    const g = e.g, dx = this.pos.x - g.position.x, dz = this.pos.z - g.position.z;
    e.phase += dt * 9;
    if (e.dist > 1.25) {
      const s = e.speed * dt / Math.max(e.dist, 1e-3);
      const p = tmpV2.set(g.position.x + dx * s, g.position.y, g.position.z + dz * s);
      this.collide(p, 0.4, g.position.y, 1.6);
      g.position.x = p.x; g.position.z = p.z;
      const gy = this.groundAt(p.x, p.z, 0.25, g.position.y + STEP);
      if (gy > -Infinity) g.position.y = gy;
      if (e.sprite) e.sprite.position.y = Math.abs(Math.sin(e.phase)) * 0.07;
    }
  }
  /** se acerca rodeando paredes, y por la escalera si estás en otro piso */
  enemyRodea(e, dt) {
    const g = e.g, G = e.guia ||= new Guia(this.caminos, 0.4, 1.6), L = e.speed * dt; e.phase += dt * 9;
    if (e.dist <= 1.25) return;
    const j = this.caminos.jugador(0.4, 1.6); e.va = G.hacia(g.position, g.position.y, j.x, j.y, j.z, dt, L); if (!e.va) return;
    e.atasco = pasoEnemigo(this, g, G.x - g.position.x, G.z - g.position.z, L, 0) ? 0 : (e.atasco || 0) + dt;
    if (e.atasco > 1) { e.atasco = 0; G.falla(); }
    if (e.sprite) e.sprite.position.y = Math.abs(Math.sin(e.phase)) * 0.07;
  }
  enemyShoot(e, dt) {
    e.cd -= dt;
    if (e.cd <= 0) {
      if (e.sees && e.dist < 13 && Math.random() < 0.55) { this.fireball(e); e.cd = 1.6 + Math.random() * 1.2; } else e.cd = 0.5;
    }
  }
  hitEnemy(e, dmg = 1) {
    if (e.sm.is('muerto')) return;
    if (e.log) {   // "Al recibir daño" decide cuánto pierde; "Al recibir un disparo" siempre avisa
      e.golpe = dmg; e.tiro = true; this.events.trigger(e.g, 'e_dano');
      if (e.tiro) { e.tiro = false; this.events.trigger(e.g, 'disparo'); }
      return;
    }
    e.hp -= dmg;
    this.events?.trigger(e.g, 'disparo');
    if (e.hp <= 0) this.enemyDie(e); else e.sm.go('herido');
  }
  enemyLose(e, n) {
    e.hp -= n;
    if (e.tiro) { e.tiro = false; this.events.trigger(e.g, 'disparo'); }
    if (e.hp > 0) e.fin = false; else if (!e.fin) { e.fin = true; this.events.trigger(e.g, 'e_muere'); }
  }
  enemyDie(e) {
    if (e.sm.is('muerto')) return;
    e.sm.go('muerto'); this.kills++; this.events?.trigger(e.g, 'muerte');
  }
  /** un enemigo caído vuelve a ponerse de pie, vigilando */
  enemyRise(e, hp) {
    if (!e.sm.is('muerto')) return;
    e.hp = Math.max(0.1, hp); e.fin = e.tiro = e.yelled = false; this.kills = Math.max(0, this.kills - 1); e.sm.go('idle');
  }
  /** cuerpo de persona: gira hacia donde va, mueve las piernas y cae de espaldas */
  enemyBody(e, dt) {
    const g = e.g, x = g.position.x - e.px, z = g.position.z - e.pz, muerto = e.sm.is('muerto'), cae = muerto ? 1 : 0;
    if (e.caido !== cae) e.caido += Math.sign(cae - e.caido) * Math.min(Math.abs(cae - e.caido), dt * (muerto ? 2.6 : 0.9));
    tumbar(g, e.caido);
    if (!muerto && dt > 0) {
      if (e.sm.is('persecucion', 'ataque')) { const G = e.guia, rodea = G?.pts && e.va && e.sm.is('persecucion'), a = Math.atan2(-((rodea ? G.x : this.pos.x) - g.position.x), -((rodea ? G.z : this.pos.z) - g.position.z)), d = a - g.rotation.y; g.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-6 * dt)); }
      const v = Math.min(3, Math.hypot(x, z) / dt); if (v > 0.05) e.fase = andarPersona(e.persona, e.fase, v, dt);
      const br = e.persona.userData.brazos, m = Math.sin(this.time * 2.1 + e.phase) * 0.12, ata = e.sm.is('ataque') ? Math.max(0, Math.sin(Math.min(1, e.cd) * Math.PI)) * 0.5 : 0;
      br[0].rotation.x = 1.05 + m + ata; br[1].rotation.x = 1.25 - m + ata;
    }
    e.px = g.position.x; e.pz = g.position.z;
  }
  /** golpe de un objeto a otro, pedido por un bloque */
  golpearA(g, de, dano) {
    if (g === JUGADOR) return this.damage(dano, de);
    const e = g.userData.entity.type === 'enemigo' ? g.userData.rt : null; if (e) this.hitEnemy(e, dano);
    this.events.impacto({ que: g, de, dano, como: 'golpe', arma: '', punto: g.position.clone(), nombre: '' });
  }
  /** con cámara fija: lo primero que hay delante del personaje (no de la cámara) hasta R metros */
  enFrente(R) {
    const c = this.fixed.eyeCam, fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), de = new THREE.Vector3(), p = new THREE.Vector3(); let min = R, mejor = null;
    for (const alto of [1.3, 0.75, 0.3]) {
      this.ray.set(de.set(this.pos.x, this.pos.y + alto, this.pos.z), fwd); this.ray.camera = c;
      for (const b of this.colliders) {
        const g = this.boxOwner.get(b); if (!g || g.userData.hidden || b.containsPoint(de) || !this.ray.ray.intersectBox(b, p)) continue;
        const d = p.distanceTo(de); if (d < min) { min = d; mejor = { g, point: p.clone() }; }
      }
      for (const n of this.npcs) {   // personas: un cilindro
        if (!n.g.visible || n.g.userData.hidden || alto > 1) continue;
        const x = n.g.position.x - de.x, z = n.g.position.z - de.z, a = x * fwd.x + z * fwd.z; if (a > 0 && a < min && Math.abs(x * fwd.z - z * fwd.x) < 0.4) { min = a; mejor = { g: n.g, point: n.g.position.clone().setY(this.pos.y + 1.1) }; }
      }
    }
    return mejor && { ...mejor, d: mejor.g.userData.entity, dist: min, enemy: null, brain: mejor.g.userData.brain };
  }
  /** ayuda para apuntar con cámara fija: gira hacia el enemigo visible más cercano dentro de ese ángulo */
  apuntar(eye) {
    const A = (this.ctrl.apuntar || 0) * Math.PI / 180; if (!A || !this.fixed?.active) return;
    const w = this.inventory.weapon?.w; let min = !w ? 2.4 : w.ammo ? 14 : (w.range || 1.6) + 0.8, a = null;   // a mano solo ayuda con el que está al alcance
    for (const e of this.enemies) {
      if (e.sm.is('muerto') || e.dist > min || !e.g.visible) continue;
      const y = Math.atan2(-(e.g.position.x - this.pos.x), -(e.g.position.z - this.pos.z)), d = Math.atan2(Math.sin(y - this.yaw), Math.cos(y - this.yaw));
      if (Math.abs(d) > A || this.blocked(eye, tmpV3.set(e.g.position.x, e.g.position.y + 1, e.g.position.z))) continue;
      min = e.dist; a = y;
    }
    if (a !== null) this.yaw = this.tYaw = a;
  }
  /** el jugador golpeó algo (g) o a alguien de la ciudad (solo nombre) */
  acierta(g, dano, como, punto, nombre = '') {
    this.events?.impacto({ que: g, de: JUGADOR, dano, como, arma: this._con ?? this.inventory?.weapon?.name ?? 'Puños', punto: punto.clone(), nombre });
  }
  updateEnemies(dt, eye) {
    dt *= this.inventory?.mult('lentitud') ?? 1;
    const stealth = this.inventory?.has('sigilo');
    for (const e of this.enemies) {
      const g = e.g; if (g.userData.hidden) continue;   // oculto por un bloque: no está
      e.dist = Math.hypot(this.pos.x - g.position.x, this.pos.z - g.position.z);
      if (this.game.rodear) { const y = Math.abs(this.pos.y - g.position.y); if (y > 1.7) e.dist = Math.hypot(e.dist, y); }   // en otro piso no te alcanza
      if (!e.sm.is('muerto')) {
        e.los -= dt;
        if (e.los <= 0) { e.los = 0.25; e.sees = !stealth && e.dist < e.range && !this.blocked(new THREE.Vector3(g.position.x, g.position.y + 1, g.position.z), eye); }
        if (e.sprite) e.sprite.material.color.copy(e.hurt > 0 ? new THREE.Color(1, 0.25, 0.25) : e.baseColor);
        e.hurt -= dt;
      }
      if (e.sm.is('muerto') && e.persona && e.caido === 1) continue;   // tendido: no gasta nada
      e.sm.update(dt); if (e.persona) this.enemyBody(e, dt);
    }
  }
  fireball(e) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getSprite('bola'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.setScalar(0.55);
    s.position.set(e.g.position.x, e.g.position.y + 1.1, e.g.position.z);
    const eye = new THREE.Vector3(this.pos.x, this.eyeY, this.pos.z);
    this.app.engine.scene.add(s);
    this.fx.push({ obj: s, vel: eye.sub(s.position).normalize().multiplyScalar(9), life: 3, kind: 'bola', dmg: Math.round(e.damage * 0.8), de: e.g });
    this.sound(e.g, 'bola', 0.7);
  }
  spark(p) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getSprite('chispa'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.position.copy(p); s.scale.setScalar(0.4);
    this.app.engine.scene.add(s);
    this.fx.push({ obj: s, vel: new THREE.Vector3(), life: 0.15, kind: 'chispa' });
  }
  updateFx(dt, eye) {
    const scene = this.app.engine.scene;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt; f.obj.position.addScaledVector(f.vel, dt);
      let dead = f.life <= 0;
      if (f.kind === 'bola' && !dead) {
        if (f.obj.position.distanceTo(eye) < 0.6) { if (this.spawnG) avisa(this, 'disparo'); this.damage(f.dmg, f.de); dead = true; }
        else if (this.colliders.some(b => b.containsPoint(f.obj.position))) dead = true;
      }
      if (dead) { scene.remove(f.obj); f.obj.material.dispose(); this.fx.splice(i, 1); }
    }
  }

  // ======================= jugador =======================
  damage(n, de = null) {
    if (!this.fsm.is('jugando', 'inventario') || this.cheats.god) return;
    n = Math.round(n * (this.inventory?.mult('escudo') ?? 1));
    this._dano = n; this._quien = de;
    if (this.jug) avisa(this, 'j_dano'); else this.perderSalud(n);
  }
  perderSalud(n) {
    if (!this.fsm.is('jugando', 'inventario') || this.cheats.god) return;
    this.hp = Math.max(0, this.hp - Math.round(n));
    if (!this.hands.busy) this.hands.play('hurt');
    if (this.fsm.is('inventario')) this.toggleInventory(false);
    this.dmgT = 0.35; mando.vibrar(0.85, 0.5, 170);
    if (this.time - this.hurtSnd > 0.4) { this.hurtSnd = this.time; this.sfx('dolor', 0.7, 0.9 + Math.random() * 0.2); }
    this.land = Math.min(0.12, this.land + 0.05); this.shakeAdd(0.3);   // sacudida
    if (this.hp <= 0) this.sinSalud();
    this.hud();
  }
  /** la salud llegó a 0: decide la lógica del Spawn, o termina la partida */
  sinSalud() {
    if (this._sinSalud) return; this._sinSalud = true;
    if (this.spawnG) avisa(this, 'muerte');
    if (this.jug) avisa(this, 'j_morir'); else this.fsm.go('muerto');
  }
  /** golpe de una caída más fuerte que la "caída segura" */
  caida(impacto) {
    const n = this._danoCaida = Math.round((impacto - this.ctrl.fallSafe) * 8);
    if (this.jug) avisa(this, 'j_caida'); else this.damage(n);
  }
  caerAlVacio() {
    if (this._vacio) return;
    if (this.jug) { this._vacio = true; avisa(this, 'j_vacio'); return; }
    this.damage(25); if (this.fsm.is('jugando')) this.respawn();
  }
  setHp(n) { this.hp = clamp(Math.round(n), 0, 999); if (this.hp > 0) this._sinSalud = false; else if (this.fsm.is('jugando')) this.sinSalud(); this.hud(); }

  // Raycast desde el centro de la pantalla: detecta qué estás mirando
  /**
   * Con cámara fija no sirve apuntar al centro de la pantalla (la cámara está lejos del jugador):
   * se elige lo usable MÁS CERCA del personaje, como en los survival horror clásicos.
   */

  /** ¿Cabe el jugador aquí? Si no, el lugar libre más cercano a la misma altura.
   *  Un teletransporte que cae dentro de una pared dejaba que la colisión lo
   *  expulsara hacia cualquier lado (en el faro, a través del vidrio). */
  lugarLibre(x, y, z) {
    const caja = new THREE.Box3(), toca = (px, pz) => {
      caja.min.set(px - RADIUS, y + STEP, pz - RADIUS); caja.max.set(px + RADIUS, y + HEIGHT - CABEZA, pz + RADIUS);
      for (const b of this.colliders) if (b.intersectsBox(caja)) return true;
      return false;
    };
    if (!toca(x, z)) return [x, y, z];
    for (let r = 0.1; r <= 2.0; r += 0.1) {
      const n = Math.max(8, Math.round(r * 24));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!toca(px, pz)) { window.nxLog?.('teletransporte corregido', `${r.toFixed(1)} m`); return [px, y, pz]; } }
    }
    return [x, y, z];   // no hay nada libre cerca: se deja como estaba pedido
  }

  lookNear() {
    const p = this.pos, tmp = new THREE.Vector3();
    let mejor = null, min = 2.4;
    for (const g of this.app.objects.values()) {
      const d = g.userData.entity;
      if (!d || !g.visible || g.userData.hidden) continue;
      const usable = d.type === 'objeto' || d.tag === 'Interactuable' || this.events?.hasUse(g) || g.userData.brain?.hasEvent('usar');
      if (!usable) continue;
      g.getWorldPosition(tmp);
      const dist = Math.hypot(tmp.x - p.x, tmp.z - p.z);
      if (dist > min || Math.abs(tmp.y - p.y) > 2.6) continue;
      min = dist; mejor = { g, d, dist, point: tmp.clone(), enemy: null, brain: g.userData.brain, usable: true };
    }
    this.target = mejor;
    this.el.use.classList.toggle('hidden', !mejor);
    this.el.cross?.classList.toggle('usable', !!mejor);
  }
  lookAt(cam) {
    if (this.fixed?.active) return this.lookNear();
    this.ray.setFromCamera(CENTER, cam);
    this.ray.camera = cam; this.ray.far = 45;
    const hits = this.ray.intersectObjects(this.pickables, false);
    this.ray.far = Infinity;
    let t = null;
    for (const h of hits) {
      const g = h.object.userData.owner;
      if (!g || !g.visible) continue;
      let o = h.object, vis = true; while (o && o !== g) { if (!o.visible) { vis = false; break; } o = o.parent; }
      if (!vis) continue;
      const d = g.userData.entity;
      const enemy = d.type === 'enemigo' ? this.enemies.find(e => e.g === g) : null;
      if (enemy?.sm.is('muerto')) continue;
      const brain = g.userData.brain;
      t = { g, d, dist: h.distance, point: h.point.clone(), enemy, brain, usable: (d.type === 'objeto' || brain?.hasEvent('usar') || d.tag === 'Interactuable' || this.events?.hasUse(g)) && h.distance <= USE_DIST };
      if (this.city && this.city.blocked(cam.position, t.point)) t = null;   // tapado por un edificio o el cerro
      break;
    }
    this.target = t;
    const c = this.el.cross;
    c.classList.toggle('enemy', !!t?.enemy);
    c.classList.toggle('usable', !!t?.usable);
    this.el.use.classList.toggle('hidden', !t?.usable);

  }

  use() {
    if (this.life?.tryEnter()) return;
    const t = this.target;
    if (!t || !t.usable) return;
    if (t.d.type === 'objeto') { const it = this.items.find(x => x.g === t.g); if (it?.log) { it.aMano = true; this.events.trigger(it.g, 'o_usa'); it.aMano = false; } else if (it) this.pickupObject(it, true); return; }
    this.hands.play('use');
    const ev = this.events?.hasUse(t.g);
    if (ev || t.brain) this.sfx('interruptor', 0.6);
    if (ev) this.events.trigger(t.g, 'usar');
    if (t.brain && t.brain.event('usar')) return;
    if (ev) return;
    this.message(t.d.props?.mensaje || t.d.name, 1400);
  }

  shoot(eye, dano = 1) {
    this.sfx('disparo', 0.65, 0.93 + Math.random() * 0.14);
    this.flash.intensity = 4;
    // retroceso visual: patea la cámara y vuelve sola (no te quita el control de la mirada)
    this.recoil = Math.min(0.06, (this.recoil || 0) + 0.025); this.shakeAdd(0.12);
    const cam = this.fixed?.active ? this.fixed.eyeCam : this.app.engine.gameCam, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.pfx?.muzzle(eye, fwd);
    this.life?.alarm(this.pos); this.transito?.susto(this.pos); this.events.ruido(this.pos, 40, JUGADOR);
    let t = this.fixed?.active ? null : this.target;   // con cámara fija, target es lo que se puede usar, no a lo que se apunta
    if (t?.enemy && t.dist < 45) { const en = t.point.clone(); this.hitEnemy(t.enemy, dano); this.acierta(t.g, dano, 'disparo', en); this.pfx?.blood(t.point, eye.clone().sub(t.point)); this.spark(t.point.lerp(eye, 0.03)); this.hud(); return; }
    // auto-apuntado horizontal (ayuda táctil)
    let best = null, bd = Infinity;
    for (const e of this.enemies) {
      if (e.sm.is('muerto') || e.g.userData.hidden) continue;
      const ex = e.g.position.x - this.pos.x, ez = e.g.position.z - this.pos.z, dist = Math.hypot(ex, ez);
      if (dist > 40) continue;
      const diff = Math.abs(((Math.atan2(-ex, -ez) - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (diff > Math.atan2(0.5 * e.g.scale.x, dist) + 0.035) continue;
      const center = new THREE.Vector3(e.g.position.x, e.g.position.y + e.g.scale.y * 0.5, e.g.position.z);
      if (this.blocked(eye, center)) continue;
      if (dist < bd) { bd = dist; best = e; }
    }
    let lp = null;
    if (best) { const bp = new THREE.Vector3(best.g.position.x, best.g.position.y + best.g.scale.y * 0.55, best.g.position.z); this.hitEnemy(best, dano); this.pfx?.blood(bp, eye.clone().sub(bp)); this.spark(bp); this.acierta(best.g, dano, 'disparo', bp); }
    else if (this.life && (lp = this.life.shoot(eye, this.yaw))) { this.spark(lp.clone().lerp(eye, 0.03)); this.acierta(this.life.ultimo.g, dano, 'disparo', lp, this.life.ultimo.nombre); }
    else if (t || (t = this.fixed?.active ? this.enFrente(30) || this.target : null)) {
      t.brain?.event('disparo'); this.events?.trigger(t.g, 'disparo'); this.acierta(t.g, dano, 'disparo', t.point);
      if (t.g.userData.body) this.physics.impulse(t.g.userData.body, t.point.clone().sub(eye).normalize().multiplyScalar(5));
      this.pfx?.impact(t.point, eye.clone().sub(t.point));
      this.spark(t.point.lerp(eye, 0.02));
    }
    this.hud();
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    this.prueba?.update(((performance.now() - (this._reloj || performance.now())) / 1000)); this._reloj = performance.now();
    this.input.poll();
    for (const m of this.mixers) m.update(dt);
    this.fsm.update(dt);
    this.app.tree?.step();   // padres que se mueven arrastran a sus hijos
    const cam = this.app.engine.gameCam;
    if (this.fsm.is('jugando', 'menu')) this.updateAudio(dt);
    // guantes y HUD de lentes (con tiempo real, aunque el mundo vaya lento)
    if (!this.fsm.is('pausa')) {
      this.hands.update(dt, { bob: this.bob, amp: this.amp, run: this.sprintOn && this.onGround && Math.hypot(this.vel.x, this.vel.z) > this.ctrl.speed * 1.1, air: !this.onGround && this.moveState === 'aire',
        crouch: this.height < 1.6 && this.moveState !== 'deslizar', slide: this.moveState === 'deslizar', climb: this.moveState === 'escalar', climbBob: this.climbBob, swayX: this.sway.x, swayY: this.sway.y, time: this.time });
      this.hudG.update(dt);
    }
    this.flash.position.copy(cam.position);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 40);
    this.dmgT = Math.max(0, this.dmgT - dt);
    this.el.dmg.style.opacity = this.fsm.is('muerto') ? 0.8 : Math.min(0.85, this.dmgT * 2.5);
    this.el.clock.textContent = `${this.app.world.clock()} · ${this.app.world.weather}`;
    this.opt?.update(dt);
    this.canvas.tick(dt);
    this.pad.tick(dt);
  }

  stepGame(dt) {
    const inp = this.input, game = this.game, cam = this.app.engine.gameCam, C = this.ctrl;
    if (inp.pause) { this.pause(true); return; }
    if (this.life?.driving) {   // manejando: el auto reemplaza al movimiento a pie
      this.life.driveStep(dt);
      this.worldStep(dt, new THREE.Vector3(this.pos.x, this.eyeY, this.pos.z)); return;   // (si se bajó, este cuadro no cuenta como "usar")
    }

    // --- mirar: suavizado configurable (0 = directo). Nunca se bloquea al disparar.
    const lx = inp.look.x * C.sens, ly = inp.look.y * C.sens;
    this.tYaw -= lx; this.tPitch = clamp(this.tPitch - ly, -1.35, 1.35);
    this.sway.x = damp(this.sway.x, lx * 60, 10, dt); this.sway.y = damp(this.sway.y, ly * 60, 10, dt);
    inp.look.set(0, 0);
    if (C.lookSmooth > 0) { this.yaw = damp(this.yaw, this.tYaw, C.lookSmooth, dt); this.pitch = damp(this.pitch, this.tPitch, C.lookSmooth, dt); }
    else { this.yaw = this.tYaw; this.pitch = this.tPitch; }

    // --- movimiento (controlador con inercia). Los controles pasan primero por la lógica del Spawn
    controlesJugador(this, inp);
    // potenciadores que modifican el controlador
    const inv = this.inventory, B = ctrlConCables(this, this.ctrlBase);
    this.ctrl = (inv.has('velocidad') || inv.has('salto') || inv.has('gravedad'))
      ? { ...B, speed: B.speed * inv.mult('velocidad'), jump: B.jump * inv.mult('salto'), gravity: B.gravity * inv.mult('gravedad') } : B;
    const infSt = this.cheats.infStamina; if (inv.has('estamina')) this.cheats.infStamina = true;
    const savedMove = this.fixed?.steer(inp, dt);   // cámara fija: joystick relativo a la cámara
    const { sprinting } = stepMovement(this, dt, inp);
    if (savedMove) inp.move.copy(savedMove);
    this.cheats.infStamina = infSt || false;
    if (inv.has('estamina')) this.stamina = game.staminaMax;
    const st = this.moveState;
    inp.btnSprint?.classList.toggle('on', !!this.sprintOn);
    inp.btnCrouch?.classList.toggle('on', st === 'deslizar' || this.height < 1.6);

    // --- estamina (se recupera en el suelo)
    if (sprinting && !this.cheats.infStamina) { this.stamina = Math.max(0, this.stamina - 24 * dt); this.stamRest = 0.9; }
    else if (st === 'escalar') this.stamRest = 0.6;
    else { this.stamRest -= dt; if (this.stamRest <= 0 && this.onGround) this.stamina = Math.min(game.staminaMax, this.stamina + 20 * dt); }
    if (this.cheats.infStamina) this.stamina = game.staminaMax;

    // --- cámara con peso
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const hspeed = Math.hypot(this.vel.x, this.vel.z);
    const walking = this.onGround && st !== 'deslizar';
    this.amp = damp(this.amp, walking ? clamp(hspeed / C.speed, 0, 1.7) * C.bob : st === 'escalar' ? 0.5 * C.bob * Math.min(1, Math.abs(this.vy)) : 0, 8, dt);
    this.bob += dt * (5.5 + hspeed * 1.25 + (st === 'escalar' ? Math.abs(this.vy) * 3 : 0));
    const ph = Math.floor(this.bob / Math.PI);
    if (ph !== this.stepPhase) { this.stepPhase = ph; if ((walking && this.amp > 0.3) || (st === 'escalar' && Math.abs(this.vy) > 0.3)) this.sfx(st === 'escalar' ? 'interruptor' : 'paso', st === 'escalar' ? 0.3 : 0.25 + this.amp * 0.15, 0.85 + Math.random() * 0.3); }
    const localX = this.vel.x * cy - this.vel.z * sy;
    const slideTilt = st === 'deslizar' ? 0.07 : 0;
    this.roll = damp(this.roll, (-localX / C.speed * 0.035 + slideTilt) * C.tilt, 7, dt);
    this.land *= Math.exp(-dt * 7 / Math.max(0.5, C.weight));
    const eyeTarget = this.pos.y + (this.height < 1.6 ? 0.92 : 1.58);
    this.eyeY = damp(this.eyeY, eyeTarget, 14, dt);
    if (Math.abs(this.eyeY - eyeTarget) > 1.5) this.eyeY = eyeTarget;
    this.speedFx = Math.max(0, this.speedFx - dt * 2.5);
    const fast = st === 'deslizar' || this.dashT > 0 ? 1 : sprinting ? 0.8 : 0;
    this.fov = damp(this.fov, BASE_FOV + fast * C.fovKick + this.speedFx * 4, 6, dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.fixed?.update(dt);
    this.placeCamera(dt);
    this.el.speed.style.opacity = this.app.settings.fx.speedLines ? Math.min(0.85, Math.max(0, (hspeed - C.speed * 1.15) / (C.speed * 1.2)) + this.speedFx * 0.6).toFixed(2) : 0;

    // --- interacción y disparo
    const eye = new THREE.Vector3(this.pos.x, this.eyeY, this.pos.z);
    if (++this.frame % 2 === 0) this.lookAt(this.fixed?.active ? this.fixed.eyeCam : cam);
    if (inp.use) { if (this.jug) avisa(this, 'j_usar'); else this.use(); }
    this.fireCd -= dt;
    if (inp.fire && this.fireCd <= 0) { if (this.jug) avisa(this, 'j_atacar'); else this.attack(eye); }
    this.updateItems(dt);
    // reacciones de los guantes a los movimientos
    const ms = this.moveState;
    if (ms !== this.prevMove) { if (ms === 'trepar') this.hands.play('mantle'); this.prevMove = ms; }
    if (this.dashT > 0.15 && !this._dashSeen) { this._dashSeen = true; this.hands.play('dash'); } else if (this.dashT <= 0) this._dashSeen = false;
    if (this.land > 0.1 && !this._landSeen && !this.hands.busy) { this._landSeen = true; this.hands.play('land'); } else if (this.land < 0.03) this._landSeen = false;

    if (this.worldStep(dt, eye)) return;

    // --- arma (balanceo + inercia de mirada)
    const bx = Math.sin(this.bob) * 12 * this.amp - this.sway.x, by = Math.abs(Math.cos(this.bob)) * 9 * this.amp + this.land * 120 + Math.max(-10, Math.min(10, this.sway.y));
    this.el.stam.style.width = (this.stamina / game.staminaMax * 100).toFixed(1) + '%';
    this.el.stamBox.classList.toggle('low', this.stamina < game.staminaMax * 0.25);
  }

  // mundo: enemigos, lógica, física, efectos, objetos (también mientras se maneja)
  worldStep(dt, eye) {
    this.updateEnemies(dt, eye);
    for (const n of this.npcs) n.update(dt);
    this.rutas.update(dt);
    this.caminos.update(dt); this.verCam?.update(dt);
    for (const b of this.brains) b.update(dt, this.pos, this.app.world.hour);
    for (const a of this.animators) a.update(dt);
    this.events.update(dt, this.pos);
    this.physics.step(dt);
    for (const c of this.dynamic) {
      if (!c.g.userData.moved) continue;
      c.box.makeEmpty(); this.caminos.movio(c.box);
      if (!c.g.userData.hidden && c.g.visible) { c.obj.updateWorldMatrix(true, false); c.box.setFromObject(c.obj); }
    }
    for (const c of this.mallas) {   // malla editable movida u oculta: sus cajas van con ella
      const g = c.g; if (!g.userData.moved) continue; g.userData.moved = false; for (const b of c.cajas) this.caminos.movio(b[0]);
      if (g.userData.hidden || (!g.visible && !g.userData.fondo)) { for (const b of c.cajas) b[0].makeEmpty(); continue; }
      g.position.toArray(_m); for (const [b, b0] of c.cajas) { b.copy(b0); for (let i = 0; i < 3; i++) { const q = _m[i] - c.pos[i], k = 'xyz'[i]; b.min[k] += q; b.max[k] += q; } }
    }
    for (const c of this.dynamic) c.g.userData.moved = false;
    for (const b of this.brains) b.moved = false;
    for (const b of this.physics.bodies) b.g.userData.moved = false;
    this.updateFx(dt, eye);
    this.pfx?.update(dt);
    this.updatePickups(dt);
    for (const s of this.exits) {
      const dentro = s.box.containsPoint(tmpV.set(this.pos.x, this.pos.y + 0.2, this.pos.z));
      if (dentro && !s.log) { this.fsm.go('victoria'); return true; }
      if (dentro && !s.dentro) { s.dentro = true; this.events.trigger(s.g, 's_llega'); if (!this.fsm.is('jugando', 'inventario')) return true; }
      s.dentro = dentro;
    }
    this.app.world.indoor = this.ceilingAt(this.pos.x, this.pos.z, 0.05, this.eyeY) < Infinity;
    this.transito?.update(dt); this.life?.update(dt);
    return false;
  }

  placeCamera(dt) {
    const cam = this.app.engine.gameCam;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const breath = Math.sin(this.time * 1.6);
    const bobY = Math.sin(this.bob * 2) * 0.04 * this.amp;
    const bobX = Math.cos(this.bob) * 0.035 * this.amp;
    const sk = (this.shake || 0) ** 2, rx = (Math.random() - 0.5) * sk, ry = (Math.random() - 0.5) * sk;
    cam.position.set(this.pos.x + cy * bobX + rx * 0.15, this.eyeY + bobY + breath * 0.006 - this.land + ry * 0.12, this.pos.z - sy * bobX);
    this.recoil = Math.max(0, (this.recoil || 0) - (dt || 0) * 0.35);
    cam.rotation.set(this.pitch + this.recoil + Math.sin(this.time * 1.6 + 1) * 0.0025 - this.land * 0.15 + ry * 0.05, this.yaw + rx * 0.04, this.roll + Math.cos(this.bob) * 0.008 * this.amp);
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this.fixed?.applyCamera(cam);
  }

  updatePickups(dt) {
    for (const p of this.pickups) {
      if (p.taken) continue;
      p.t += dt;
      p.g.position.y = p.baseY + Math.sin(p.t * 3) * 0.08 + 0.08;
      const dx = p.g.position.x - this.pos.x, dz = p.g.position.z - this.pos.z;
      if (dx * dx + dz * dz > 0.64 || Math.abs(p.baseY - this.pos.y) > 1.6) { p.toca = false; continue; }
      if (p.log) {   // avisa al tocarlo; si no le cabía, vuelve a probar cuando le quepa
        if (!p.toca || (p.lleno && this.pickupFits(p, dt))) { p.toca = true; p.lleno = false; this.events.trigger(p.g, 'p_toca'); }
        continue;
      }
      if (!this.pickupGive(p, p.d.pickup?.amount ?? 25)) continue;
      p.taken = true; p.g.visible = false;
      this.hud();
    }
  }
  pickupFits(p, dt) {
    if (p.d.pickup?.kind !== 'municion') return this.hp < this.game.hpMax;
    if ((p.otra = (p.otra ?? 0.5) - dt) > 0) return false; p.otra = 0.5; return true;
  }
  /** entrega lo que trae el pickup; false si al jugador no le cabe */
  pickupGive(p, n) {
    if (p.taken) return false;
    if (p.d.pickup?.kind === 'municion') { const left = this.inventory.add('cartuchos', n); if (left === n) { p.lleno = true; return false; } this.hudG.note(`+ CARTUCHOS ×${n - left}`, 'cartuchos'); }
    else { if (this.hp >= this.game.hpMax) { p.lleno = true; return false; } this.hp = Math.min(this.game.hpMax, this.hp + n); this.message(`Salud +${n}`); }
    this.sfx('pickup', 0.6);
    this.hud(); return true;
  }

  respawn() {
    const s = this.spawn;
    this.pos.set(...(s ? s.pos : [0, 0, 0])); this.vy = 0; this.vel.set(0, 0, 0);
    this.yaw = this.tYaw = s ? THREE.MathUtils.degToRad(s.rot[1]) : 0;
  }

  showEnd(title, state) {
    if (state && this.canvas.hasState(state)) { this.el.use.classList.add('hidden'); if (document.pointerLockElement) document.exitPointerLock?.(); return; }
    const mins = Math.floor(this.time / 60), secs = Math.floor(this.time % 60).toString().padStart(2, '0');
    this.el.ovTitle.textContent = title;
    this.el.ovText.textContent = `Enemigos: ${this.kills}/${this.enemies.length}\nTiempo: ${mins}:${secs}`;
    this.el.overlay.classList.remove('hidden');
    this.el.use.classList.add('hidden');
    this.el.info.classList.remove('show');
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  hud() {
    this.el.hp.textContent = this.hp;
    this.el.hpbar.style.width = Math.max(0, Math.min(100, this.hp / this.game.hpMax * 100)).toFixed(1) + '%';
    this.el.hp.style.color = this.hp <= 25 ? '#ff4d5a' : '';
    this.el.kills.textContent = `${this.kills}/${this.enemies.length}`;
  }
  message(txt, ms = 1400) {
    const m = this.el.msg;
    m.textContent = txt; m.classList.add('show');
    clearTimeout(this._msgT); this._msgT = setTimeout(() => m.classList.remove('show'), ms);
  }
}

Object.assign(PlayMode.prototype, ItemPlay);
