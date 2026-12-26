// Gestor de proyectos: el MOTOR (Nextco Engine) es uno solo; cada juego/escena es un proyecto separado.
const INDEX = 'nextco_proyectos', PREFIX = 'nextco_proy_', CURRENT = 'nextco_actual';

export const DEFAULT_GAME = {
  hpMax: 100, ammo: 50, speed: 5.0, sprint: 1.65, staminaMax: 100,
  dayNight: true, startHour: 13, dayLength: 12, weather: 'despejado',
  autoexec: '', startItems: '', autoPickup: true, recordar: false, rodear: false,
};

function read(key, def) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; } catch { return def; } }
function write(key, val) { localStorage.setItem(key, JSON.stringify(val)); }
export function countOf(data) { return data?.scenes ? data.scenes.reduce((n, s) => n + (s.entities?.length || 0), 0) : (data?.entities?.length || 0); }
export function scenesOf(data) { return data?.scenes?.length || 1; }
function pid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

export const projects = {
  list() { return read(INDEX, []).sort((a, b) => b.modified - a.modified); },
  get(id) { return this.list().find(p => p.id === id) || null; },
  load(id) { return read(PREFIX + id, null); },
  save(id, data) {
    write(PREFIX + id, data);
    const idx = read(INDEX, []), p = idx.find(x => x.id === id);
    if (p) { p.modified = Date.now(); p.count = countOf(data); p.scenes = scenesOf(data); write(INDEX, idx); }
  },
  create(name, data) {
    const id = pid(), idx = read(INDEX, []);
    idx.push({ id, name, created: Date.now(), modified: Date.now(), count: countOf(data), scenes: scenesOf(data) });
    write(INDEX, idx); write(PREFIX + id, data);
    return id;
  },
  rename(id, name) { const idx = read(INDEX, []), p = idx.find(x => x.id === id); if (p) { p.name = name; write(INDEX, idx); } },
  thumb(id) { return localStorage.getItem('nextco_thumb_' + id) || ''; },
  setThumb(id, url) { try { localStorage.setItem('nextco_thumb_' + id, url); } catch { /* sin espacio */ } },
  remove(id) { write(INDEX, read(INDEX, []).filter(p => p.id !== id)); localStorage.removeItem(PREFIX + id); localStorage.removeItem('nextco_thumb_' + id); if (this.currentId === id) localStorage.removeItem(CURRENT); },
  duplicate(id) { const p = this.get(id), d = this.load(id); return p && d ? this.create(p.name + ' (copia)', d) : null; },
  get currentId() { return localStorage.getItem(CURRENT); },
  set currentId(id) { localStorage.setItem(CURRENT, id); },
};
