// Golpes, ruidos, vista al frente y rutas (v3.25): lo que un objeto puede notar del mundo y lo que puede hacer en él.
// Son la base para comportamientos de NPC, enemigos y tráfico: sirven en cualquier elemento, no en un tipo solo.
// - Un golpe avisa a los dos lados: al golpeado ("Al recibir un golpe") y a quien espera "El jugador golpea algo".
// - Los disparadores entregan sus datos por cable: qué se golpeó, quién fue, cuánto daño, con qué y dónde.
import * as THREE from 'three';

export const S_EVENTOS = {
  pega:       'El jugador golpea algo',
  golpe:      'Al recibir un golpe',
  oye:        'Oye un ruido',
  delante:    'Aparece algo delante',
  libre:      'El camino queda libre',
  ir_llega:   'Al llegar a donde iba',
  ir_no:      'No puede llegar',
  ruta_punto: 'Al llegar a un punto de la ruta',
  ruta_fin:   'Al terminar la ruta',
};
export const COMO = [['', 'de cualquier forma'], ['golpe', 'a mano o con arma'], ['disparo', 'con un disparo'], ['lanzado', 'lanzándole algo'], ['explosion', 'con una explosión']];
/** campos de cada disparador: [clave, etiqueta, valor inicial] */
export const S_CAMPOS = {
  pega: [['value', 'a qué', ''], ['como', 'cómo', '']],
  golpe: [['value', 'de quién', ''], ['como', 'cómo', '']],
  oye: [['value', 'a menos de (m)', '12']],
  delante: [['value', 'a menos de (m)', '4'], ['que', 'qué cosa', '']],
  libre: [['value', 'por (m)', '4'], ['que', 'sin', '']],
};
/** campos que se eligen en una lista de objetos y etiquetas (vacío = cualquiera) */
export const S_QUIEN = { pega: 'value', golpe: 'value', delante: 'que', libre: 'que' };
const _nada = new THREE.Vector3();
const dato = (lee, campo, def) => (P, g) => lee(P, g)?.[campo] ?? def;
const pega = (P) => P._pega, golpe = (P, g) => g.userData.golpe, ruido = (P, g) => g.userData.ruido, frente = (P, g) => g.userData.frente, viaje = (P, g) => g.userData.viaje;
/** datos que entrega cada disparador: nombre → [tipo, cómo se lee] */
export const S_DATOS = {
  pega: { 'Golpeado': ['obj', dato(pega, 'que', null)], 'Daño': ['num', dato(pega, 'dano', 0)], 'Con qué': ['text', dato(pega, 'arma', '')], 'Dónde': ['vec', dato(pega, 'punto', _nada)] },
  golpe: { 'Quién': ['obj', dato(golpe, 'de', null)], 'Daño': ['num', dato(golpe, 'dano', 0)], 'Con qué': ['text', dato(golpe, 'arma', '')], 'Dónde': ['vec', dato(golpe, 'punto', _nada)] },
  oye: { 'Quién': ['obj', dato(ruido, 'de', null)], 'Dónde': ['vec', dato(ruido, 'punto', _nada)] },
  ir_llega: { 'A dónde': ['obj', dato(viaje, 'a', null)], 'Punto': ['vec', dato(viaje, 'punto', _nada)] },
  ir_no: { 'A dónde': ['obj', dato(viaje, 'a', null)], 'Punto': ['vec', dato(viaje, 'punto', _nada)] },
  delante: { 'Qué': ['obj', dato(frente, 'que', null)], 'Metros': ['num', dato(frente, 'metros', 0)] },
};
export const S_ACCIONES = {
  golpear:     { label: 'Dar un golpe a', target: true, params: ['dano'], help: 'Activa "Al recibir un golpe" en el objetivo. Al jugador y a los enemigos les quita vida.' },
  ruido:       { label: 'Hacer ruido', target: true, params: ['alcance'], help: 'No suena: avisa a quien espera "Oye un ruido".' },
  ir_a:        { label: 'Ir a', target: true, params: ['lugar', 'velocidad', 'llega'], help: 'Camina hasta un objeto, el jugador o un punto (por cable), rodeando paredes y muebles. Avisa con "Al llegar a donde iba" o "No puede llegar".' },
  ruta:        { label: 'Seguir una ruta', target: true, params: ['puntos', 'velocidad', 'modo'], help: 'Pasa por los objetos de esa etiqueta en orden de nombre. Con un solo punto, va hasta ahí.' },
  ruta_parar:  { label: 'Detenerse en el camino', target: true },
  ruta_seguir: { label: 'Continuar el camino', target: true },
};
export const RUTA_MODOS = [['vuelta', 'dar vueltas'], ['ida', 'ir y volver'], ['una', 'una sola vez']];
export const S_ETIQUETA = { dano: 'daño', alcance: 'se oye a (m)', puntos: 'puntos', velocidad: 'velocidad (m/s)', modo: 'modo', lugar: 'a dónde', llega: 'se detiene a (m)' };
export const S_INICIAL = { golpear: { dano: '1' }, ruido: { alcance: '12' }, ruta: { velocidad: '1.3', modo: 'vuelta' }, ir_a: { velocidad: '1.5', llega: '1' } };
