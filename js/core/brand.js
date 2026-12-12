// Identidad de la marca: Nextco — "siguiente río". Seguir la corriente: un motor 3D hecho en el
// celular, para el celular, que crea juegos para celulares y para PC desde el navegador.
export const BRAND = {
  name: 'Nextco',
  product: 'Nextco Engine',
  tagline: 'Sigue la corriente',
  meaning: 'Nextco = "siguiente río": una analogía de seguir la corriente.',
  pitch: 'Motor 3D hecho en el celular, para el celular: crea juegos para celulares y para PC desde el navegador.',
  colors: { river: '#1fa6b8', deep: '#0b3d5c', foam: '#dff8ff' },
};

// Logo: tres corrientes que avanzan hacia la derecha (el río siguiente) dentro de una gota.
export function logoSVG(size = 32, { mono = false } = {}) {
  const c = BRAND.colors, a = mono ? 'currentColor' : c.river, b = mono ? 'currentColor' : c.deep, f = mono ? 'transparent' : c.foam;
  return `<svg class="nx-logo" width="${size}" height="${size}" viewBox="0 0 64 64" aria-label="${BRAND.product}" role="img">
  <path d="M32 3C32 3 9 27 9 41a23 23 0 0 0 46 0C55 27 32 3 32 3z" fill="${f}" stroke="${b}" stroke-width="3"/>
  <path d="M16 36c5-4 9-4 14 0s9 4 14 0 7-3 8-2" fill="none" stroke="${a}" stroke-width="4" stroke-linecap="round"/>
  <path d="M14 45c5-4 10-4 15 0s10 4 15 0 8-3 9-2" fill="none" stroke="${a}" stroke-width="4" stroke-linecap="round"/>
  <path d="M19 54c4-3 8-3 12 0s8 3 12 0" fill="none" stroke="${b}" stroke-width="3.5" stroke-linecap="round"/>
</svg>`;
}
export function logoEl(size = 32, opts) { const s = document.createElement('span'); s.className = 'nx-mark'; s.innerHTML = logoSVG(size, opts); return s; }
export function setFavicon() {
  const l = document.querySelector('link[rel="icon"]') || Object.assign(document.createElement('link'), { rel: 'icon' });
  l.href = 'data:image/svg+xml,' + encodeURIComponent(logoSVG(64)); document.head.append(l);
  document.title = BRAND.product;
}
