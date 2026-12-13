// Consola de comandos (estilo Terminal). Los comandos se registran desde main.js y play.js.
export class GameConsole {
  constructor() {
    this.el = document.getElementById('console');
    this.out = document.getElementById('console-out');
    this.input = document.getElementById('console-in');
    this.chips = document.getElementById('console-chips');
    this.commands = new Map();
    this.history = []; this.hIndex = -1;
    this.open = false;

    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const v = this.input.value; this.input.value = ''; this.exec(v); }
      else if (e.key === 'ArrowUp') { this.browse(1); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { this.browse(-1); e.preventDefault(); }
      else if (e.key === 'Tab') { this.complete(); e.preventDefault(); }
      else if (e.key === 'Escape' || e.key === '`') { this.toggle(false); e.preventDefault(); }
      e.stopPropagation();
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    document.getElementById('console-close').addEventListener('click', () => this.toggle(false));
    document.getElementById('console-run').addEventListener('click', () => { const v = this.input.value; this.input.value = ''; this.exec(v); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' && document.activeElement !== this.input) { this.toggle(); e.preventDefault(); }
    });
    this.log('Nextco Engine — consola. Escribe <b>help</b> para ver los comandos.', 'sys');
  }

  register(name, help, run, usage = '') { this.commands.set(name, { help, run, usage }); }
  setChips(list) {
    this.chips.replaceChildren(...list.map(c => {
      const b = document.createElement('button'); b.textContent = c;
      b.addEventListener('click', () => this.exec(c));
      return b;
    }));
  }

  toggle(force) {
    if (window.app?.player && (force ?? !this.open)) return;   // los juegos publicados no traen consola
    this.open = force ?? !this.open;
    this.el.classList.toggle('hidden', !this.open);
    if (this.open) setTimeout(() => this.input.focus({ preventScroll: true }), 30);
    else this.input.blur();
    this.onToggle?.(this.open);
  }

  log(html, cls = '') {
    const line = document.createElement('div');
    line.className = 'cl ' + cls;
    line.innerHTML = html;
    this.out.append(line);
    while (this.out.children.length > 300) this.out.firstChild.remove();
    this.out.scrollTop = this.out.scrollHeight;
  }
  esc(s) { return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  // ejecuta una o varias órdenes separadas por ';'
  exec(line, silent = false) {
    const parts = String(line || '').split(';').map(s => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (!silent) {
        this.log('<span class="pr">›</span> ' + this.esc(part), 'cmd');
        if (this.history[0] !== part) this.history.unshift(part);
        this.hIndex = -1;
      }
      const [name, ...args] = part.split(/\s+/);
      const cmd = this.commands.get(name.toLowerCase());
      if (!cmd) { this.log(`Comando desconocido: ${this.esc(name)}`, 'err'); continue; }
      try {
        const r = cmd.run(args, part.slice(name.length).trim());
        if (r !== undefined && r !== null && r !== '') this.log(this.esc(r), 'ok');
      } catch (e) { this.log('Error: ' + this.esc(e.message), 'err'); }
    }
  }
  browse(dir) {
    if (!this.history.length) return;
    this.hIndex = Math.max(-1, Math.min(this.history.length - 1, this.hIndex + dir));
    this.input.value = this.hIndex >= 0 ? this.history[this.hIndex] : '';
  }
  complete() {
    const v = this.input.value.trim().toLowerCase();
    const m = [...this.commands.keys()].filter(k => k.startsWith(v));
    if (m.length === 1) this.input.value = m[0] + ' ';
    else if (m.length) this.log(m.join('  '), 'sys');
  }
  helpText() {
    return [...this.commands.entries()].sort().map(([k, c]) => `<b>${k}</b> ${this.esc(c.usage)} — ${this.esc(c.help)}`).join('<br>');
  }
}
