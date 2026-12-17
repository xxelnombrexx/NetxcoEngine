// Skybox: color, degradado, procedural (sol, estrellas y nubes de baja resolución), imagen equirectangular o cubo de 6 caras.
// Una esfera con un shader barato que sigue a la cámara (se dibuja primero, sin profundidad).
import * as THREE from 'three';

export const SKY_MODES = { color: 'Color sólido', degradado: 'Degradado', procedural: 'Procedural (día/noche)', imagen: 'Imagen 360°', cubo: 'Cubo (6 imágenes)' };
export const SKY_DEFAULTS = {
  mode: 'procedural', top: '#1f4f9e', horizon: '#9cc0e6', bottom: '#2a241e',
  sun: true, sunSize: 0.03, stars: true, clouds: 0.45, cloudColor: '#ffffff', pixel: 48, image: '', cube: ['', '', '', '', '', ''],
};

const VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
varying vec3 vDir;
uniform vec3 top, horizon, bottom, sunDir, sunColor, cloudColor;
uniform float sunSize, sunOn, stars, clouds, time, pix;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon, bottom, pow(-h, 0.45));
  if (sunOn > 0.5) {
    float s = dot(d, normalize(sunDir));
    col += sunColor * smoothstep(1.0 - sunSize, 1.0 - sunSize * 0.55, s);
    col += sunColor * pow(max(s, 0.0), 48.0) * 0.3;
  }
  if (stars > 0.01 && h > 0.0) {
    vec2 sp = floor(d.xz / (h + 0.25) * 160.0);
    col += vec3(step(0.995, hash(sp))) * stars * smoothstep(0.0, 0.3, h);
  }
  if (clouds > 0.01 && h > 0.01) {
    vec2 uv = d.xz / (h + 0.1) * 1.4;
    uv = floor(uv * pix) / pix;
    uv += vec2(time * 0.012, time * 0.005);
    float n = noise(uv * 2.0) * 0.55 + noise(uv * 4.3) * 0.3 + noise(uv * 9.1) * 0.15;
    float c = smoothstep(1.0 - clouds, 1.0 - clouds + 0.22, n) * smoothstep(0.01, 0.18, h);
    col = mix(col, cloudColor, c * 0.92);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Skybox {
  constructor(scene) {
    this.cfg = { ...SKY_DEFAULTS };
    this.u = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0.3, 0.6, 0.2) }, sunColor: { value: new THREE.Color(1, 0.95, 0.8) }, cloudColor: { value: new THREE.Color(1, 1, 1) },
      sunSize: { value: 0.03 }, sunOn: { value: 1 }, stars: { value: 0 }, clouds: { value: 0.4 }, time: { value: 0 }, pix: { value: 48 },
    };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 14), new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    }));
    this.mesh.renderOrder = -1000; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.userData.skybox = true;
    scene.add(this.mesh);
  }
  configure(cfg) { this.cfg = { ...SKY_DEFAULTS, ...(cfg || {}) }; }
  get usesSphere() { return this.cfg.mode === 'degradado' || this.cfg.mode === 'procedural'; }
  get usesTexture() { return this.cfg.mode === 'imagen' || this.cfg.mode === 'cubo'; }
  update(camPos, dt, far = 0) {
    this.mesh.position.copy(camPos); this.u.time.value += dt;
    // la esfera del cielo mide 400 m: con poca distancia de dibujado quedaba fuera del plano lejano
    // (cielo negro), así que se encoge para caber siempre dentro de la cámara
    if (far > 0) { const k = Math.min(1, (far * 0.92) / 400); if (Math.abs(k - this.mesh.scale.x) > 0.01) this.mesh.scale.setScalar(k); }
    this.mesh.visible = this.usesSphere && !this.hidden;
  }
}
