// Nextco Engine — sonda del dispositivo y política de la GPU (v3.10)
//
// Un celular no es un computador chico. Su GPU dibuja por mosaicos (tiles): parte
// la pantalla en cuadritos, guarda la geometría de cada uno y lo pinta en una
// memoria diminuta dentro del chip antes de escribirlo a la RAM. Comparte esa RAM
// con el procesador, así que lo caro no es calcular sino MOVER memoria. De ahí
// salen las reglas que este módulo hace cumplir:
//   · cambiar de render target obliga a vaciar los mosaicos a la RAM → pocos y chicos
//   · leer píxeles de vuelta (readPixels) para el chip entero hasta que termina
//   · las texturas de media precisión (half float) para dibujar no siempre existen,
//     y en algunos controladores existen a medias: fallan o tumban el contexto
//   · compilar muchos sombreadores de golpe dispara la memoria del controlador
//   · el chip se calienta y baja su velocidad: lo que anda 10 s puede caerse a los 60
//
// La sonda mira el aparato UNA vez y decide un nivel. El nivel no lo elige el
// proyecto sino el dispositivo: el proyecto dice qué quiere, el nivel dice qué se
// puede sin caerse, y siempre gana el nivel.

const CLAVE_FORZADO = 'nextco_gpu_nivel';   // lo que el usuario fijó a mano

export const NIVELES = {
  // pmrem: puede generar mapas de entorno filtrados (render targets de media precisión)
  // sombraMax: tamaño máximo del mapa de sombra · sombrasPunto: luces puntuales con sombra
  // prMax: resolución máxima respecto de la pantalla · aDemanda: el editor dibuja solo si algo cambió
  // bakeGPU: hornear leyendo píxeles de la GPU · vistaPrevia: esfera del material en el inspector
  // sombreado: 'pbr' (físico) o 'simple' (Phong) · deshacer: copias de la escena · pinturaDeshacer: pasos del pincel
  alto:   { etiqueta: 'Alto',   pmrem: true,  sombraMax: 2048, sombrasPunto: true,  prMax: 2,    aDemanda: false, bakeGPU: true,  vistaPrevia: 'entorno', sombreado: 'pbr',    deshacer: 60, pinturaDeshacer: 30 },
  medio:  { etiqueta: 'Medio',  pmrem: true,  sombraMax: 1024, sombrasPunto: false, prMax: 1.5,  aDemanda: true,  bakeGPU: false, vistaPrevia: 'entorno', sombreado: 'pbr',    deshacer: 30, pinturaDeshacer: 16 },
  bajo:   { etiqueta: 'Bajo',   pmrem: false, sombraMax: 512,  sombrasPunto: false, prMax: 1,    aDemanda: true,  bakeGPU: false, vistaPrevia: 'luces',   sombreado: 'simple', deshacer: 20, pinturaDeshacer: 10 },
  seguro: { etiqueta: 'Seguro', pmrem: false, sombraMax: 0,    sombrasPunto: false, prMax: 0.75, aDemanda: true,  bakeGPU: false, vistaPrevia: 'ninguna', sombreado: 'simple', deshacer: 10, pinturaDeshacer: 6 },
};

/** Mira el aparato. No crea nada en la GPU: solo pregunta. */
export function sondear(renderer) {
  const gl = renderer.getContext();
  let vendedor = '', gpu = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    vendedor = String(dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR));
    gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { /* algunos navegadores lo esconden */ }
  const ua = navigator.userAgent || '';
  const movil = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (matchMedia?.('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 820);
  const familia = /PowerVR|Imagination|\bIMG\b|BXM|BXE|GE8|GT7/i.test(gpu + vendedor) ? 'powervr'
    : /Mali/i.test(gpu) ? 'mali' : /Adreno/i.test(gpu) ? 'adreno' : /Apple/i.test(gpu + vendedor) ? 'apple'
    : /SwiftShader|llvmpipe|Software/i.test(gpu) ? 'software' : /NVIDIA|GeForce|Radeon|AMD|Intel/i.test(gpu + vendedor) ? 'escritorio' : 'otra';
  // ¿se puede DIBUJAR en media precisión? (leerla es otra cosa y casi siempre se puede)
  const mediaPrecision = !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
  const flotanteLineal = !!gl.getExtension('OES_texture_float_linear');
  const memoria = navigator.deviceMemory || 0;          // GB aproximados (Chrome redondea)
  const nucleos = navigator.hardwareConcurrency || 0;
  const maxTextura = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
  const pantalla = { w: screen.width, h: screen.height, dpr: devicePixelRatio || 1 };

  // El nivel sale de reglas simples y explicables, no de un puntaje opaco.
  const motivos = [];
  let nivel = 'alto';
  if (movil) { nivel = 'medio'; motivos.push('es un celular o tableta'); }
  if (familia === 'powervr') { nivel = 'bajo'; motivos.push('GPU PowerVR: sus controladores fallan con mapas de entorno de media precisión'); }
  if (movil && !mediaPrecision) { nivel = 'bajo'; motivos.push('no puede dibujar en media precisión'); }
  if (movil && memoria && memoria <= 4) { nivel = 'bajo'; motivos.push(`${memoria} GB de memoria`); }
  if (familia === 'software') motivos.push('dibujo por software (sin GPU)');
  if (!motivos.length) motivos.push('GPU de escritorio');

  return { vendedor, gpu, familia, movil, mediaPrecision, flotanteLineal, memoria, nucleos, maxTextura, pantalla, nivelDetectado: nivel, motivos };
}

/** El nivel que manda: el forzado por el usuario, el modo seguro, o el detectado. */
export function decidirNivel(info, { seguro = false } = {}) {
  if (seguro) return 'seguro';
  const f = localStorage.getItem(CLAVE_FORZADO);
  if (f && NIVELES[f]) return f;
  return info.nivelDetectado;
}

export function forzarNivel(nivel) {
  if (nivel && NIVELES[nivel]) localStorage.setItem(CLAVE_FORZADO, nivel);
  else localStorage.removeItem(CLAVE_FORZADO);
}
export function nivelForzado() { return localStorage.getItem(CLAVE_FORZADO) || ''; }

// el sombreado también se puede fijar a mano, aparte del nivel
const CLAVE_SOMBREADO = 'nextco_sombreado';
export function sombreadoForzado() { return localStorage.getItem(CLAVE_SOMBREADO) || ''; }
export function forzarSombreado(v) { if (v === 'pbr' || v === 'simple') localStorage.setItem(CLAVE_SOMBREADO, v); else localStorage.removeItem(CLAVE_SOMBREADO); }
export function sombreadoEnUso(pol) { return sombreadoForzado() || pol?.sombreado || 'pbr'; }

export function resumenGPU(info) {
  if (!info) return 'sin datos';
  const g = info.gpu ? info.gpu.replace(/\s*\(.*?\)\s*/g, ' ').trim() : 'GPU desconocida';
  return `${g} · ${info.familia}${info.memoria ? ` · ${info.memoria} GB` : ''}${info.mediaPrecision ? '' : ' · sin media precisión'}`;
}
