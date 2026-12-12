// Describe la plantilla APK recién compilada (se usa en GitHub Actions):
//   node tools/apk-plantilla.mjs plantilla.apk android/app/src/main/res > plantilla.json
// Busca dentro del APK los íconos (comparando bytes con los PNG originales) para que Nextco sepa
// qué archivos reemplazar con el ícono de cada juego.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { readZip } from '../js/core/zip.js';

const [apkPath, resDir] = process.argv.slice(2);
const zip = await readZip(new Uint8Array(fs.readFileSync(apkPath)));
const h = (b) => crypto.createHash('sha256').update(b).digest('hex');
const byHash = new Map([...zip].map(([n, d]) => [h(d), n]));
const icons = [];
for (const dir of fs.readdirSync(resDir).filter(d => d.startsWith('mipmap'))) {
  const f = path.join(resDir, dir, 'ic_launcher.png');
  if (!fs.existsSync(f)) continue;
  const png = fs.readFileSync(f), size = png.readUInt32BE(16), found = byHash.get(h(png));
  if (!found) { console.error('No se encontró el ícono', f, 'dentro del APK (¿se recomprimió?)'); process.exit(1); }
  icons.push({ path: found, size });
}
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
console.log(JSON.stringify({ format: 'nextco-apk-plantilla', version: 1, motor: pkg.version || '', icons, files: zip.size, built: new Date().toISOString() }, null, 1));
