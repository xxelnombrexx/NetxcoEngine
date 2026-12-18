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

// Direcciones repartidas parejo sobre la esfera (espiral de Fibonacci)
function fibonacci(n) {
  const out = [], g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) * 2 / n, r = Math.sqrt(1 - y * y), a = i * g; out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  return out;
}
const DIRS = fibonacci(96);

// Armónicos esféricos de orden 2: la luz que llega desde todas las direcciones
// resumida en 9 colores. Es lo que usan los motores en celulares para la luz
// ambiente ("light probes"): el sombreador la evalúa con unas pocas sumas y no
// necesita ninguna textura ni ningún render target. Se calcula en la CPU.
function proyectarSH(sh, colorEn) {
  const base = new Array(9).fill(0), c = new THREE.Color();
  for (const v of sh.coefficients) v.set(0, 0, 0);
  for (const d of DIRS) {
    colorEn(d, c);
    THREE.SphericalHarmonics3.getBasisAt(d, base);
    for (let i = 0; i < 9; i++) { const k = base[i]; sh.coefficients[i].x += c.r * k; sh.coefficients[i].y += c.g * k; sh.coefficients[i].z += c.b * k; }
  }
  const w = 4 * Math.PI / DIRS.length;
  for (const v of sh.coefficients) v.multiplyScalar(w);
  return sh;
}

export class EnvLight {
  constructor(app) {
    this.app = app; this.e = app.engine; this.cfg = { ...RENDER_DEFAULTS };
    // el PMREM se crea recién cuando haga falta, y nunca en los niveles que no lo permiten
    this.pmrem = null;
    this.sky = skyScene(); this.rt = null; this.studioRT = null; this._sig = ''; this._t = 0; this._over = null; this._ultPmrem = -1e9;
    // niveles bajo y seguro: la luz del cielo va en una sonda de armónicos esféricos
    this.usaSonda = !this.pol().pmrem;
    if (this.usaSonda) { this.probe = new THREE.LightProbe(new THREE.SphericalHarmonics3(), 0); this.e.scene.add(this.probe); }
    this.e.updaters.add((dt) => { this.update(dt); this.shadowFrame(dt); });
  }
  pol() { return this.e.pol || { pmrem: true, sombraMax: 2048 }; }
  generador() {
    if (!this.pmrem) { this.pmrem = new THREE.PMREMGenerator(this.e.renderer); window.nxLog?.('PMREM', 'generador creado'); }
    return this.pmrem;
  }
  /** el modo de vista del editor puede imponer un entorno (Material = estudio, Sólido = ninguno) */
  override(env, intensity) { this._over = env ? { env, intensity } : null; this._sig = ''; this.update(1); }
  configure(cfg) {
    this.cfg = { ...RENDER_DEFAULTS, ...(cfg || {}) };
    const r = this.e.renderer;
    r.toneMapping = TONES[this.cfg.tone] ?? THREE.NoToneMapping;
    r.toneMappingExposure = this.cfg.exposure;
    // sombras: un mapa de sombra del sol que sigue a la cámara
    // el proyecto pide un tamaño; el dispositivo pone el techo (0 = sin sombras)
    const techo = this.pol().sombraMax ?? 2048;
    const want = techo ? Math.min(SHADOW_SIZES[this.cfg.shadows] || 0, techo) : 0, sun = this.app.world?.sun;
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
    // Antes se borraba la firma del cielo y CADA ajuste del mundo regeneraba el
    // mapa de entorno, aunque el cielo fuera el mismo. Ahora solo si cambió el
    // tipo de entorno; los colores los compara la firma en update().
    if (this._envPrevio !== this.cfg.env) { this._envPrevio = this.cfg.env; this._sig = ''; }
    this.update(1);
  }
  /** cada cuadro: la caja de sombra del sol se centra en lo que mira la cámara; cada segundo, las mallas nuevas proyectan y reciben */
  shadowFrame(dt) {
    // Una luz puntual con sombra son SEIS vistas del mundo por cuadro (una por
    // cara de un cubo). En celulares eso se apaga aunque el proyecto lo pida.
    this._ptT = (this._ptT || 0) - dt;
    if (this._ptT <= 0 && this.pol().sombrasPunto === false) {
      this._ptT = 1;
      this.e.root.traverse(o => { if ((o.isPointLight || o.isSpotLight) && o.castShadow) { o.castShadow = false; window.nxLog?.('sombra de luz puntual apagada', o.parent?.userData?.entity?.name || ''); } });
    }
    const r = this.e.renderer, sun = this.app.world?.sun; if (!r.shadowMap.enabled || !sun) return;
    const play = this.app.playing, cam = this.e.camera;
    // en el editor las sombras solo se calculan en la vista Render: en Material y Sólido la luz pareja las tapa
    // y dibujar el mapa de sombra costaba cuadros por segundo en el celular
    const live = play || (this.app.shading?.active ?? 'render') === 'render';
    // Antes se apagaba con castShadow, y eso cambia el sombreador de TODOS los
    // materiales: cada vez que se cambiaba de vista se compilaba un juego nuevo
    // completo (así se llegaba a 80 en un celular). Ahora la sombra queda puesta
    // con intensidad cero y el mapa deja de redibujarse: mismo sombreador.
    if (!sun.castShadow) sun.castShadow = true;
    sun.shadow.intensity = live ? 1 : 0;
    r.shadowMap.autoUpdate = live;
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
    if (this.usaSonda) return null;   // nivel bajo: nada de entornos filtrados
    if (!this.studioRT) {
      window.nxLog?.('PMREM', 'estudio (desenfoque 0.04)');
      this.studioRT = this.generador().fromScene(studioScene(), 0.04);
      this.e.renderer.__nxStudioEnv = this.studioRT.texture;
    }
    return this.studioRT.texture;
  }
  /** sonda de estudio: arriba claro, abajo oscuro, como la caja de fotografía */
  sondaEstudio() {
    proyectarSH(this.probe.sh, (d, c) => { const t = (d.y + 1) / 2; c.setRGB(0.12 + 0.95 * t * t, 0.12 + 0.95 * t * t, 0.13 + 0.97 * t * t); });
  }
  update(dt) {
    const sc = this.e.scene, c = this._over && !this.app.playing ? { ...this.cfg, env: this._over.env, envIntensity: this._over.intensity ?? this.cfg.envIntensity } : this.cfg;
    sc.environmentIntensity = c.envIntensity;
    if (this.usaSonda) {
      // nivel bajo: nunca un mapa de entorno; la sonda hace de luz ambiente
      if (sc.environment) sc.environment = null;
      if (c.env === 'ninguno') { this.probe.intensity = 0; return; }
      if (c.env === 'estudio') { if (this._sig !== 'estudio') { this._sig = 'estudio'; this.sondaEstudio(); } this.probe.intensity = c.envIntensity; return; }
    }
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
    if (this.usaSonda) {
      // lo mismo que el sombreador del cielo, pero evaluado en 96 direcciones en la CPU
      if (sig === this._sig) return;
      this._sig = sig;
      const H = u.hor.value, T = u.top.value, B = u.bot.value, SD = u.sunDir.value.clone().normalize(), SC = u.sunCol.value;
      proyectarSH(this.probe.sh, (d, col) => {
        const y = d.y;
        if (y > 0) col.copy(H).lerp(T, Math.pow(y, 0.6)); else col.copy(H).lerp(B, Math.pow(-y, 0.4));
        const k = Math.max(d.dot(SD), 0); const f = Math.pow(k, 64) * 6 + Math.pow(k, 6) * 0.4;
        col.r += SC.r * f; col.g += SC.g * f; col.b += SC.b * f;
      });
      this.probe.intensity = c.envIntensity;
      return;
    }
    if (sig === this._sig && this.rt) { if (sc.environment !== this.rt.texture) sc.environment = this.rt.texture; return; }
    // freno: con el ciclo de día y noche la firma cambia a cada rato; regenerar el
    // entorno más de una vez cada 2 s (4 s en celulares) no se nota y sí se paga
    const ahora = performance.now(), pausa = this.e.gpuInfo?.movil ? 4000 : 2000;
    if (this.rt && ahora - this._ultPmrem < pausa) return;
    this._ultPmrem = ahora;
    this._sig = sig;
    window.nxLog?.('PMREM', 'cielo');
    const old = this.rt; this.rt = this.generador().fromScene(this.sky.sc, 0, 0.1, 100);
    sc.environment = this.rt.texture; old?.dispose();
  }
}
