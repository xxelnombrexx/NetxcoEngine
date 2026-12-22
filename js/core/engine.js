// Nextco Engine — núcleo de render y bucle principal
import * as THREE from 'three';
import { sondear, decidirNivel, NIVELES } from './gpu.js';
import { cajaNegra } from './cajanegra.js';

// Perfiles de rendimiento: resolución, partículas y frecuencia de física
export const QUALITY = {
  baja:  { label: 'Gama baja',  maxPr: 0.75, retroPx: 260, particles: 0.4,  physicsHz: 30 },
  media: { label: 'Media',      maxPr: 1.25, retroPx: 360, particles: 0.75, physicsHz: 60 },
  alta:  { label: 'Alta',       maxPr: 2,    retroPx: 480, particles: 1,    physicsHz: 60 },
};

export class Engine {
  constructor(container) {
    this.container = container;
    // Pedir el contexto gráfico de a poco: si Chrome lo niega con las opciones de
    // alto rendimiento (pasa después de varias caídas), se pide en modo ahorro.
    const seguro = !!window.__nxSeguro;
    const intentos = [
      { antialias: false, powerPreference: seguro ? 'low-power' : 'high-performance' },
      { antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false },
      { antialias: false, powerPreference: 'low-power', stencil: false, alpha: false, failIfMajorPerformanceCaveat: false },
    ];
    let r = null, ultimoError = null;
    for (const o of intentos) { try { r = new THREE.WebGLRenderer(o); break; } catch (e) { ultimoError = e; } }
    if (!r) {
      // lo recoge la pantalla de arranque, que explica qué hacer
      const e = new Error('NX_SIN_WEBGL · ' + (ultimoError?.message || 'Chrome no entregó el contexto WebGL'));
      e.nxSinWebgl = true;
      throw e;
    }
    this.renderer = r;
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);

    // ¿qué aparato es? decide lo que el motor se permite hacer aquí
    this.gpuInfo = sondear(r);
    this.nivel = decidirNivel(this.gpuInfo, { seguro });
    this.pol = NIVELES[this.nivel];
    r.__nxPol = this.pol;   // la vista previa de materiales lo consulta
    cajaNegra.iniciar(this.gpuInfo, this.nivel);
    this.instrumentar();

    // dibujo a demanda: el editor dibuja solo si algo cambió o el usuario está tocando
    this._sucio = true; this._ultInput = performance.now(); this._ultDibujo = 0; this.reposo = false;
    this.siempre = localStorage.getItem('nextco_dibujar_siempre') === '1';
    const marcar = () => { this._ultInput = performance.now(); };
    for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart', 'touchmove']) addEventListener(ev, marcar, { passive: true, capture: true });

    // Si el procesador gráfico se queda sin memoria (un mapa muy grande, muchas
    // texturas) el navegador corta el contexto: el lienzo queda EN BLANCO y el
    // contador de cuadros sigue corriendo, así que parece que todo está bien.
    // Aquí se detecta, se avisa con todas las letras y se intenta recuperar.
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();        // sin esto el navegador ni siquiera intenta devolverlo
      this.contextLost = true;
      console.error('[Nextco] contexto WebGL perdido');
      cajaNegra.caida('contexto WebGL perdido');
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
        if (env) { env._sig = ''; env.studioRT = null; env.rt = null; env.pmrem = null; env.update?.(1); }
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
    // Dos cámaras separadas, como en los editores de juegos: la del editor (esta) no la toca el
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

  /** pide un cuadro nuevo (el editor dibuja a demanda) */
  invalidate() { this._sucio = true; }

  // Envuelve las operaciones caras del renderer para anotarlas en la caja negra.
  // No cambia lo que hacen: solo deja constancia.
  instrumentar() {
    const r = this.renderer, vistos = new WeakSet();
    const tipo = (t) => ({ 1009: 'u8', 1016: 'media precisión', 1015: 'flotante' })[t] || String(t);
    const sRT = r.setRenderTarget.bind(r);
    r.setRenderTarget = (rt, ...a) => {
      if (rt && !vistos.has(rt)) { vistos.add(rt); cajaNegra.anota('render target nuevo', `${rt.width}x${rt.height} ${tipo(rt.texture?.type)}${rt.isWebGLCubeRenderTarget ? ' cúbico' : ''}`); }
      return sRT(rt, ...a);
    };
    const rp = r.readRenderTargetPixels.bind(r);
    r.readRenderTargetPixels = (...a) => { cajaNegra.anota('leer píxeles de la GPU', `${a[3]}x${a[4]}`); return rp(...a); };
    this._progs = r.info.programs?.length || 0;
    this._texs = r.info.memory.textures;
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
    const pr = this.retro ? Math.max(0.2, Q.retroPx / Math.max(w, h)) : Math.min(window.devicePixelRatio || 1, Q.maxPr, this.pol?.prMax ?? 9) * (document.body.classList.contains('editing') ? (window.nxPrefs?.res ?? 100) / 100 : 1);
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
    (this.histDt ||= []).push(now - this._last); if (this.histDt.length > 90) this.histDt.shift();
    this._last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.05);
    // cuánto calcula el programa por cuadro: lógica (física, juego, editor) y dibujo
    const tL = performance.now();
    for (const fn of this.updaters) {
      try { fn(dt); } catch (e) { console.error(e); }
    }
    const msL = performance.now() - tL;
    this.msLogica = this.msLogica == null ? msL : this.msLogica * 0.9 + msL * 0.1;
    if (this.contextLost) return;
    // Editor quieto: sin cambios ni dedos encima, un cuadro cada 250 ms basta.
    // Un celular dibujando 90 veces por segundo una escena que no cambia se
    // calienta, baja su velocidad y gasta batería por nada.
    if (this.pol?.aDemanda && !this.gameView && !this.app?.playing && !this.siempre) {
      const activo = this._sucio || now - this._ultInput < 1600;
      this.reposo = !activo;
      if (!activo && now - this._ultDibujo < 250) return;
    } else this.reposo = false;
    this._sucio = false; this._ultDibujo = now;
    const t0 = performance.now();
    try {
      this.renderer.render(this.scene, this.activeCam());
      const dur = performance.now() - t0, info = this.renderer.info;
      this.msDibujo = this.msDibujo == null ? dur : this.msDibujo * 0.9 + dur * 0.1;
      // historial corto del tiempo de cada cuadro (para la gráfica del monitor)
      (this.histMs ||= []).push(msL + dur); if (this.histMs.length > 90) this.histMs.shift();
      const np = info.programs?.length || 0;
      if (np !== this._progs) { cajaNegra.anota('sombreadores compilados', `${np - this._progs > 0 ? '+' : ''}${np - this._progs} (total ${np})`); this._progs = np; }
      if (info.memory.textures !== this._texs) { cajaNegra.anota('texturas en memoria', String(info.memory.textures)); this._texs = info.memory.textures; }
      if (dur > 150) cajaNegra.anota('cuadro lento', `${Math.round(dur)} ms`);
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
