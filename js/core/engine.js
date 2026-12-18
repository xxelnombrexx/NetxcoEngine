// Nextco Engine — núcleo de render y bucle principal
import * as THREE from 'three';

// Perfiles de rendimiento: resolución, partículas y frecuencia de física
export const QUALITY = {
  baja:  { label: 'Gama baja',  maxPr: 0.75, retroPx: 260, particles: 0.4,  physicsHz: 30 },
  media: { label: 'Media',      maxPr: 1.25, retroPx: 360, particles: 0.75, physicsHz: 60 },
  alta:  { label: 'Alta',       maxPr: 2,    retroPx: 480, particles: 1,    physicsHz: 60 },
};

export class Engine {
  constructor(container) {
    this.container = container;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 600);
    this.camera.position.set(14, 16, 18);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.5);
    this.hemi = new THREE.HemisphereLight(0xc8d4ff, 0x30241a, 0.3);
    this.scene.add(this.ambient, this.hemi);

    // Todas las entidades del juego viven en root
    this.root = new THREE.Group();
    this.root.name = 'Escena';
    this.scene.add(this.root);

    this.updaters = new Set();   // funciones (dt) => void llamadas cada frame
    this.retro = false;
    this.quality = 'media';   // baja | media | alta  (perfil de rendimiento)
    this.frameCap = 0;
    this.resFactor = 1;   // lo mueve la resolución adaptativa
    this.fps = 0;
    this._frames = 0; this._acc = 0;
    this._last = performance.now();

    window.addEventListener('resize', () => this.resize());
    // el visor cambia de tamaño al abrir/cerrar/redimensionar los paneles laterales del editor
    if (window.ResizeObserver) { let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => this.resize()); }).observe(this.container); }
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    this.resize();
    r.setAnimationLoop((t) => this.tick(t));
  }

  // tope de cuadros del PROYECTO (el del editor vive en prefs). 0 = libre.
  setFrameCap(fps) { this.frameCap = +fps > 0 ? +fps : 0; }

  // factor de la resolución adaptativa: resize() lo vuelve a aplicar solo
  setResFactor(f) { const v = Math.min(1, Math.max(0.2, +f || 1)); if (Math.abs(v - this.resFactor) < 0.001) return; this.resFactor = v; this.resize(); }

  setQuality(q) {
    if (!QUALITY[q] || q === this.quality) return;
    this.quality = q; this.resize();
  }

  setRetro(on) {
    if (this.retro === on) return;
    this.retro = on;
    this.renderer.domElement.classList.toggle('retro', on);
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    // Modo retro: resolución interna ~360 px en el lado largo (estilo FPS de los 90)
    const Q = QUALITY[this.quality] || QUALITY.media;
    const pr = this.retro ? Math.max(0.2, Q.retroPx / Math.max(w, h)) : Math.min(window.devicePixelRatio || 1, Q.maxPr) * (document.body.classList.contains('editing') ? (window.nxPrefs?.res ?? 100) / 100 : 1);
    this.renderer.setPixelRatio(pr * (this.resFactor || 1));
    this.renderer.setSize(w, h, true);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  tick(now) {
    if (this.frameCap > 0) {
      if (now - (this._capLast || 0) < 1000 / this.frameCap - 2) return;
      this._capLast = now;
    }
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.05);
    for (const fn of this.updaters) {
      try { fn(dt); } catch (e) { console.error(e); }
    }
    this.renderer.render(this.scene, this.camera);
    this._frames++; this._acc += dt;
    if (this._acc >= 0.5) { this.fps = Math.round(this._frames / this._acc); this._frames = 0; this._acc = 0; }
  }
}
