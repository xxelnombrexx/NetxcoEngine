// Nextco Engine — caja negra (v3.10)
// Anota las últimas operaciones caras de la GPU y lo que hizo el usuario justo
// antes. Se guarda en localStorage cada pocos segundos y en el instante en que se
// pierde el contexto gráfico, así que sobrevive a la caída. En el siguiente
// arranque el motor la lee, abre en modo seguro y muestra el informe para copiarlo.

const K_CAIDA = 'nextco_caida';
const K_LATIDO = 'nextco_latido';
const MAX = 50;

class CajaNegra {
  constructor() {
    this.ops = [];
    this.t0 = Date.now();
    this.sucio = false;
    this.info = null;
    this.nivel = '';
    this.memoria = [];   // una muestra cada 10 s; las últimas 18 (3 minutos)
  }

  /** cuánta memoria ocupa el motor ahora: lo que el informe necesita para saber qué llenó el celular */
  medir() {
    try {
      const a = window.app, r = a?.engine?.renderer, i = r?.info;
      const pm = performance.memory;
      const hist = a?.history?.stack || [];
      let histKB = 0; for (const x of hist) histKB += (x?.length || 0) * 2 / 1024;
      const pin = a?.worldEd?.tp?.doc?.undo || a?.texPaint?.doc?.undo || [];
      let pinKB = 0; for (const u of pin) pinKB += ((u.before?.data?.length || 0) + (u.after?.data?.length || 0)) / 1024;
      const m = {
        s: Math.round((Date.now() - this.t0) / 1000),
        heap: pm ? Math.round(pm.usedJSHeapSize / 1048576) : null,
        tope: pm ? Math.round(pm.jsHeapSizeLimit / 1048576) : null,
        geo: i?.memory.geometries ?? null, tex: i?.memory.textures ?? null, prog: i?.programs?.length ?? null,
        hist: hist.length, histMB: Math.round(histKB / 102.4) / 10, pinturaMB: Math.round(pinKB / 102.4) / 10,
        obj: a?.objects?.size ?? null, lzMB: memoriaLienzos().mb,
      };
      this.memoria.push(m); if (this.memoria.length > 18) this.memoria.shift();
      this.sucio = true;
    } catch { /* medir nunca debe romper nada */ }
  }

  /** anota una operación; si repite la anterior, suma en vez de duplicar */
  anota(op, det = '') {
    const ult = this.ops[this.ops.length - 1];
    const s = Math.round((Date.now() - this.t0) / 100) / 10;
    if (ult && ult.op === op && ult.det === det) { ult.n++; ult.s = s; }
    else { this.ops.push({ s, op, det: String(det).slice(0, 90), n: 1 }); if (this.ops.length > MAX) this.ops.shift(); }
    this.sucio = true;
  }

  iniciar(info, nivel) {
    this.info = info; this.nivel = nivel;
    this.anota('arranque', `nivel ${nivel} · ${info?.gpu || '?'}`);
    // latido: si la página muere DE GOLPE mientras se ve (no en segundo plano),
    // el próximo arranque lo nota porque el último latido dice "visible"
    const latir = () => {
      try {
        localStorage.setItem(K_LATIDO, JSON.stringify({ t: Date.now(), vis: document.visibilityState === 'visible', gpu: info?.gpu || '', familia: info?.familia || '', nivel }));
        if (this.sucio) { localStorage.setItem('nextco_ops', JSON.stringify({ ops: this.ops, memoria: this.memoria })); this.sucio = false; }
      } catch { /* sin espacio: no es grave */ }
    };
    latir();
    this._lat = setInterval(latir, 2000);
    this.medir();
    this._med = setInterval(() => this.medir(), 10000);
    document.addEventListener('visibilitychange', latir);
    addEventListener('pagehide', () => { try { localStorage.setItem(K_LATIDO, JSON.stringify({ t: Date.now(), vis: false, fin: true })); } catch { /* */ } });
  }

  /** la GPU se cayó: guardar TODO ahora, sin esperar al latido */
  caida(motivo) {
    this.anota('CAÍDA', motivo);
    try {
      this.medir();
      localStorage.setItem(K_CAIDA, JSON.stringify({ fecha: Date.now(), motivo, nivel: this.nivel, gpu: this.info?.gpu || '', familia: this.info?.familia || '', ua: navigator.userAgent, ops: this.ops, memoria: this.memoria }));
    } catch { /* */ }
  }

  /** al arrancar: ¿la sesión anterior terminó mal? */
  static revisarAnterior() {
    let caida = null;
    try { caida = JSON.parse(localStorage.getItem(K_CAIDA) || 'null'); } catch { caida = null; }
    if (caida) return caida;
    // muerte silenciosa: el último latido fue con la página a la vista, hace poco, y sin cierre limpio
    try {
      const l = JSON.parse(localStorage.getItem(K_LATIDO) || 'null');
      if (l && l.vis && !l.fin && Date.now() - l.t < 10 * 60 * 1000) {
        const g = JSON.parse(localStorage.getItem('nextco_ops') || '[]');
        const ops = Array.isArray(g) ? g : (g.ops || []), memoria = Array.isArray(g) ? [] : (g.memoria || []);
        return { fecha: l.t, motivo: 'la página se cerró de golpe mientras se usaba', ops, memoria, gpu: l.gpu, familia: l.familia, nivel: l.nivel, ua: navigator.userAgent, silenciosa: true };
      }
    } catch { /* */ }
    return null;
  }

  static olvidarCaida() { try { localStorage.removeItem(K_CAIDA); localStorage.removeItem(K_LATIDO); } catch { /* */ } }

  static informe(c) {
    if (!c) return '';
    const l = [`Nextco — informe de caída (${new Date(c.fecha).toLocaleString('es-CL')})`, `Motivo: ${c.motivo}`];
    if (c.gpu) l.push(`GPU: ${c.gpu} (${c.familia}) · nivel ${c.nivel}`);
    if (c.ua) l.push(c.ua);
    if (c.memoria?.length) {
      l.push('', 'Memoria (cada 10 s): JS usado/tope MB · geometrías · texturas · sombreadores · deshacer · pintura');
      for (const m of c.memoria.slice(-12)) l.push(`  ${String(m.s).padStart(5)} s  ${m.heap ?? '?'}/${m.tope ?? '?'} MB · geo ${m.geo} · tex ${m.tex} · prog ${m.prog} · deshacer ${m.hist} (${m.histMB} MB) · pintura ${m.pinturaMB} MB · lienzos 2D ${m.lzMB ?? '?'} MB`);
    }
    l.push('', 'Últimas operaciones (segundos desde el arranque):');
    for (const o of (c.ops || []).slice(-25)) l.push(`  ${String(o.s).padStart(6)} s  ${o.op}${o.det ? ' · ' + o.det : ''}${o.n > 1 ? `  ×${o.n}` : ''}`);
    return l.join('\n');
  }
}

export const cajaNegra = new CajaNegra();
export { CajaNegra };
// atajo global para anotar desde cualquier módulo sin importar nada
window.nxLog = (op, det) => cajaNegra.anota(op, det);

// v3.20: cuánta memoria usan los lienzos 2D (la pintura de texturas, el Lienzo 2D, las vistas previas).
// En los celulares Chrome los pone en la tarjeta de video, y si se juntan muchos grandes el sistema
// puede quitarle el contexto a la vista 3D. Se anota cada lienzo que se crea (sin retenerlo).
const _lienzos = [];
if (typeof document !== 'undefined' && typeof WeakRef !== 'undefined') {
  const crear = document.createElement.bind(document);
  document.createElement = function (tag, ...r) {
    const e = crear(tag, ...r);
    if (typeof tag === 'string' && tag.toLowerCase() === 'canvas') { _lienzos.push(new WeakRef(e)); if (_lienzos.length > 4000) memoriaLienzos(); }
    return e;
  };
}
/** { n: lienzos vivos con tamaño, mb: megas aproximados, grande: el más grande "AxB" } */
export function memoriaLienzos() {
  let n = 0, bytes = 0, max = 0, grande = '';
  for (let i = _lienzos.length - 1; i >= 0; i--) {
    const c = _lienzos[i].deref();
    if (!c) { _lienzos.splice(i, 1); continue; }
    const px = (c.width || 0) * (c.height || 0); if (px < 64 * 64) continue;
    n++; bytes += px * 4; if (px > max) { max = px; grande = c.width + '×' + c.height; }
  }
  return { n, mb: Math.round(bytes / 1048576), grande };
}
