// Cámaras fijas con fondos PRERENDERIZADOS (estilo survival horror clásico):
//  1. Al entrar a la zona de una cámara, la escena estática se dibuja UNA vez en alta calidad
//     (máximo detalle, sin temblor retro, con decorado extra que no existe en tiempo real) a una textura
//     de color + una textura de PROFUNDIDAD.
//  2. Mientras sigas en esa zona, solo se dibujan los objetos dinámicos (tú, enemigos, objetos, partículas)
//     encima de ese fondo. La profundidad horneada hace que queden detrás de muros y barandas.
//  3. El jugador se ve en tercera persona; los controles son relativos a la cámara y se mantienen
//     al cambiar de plano mientras no sueltes el joystick (para no desorientarte).
import * as THREE from 'three';
import { conGrafo } from '../core/elementos.js';
import { R32 } from '../map/retro32.js';
import { bakeDetail } from '../map/city.js';

const DYNAMIC_TYPES = ['enemigo', 'npc', 'objeto', 'pickup', 'particulas', 'sprite', 'video', 'luz', 'spawn', 'trigger', 'salida', 'camara', 'vacio'];

const BG_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BG_FRAG = `
uniform sampler2D tColor; uniform sampler2D tDepth; varying vec2 vUv;
void main(){
  gl_FragColor = texture2D(tColor, vUv);
  gl_FragDepth = texture2D(tDepth, vUv).r;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// personaje retro: pocas caras, chaleco naranjo con cinta reflectante (guiño a cosemar)
function makeAvatar() {
  const g = new THREE.Group(); g.name = 'Jugador (3ª persona)';
  const L = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const skin = L(0xd6a27a), pants = L(0x2f3b52), vest = L(0xff7a1a), shirt = L(0x3c3c3c), stripe = L(0xf2f2d0), boots = L(0x1d1d1d), cap = L(0x2b5f9e);
  const hipL = new THREE.Group(), hipR = new THREE.Group(); hipL.position.set(-0.13, 0.86, 0); hipR.position.set(0.13, 0.86, 0);
  hipL.add(part(new THREE.BoxGeometry(0.2, 0.82, 0.22), pants, 0, -0.41, 0), part(new THREE.BoxGeometry(0.22, 0.12, 0.32), boots, 0, -0.8, 0.04));
  hipR.add(part(new THREE.BoxGeometry(0.2, 0.82, 0.22), pants, 0, -0.41, 0), part(new THREE.BoxGeometry(0.22, 0.12, 0.32), boots, 0, -0.8, 0.04));
  const torso = part(new THREE.BoxGeometry(0.52, 0.6, 0.3), vest, 0, 1.18, 0);
  torso.add(part(new THREE.BoxGeometry(0.53, 0.07, 0.31), stripe, 0, -0.1, 0), part(new THREE.BoxGeometry(0.53, 0.07, 0.31), stripe, 0, 0.08, 0));
  const shL = new THREE.Group(), shR = new THREE.Group(); shL.position.set(-0.33, 1.42, 0); shR.position.set(0.33, 1.42, 0);
  shL.add(part(new THREE.BoxGeometry(0.15, 0.6, 0.17), shirt, 0, -0.3, 0), part(new THREE.BoxGeometry(0.15, 0.13, 0.17), L(0xf2f2f2), 0, -0.65, 0));
  shR.add(part(new THREE.BoxGeometry(0.15, 0.6, 0.17), shirt, 0, -0.3, 0), part(new THREE.BoxGeometry(0.15, 0.13, 0.17), L(0xf2f2f2), 0, -0.65, 0));
  const head = part(new THREE.BoxGeometry(0.26, 0.28, 0.26), skin, 0, 1.64, 0);
  head.add(part(new THREE.BoxGeometry(0.3, 0.08, 0.3), cap, 0, 0.15, 0), part(new THREE.BoxGeometry(0.3, 0.03, 0.14), cap, 0, 0.12, -0.2));
  g.add(hipL, hipR, torso, shL, shR, head);
  // lo que lleva en la mano: un tubo corto que cambia de largo y color según el arma equipada
  const arma = part(new THREE.BoxGeometry(0.06, 1, 0.09), L(0x3a3f48), 0, -0.72, 0); arma.visible = false; shR.add(arma);
  g.userData.rig = { hipL, hipR, shL, shR, torso, head, arma };
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  return g;
}

export class FixedCams {
  constructor(play) {
    this.play = play; this.app = play.app; this.cams = []; this.active = null; this.zona = null; this.ctrlYaw = 0; this.holding = false;
    this.cam = new THREE.PerspectiveCamera(55, 1, 0.05, 1600);
    this.bgMat = new THREE.ShaderMaterial({ uniforms: { tColor: { value: null }, tDepth: { value: null } }, vertexShader: BG_VERT, fragmentShader: BG_FRAG, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, toneMapped: true });
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgMat); this.bg.frustumCulled = false; this.bg.renderOrder = -999; this.bg.visible = false;
    this.avatar = makeAvatar(); this.avatar.visible = false; this.walk = 0;
    this.eyeCam = new THREE.PerspectiveCamera(70, 1, 0.05, 60); this.eyeCam.rotation.order = 'YXZ';
  }
  init() {
    const eng = this.app.engine, root = eng.root;
    eng.scene.add(this.bg, this.avatar);
    const byId = new Map(), byName = new Map();
    for (const g of root.children) { const d = g.userData.entity; if (!d) continue; byId.set(d.id, g); byName.set(d.name, g); }
    this.cams = [];
    for (const g of root.children) {
      const d = g.userData.entity; if (d?.type !== 'camara' || d.visible === false) continue;
      const z = byId.get(d.cam?.zone) || byName.get(d.cam?.zone);
      if (!z) continue;
      z.updateWorldMatrix(true, false);
      const c = { g, d, zone: z, inv: z.matrixWorld.clone().invert(), rt: null, key: '', usa: false }; this.cams.push(c); g.userData.rt = c;
    }
    this.statics = [];
    for (const g of root.children) {
      const d = g.userData.entity; if (!d || d.visible === false || g.userData.suelto) continue;
      if (DYNAMIC_TYPES.includes(d.type) || d.physics || d.fsm?.enabled || d.animator?.clips?.length || d.particles) continue;
      this.statics.push(g);
    }
  }
  dispose() {
    const eng = this.app.engine;
    this.exit();
    eng.scene.remove(this.bg, this.avatar);
    for (const c of this.cams) { c.rt?.dispose(); c.rt?.depthTexture?.dispose(); }
    this.cams = [];
  }
  zoneAt(p) {
    const v = new THREE.Vector3(), s = new THREE.Vector3();
    const inside = (c) => { v.set(p.x, p.y + 0.9, p.z).applyMatrix4(c.inv); return Math.abs(v.x) <= 0.5 && Math.abs(v.y) <= 0.5 && Math.abs(v.z) <= 0.5; };
    // gana la zona MÁS CHICA que contiene al jugador: así una pieza puede estar dentro de una zona
    // grande de exterior sin que el plano de afuera se la coma
    const vol = (c) => { c.zone.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); return Math.abs(s.x * s.y * s.z); };
    let mejor = null, min = Infinity;
    for (const c of this.cams) if (inside(c)) { const q = vol(c); if (q < min - 1e-4) { min = q; mejor = c; } }
    if (this.active && mejor && vol(this.active) <= min + 1e-4 && inside(this.active)) return this.active;   // sin saltos en el borde
    return mejor;
  }
  // configura la cámara de la escena con la pose de la cámara fija
  pose(c) {
    const eng = this.app.engine, cam = this.cam;
    c.g.updateWorldMatrix(true, false);
    c.g.matrixWorld.decompose(cam.position, cam.quaternion, new THREE.Vector3());
    cam.fov = c.d.cam?.fov || 55; cam.aspect = eng.gameCam.aspect; cam.near = eng.gameCam.near; cam.far = eng.gameCam.far;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    return cam;
  }
  stateKey() {
    const w = this.app.world, r = this.app.engine.renderer, s = r.getDrawingBufferSize(new THREE.Vector2());
    return `${s.x}x${s.y}|${w.weather}|${Math.round(w.hour * 2)}|${this.app.engine.gameCam.aspect.toFixed(3)}`;
  }
  bake(c) {
    const eng = this.app.engine, r = eng.renderer, sc = eng.scene, cam = this.pose(c), world = this.app.world;
    const buf = r.getDrawingBufferSize(new THREE.Vector2());
    // el fondo se hornea a más resolución que el juego (como los fondos CG de la época)
    const hi = c.d.cam?.hiRes !== false ? Math.min(2, 1600 / Math.max(buf.x, buf.y)) : 1;
    const w = Math.max(64, Math.round(buf.x * Math.max(1, hi))), h = Math.max(64, Math.round(buf.y * Math.max(1, hi)));
    if (!c.rt || c.rt.width !== w || c.rt.height !== h) {
      c.rt?.dispose(); c.rt?.depthTexture?.dispose();
      c.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
      c.rt.depthTexture = new THREE.DepthTexture(w, h); c.rt.depthTexture.type = THREE.UnsignedIntType;
    }
    // ocultar lo dinámico; forzar máximo detalle; apagar el temblor retro; añadir decorado extra
    const hidden = [], shown = [], bgWas = this.bg.visible;
    // las luces encendidas SÍ entran al fondo: así los interiores de noche quedan iluminados en el
    // horneado, como en los fondos prerenderizados de la época (antes salían negros)
    for (const g of eng.root.children) if (g.visible && !this.statics.includes(g) && g.userData.entity?.type !== 'luz') { hidden.push(g); g.visible = false; }
    for (const g of this.statics) if (!g.visible && !g.userData.hidden) { shown.push(g); g.visible = true; }
    const extra = [];
    for (const o of [this.avatar, world.rain, world.snow, this.play.flash].filter(Boolean)) if (o.visible) { extra.push(o); o.visible = false; }
    const lods = [];
    eng.root.traverse(o => { if (o.isLOD) { lods.push([o, o.levels.map(l => l.distance)]); o.levels.forEach((l, i) => { if (i) l.distance = Infinity; }); o.update(cam); } });
    const snap = R32.snap.value.clone(), dith = R32.dither.value; R32.snap.value.set(0, 0); R32.dither.value = 0; R32.linOut.value = 1;
    const detailGroups = [];
    if (c.d.cam?.detail !== false) for (const g of this.statics) {
      const city = g.userData.city; if (!city) continue;
      const lp = city.collide.local(cam.position.x, cam.position.y, cam.position.z).clone();
      const dg = bakeDetail(city, lp, 55); dg.applyMatrix4(city.root.matrixWorld); sc.add(dg); dg.updateMatrixWorld(true); detailGroups.push(dg);
    }
    this.bg.visible = false;
    const prevT = r.getRenderTarget();
    r.setRenderTarget(c.rt); r.clear(); r.render(sc, cam); r.setRenderTarget(prevT);
    // restaurar
    for (const dg of detailGroups) { dg.parent.remove(dg); dg.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
    R32.snap.value.copy(snap); R32.dither.value = dith; R32.linOut.value = 0;
    for (const [o, ds] of lods) o.levels.forEach((l, i) => { l.distance = ds[i]; });
    for (const g of hidden) g.visible = true;
    for (const g of shown) g.visible = false;
    for (const o of extra) o.visible = true;
    this.bg.visible = bgWas;
    c.key = this.stateKey();
  }
  /** un bloque movió, mostró u ocultó algo: deja de estar pintado en los fondos y se dibuja aparte */
  cambia(g) {
    const i = this.statics ? this.statics.indexOf(g) : -1; if (i < 0) return;
    this.statics.splice(i, 1); g.userData.fondo = false; g.visible = !g.userData.hidden;
    if (this.cams.length) this.invalidate();
  }
  /** obliga a rehornear los fondos (se llama cuando una luz se enciende, se apaga o se mueve) */
  invalidate() {
    for (const c of this.cams) c.key = '';
    if (this.active) { this.bake(this.active); this.bgMat.uniforms.tColor.value = this.active.rt.texture; this.bgMat.uniforms.tDepth.value = this.active.rt.depthTexture; }
  }
  enter(c) {
    if (!c.rt || c.key !== this.stateKey()) this.bake(c);
    this.active = c;
    this.bgMat.uniforms.tColor.value = c.rt.texture; this.bgMat.uniforms.tDepth.value = c.rt.depthTexture;
    this.bg.visible = true;
    for (const g of this.statics) { if (g.visible) g.userData.fondo = true; g.visible = false; }   // está pintado en el fondo: no se dibuja, pero sigue ahí
    this.avatar.visible = true;
    if (!this.holding) this.ctrlYaw = this.camYaw(c);
    document.getElementById('hands')?.style.setProperty('visibility', 'hidden');
    this.play.el.cross?.style.setProperty('visibility', 'hidden');
  }
  exit() {
    if (!this.active) return;
    this.active = null; this.bg.visible = false; this.avatar.visible = false;
    for (const g of this.statics) { g.userData.fondo = false; if (g.userData.entity?.visible !== false && !g.userData.hidden) g.visible = true; }
    document.getElementById('hands')?.style.removeProperty('visibility');
    this.play.el.cross?.style.removeProperty('visibility');
  }
  camYaw(c) { const e = new THREE.Euler().setFromQuaternion(this.pose(c).quaternion, 'YXZ'); return e.y; }

  // antes del movimiento: traduce el joystick a un rumbo en el mundo (relativo a la cámara)
  steer(inp, dt) {
    if (!this.active) return null;
    const P = this.play, m = inp.move, mag = Math.min(1, m.length());
    if (mag < 0.12) { this.holding = false; this.ctrlYaw = this.camYaw(this.active); return null; }
    this.holding = true;
    const cy = this.ctrlYaw, fx = -Math.sin(cy), fz = -Math.cos(cy), rx = Math.cos(cy), rz = -Math.sin(cy);
    const wx = fx * m.y + rx * m.x, wz = fz * m.y + rz * m.x;
    const target = Math.atan2(-wx, -wz);
    let d = target - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    P.yaw = P.tYaw = P.yaw + d * Math.min(1, dt * 12);
    P.pitch = P.tPitch = 0;
    const saved = m.clone(); m.set(0, mag);
    return saved;
  }
  update(dt) {
    const P = this.play;
    if (!this.cams.length) return;
    let c = this.zoneAt(P.pos);
    if (c !== this.zona) {   // zona nueva: con lógica propia, decide el bloque "Usar esta cámara"
      if (this.zona) this.zona.usa = false;
      this.zona = c;
      if (c) { if (conGrafo(c.d)) P.events.trigger(c.g, 'cam_entra'); else c.usa = true; }
    }
    if (c && !c.usa) c = null;
    if (c !== this.active) { if (c) { this.exit(); this.enter(c); } else this.exit(); }
    if (!this.active) return;
    if (this.active.key !== this.stateKey()) { this.bake(this.active); this.bgMat.uniforms.tColor.value = this.active.rt.texture; this.bgMat.uniforms.tDepth.value = this.active.rt.depthTexture; }
    // personaje
    const a = this.avatar, rig = a.userData.rig, sp = Math.hypot(P.vel.x, P.vel.z);
    a.position.set(P.pos.x, P.pos.y, P.pos.z); a.rotation.y = P.yaw + Math.PI;
    this.walk += dt * (2 + sp * 2.2);
    const sw = Math.sin(this.walk) * Math.min(1, sp / 3) * 0.7;
    rig.hipL.rotation.x = sw; rig.hipR.rotation.x = -sw; rig.shL.rotation.x = -sw * 0.8; rig.shR.rotation.x = sw * 0.8;
    this.brazo(rig, P);
    const crouch = P.height < 1.6; a.scale.y = crouch ? 0.65 : 1;
    rig.torso.position.y = 1.18 + Math.abs(Math.cos(this.walk)) * 0.03 * Math.min(1, sp / 3);
  }
  /** brazo derecho: apunta al disparar y baja el arma de un golpe al pegar */
  brazo(rig, P) {
    const w = P.inventory?.weapon, tiro = w?.w.anim === 'shoot', an = P.hands?.anim, n = an?.name || '';
    rig.arma.visible = !!w;
    if (w && this._arma !== w) { this._arma = w; const largo = tiro ? (w.w.ammo === 'balas' ? 0.26 : 0.62) : Math.min(0.9, (w.w.range - 1.2) * 0.8 + 0.2); rig.arma.scale.y = largo; rig.arma.position.y = -0.68 - largo / 2; rig.arma.material.color.set(tiro ? 0x2c3038 : 0xaab4be); }
    if (tiro && P.fireCd > -1.2) { rig.shR.rotation.x = -1.5 - Math.max(0, P.fireCd) * 0.5; if (w.w.ammo !== 'balas') rig.shL.rotation.x = -1.3; }
    else if (an && /punch|stab|slash|smash/.test(n)) { const k = Math.min(1, an.t / an.def.dur), s = Math.sin(k * Math.PI); (n === 'punchL' ? rig.shL : rig.shR).rotation.x = -0.4 - s * 1.5; }
  }
  // después de colocar la cámara en 1ª persona: la sustituye por la fija
  applyCamera(cam) {
    if (!this.active) return;
    const fc = this.pose(this.active);
    cam.position.copy(fc.position); cam.quaternion.copy(fc.quaternion);
    if (Math.abs(cam.fov - fc.fov) > 0.01) { cam.fov = fc.fov; cam.updateProjectionMatrix(); }
    // "ojo" del personaje para apuntar/usar en su dirección
    const e = this.eyeCam; e.aspect = cam.aspect; e.position.set(this.play.pos.x, this.play.eyeY, this.play.pos.z); e.rotation.set(0, this.play.yaw, 0); e.updateMatrixWorld(); e.updateProjectionMatrix();
  }
}
