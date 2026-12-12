// Texto enriquecido estilo TextMeshPro → HTML seguro.
// Etiquetas: <b> <i> <u> <s> <color=#hex|nombre> <size=N|N%> <mark=#hex> <font=nombre> <sup> <sub> <br> <space=N>
//            <wave> <shake> <rainbow> <pulse> (efectos por letra) · <sprite=idDeObjeto>
const esc = (s) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\))$/i;
const SAFE_FONT = /^[\w\s"',.-]{1,60}$/;
const FX = { wave: 'fx-wave', shake: 'fx-shake', rainbow: 'fx-rainbow', pulse: 'fx-pulse' };
const SIMPLE = { b: 'b', i: 'i', u: 'u', s: 's', sup: 'sup', sub: 'sub' };

export function richToHTML(src, { rich = true, effect = 'ninguno', icon = null } = {}) {
  let ci = 0;
  const wrapChars = (text, fx) => [...text].map(ch => ch === ' ' ? ' ' : `<span class="ch ${fx}" style="--i:${ci++}">${esc(ch)}</span>`).join('');
  const baseFx = { onda: 'fx-wave', temblor: 'fx-shake', arcoiris: 'fx-rainbow', pulso: 'fx-pulse' }[effect] || '';
  if (!rich) return src.split('\n').map(l => baseFx ? wrapChars(l, baseFx) : esc(l)).join('<br>');
  let out = '', i = 0;
  const fxStack = [], open = [];
  const re = /<(\/?)([a-z]+)(?:=([^>]*))?>/gi;
  let m;
  const pushText = (t) => {
    if (!t) return;
    const lines = t.split('\n');
    lines.forEach((l, k) => {
      if (k) out += '<br>';
      const fx = fxStack.length ? fxStack[fxStack.length - 1] : baseFx;
      out += fx ? wrapChars(l, fx) : esc(l);
    });
  };
  while ((m = re.exec(src))) {
    pushText(src.slice(i, m.index));
    i = re.lastIndex;
    const close = !!m[1], tag = m[2].toLowerCase(), val = (m[3] || '').trim().replace(/^["']|["']$/g, '');
    if (tag === 'br' && !close) { out += '<br>'; continue; }
    if (tag === 'space' && !close) { out += `<span style="display:inline-block;width:${Math.min(400, parseFloat(val) || 0)}px"></span>`; continue; }
    if (tag === 'sprite' && !close) { const u = icon?.(val); out += u ? `<img class="spr" src="${esc(u)}" alt="">` : ''; continue; }
    if (FX[tag]) { if (close) fxStack.pop(); else fxStack.push(FX[tag]); continue; }
    const known = SIMPLE[tag] || ['color', 'size', 'mark', 'font'].includes(tag);
    if (!known) { pushText(m[0]); continue; }   // etiqueta desconocida: se muestra tal cual
    if (close) { const k = open.lastIndexOf(tag); if (k >= 0) { for (let j = open.length - 1; j >= k; j--) out += open[j] === SIMPLE[open[j]] ? `</${open[j]}>` : '</span>'; open.length = k; } continue; }
    if (SIMPLE[tag]) { out += `<${tag}>`; open.push(tag); continue; }
    let style = '';
    if (tag === 'color' && SAFE_COLOR.test(val)) style = `color:${val};-webkit-text-fill-color:${val}`;
    else if (tag === 'mark' && SAFE_COLOR.test(val)) style = `background:${val};padding:0 .1em`;
    else if (tag === 'size') { const n = parseFloat(val); if (n > 0) style = `font-size:${val.endsWith('%') ? (n / 100) + 'em' : Math.min(400, n) + 'px'}`; }
    else if (tag === 'font' && SAFE_FONT.test(val)) style = `font-family:${val}`;
    out += `<span style="${style}">`; open.push(tag);
  }
  pushText(src.slice(i));
  for (let j = open.length - 1; j >= 0; j--) out += SIMPLE[open[j]] ? `</${open[j]}>` : '</span>';
  return out;
}
// quita etiquetas (para medir o mostrar nombres)
export const stripRich = (s) => String(s || '').replace(/<[^>]+>/g, '');
