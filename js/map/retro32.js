// Estilo retro 32 bits + trucos de rendimiento para materiales del motor.
// - Vértices "temblorosos": se ajustan a una cuadrícula de pantalla de baja resolución.
// - Texturas afines (sin corrección de perspectiva), mezclables 0..1.
// - Tramado (dither) a color de 15 bits.
// - Camanchaca: niebla baja costera que depende de la altura (tapa la distancia y ahorra dibujo).
// - Ventanas encendidas de noche (máscara en el alfa de la textura de fachada).
// - Textura de detalle cercana (simula microdetalle sin geometría; se desvanece con la distancia).
// Todos los materiales comparten los mismos uniforms: cambiar un ajuste actualiza todo al instante.
import * as THREE from 'three';

export const R32 = {
  snap: { value: new THREE.Vector2(0, 0) },      // 0 = apagado; si no, media resolución virtual (ej. 160×120)
  affine: { value: 0 },
  dither: { value: 0 },
  cam: { value: new THREE.Vector4(0, 40, 0.01, 0) },   // techo (m), espesor (m), densidad, activa
  camColor: { value: new THREE.Color('#c9d3dc') },
  night: { value: 0 },
  time: { value: 0 },
  linOut: { value: 0 },
  lit: { value: 0.45 },    // fracción de ventanas encendidas de noche   // 1 al dibujar a una textura (fondos prerenderizados): colores en espacio lineal
};

// aplica los ajustes del proyecto a los uniforms compartidos
export function applyR32Settings(s, aspect = 1) {
  const p = s.r32 || {}, c = s.camanchaca || {};
  const on = !!p.on;
  const ry = Math.max(60, +p.snap || 120);
  R32.snap.value.set(on ? ry * aspect : 0, on ? ry : 0);
  R32.affine.value = on ? +(p.affine ?? 0.35) : 0;
  R32.dither.value = on && p.dither !== false ? 1 : 0;
  R32.cam.value.set(+c.top || 40, Math.max(1, +c.thick || 45), +c.dens || 0.012, c.on ? 1 : 0);
  R32.camColor.value.set(c.color || '#c9d3dc');
}

const VERT_HEAD = /* glsl */`
uniform vec2 uSnap;
varying vec3 vPsWorld;
#ifdef PS_AFFINE
varying vec2 vAffUv; varying float vAffW;
#endif
`;
const VERT_BODY = /* glsl */`
vPsWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef USE_INSTANCING
vPsWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#endif
if (uSnap.x > 0.0) {
  vec4 sp = gl_Position; sp.xyz /= sp.w;
  sp.xy = floor(sp.xy * uSnap + 0.5) / uSnap;
  sp.xyz *= sp.w; gl_Position = sp;
}
#ifdef PS_AFFINE
#ifdef USE_MAP
vAffUv = vMapUv * gl_Position.w; vAffW = gl_Position.w;
#endif
#endif
`;
const FRAG_HEAD = /* glsl */`
uniform float uAffine, uDither, uNight, uPsTime, uLinOut, uLit;
uniform vec4 uCam; uniform vec3 uCamColor;
varying vec3 vPsWorld;
#ifdef PS_AFFINE
varying vec2 vAffUv; varying float vAffW;
#endif
#ifdef PS_DETAIL
uniform sampler2D uDetail;
#endif
#ifdef PS_MASK
uniform sampler2D uMask; uniform vec2 uMaskO; uniform float uMaskS;
#endif
float psHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float psBayer(vec2 p) {
  const float B[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  ivec2 q = ivec2(mod(floor(p), 4.0));
  return B[q.x + q.y * 4] / 16.0;
}
`;
const MAP_FRAG = /* glsl */`
#ifdef PS_MASK
  {   // ya hay geometría real en este chunk: no dibujar la versión lejana
    vec2 mu = (vPsWorld.xz - uMaskO) / uMaskS;
    if (mu.x > 0.0 && mu.y > 0.0 && mu.x < 1.0 && mu.y < 1.0 && texture2D(uMask, mu).r > 0.5) discard;
  }
#endif
#ifdef USE_MAP
  vec2 psUv = vMapUv;
  #ifdef PS_AFFINE
  psUv = mix(vMapUv, vAffUv / vAffW, uAffine);
  #endif
  vec4 psTex = texture2D(map, psUv);
  float psWin = 1.0 - step(0.75, psTex.a);
  diffuseColor.rgb *= psTex.rgb;
  #if defined(USE_ALPHATEST) || !defined(OPAQUE)
  diffuseColor.a *= psTex.a;        // recortes (árboles, quads, PNG con transparencia)
  #endif
#else
  float psWin = 0.0;
#endif
#ifdef PS_DETAIL
  float psDist = length(vPsWorld - cameraPosition);
  float psDet = texture2D(uDetail, vPsWorld.xz * 0.45).r * 2.0;
  diffuseColor.rgb *= mix(psDet, 1.0, smoothstep(18.0, 70.0, psDist));
#endif
`;
const EMIS_FRAG = /* glsl */`
#ifdef PS_WINDOWS
  {
    vec2 cellId = floor(vPsWorld.xz * 0.33) + floor(vPsWorld.y / 2.9) * 17.0;
    float lit = step(1.0 - uLit, psHash(cellId));
    float flick = 0.85 + 0.15 * step(0.97, psHash(cellId + floor(uPsTime * 0.5)));
    totalEmissiveRadiance += psWin * uNight * lit * flick * vec3(1.0, 0.72, 0.38) * 1.25;
  }
#endif
`;
const END_FRAG = /* glsl */`
  if (uCam.w > 0.5) {
    float d = length(vPsWorld - cameraPosition);
    float hf = clamp((uCam.x - vPsWorld.y) / uCam.y + 0.5, 0.0, 1.0);
    float camY = clamp((uCam.x - cameraPosition.y) / uCam.y + 0.5, 0.0, 1.0);
    float f = (1.0 - exp(-d * uCam.z)) * mix(hf, 1.0, camY * 0.7);
    vec3 cc = uLinOut > 0.5 ? uCamColor : sRGBTransferOETF(vec4(uCamColor, 1.0)).rgb;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, cc, clamp(f, 0.0, 0.97));
  }
  if (uDither > 0.5) {
    float bay = psBayer(gl_FragCoord.xy) - 0.5;
    gl_FragColor.rgb = floor(gl_FragColor.rgb * 31.0 + 0.5 + bay) / 31.0;
  }
`;

const _detail = { tex: null };
export function detailTexture() {
  if (_detail.tex) return _detail.tex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), img = x.createImageData(64, 64);
  let s = 1234;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 64 * 64; i++) {
    const v = 112 + rnd() * 34 + (rnd() < 0.06 ? -40 : 0);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  return (_detail.tex = t);
}

/**
 * Parchea un material de three (Lambert/Basic/Standard) con el estilo R32.
 * opts: { affine=true, windows=false, detail=false }
 */
export function r32Material(mat, opts = {}) {
  const affine = opts.affine !== false, windows = !!opts.windows, detail = !!opts.detail, mask = opts.mask || null;
  mat.userData.r32 = true;
  mat.defines = { ...(mat.defines || {}) };
  if (affine) mat.defines.PS_AFFINE = '';
  if (windows) mat.defines.PS_WINDOWS = '';
  if (detail) mat.defines.PS_DETAIL = '';
  if (mask) mat.defines.PS_MASK = '';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnap = R32.snap; sh.uniforms.uAffine = R32.affine; sh.uniforms.uDither = R32.dither;
    sh.uniforms.uCam = R32.cam; sh.uniforms.uCamColor = R32.camColor; sh.uniforms.uNight = R32.night; sh.uniforms.uPsTime = R32.time; sh.uniforms.uLinOut = R32.linOut; sh.uniforms.uLit = R32.lit;
    if (detail) sh.uniforms.uDetail = { value: detailTexture() };
    if (mask) { sh.uniforms.uMask = mask.tex; sh.uniforms.uMaskO = mask.origin; sh.uniforms.uMaskS = mask.size; }
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_BODY);
    let f = FRAG_HEAD + sh.fragmentShader.replace('#include <map_fragment>', MAP_FRAG);
    if (f.includes('#include <emissivemap_fragment>')) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + EMIS_FRAG);
    f = f.replace(/}\s*$/, END_FRAG + '\n}');
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'r32' + (affine ? 'a' : '') + (windows ? 'w' : '') + (detail ? 'd' : '') + (mask ? 'm' : '');
  return mat;
}
