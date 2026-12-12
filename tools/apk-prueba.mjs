// Prueba del compilador APK (se usa en GitHub Actions y localmente):
//   node tools/apk-prueba.mjs plantilla.apk salida.apk [paqueteDeLaPlantilla]
// Arma un APK de prueba con js/core/apk.js y muestra el manifiesto resultante.
import fs from 'fs';
import { buildApk, createSigningKey, patchManifest, TEMPLATE_PACKAGE } from '../js/core/apk.js';
import { readZip } from '../js/core/zip.js';

const [tplPath, out, tplPkg = TEMPLATE_PACKAGE] = process.argv.slice(2);
const template = new Uint8Array(fs.readFileSync(tplPath));
const tplJson = fs.existsSync(tplPath.replace(/\.apk$/, '.json')) ? JSON.parse(fs.readFileSync(tplPath.replace(/\.apk$/, '.json'), 'utf8')) : null;
const t0 = Date.now();
const key = await createSigningKey('Prueba Nextco');
const files = [
  { name: 'index.html', data: '<!DOCTYPE html><meta charset="utf-8"><title>Prueba</title><h1>Prueba Ñandú</h1><script type="module" src="js/x.js"></script>' },
  { name: 'js/x.js', data: 'document.body.append(" módulo ok");' },
  { name: 'game/nextco.json', data: JSON.stringify({ format: 'nextco', name: 'Prueba' }) },
  { name: 'game/assets/imagen.png', data: new Uint8Array(5000).fill(7) },
];
const icons = tplJson ? Object.fromEntries(tplJson.icons.map(i => [i.size, fs.readFileSync(new URL('../icons/nextco-192.png', import.meta.url))])) : {};
const r = await buildApk(template, tplJson, files, { templatePackage: tplPkg, package: 'com.nextco.prueba', label: 'Prueba Ñandú', versionCode: 7, versionName: '1.2', orientation: 6, key, icons, editor: false }, (t) => console.log('·', t));
fs.writeFileSync(out, r.data);
const z = await readZip(r.data);
const check = patchManifest(z.get('AndroidManifest.xml'), { templatePackage: '__nada__' });
console.log('paquete:', check.info.package);
console.log('manifiesto:', JSON.stringify(check.info.seen));
console.log('archivos:', z.size, '· assets/www:', [...z.keys()].filter(k => k.startsWith('assets/www/')).join(', '));
console.log('tamaño:', r.data.length, 'bytes ·', Date.now() - t0, 'ms');
