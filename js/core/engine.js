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

    // Si el procesador gráfico se queda sin memoria (un mapa muy grande, muchas
    // texturas) el navegador corta el contexto: el lienzo queda EN BLANCO y el
    // contador de cuadros sigue corriendo, así que parece que todo está bien.
    // Aquí se detecta, se avisa con todas las letras y se intenta recuperar.
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();        // sin esto el navegador ni siquiera intenta devolverlo
      this.contextLost = true;
      console.error('[Nextco] contexto WebGL perdido');
      // lo primero es no perder el trabajo
      try { this.app?.saveLocal?.(true); } catch (err) { console.warn(err); }
      const av = document.getElementById('gpu-aviso');
      if (av) {
        av.classList.remove('hidden');
        const t = document.getElementById('gpu-txt');
        if (t) t.textContent = 'El celular se quedó sin memoria de video. Tu proyecto ya quedó guardado. Esperando a que el sistema devuelva el contexto…';
      }
    }, false);
    r.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false; this._renderErr = false;
      // hay que rehacer lo que vivía en la tarjeta: entornos y cámaras fijas
      try {
        const env = this.app?.env;
        if (env) { env._sig = ''; env.studioRT = null; env.rt = null; env.update?.(1); }
        this.app?.play?.fixed?.invalidate?.();
        this.app?.env?.configure?.(this.app.settings?.render);
        this.resize();
        document.getElementById('gpu-aviso')?.classList.add('hidden');
        this.app?.ui?.toast?.('Contexto gráfico recuperado.', 6000);
      } catch (err) {
        console.warn('[Nextco] no se pudo rehacer tras recuperar el contexto:', err);
        const t = document.getElementById('gpu-txt');
        if (t) t.textContent = 'El contexto volvió pero la escena quedó a medias. Recarga para dejarla bien; tu proyecto está guardado.';
      }
    }, false);

    this.scene = new THREE.Scene();
    // Dos cámaras separadas, como en Unity: la del editor (esta) no la toca el
    // juego, así que puedes mirar la escena mientras el juego corre.
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 600);
    this.gameCam = new THREE.PerspectiveCamera(70, 1, 0.05, 600);
    this.gameView = false;   // true = se dibuja la del juego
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
  /** la cámara que se está dibujando: la del juego o la del editor */
  activeCam() { return this.gameView ? this.gameCam : this.camera; }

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
    this.gameCam.aspect = w / h;
    this.gameCam.updateProjectionMatrix();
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
    if (this.contextLost) return;
    try {
      this.renderer.render(this.scene, this.activeCam());
    } catch (err) {
      if (!this._renderErr) {
        this._renderErr = true;
        console.error('[Nextco] error al dibujar:', err);
        this.app?.ui?.toast?.('Error al dibujar la escena: ' + (err.message || err), 12000);
      }
    }
    this._frames++; this._acc += dt;
    if (this._acc >= 0.5) { this.fps = Math.round(this._frames / this._acc); this._frames = 0; this._acc = 0; }
  }
}
