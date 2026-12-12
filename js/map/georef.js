// Coordenadas reales ↔ posición en la escena, usando el mapa OSM del proyecto como referencia.
import * as THREE from 'three';
import { makeProjection } from './geo.js';

// referencia del mapa: centro (lat/lon), proyección y suelo. null si el proyecto no tiene mapa.
export function mapRef(app) {
  for (const g of app.objects.values()) {
    const d = g.userData.entity, c = g.userData.city;
    if (d?.type !== 'mapa' || !c) continue;
    const center = c.isStreamer ? c.meta.center : c.data?.center;
    if (!center) continue;
    const P = makeProjection(center.lat, center.lon), root = c.root;
    return {
      center, P, g, city: c,
      // lat/lon → punto del mundo (y = suelo)
      toWorld(lat, lon) {
        const [x, z] = P.toXZ(lat, lon), w = root.localToWorld(new THREE.Vector3(x, 0, z));
        w.y = this.ground(w.x, w.z); return w;
      },
      toLatLon(w) { const l = root.worldToLocal(w.clone()); return P.toLatLon(l.x, l.z); },
      ground(x, z) { c.collide.sync(root); const h = c.collide.heightAt(x, z); return isFinite(h) ? h : 0; },
    };
  }
  return null;
}
// "-33.0425, -71.6266" (como lo copian las apps de mapas) o "-33.0425 -71.6266" → [lat, lon]
export function parseLatLon(text) {
  const m = String(text || '').replace(/[()°]/g, ' ').match(/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}
