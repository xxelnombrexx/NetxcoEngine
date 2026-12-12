// Minimapa: imagen del mapa (mar, áreas, calles, edificios) dibujada una vez por ciudad y un
// dibujante que la recorta alrededor del jugador (girando con él) con marcadores encima.
const isCar = (k) => ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'].includes(k);
const RW = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, residential: 6, unclassified: 6, living_street: 5, service: 4 };

export function mapImage(city) {
  if (!city?.hf || !city.data) return null;
  if (city._mm) return city._mm;
  const hf = city.hf, W = hf.w, ppm = Math.min(2, 2048 / W), S = Math.round(W * ppm);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  // tierra / mar con el campo de alturas (cada 4 px)
  const st = 4;
  for (let j = 0; j < S; j += st) for (let i = 0; i < S; i += st) {
    const x = hf.x0 + (i + st / 2) / ppm, z = hf.z0 + (j + st / 2) / ppm, h = hf.at(x, z);
    c.fillStyle = h < 0.5 ? '#123247' : h < 2.6 ? '#4b4a40' : `hsl(${80 - Math.min(40, h * 0.3)},18%,${Math.min(34, 22 + h * 0.08)}%)`;
    c.fillRect(i, j, st, st);
  }
  const P = (p) => [(p[0] - hf.x0) * ppm, (p[1] - hf.z0) * ppm];
  const path = (pts, close) => { c.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); if (close) c.closePath(); };
  for (const a of city.data.areas || []) { path(a.pts, true); c.fillStyle = a.kind === 'plaza' ? '#6d6a62' : '#3d5a32'; c.fill(); }
  c.lineCap = c.lineJoin = 'round';
  const roads = (city.data.roads || []).filter(r => r.pts.length > 1);
  for (const r of roads) if (!isCar(r.kind) && r.kind !== 'rail') { path(r.pts); c.strokeStyle = r.kind === 'steps' ? '#c9b48a' : '#8f8a7e'; c.lineWidth = Math.max(1, 1.6 * ppm); c.stroke(); }
  for (const r of roads) if (isCar(r.kind)) { path(r.pts); c.strokeStyle = '#1d1f22'; c.lineWidth = ((r.w || RW[r.kind] || 5) + 2) * ppm; c.stroke(); }
  for (const r of roads) if (isCar(r.kind)) { path(r.pts); c.strokeStyle = ['primary', 'trunk', 'secondary'].includes(r.kind) ? '#d9d2c0' : '#a9aaa4'; c.lineWidth = (r.w || RW[r.kind] || 5) * ppm; c.stroke(); }
  c.fillStyle = '#5c6f7e'; c.strokeStyle = '#2b3640'; c.lineWidth = 1;
  for (const b of city.buildings || []) {
    const p = b.P; if (!p || p.length < 6) continue;
    c.beginPath(); for (let i = 0; i < p.length; i += 2) { const x = (p[i] - hf.x0) * ppm, y = (p[i + 1] - hf.z0) * ppm; i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.closePath(); c.fill(); c.stroke();
  }
  return (city._mm = { canvas: cv, x0: hf.x0, z0: hf.z0, ppm });
}

/**
 * Dibuja el minimapa en un canvas.
 * data: { img, px, pz (coordenadas locales del mapa), yaw, marks:[{x,z,color,edge,shape}] } o null (vista de ejemplo)
 * o: { range (m de radio), rotate, round, bg, border, arrow }
 */
export function drawMinimap(cv, data, o = {}) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, R = Math.min(W, H) / 2;
  c.clearRect(0, 0, W, H);
  c.save();
  c.beginPath(); if (o.round !== false) c.arc(W / 2, H / 2, R - 1, 0, Math.PI * 2); else c.rect(1, 1, W - 2, H - 2);
  c.fillStyle = o.bg || '#0b1a24'; c.fill(); c.clip();
  const range = o.range || 120, k = R / range;
  c.translate(W / 2, H / 2);
  if (!data) {   // vista previa sin mapa
    c.strokeStyle = '#ffffff22'; c.lineWidth = 1;
    for (let i = -6; i <= 6; i++) { c.beginPath(); c.moveTo(i * R / 3, -R); c.lineTo(i * R / 3, R); c.moveTo(-R, i * R / 3); c.lineTo(R, i * R / 3); c.stroke(); }
    c.fillStyle = '#ffffff88'; c.font = `bold ${Math.round(R / 5)}px monospace`; c.textAlign = 'center'; c.fillText('MINIMAPA', 0, R * 0.55);
  } else {
    const rot = o.rotate !== false ? data.yaw : 0;
    c.save(); c.rotate(rot);
    const im = data.img;
    if (im) { c.save(); c.scale(k / im.ppm, k / im.ppm); c.imageSmoothingEnabled = false; c.drawImage(im.canvas, -(data.px - im.x0) * im.ppm, -(data.pz - im.z0) * im.ppm); c.restore(); }
    for (const m of data.marks || []) {
      let x = (m.x - data.px) * k, y = (m.z - data.pz) * k;
      const d = Math.hypot(x, y), lim = R - 7;
      if (d > lim) { if (!m.edge) continue; x *= lim / d; y *= lim / d; }
      c.save(); c.translate(x, y); c.rotate(-rot);
      c.fillStyle = m.color || '#ffd24a'; c.strokeStyle = '#000'; c.lineWidth = 1.5;
      const s = m.size || 5;
      c.beginPath();
      if (m.shape === 'cuadro') c.rect(-s, -s, s * 2, s * 2); else c.arc(0, 0, s, 0, Math.PI * 2);
      c.fill(); c.stroke();
      if (m.label) { c.fillStyle = '#000'; c.font = `bold ${Math.round(s * 1.5)}px monospace`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(m.label, 0, 0.5); }
      c.restore();
    }
    c.restore();
    // flecha del jugador
    c.rotate(o.rotate !== false ? 0 : -data.yaw);
    const a = Math.max(6, R * 0.09);
    c.beginPath(); c.moveTo(0, -a * 1.3); c.lineTo(a * 0.85, a); c.lineTo(0, a * 0.45); c.lineTo(-a * 0.85, a); c.closePath();
    c.fillStyle = o.arrow || '#ffffff'; c.strokeStyle = '#000'; c.lineWidth = 2; c.stroke(); c.fill();
  }
  c.restore();
  c.beginPath(); if (o.round !== false) c.arc(W / 2, H / 2, R - 1.5, 0, Math.PI * 2); else c.rect(1.5, 1.5, W - 3, H - 3);
  c.strokeStyle = o.border || '#dff8ff'; c.lineWidth = 3; c.stroke();
}
