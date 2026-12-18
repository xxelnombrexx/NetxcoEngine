// Mundo: ciclo día/noche, sol, cielo, niebla y clima (lluvia, nieve, tormenta)
import * as THREE from 'three';
import { Skybox } from './skybox.js';

export const WEATHERS = {
  despejado: { label: 'Despejado', fog: 0.004, light: 1.0, rain: 0, snow: 0, gray: 0 },
  nublado:   { label: 'Nublado',   fog: 0.012, light: 0.7, rain: 0, snow: 0, gray: 0.45 },
  niebla:    { label: 'Niebla',    fog: 0.07,  light: 0.75, rain: 0, snow: 0, gray: 0.6 },
  lluvia:    { label: 'Lluvia',    fog: 0.022, light: 0.55, rain: 1, snow: 0, gray: 0.6 },
  tormenta:  { label: 'Tormenta',  fog: 0.03,  light: 0.38, rain: 1.7, snow: 0, gray: 0.75, lightning: true },
  nieve:     { label: 'Nieve',     fog: 0.035, light: 0.85, rain: 0, snow: 1, gray: 0.5 },
};

// color del cielo según la hora (0-24)
const SKY_KEYS = [
  [0, '#04060d'], [4.5, '#0b0d1f'], [5.8, '#3a2a4a'], [6.6, '#f08a4b'], [7.6, '#9cc0e6'],
  [12, '#6fa8ef'], [16.5, '#86b2e2'], [18.2, '#f07a3c'], [19.2, '#4a2a52'], [20.5, '#0d0f22'], [24, '#04060d'],
].map(([h, c]) => [h, new THREE.Color(c)]);

function skyAt(h, out) {
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    const [h0, c0] = SKY_KEYS[i], [h1, c1] = SKY_KEYS[i + 1];
    if (h >= h0 && h <= h1) return out.copy(c0).lerp(c1, (h - h0) / (h1 - h0));
  }
  return out.copy(SKY_KEYS[0][1]);
}

const AREA = 26, TOP = 14;

export class World {
  constructor(engine) {
    this.engine = engine;
    this.sun = new THREE.DirectionalLight(0xffffff, 0);
    engine.scene.add(this.sun, this.sun.target);
    this.hour = 12; this.timeScale = 1; this.dayLength = 12; // minutos reales por día
    this.dayNight = false;
    this.weather = 'despejado';
    this.mix = { ...WEATHERS.despejado };   // valores interpolados del clima
    this.flash = 0; this.nextBolt = 4;
    this.indoor = false;
    this.base = { sky: '#1d2430', fog: '#1d2430', fogDensity: 0.02, ambient: 0.6 };
    this._sky = new THREE.Color(); this._tmp = new THREE.Color();
    this.particlesOn = false;
    this.editorView = true;   // en el editor: sin niebla y con luz extra para trabajar cómodo
    this.skybox = new Skybox(engine.scene);
    this._c1 = new THREE.Color(); this._c2 = new THREE.Color(); this._c3 = new THREE.Color();
    this.makeRain(); this.makeSnow();
  }

  makeRain() {
    const N = 1400, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * AREA, y = Math.random() * TOP, z = (Math.random() - 0.5) * AREA;
      pos.set([x, y, z, x, y - 0.45, z], i * 6);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: 0.55, fog: true }));
    this.rain.frustumCulled = false; this.rain.visible = false; this.rain.userData.editorOnly = false;
    this.engine.scene.add(this.rain);
  }
  makeSnow() {
    const N = 1200, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * AREA, Math.random() * TOP, (Math.random() - 0.5) * AREA], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.85 }));
    this.snow.frustumCulled = false; this.snow.visible = false;
    this.engine.scene.add(this.snow);
  }

  // settings = ajustes de escena; game = ajustes de juego del proyecto
  configure(settings, game) {
    this.skybox.configure(settings.skybox);
    this.base = { sky: settings.sky, fog: settings.fog, fogDensity: settings.fogDensity, ambient: settings.ambient, skyImage: this.skybox.usesTexture };
    this.dayNight = !!game?.dayNight;
    this.hour = game?.startHour ?? 12;
    this.dayLength = Math.max(0.2, game?.dayLength ?? 12);
    this.timeScale = 1;
    this.setWeather(game?.weather || 'despejado', true);
  }

  setWeather(name, instant = false) {
    if (!WEATHERS[name]) return false;
    this.weather = name;
    if (instant) this.mix = { ...WEATHERS[name] };
    return true;
  }
  setHour(h) { this.hour = ((h % 24) + 24) % 24; }
  get dayFactor() { // 0 noche – 1 pleno día
    const e = Math.sin(((this.hour - 6) / 12) * Math.PI);
    return THREE.MathUtils.clamp(e * 1.6 + 0.15, 0, 1);
  }
  clock() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  // running = el tiempo avanza (solo en juego)
  update(dt, running, camPos) {
    if (running && this.dayNight) this.hour = (this.hour + dt * this.timeScale * 24 / (this.dayLength * 60)) % 24;
    const target = WEATHERS[this.weather], k = Math.min(1, dt * 0.6);
    for (const key of ['fog', 'light', 'rain', 'snow', 'gray']) this.mix[key] += (target[key] - this.mix[key]) * (running ? k : 1);
    // relámpagos
    if (running && target.lightning) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.flash = 1; this.boltCount = (this.boltCount || 0) + 1; this.nextBolt = 3 + Math.random() * 7; this._double = Math.random() < 0.5 ? 0.18 : -1; }
      if (this._double > 0) { this._double -= dt; if (this._double <= 0) this.flash = 0.8; }
    }
    this.flash = Math.max(0, this.flash - dt * 6);
    this.skybox.update(camPos, running ? dt * this.timeScale : dt * 0.3, this.engine.activeCam()?.far || 0);
    this.apply();
    this.updateParticles(dt, running, camPos);
  }

  apply() {
    const eng = this.engine, sc = eng.scene, m = this.mix, b = this.base;
    const df = this.dayNight ? this.dayFactor : 1;
    // cielo: color de horizonte según modo del skybox, hora y clima
    const sky = this.skybox, cfg = sky.cfg, mode = cfg.mode;
    if (mode === 'procedural') { if (this.dayNight) skyAt(this.hour, this._sky); else this._sky.set(cfg.horizon); }
    else if (mode === 'degradado') this._sky.set(cfg.horizon).multiplyScalar(this.dayNight ? 0.2 + df * 0.8 : 1);
    else if (this.dayNight && mode === 'color') skyAt(this.hour, this._sky);
    else this._sky.set(mode === 'color' ? b.sky : cfg.horizon);
    this._tmp.setRGB(0.42, 0.44, 0.48).multiplyScalar(0.35 + df * 0.65);
    this._sky.lerp(this._tmp, m.gray * 0.85);
    if (this.flash > 0) this._sky.lerp(this._tmp.setRGB(0.85, 0.88, 1), this.flash * 0.7);
    sky.hidden = !!this.solidView;
    if (this.solidView) {   // vista Sólido: fondo gris neutro, sin cielo
      if (!(sc.background?.isColor)) sc.background = new THREE.Color(); sc.background.setRGB(0.21, 0.21, 0.23);
    } else if (sky.usesSphere) {
      sc.background = null;
      const u = sky.u;
      u.horizon.value.copy(this._sky);
      if (mode === 'procedural') {
        this._c1.copy(this._sky).multiplyScalar(0.45).lerp(this._c2.setRGB(0.05, 0.14, 0.4).multiplyScalar(0.1 + df * 0.9), 0.55);
        u.top.value.copy(this._c1).lerp(this._tmp, m.gray * 0.7);
        u.bottom.value.copy(this._sky).multiplyScalar(0.3);
      } else {
        u.top.value.set(cfg.top).multiplyScalar(this.dayNight ? 0.15 + df * 0.85 : 1).lerp(this._tmp, m.gray * 0.7);
        u.bottom.value.set(cfg.bottom).multiplyScalar(this.dayNight ? 0.2 + df * 0.8 : 1);
      }
      const a = this.dayNight ? ((this.hour - 6) / 12) * Math.PI : 1.0;
      u.sunDir.value.set(Math.cos(a), Math.sin(a), 0.35);
      u.sunOn.value = cfg.sun && Math.sin(a) > -0.08 && m.gray < 0.7 ? 1 : 0;
      const warm = 1 - Math.min(1, Math.max(0, Math.sin(a)) * 2.5);
      u.sunColor.value.setRGB(1, 0.92 - warm * 0.35, 0.75 - warm * 0.5).multiplyScalar(1 - m.gray);
      u.sunSize.value = cfg.sunSize;
      u.stars.value = cfg.stars ? (1 - df) * (1 - m.gray) : 0;
      u.clouds.value = Math.min(0.95, (+cfg.clouds || 0) + m.gray * 0.45);
      u.cloudColor.value.set(cfg.cloudColor).multiplyScalar(0.18 + df * 0.82).lerp(this._tmp, m.gray * 0.6);
      if (this.flash > 0) u.cloudColor.value.lerp(this._c3.setRGB(1, 1, 1), this.flash * 0.6);
      u.pix.value = +cfg.pixel || 48;
    } else if (!b.skyImage) { if (!(sc.background?.isColor)) sc.background = new THREE.Color(); sc.background.copy(this._sky); }
    // niebla
    const dens = this.editorView || this.orthoView || this.solidView ? 0 : Math.max(b.fogDensity, m.fog * (this.fogScale ?? 1));
    // La niebla NUNCA se quita de la escena: se deja con densidad cero. Quitarla
    // cambia el sombreador de todos los materiales, así que el editor (sin niebla)
    // y el juego (con niebla) tenían cada uno su juego completo de sombreadores,
    // y cada cambio de vista o cada Jugar compilaba decenas de golpe. En una GPU
    // de celular eso pesa; una niebla de densidad cero cuesta un par de sumas.
    if (!sc.fog) sc.fog = new THREE.FogExp2(0, 0);
    sc.fog.density = dens;
    if (dens > 0) {
      if (this.dayNight || m.gray > 0.05 || sky.usesSphere) sc.fog.color.copy(this._sky); else sc.fog.color.set(b.fog);
    }
    // luces
    let amb = b.ambient * (this.dayNight ? 0.25 + 0.75 * df : 1) * (0.55 + 0.45 * m.light) + this.flash * 1.2;
    if (this.editorView) amb = Math.max(amb, 0.9);
    amb += this.boost || 0;
    eng.ambient.intensity = amb; eng.hemi.intensity = amb * 0.6;
    if (this.dayNight) {
      const a = ((this.hour - 6) / 12) * Math.PI;
      this.sun.position.set(Math.cos(a) * 60, Math.sin(a) * 60, 25);
      this.sun.intensity = Math.max(0, Math.sin(a)) * 1.6 * m.light;
      const warm = 1 - Math.min(1, Math.max(0, Math.sin(a)) * 2.5);
      this.sun.color.setRGB(1, 0.95 - warm * 0.35, 0.88 - warm * 0.55);
    } else {
      // sin ciclo de día: sol fijo en la dirección del sol del cielo (da sombras y volumen)
      this.sun.position.set(Math.cos(1), Math.sin(1), 0.35).multiplyScalar(60); this.sun.userData.dir = this.sun.position.clone();
      this.sun.intensity = (this.staticSun ?? 0) * (1 - m.gray * 0.8) * (this.solidView ? 0 : 1);
      this.sun.color.setRGB(1, 0.97, 0.92);
    }
    if (this.dayNight) this.sun.userData.dir = this.sun.position.clone();
    // con sombras: el sol se pone a la distancia justa del punto que mira la cámara (lo fija envlight.js)
    if (this.sunCenter) { const dir = this.sun.userData.dir.clone().normalize(); this.sun.position.copy(this.sunCenter).addScaledVector(dir, this.sunDist || 100); this.sun.target.position.copy(this.sunCenter); }
  }

  updateParticles(dt, running, cam) {
    const show = running && this.particlesOn && !this.indoor;
    const r = this.rain, s = this.snow;
    r.visible = show && this.mix.rain > 0.05;
    s.visible = show && this.mix.snow > 0.05;
    if (r.visible) {
      r.material.opacity = 0.55 * Math.min(1, this.mix.rain);
      const p = r.geometry.attributes.position, a = p.array, sp = 16 * dt * (0.8 + this.mix.rain * 0.4);
      for (let i = 0; i < a.length; i += 6) {
        a[i + 1] -= sp; a[i + 4] -= sp;
        if (a[i + 1] < 0) { const x = (Math.random() - 0.5) * AREA, z = (Math.random() - 0.5) * AREA, y = TOP; a[i] = a[i + 3] = x; a[i + 2] = a[i + 5] = z; a[i + 1] = y; a[i + 4] = y - 0.45; }
      }
      p.needsUpdate = true;
      r.position.set(cam.x, cam.y - 4, cam.z);
    }
    if (s.visible) {
      const p = s.geometry.attributes.position, a = p.array, t = performance.now() / 1000;
      for (let i = 0; i < a.length; i += 3) {
        a[i + 1] -= 1.2 * dt; a[i] += Math.sin(t + i) * 0.3 * dt;
        if (a[i + 1] < 0) a[i + 1] = TOP;
      }
      p.needsUpdate = true;
      s.position.set(cam.x, cam.y - 4, cam.z);
    }
  }
}
