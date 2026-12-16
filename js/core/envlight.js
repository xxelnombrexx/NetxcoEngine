// Iluminación del entorno (v3.4): reflejos y luz ambiental que los materiales toman del cielo o de un estudio.
// Se genera un mapa de entorno filtrado (PMREM) muy pequeño, solo cuando cambian los colores del cielo.
// También aplica el mapeo de tonos y la exposición de la escena.
import * as THREE from 'three';

export const RENDER_DEFAULTS = { env: 'cielo', envIntensity: 0.8, tone: 'ninguno', exposure: 1, sun: 1.6, shadows: 'media', shadowDist: 40, shadowSoft: 1 };
export const SHADOW_SIZES = { baja: 512, media: 1024, alta: 2048 };
const TONES = { ninguno: THREE.NoToneMapping, aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, reinhard: THREE.ReinhardToneMapping };

function skyScene() {
  const sc = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, sunCol: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, hor, bot, sunCol; uniform vec3 sunDir; varying vec3 vD;
      void main(){ float y = vD.y; vec3 c = y > 0.0 ? mix(hor, top, pow(y, 0.6)) : mix(hor, bot, pow(-y, 0.4));
        float s = max(dot(normalize(vD), normalize(sunDir)), 0.0); c += sunCol * (pow(s, 64.0) * 6.0 + pow(s, 6.0) * 0.4);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  return { sc, u: mat.uniforms };
}
function studioScene() {
  // sala gris con paneles de luz (como una caja de fotografía)
  const sc = new THREE.Scene(), box = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: 0x3a3a3e, side: THREE.BackSide }));
  sc.add(box);
  const panel = (w, h, x, y, z, ry, rx, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); sc.add(m); };
  panel(6, 3, 0, 3.9, 0, 0, Math.PI / 2, 4.5);        // techo
  panel(3, 4, -5.9, 1, 1, Math.PI / 2, 0, 3);          // izquierda
  panel(3, 4, 5.9, 1.5, -1, -Math.PI / 2, 0, 1.6);     // derecha
  panel(5, 2, 0, 0.5, -5.9, 0, 0, 1.2);                // fondo
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ color: 0x1d1d20 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3.9; sc.add(floor);
  return sc;
}

export class EnvLight {
  constructor(app) {
    this.app = app; this.e = app.engine; this.cfg = { ...RENDER_DEFAULTS };
    this.pmrem = new THREE.PMREMGenerator(this.e.renderer);
    this.sky = skyScene(); this.rt = null; this.studioRT = null; this._sig = ''; this._t = 0; this._over = null;
    this.e.updaters.add((dt) => { this.update(dt); this.shadowFrame(dt); });
  }
  /** el modo de vista del editor puede imponer un entorno (Material = estudio, Sólido = ninguno) */
  override(env, intensity) { this._over = env ? { env, intensity } : null; this._sig = ''; this.update(1); }
  configure(cfg) {
    this.cfg = { ...RENDER_DEFAULTS, ...(cfg || {}) };
    const r = this.e.renderer;
    r.toneMapping = TONES[this.cfg.tone] ?? THREE.NoToneMapping;
    r.toneMappingExposure = this.cfg.exposure;
    // sombras: un mapa de sombra del sol que sigue a la cámara
    const want = SHADOW_SIZES[this.cfg.shadows] || 0, sun = this.app.world?.sun;
    if (!!want !== r.shadowMap.enabled || (sun && want && sun.shadow.mapSize.x !== want)) {
      r.shadowMap.enabled = !!want; r.shadowMap.type = THREE.PCFShadowMap;
      if (sun) {
        sun.castShadow = !!want;
        if (want) { sun.shadow.mapSize.set(want, want); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; }
      }
      this.e.scene.traverse(o => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) m.needsUpdate = true; });
      this._shSweep = 0;
    }
    if (sun) sun.shadow.radius = 1 + this.cfg.shadowSoft * 1.5;
    if (this.app.world) this.app.world.staticSun = this.cfg.sun;
    this._sig = ''; this.update(1);
  }
  /** cada cuadro: la caja de sombra del sol se centra en lo que mira la cámara; cada segundo, las mallas nuevas proyectan y reciben */
  shadowFrame(dt) {
    const r = this.e.renderer, sun = this.app.world?.sun; if (!r.shadowMap.enabled || !sun) return;
    const play = this.app.playing, cam = this.e.camera;
    // en el editor las sombras solo se calculan en la vista Render: en Material y Sólido la luz pareja las tapa
    // y dibujar el mapa de sombra costaba cuadros por segundo en el celular
    const live = play || (this.app.shading?.active ?? 'render') === 'render';
    if (sun.castShadow !== live) sun.castShadow = live;
    if (!live) return;
    const c = play ? cam.position.clone().add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(this.cfg.shadowDist * 0.4)) : this.app.editor?.orbit?.target?.clone() || new THREE.Vector3();
    const D = this.cfg.shadowDist, sc = sun.shadow.camera, size = sun.shadow.mapSize.x;
    // fijar el centro a la grilla de píxeles de la sombra: evita que los bordes "tiemblen" al moverse
    const texel = (2 * D) / size; c.x = Math.round(c.x / texel) * texel; c.z = Math.round(c.z / texel) * texel;
    sun.shadow.normalBias = texel * 1.1;   // sin esto aparecen rayas ("acné") en techos inclinados y caras finas
    const dir = this._sunDir || (this._sunDir = new THREE.Vector3());
    dir.copy(sun.userData.dir || sun.position).normalize();
    const w = this.app.world; w.sunCenter = c; w.sunDist = D * 2.5;   // world.update lo aplica (corre después)
    sun.target.position.copy(c); sun.position.copy(c).addScaledVector(dir, D * 2.5);
    if (sc.right !== D || sc.far !== D * 5) { sc.left = -D; sc.right = D; sc.top = D; sc.bottom = -D; sc.near = 0.5; sc.far = D * 5; sc.updateProjectionMatrix(); }
    this._shSweep -= dt; if (this._shSweep > 0) return; this._shSweep = 1;
    this.app.engine.root.traverse(o => {
      if (!o.isMesh || o.isSprite) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m) return;
      if (m.depthTest === false || (m.transparent && !m.depthWrite) || o.userData.pickOnly || o.userData.editorOnly || m.userData?.solidMat) { o.castShadow = o.receiveShadow = false; return; }
      let e = o, d = null; while (e && !d) { d = e.userData?.entity; e = e.parent; }
      const sh = d?.shadow; o.castShadow = sh?.cast ?? true; o.receiveShadow = sh?.receive ?? true;
    });
  }
  studio() {
    if (!this.studioRT) { this.studioRT = this.pmrem.fromScene(studioScene(), 0.04); this.e.renderer.__nxStudioEnv = this.studioRT.texture; }
    return this.studioRT.texture;
  }
  update(dt) {
    const sc = this.e.scene, c = this._over && !this.app.playing ? { ...this.cfg, env: this._over.env, envIntensity: this._over.intensity ?? this.cfg.envIntensity } : this.cfg;
    sc.environmentIntensity = c.envIntensity;
    if (c.env === 'ninguno') { if (sc.environment) sc.environment = null; return; }
    if (c.env === 'estudio') { const t = this.studio(); if (sc.environment !== t) sc.environment = t; return; }
    // cielo: degradado con los colores actuales del cielo y del suelo, más el sol
    this._t += dt; if (this._t < 0.5) return; this._t = 0;
    const w = this.app.world, u = this.sky.u, hemi = this.e.hemi;
    const skyC = w?._sky || (sc.background?.isColor ? sc.background : hemi.color);
    u.hor.value.copy(skyC); u.top.value.copy(skyC).lerp(hemi.color, 0.35).multiplyScalar(0.9);
    u.bot.value.copy(hemi.groundColor).lerp(skyC, 0.15).multiplyScalar(0.8);
    const sun = w?.sun; if (sun && sun.intensity > 0) { u.sunDir.value.copy(sun.position).normalize(); u.sunCol.value.copy(sun.color).multiplyScalar(Math.min(1.5, sun.intensity)); } else u.sunCol.value.setRGB(0, 0, 0);
    const q = (col) => [col.r, col.g, col.b].map(v => Math.round(v * 40)).join(',');
    const sig = q(u.hor.value) + '|' + q(u.top.value) + '|' + q(u.bot.value) + '|' + q(u.sunCol.value) + '|' + u.sunDir.value.toArray().map(v => v.toFixed(1)).join(',');
    if (sig === this._sig && this.rt) { if (sc.environment !== this.rt.texture) sc.environment = this.rt.texture; return; }
    this._sig = sig;
    const old = this.rt; this.rt = this.pmrem.fromScene(this.sky.sc, 0, 0.1, 100);
    sc.environment = this.rt.texture; old?.dispose();
  }
}
