// Pintar texturas sobre una malla usando sus UV (modo 🎨 Pintar con una malla editable elegida).
// La pintura vive en un lienzo (512–2048 px) que se guarda como imagen en Recursos › Texturas pintadas;
// la malla la usa como textura. El pincel se aplica en el espacio UV del punto tocado, con el radio
// convertido de metros a píxeles según la densidad de esa cara. También se puede pintar directo
// en el editor UV 2D.
import * as THREE from 'three';
import * as MD from './meshdata.js';
import { assets } from '../core/assets.js';
import { getProcTexture } from '../core/textures.js';

const loadImg = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });

export const MeshPaint = {
  /** ¿estamos pintando una malla? (Pintar + malla editable elegida) */
  mpActive() { return this.active && this.tab === 'pintar' && this.app.objects.get(this.app.selected)?.userData.entity?.type === 'malla'; },
  mpGroup() { return this.app.objects.get(this.app.selected); },

  // ---------------- preparar el lienzo ----------------
  async mpEnsure() {
    const g = this.mpGroup(), d = g?.userData.entity; if (!d) return null;
    if (this.mp?.id === d.id && this.mp.g === g) return this.mp;
    if (this._mpLoading) return this._mpLoading;
    this._mpLoading = (async () => {
      const m = d.mesh;
      if (!m.fuv || m.fuv.filter(Boolean).length < m.f.length) {   // sin UV completas: se crean solas
        MD.smartProject(m, m.f.map((_, i) => i).filter(fi => !(Array.isArray(m.fuv?.[fi]) && m.fuv[fi].length === m.f[fi].length)));
        this.app.ui.toast('La malla no tenía UV: se crearon automáticas (puedes ajustarlas en el editor UV)', 4000);
      }
      const res = d.paintRes || this.MP.res || 1024;
      const cv = document.createElement('canvas'); cv.width = cv.height = res;
      const ctx = cv.getContext('2d', { willReadFrequently: false });
      const base = document.createElement('canvas'); base.width = base.height = res;
      await this.mpDrawBase(base, d);
      if (d.paintTex && assets.get(d.paintTex)) { try { ctx.drawImage(await loadImg(await assets.url(d.paintTex)), 0, 0, res, res); } catch { ctx.drawImage(base, 0, 0); } }
      else ctx.drawImage(base, 0, 0);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
      if (d.paintBase === undefined) d.paintBase = d.texture?.startsWith('img:' + (d.paintTex || '~')) ? '' : (d.texture || '');
      d.tile = 1; d.cutout = 0;
      let a3 = 0, a2 = 0; m.f.forEach((f, fi) => { const u = m.fuv?.[fi]; if (!u) return; for (let k = 1; k < f.length - 1; k++) { const A = [0,1,2].map(c => m.v[f[0] * 3 + c]), B = [0,1,2].map(c => m.v[f[k] * 3 + c]), C = [0,1,2].map(c => m.v[f[k + 1] * 3 + c]), e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; a3 += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2; a2 += Math.abs((u[k][0] - u[0][0]) * (u[k + 1][1] - u[0][1]) - (u[k + 1][0] - u[0][0]) * (u[k][1] - u[0][1])) / 2; } });
      const s = new THREE.Vector3(); g.getWorldScale(s);
      const pxPerM = a3 > 0 && a2 > 1e-9 ? Math.sqrt(a2 / a3) * res / ((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3 || 1) : res / 4;
      this.mp = { id: d.id, g, cv, ctx, base, tex, res, undo: [], pxPerM };
      this.mpApplyMaterial();
      this.rebuildMeshVisual(g, false);
      this._mpLoading = null;
      return this.mp;
    })();
    return this._mpLoading;
  },
  /** el fondo (para "Borrar"): color + la textura original de la malla repetida */
  async mpDrawBase(c, d) {
    const x = c.getContext('2d'), S = c.width;
    x.fillStyle = d.color || '#cccccc'; x.fillRect(0, 0, S, S);
    const key = d.paintBase ?? d.texture ?? '';
    let img = null;
    if (key.startsWith('img:')) { try { img = await loadImg(await assets.url(key.slice(4))); } catch { img = null; } }
    else if (key) img = getProcTexture(key)?.image || null;
    if (img) {
      x.globalCompositeOperation = 'multiply';
      const n = Math.max(1, Math.round((d.tileBase ?? 4))), w = S / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) x.drawImage(img, i * w, j * w, w, w);
      x.globalCompositeOperation = 'source-over';
    }
  },
  mpApplyMaterial() {
    const mp = this.mp; if (!mp) return;
    const mesh = mp.g.children.find(o => o.userData.editMesh); if (!mesh) return;
    if (!mesh.userData.mpOwn) { mesh.material = mesh.material.clone(); mesh.userData.mpOwn = true; }
    mesh.material.map = mp.tex; mesh.material.color.set('#ffffff'); mesh.material.alphaTest = 0; mesh.material.side = THREE.FrontSide; mesh.material.needsUpdate = true;
  },

  // ---------------- rayo sobre la malla ----------------
  mpRay(x, y) {
    const g = this.mpGroup(); if (!g) return null;
    this.setRay(x, y);
    const mesh = g.children.find(o => o.userData.editMesh); if (!mesh) return null;
    const hit = this.ray.intersectObject(mesh, false)[0];
    if (!hit || !hit.uv) return null;
    return { point: hit.point, uv: hit.uv.clone(), face: hit.face, mesh, normal: hit.face.normal.clone().transformDirection(mesh.matrixWorld) };
  },
  /** píxeles por metro en la cara tocada (para convertir el radio del pincel) */
  mpDensity(hit) {
    const geo = hit.mesh.geometry, P = geo.attributes.position, U = geo.attributes.uv, f = hit.face, mw = hit.mesh.matrixWorld;
    const a = new THREE.Vector3().fromBufferAttribute(P, f.a).applyMatrix4(mw), b = new THREE.Vector3().fromBufferAttribute(P, f.b).applyMatrix4(mw), c = new THREE.Vector3().fromBufferAttribute(P, f.c).applyMatrix4(mw);
    const aw = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;
    const ua = [U.getX(f.a), U.getY(f.a)], ub = [U.getX(f.b), U.getY(f.b)], uc = [U.getX(f.c), U.getY(f.c)];
    const au = Math.abs((ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1])) / 2;
    const d = aw > 1e-9 ? Math.sqrt(au / aw) * this.mp.res : 0;
    return d > 1e-6 ? d : (this.mp.pxPerM || this.mp.res / 4);
  },

  // ---------------- trazos ----------------
  mpBegin() {
    const mp = this.mp; if (!mp) return;
    this.mpApplyMaterial();   // por si la malla se reconstruyó
    const snap = document.createElement('canvas'); snap.width = snap.height = mp.res; snap.getContext('2d').drawImage(mp.cv, 0, 0);
    this.mpStroke = { snap, box: [Infinity, Infinity, -Infinity, -Infinity] };
  },
  /** un toque del pincel en coordenadas UV (u, v) con radio en píxeles */
  mpDabUV(u, v, rPx) {
    const mp = this.mp, st = this.mpStroke; if (!mp || !st) return;
    const P = this.MP, S = mp.res, x = (((u % 1) + 1) % 1) * S, y = (1 - (((v % 1) + 1) % 1)) * S, r = Math.max(1, rPx);
    const ctx = mp.ctx;
    // en los bordes del cuadro, el pincel se repite al otro lado (las UV se repiten)
    const offs = [[0, 0]]; if (x - r < 0) offs.push([S, 0]); if (x + r > S) offs.push([-S, 0]); if (y - r < 0) offs.push([0, S]); if (y + r > S) offs.push([0, -S]);
    for (const [ox, oy] of offs) {
      const cx = x + ox, cy = y + oy;
      const grad = ctx.createRadialGradient(cx, cy, r * P.hardness, cx, cy, r);
      if (P.tool === 'borrar') {   // devuelve el fondo original bajo el pincel
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
        ctx.globalAlpha = P.opacity * 0.6; ctx.drawImage(mp.base, 0, 0); ctx.restore();
      } else if (P.tool === 'difuminar') {
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip(); ctx.filter = `blur(${Math.max(1, r / 4)}px)`; ctx.globalAlpha = P.opacity * 0.5;
        ctx.drawImage(mp.cv, cx - r * 1.5, cy - r * 1.5, r * 3, r * 3, cx - r * 1.5, cy - r * 1.5, r * 3, r * 3); ctx.restore();
      } else {
        const col = new THREE.Color(P.color), rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`, a = P.opacity * 0.35;
        grad.addColorStop(0, `rgba(${rgb},${a})`); grad.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      }
      st.box[0] = Math.min(st.box[0], cx - r); st.box[1] = Math.min(st.box[1], cy - r); st.box[2] = Math.max(st.box[2], cx + r); st.box[3] = Math.max(st.box[3], cy + r);
    }
    mp.tex.needsUpdate = true;
  },
  mpDabHit(hit) {
    if (!hit || !this.mp) return;
    if (this.MP.tool === 'gotero') {   // toma el color del punto tocado
      const S = this.mp.res, x = Math.floor((((hit.uv.x % 1) + 1) % 1) * S), y = Math.floor((1 - (((hit.uv.y % 1) + 1) % 1)) * S);
      const px = this.mp.ctx.getImageData(Math.min(S - 1, x), Math.min(S - 1, y), 1, 1).data;
      this.MP.color = '#' + [px[0], px[1], px[2]].map(c => c.toString(16).padStart(2, '0')).join('');
      this.MP.tool = 'pincel'; this.app.ui.toast('Color tomado: ' + this.MP.color); this.updateShelf(); this.app.ui.renderInspector(); return;
    }
    this.mpDabUV(hit.uv.x, hit.uv.y, this.MP.radius * this.mpDensity(hit));
  },
  mpEnd() {
    const st = this.mpStroke, mp = this.mp; this.mpStroke = null; if (!st || !mp) return;
    const [x0, y0, x1, y1] = st.box.map((v, i) => Math.round(i < 2 ? Math.max(0, v - 2) : Math.min(mp.res, v + 2)));
    if (x1 > x0 && y1 > y0) {
      const before = document.createElement('canvas'); before.width = x1 - x0; before.height = y1 - y0;
      before.getContext('2d').drawImage(st.snap, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
      mp.undo.push({ x: x0, y: y0, img: before }); if (mp.undo.length > 20) mp.undo.shift();
    }
    this.mpScheduleSave();
  },
  mpUndo() {
    const mp = this.mp, u = mp?.undo.pop(); if (!u) return false;
    mp.ctx.clearRect(u.x, u.y, u.img.width, u.img.height); mp.ctx.drawImage(u.img, u.x, u.y);
    mp.tex.needsUpdate = true; this.mpScheduleSave(); this.uv?.draw(); return true;
  },
  mpFill() {
    const mp = this.mp; if (!mp) return; this.mpBegin(); this.mpStroke.box = [0, 0, mp.res, mp.res];
    mp.ctx.fillStyle = this.MP.color; mp.ctx.globalAlpha = this.MP.opacity; mp.ctx.fillRect(0, 0, mp.res, mp.res); mp.ctx.globalAlpha = 1;
    mp.tex.needsUpdate = true; this.mpEnd(); this.uv?.draw();
  },
  mpClear() {
    const mp = this.mp; if (!mp) return; this.mpBegin(); this.mpStroke.box = [0, 0, mp.res, mp.res];
    mp.ctx.drawImage(mp.base, 0, 0); mp.tex.needsUpdate = true; this.mpEnd(); this.uv?.draw();
  },
  // ---------------- guardar (imagen en Recursos) ----------------
  mpScheduleSave() { clearTimeout(this._mpSaveT); this._mpSaveT = setTimeout(() => this.mpSave(), 700); },
  async mpSave() {
    const mp = this.mp; if (!mp) return;
    const d = mp.g.userData.entity, blob = await new Promise(r => mp.cv.toBlob(r, 'image/png'));
    if (!blob) return;
    const name = `${d.name.replace(/[^\wÀ-ſ -]/g, '')}_pintura.png`;
    let meta = d.paintTex && assets.get(d.paintTex);
    if (meta) meta = await assets.put({ ...meta, name, size: blob.size, type: 'image/png' }, await blob.arrayBuffer());
    else meta = await assets.add(new File([blob], name, { type: 'image/png' }), 'Texturas pintadas');
    d.paintTex = meta.id; d.texture = 'img:' + meta.id; d.paintRes = mp.res;
    this.app.changed();
  },
  async mpExport() {
    const mp = this.mp; if (!mp) return;
    const blob = await new Promise(r => mp.cv.toBlob(r, 'image/png')), { deliver } = await import('../core/deliver.js');
    deliver(blob, `${mp.g.userData.entity.name}_textura.png`, { note: `${mp.res}×${mp.res}` });
  },
  async mpResize(res) {
    const mp = this.mp; if (!mp || res === mp.res) return;
    const d = mp.g.userData.entity, c = document.createElement('canvas'); c.width = c.height = res; c.getContext('2d').drawImage(mp.cv, 0, 0, res, res);
    d.paintRes = res; this.mp = null;
    const keep = c; await this.mpEnsure(); this.mp.ctx.drawImage(keep, 0, 0); this.mp.tex.needsUpdate = true; this.mpScheduleSave();
  },
  // cursor: anillo apoyado en la superficie de la malla
  mpCursor(hit) {
    const c = this.cursor, a = c.geometry.attributes.position, n = hit.normal.clone().normalize();
    const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n, t1);
    const R = this.MP.radius, p = hit.point.clone().addScaledVector(n, 0.01);
    for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; const q = p.clone().addScaledVector(t1, Math.cos(t) * R).addScaledVector(t2, Math.sin(t) * R); a.setXYZ(i, q.x, q.y, q.z); }
    a.needsUpdate = true; c.geometry.computeBoundingSphere(); c.visible = true; c.material.color.set(this.MP.tool === 'borrar' ? 0xff6655 : 0x66ddff);
  },
};
