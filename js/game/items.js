// Catálogo de objetos recogibles: categorías, usos y sus iconos pixel art (dibujados por código, 24×24)
import * as THREE from 'three';

export const CATEGORIES = {
  arma:       { label: 'Arma',        color: '#ff6a5a', icon: '⚔' },
  powerup:    { label: 'Potenciador', color: '#5affc8', icon: '★' },
  consumible: { label: 'Consumible',  color: '#8aff6a', icon: '♥' },
  llave:      { label: 'Llave',       color: '#ffd24a', icon: '⚿' },
  arrojadizo: { label: 'Arrojadizo',  color: '#ffa04a', icon: '➶' },
  curiosidad: { label: 'Curiosidad',  color: '#b8a8ff', icon: '?' },
  municion:   { label: 'Munición',    color: '#e0e0e0', icon: '▮' },
};

// fueraMapa: no aparece repartido al azar por la ciudad (solo donde lo pongas)
// use: equip | heal | stamina | buff | key | throw | toggle | random | examine | sound | ammo
export const ITEMS = {
  // ---- armas cortopunzantes y contundentes ----
  cuchillo:      { name: 'Cuchillo', cat: 'arma', use: 'equip', w: { dmg: 1, range: 1.6, cd: 0.32, anim: 'stab' }, desc: 'Rápido y silencioso. Estocadas cortas.' },
  navaja:        { name: 'Navaja', cat: 'arma', use: 'equip', w: { dmg: 0.8, range: 1.5, cd: 0.26, anim: 'stab' }, desc: 'Pequeña pero veloz.' },
  destornillador:{ name: 'Destornillador', cat: 'arma', use: 'equip', w: { dmg: 0.9, range: 1.5, cd: 0.3, anim: 'stab' }, desc: 'Herramienta… y algo más.' },
  machete:       { name: 'Machete', cat: 'arma', use: 'equip', w: { dmg: 1.6, range: 2.1, cd: 0.48, anim: 'slash' }, desc: 'Cortes amplios de lado a lado.' },
  katana:        { name: 'Katana', cat: 'arma', use: 'equip', w: { dmg: 2.2, range: 2.4, cd: 0.5, anim: 'slash' }, desc: 'Hoja larga y elegante. Gran alcance.' },
  hacha:         { name: 'Hacha', cat: 'arma', use: 'equip', w: { dmg: 2.8, range: 2.0, cd: 0.8, anim: 'smash' }, desc: 'Lenta, pero parte casi todo.' },
  tubo:          { name: 'Tubo de metal', cat: 'arma', use: 'equip', w: { dmg: 1.3, range: 2.0, cd: 0.55, anim: 'smash', knock: 3 }, desc: 'Contundente. Empuja a los enemigos.' },
  bate:          { name: 'Bate', cat: 'arma', use: 'equip', w: { dmg: 1.5, range: 2.2, cd: 0.6, anim: 'slash', knock: 5 }, desc: 'Golpes con mucho empuje.' },
  martillo:      { name: 'Martillo', cat: 'arma', use: 'equip', w: { dmg: 2, range: 1.7, cd: 0.62, anim: 'smash' }, desc: 'Golpe seco hacia abajo.' },
  llave_inglesa: { name: 'Llave inglesa', cat: 'arma', use: 'equip', w: { dmg: 1.4, range: 1.8, cd: 0.5, anim: 'smash' }, desc: 'Pesada en la punta.' },
  escopeta:      { name: 'Escopeta', cat: 'arma', use: 'equip', w: { dmg: 3, range: 40, cd: 0.75, anim: 'shoot', ammo: 'cartuchos' }, desc: 'Necesita cartuchos. Muy ruidosa.' },
  pistola:       { name: 'Pistola', fueraMapa: true, cat: 'arma', use: 'equip', w: { dmg: 1, range: 40, cd: 0.5, anim: 'shoot', ammo: 'balas', tiro: 1 }, desc: 'Necesita balas. Cada tiro cuenta.' },
  recortada:     { name: 'Escopeta recortada', fueraMapa: true, cat: 'arma', use: 'equip', w: { dmg: 4, range: 40, cd: 1.0, anim: 'shoot', ammo: 'cartuchos', tiro: 4 }, desc: 'Golpea como cuatro tiros de pistola.' },
  // ---- potenciadores (temporales) ----
  botas:         { name: 'Botas veloces', cat: 'powerup', use: 'buff', fx: { effect: 'velocidad', mult: 1.45, dur: 30 }, desc: '+45% de velocidad por 30 s.' },
  resorte:       { name: 'Resorte', cat: 'powerup', use: 'buff', fx: { effect: 'salto', mult: 1.5, dur: 30 }, desc: 'Saltos 50% más altos por 30 s.' },
  pluma:         { name: 'Pluma', cat: 'powerup', use: 'buff', fx: { effect: 'gravedad', mult: 0.45, dur: 20 }, desc: 'Gravedad baja por 20 s.' },
  escudo:        { name: 'Escudo', cat: 'powerup', use: 'buff', fx: { effect: 'escudo', mult: 0.35, dur: 25 }, desc: 'Recibes 65% menos daño por 25 s.' },
  furia:         { name: 'Furia', cat: 'powerup', use: 'buff', fx: { effect: 'fuerza', mult: 2, dur: 20 }, desc: 'Doble daño cuerpo a cuerpo por 20 s.' },
  sombra:        { name: 'Capa de sombra', cat: 'powerup', use: 'buff', fx: { effect: 'sigilo', mult: 1, dur: 15 }, desc: 'Los enemigos no te ven por 15 s.' },
  reloj_arena:   { name: 'Reloj de arena', cat: 'powerup', use: 'buff', fx: { effect: 'lentitud', mult: 0.35, dur: 12 }, desc: 'Los enemigos se mueven lento por 12 s.' },
  pulmon:        { name: 'Pulmón de acero', cat: 'powerup', use: 'buff', fx: { effect: 'estamina', mult: 1, dur: 25 }, desc: 'Estamina infinita por 25 s.' },
  iman:          { name: 'Imán', cat: 'powerup', use: 'buff', fx: { effect: 'iman', mult: 1, dur: 30 }, desc: 'Atrae objetos cercanos por 30 s.' },
  vision:        { name: 'Lente nocturno', cat: 'powerup', use: 'buff', fx: { effect: 'vision', mult: 1, dur: 40 }, desc: 'Visión nocturna por 40 s.' },
  // ---- consumibles ----
  botiquin_obj:  { name: 'Botiquín', cat: 'consumible', use: 'heal', hp: 40, stack: 3, desc: 'Recupera 40 de salud.' },
  venda:         { name: 'Venda', cat: 'consumible', use: 'heal', hp: 15, stack: 5, desc: 'Recupera 15 de salud.' },
  pastillas:     { name: 'Pastillas', cat: 'consumible', use: 'heal', hp: 25, stack: 4, desc: 'Recupera 25 de salud.' },
  manzana:       { name: 'Manzana', cat: 'consumible', use: 'heal', hp: 10, stack: 5, desc: 'Crujiente. +10 de salud.' },
  lata_comida:   { name: 'Lata de comida', cat: 'consumible', use: 'heal', hp: 20, stack: 3, desc: 'Fría, pero sirve. +20 de salud.' },
  boldo:         { name: 'Hojas de boldo', fueraMapa: true, cat: 'consumible', use: 'heal', hp: 30, stack: 3, desc: 'Remedio de la costa. +30 de salud.' },
  energetica:    { name: 'Bebida energética', cat: 'consumible', use: 'stamina', amount: 100, stack: 3, desc: 'Llena la estamina al instante.' },
  // ---- llaves ----
  llave_dorada:  { name: 'Llave dorada', cat: 'llave', use: 'key', varName: 'llaves', desc: 'Abre la puerta de la salida.' },
  llave_roja:    { name: 'Llave roja', cat: 'llave', use: 'key', varName: 'llave_roja', desc: 'Abre puertas rojas.' },
  llave_azul:    { name: 'Llave azul', cat: 'llave', use: 'key', varName: 'llave_azul', desc: 'Abre puertas azules.' },
  tarjeta:       { name: 'Tarjeta de acceso', cat: 'llave', use: 'key', varName: 'tarjeta', desc: 'Banda magnética gastada.' },
  fusible:       { name: 'Fusible', cat: 'llave', use: 'key', desc: 'Para un generador.' },
  // ---- arrojadizos ----
  botella:       { name: 'Botella', cat: 'arrojadizo', use: 'throw', th: { kind: 'botella', dmg: 0.6 }, stack: 4, desc: 'Lánzala: se rompe y distrae.' },
  petardo:       { name: 'Petardo', cat: 'arrojadizo', use: 'throw', th: { kind: 'petardo', dmg: 3, radius: 3.5 }, stack: 5, desc: 'Explota al caer.' },
  bengala:       { name: 'Bengala', cat: 'arrojadizo', use: 'throw', th: { kind: 'bengala', dmg: 0 }, stack: 4, desc: 'Ilumina la zona por 20 s.' },
  lata:          { name: 'Lata vacía', cat: 'arrojadizo', use: 'throw', th: { kind: 'lata', dmg: 0.3 }, stack: 6, desc: 'Hace ruido al caer.' },
  // ---- curiosidades (interactuables) ----
  moneda:        { name: 'Moneda', cat: 'curiosidad', use: 'random', msgs: ['Cara.', 'Sello.'], snd: 'pickup', stack: 9, desc: 'Lánzala al aire.' },
  dado:          { name: 'Dado', cat: 'curiosidad', use: 'random', msgs: ['Sale 1.', 'Sale 2.', 'Sale 3.', 'Sale 4.', 'Sale 5.', '¡Sale 6!'], snd: 'interruptor', desc: 'La suerte decide.' },
  linterna:      { name: 'Linterna', cat: 'curiosidad', use: 'toggle', desc: 'Enciende o apaga la luz.' },
  radio:         { name: 'Radio', cat: 'curiosidad', use: 'sound', snd: 'zumbido', msgs: ['…ksshh… ¿alguien me oye?…', '…estática…', '…volvieron a abrir la puerta norte…'], desc: 'Capta transmisiones extrañas.' },
  libro:         { name: 'Libro viejo', cat: 'curiosidad', use: 'examine', text: '“Los guantes blancos no se ensucian. Eso es lo que más miedo da.”', desc: 'Páginas amarillentas.' },
  foto:          { name: 'Fotografía', cat: 'curiosidad', use: 'examine', text: 'Una familia frente a esta misma estructura. Alguien rayó una cara.', desc: 'Está húmeda.' },
  patito:        { name: 'Patito de goma', cat: 'curiosidad', use: 'sound', snd: 'pickup', msgs: ['¡Cuac!'], desc: 'Nadie sabe por qué está aquí.' },
  calavera:      { name: 'Calavera', cat: 'curiosidad', use: 'examine', text: 'Ser o no ser… Tiene marcas de dientes.', desc: 'Mejor no preguntar.' },
  brujula:       { name: 'Brújula', cat: 'curiosidad', use: 'compass', desc: 'Indica hacia dónde miras.' },
  gema:          { name: 'Gema', cat: 'curiosidad', use: 'examine', text: 'Brilla con luz propia. Vale una fortuna… en otro mundo.', stack: 9, desc: 'Coleccionable.' },
  walkie:        { name: 'Walkie-talkie', cat: 'curiosidad', use: 'sound', snd: 'interruptor', msgs: ['“Te estamos viendo.”', '“No toques la gema.”', '“Cambio y fuera.”'], desc: 'Alguien responde a veces.' },
  cubo:          { name: 'Cubo de colores', cat: 'curiosidad', use: 'random', msgs: ['Lo giras un rato… sin éxito.', '¡Una cara completa!', 'Peor que antes.'], snd: 'interruptor', desc: 'Rompecabezas de bolsillo.' },
  // ---- munición ----
  cartuchos:     { name: 'Cartuchos', cat: 'municion', use: 'ammo', stack: 40, desc: 'Munición para la escopeta.' },
  balas:         { name: 'Balas', fueraMapa: true, cat: 'municion', use: 'ammo', stack: 60, desc: 'Munición para la pistola.' },
};
export const ITEM_IDS = Object.keys(ITEMS);
export const itemDef = (id) => ITEMS[id] || null;
export const stackOf = (id) => ITEMS[id]?.stack || (ITEMS[id]?.cat === 'municion' ? 40 : 1);

// ---------------- iconos pixel art ----------------
const S = 24;
function px(c, col, ...pts) { c.fillStyle = col; for (let i = 0; i < pts.length; i += 4) c.fillRect(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]); }
function circ(c, x, y, r, col) { c.fillStyle = col; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + r * 0.6) c.fillRect(x + i, y + j, 1, 1); }
function line(c, x0, y0, x1, y1, col, w = 1) {
  c.fillStyle = col; const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; c.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), w, w); }
}
const blade = '#d8e0ea', steel = '#9aa4b0', dark = '#3a3f48', wood = '#8a5a2a', wood2 = '#b07a3a', gold = '#ffd24a', red = '#e03a30';
const PAINT = {
  cuchillo: c => { line(c, 6, 18, 15, 9, blade, 2); line(c, 7, 18, 15, 10, steel); px(c, dark, 4, 18, 4, 2); line(c, 2, 22, 6, 18, wood, 2); },
  navaja: c => { line(c, 8, 16, 14, 10, blade, 2); px(c, red, 4, 16, 6, 3); px(c, '#ffffff', 6, 17, 1, 1); },
  destornillador: c => { line(c, 10, 13, 18, 5, steel); px(c, red, 4, 15, 6, 6); px(c, '#ff8a80', 5, 16, 2, 4); },
  machete: c => { line(c, 6, 17, 19, 4, blade, 3); line(c, 8, 17, 20, 5, steel); px(c, dark, 4, 17, 4, 3); line(c, 1, 22, 5, 18, '#222', 2); },
  katana: c => { line(c, 6, 17, 21, 2, blade, 2); px(c, gold, 5, 15, 4, 4); line(c, 1, 22, 5, 18, '#2a2a5a', 2); px(c, '#ffffff', 2, 20, 1, 1); },
  hacha: c => { line(c, 5, 21, 15, 5, wood, 2); px(c, steel, 13, 3, 7, 7); px(c, blade, 18, 3, 2, 7); px(c, dark, 13, 3, 2, 2); },
  tubo: c => { line(c, 4, 20, 19, 5, steel, 3); line(c, 4, 19, 19, 4, '#c8d0d8'); px(c, dark, 17, 3, 4, 4); },
  bate: c => { line(c, 4, 21, 18, 6, wood2, 2); line(c, 12, 12, 19, 5, wood2, 4); px(c, '#222', 3, 20, 3, 3); },
  martillo: c => { line(c, 7, 21, 13, 8, wood, 2); px(c, steel, 8, 4, 11, 5); px(c, dark, 8, 8, 11, 1); },
  llave_inglesa: c => { line(c, 6, 19, 15, 9, steel, 3); circ(c, 16, 7, 4, steel); px(c, '#00000000'); c.clearRect(15, 3, 3, 4); },
  escopeta: c => { px(c, dark, 3, 9, 15, 3); px(c, steel, 3, 9, 15, 1); px(c, wood, 15, 11, 7, 4); px(c, wood2, 16, 11, 5, 2); px(c, dark, 12, 12, 2, 4); },
  pistola: c => { px(c, dark, 4, 7, 16, 5); px(c, steel, 4, 7, 16, 1); px(c, '#4a3426', 4, 12, 5, 8); px(c, dark, 10, 12, 3, 3); },
  recortada: c => { px(c, dark, 3, 9, 13, 4); px(c, steel, 3, 9, 13, 1); px(c, wood, 15, 10, 6, 4); px(c, wood, 18, 13, 3, 5); px(c, dark, 13, 13, 2, 3); },
  boldo: c => { line(c, 12, 21, 12, 8, '#5a7a3a', 1); circ(c, 8, 9, 3, '#4f8a4a'); circ(c, 16, 9, 3, '#5f9a55'); circ(c, 12, 5, 3, '#6fae62'); circ(c, 9, 15, 2, '#4f8a4a'); circ(c, 15, 15, 2, '#5f9a55'); },
  fusible: c => { px(c, steel, 5, 9, 4, 7, 15, 9, 4, 7); px(c, '#cfe6f0', 9, 10, 6, 5); line(c, 9, 12, 14, 12, '#d96a2b'); },
  balas: c => { for (let i = 0; i < 4; i++) { px(c, gold, 4 + i * 4, 10, 3, 9); px(c, wood2, 4 + i * 4, 6, 3, 4); } },
  botas: c => { px(c, '#3a7aff', 6, 6, 6, 10); px(c, '#3a7aff', 6, 14, 12, 5); px(c, '#ffffff', 6, 18, 12, 2); px(c, '#9cc8ff', 7, 7, 2, 7); line(c, 1, 10, 4, 10, '#5affc8'); line(c, 2, 14, 4, 14, '#5affc8'); },
  resorte: c => { for (let i = 0; i < 6; i++) line(c, 6, 5 + i * 3, 18, 6 + i * 3, i % 2 ? steel : blade, 2); px(c, red, 5, 20, 14, 2); },
  pluma: c => { line(c, 6, 20, 17, 4, '#ffffff', 2); for (let i = 0; i < 7; i++) line(c, 9 + i, 16 - i * 2, 14 + i, 17 - i * 2, '#dff6ff'); line(c, 5, 21, 7, 19, '#888'); },
  escudo: c => { px(c, '#3a8aff', 5, 4, 14, 10); for (let j = 0; j < 7; j++) px(c, '#3a8aff', 6 + j, 14 + j, 12 - j * 2, 1); px(c, '#ffffff', 11, 6, 2, 12); px(c, '#ffffff', 7, 9, 10, 2); },
  furia: c => { circ(c, 12, 12, 8, red); px(c, '#ffd24a', 8, 8, 3, 2, 13, 8, 3, 2); px(c, '#400', 8, 15, 8, 2); px(c, '#fff', 9, 15, 1, 1, 14, 15, 1, 1); },
  sombra: c => { for (let j = 0; j < 16; j++) px(c, j < 3 ? '#2a2040' : '#3a2a60', 12 - Math.min(j, 8) / 1.2, 4 + j, Math.min(j, 8) * 1.6 + 2, 1); circ(c, 12, 6, 3, '#2a2040'); px(c, '#5affc8', 10, 6, 1, 1, 13, 6, 1, 1); },
  reloj_arena: c => { px(c, wood, 5, 3, 14, 2, 5, 19, 14, 2); for (let j = 0; j < 7; j++) { px(c, '#dff6ff', 7 + j, 5 + j, 10 - j * 2, 1); px(c, '#dff6ff', 7 + j, 18 - j, 10 - j * 2, 1); } px(c, gold, 9, 15, 6, 3, 11, 12, 2, 3); },
  pulmon: c => { circ(c, 8, 12, 5, '#9aa4b0'); circ(c, 16, 12, 5, '#9aa4b0'); px(c, steel, 11, 3, 2, 8); px(c, '#5affc8', 6, 10, 2, 4, 16, 10, 2, 4); },
  iman: c => { px(c, red, 4, 4, 5, 12, 15, 4, 5, 12); px(c, red, 4, 14, 16, 5); c.clearRect(9, 4, 6, 10); px(c, '#ffffff', 4, 4, 5, 3, 15, 4, 5, 3); },
  vision: c => { circ(c, 7, 12, 5, dark); circ(c, 17, 12, 5, dark); circ(c, 7, 12, 3, '#3aff6a'); circ(c, 17, 12, 3, '#3aff6a'); px(c, dark, 11, 11, 2, 2); px(c, '#caffd0', 6, 10, 1, 1, 16, 10, 1, 1); },
  botiquin_obj: c => { px(c, '#eeeeee', 3, 7, 18, 13); px(c, '#aaaaaa', 3, 18, 18, 2); px(c, red, 10, 9, 4, 9, 7, 12, 10, 3); px(c, '#888', 9, 4, 6, 3); },
  venda: c => { circ(c, 12, 12, 8, '#f0e8d8'); circ(c, 12, 12, 3, '#c8b8a0'); px(c, '#ffffff', 17, 12, 6, 3); px(c, red, 18, 13, 2, 1); },
  pastillas: c => { px(c, '#ff8a3a', 7, 5, 10, 15); px(c, '#ffffff', 6, 4, 12, 3); px(c, '#ffd0a0', 8, 8, 2, 10); px(c, '#ffffff', 9, 12, 6, 3); },
  manzana: c => { circ(c, 12, 13, 7, red); px(c, '#ff8a80', 8, 10, 2, 3); px(c, wood, 12, 3, 2, 4); px(c, '#4aba3a', 14, 3, 4, 3); },
  lata_comida: c => { px(c, steel, 5, 6, 14, 14); px(c, '#e0a020', 5, 9, 14, 8); px(c, '#ffffff', 8, 11, 8, 3); px(c, blade, 5, 5, 14, 2); },
  energetica: c => { px(c, '#2a2a2a', 8, 3, 8, 18); px(c, '#5affc8', 8, 9, 8, 7); line(c, 13, 9, 10, 13, '#ffff60', 1); line(c, 10, 13, 13, 13, '#ffff60'); line(c, 13, 13, 10, 16, '#ffff60'); px(c, steel, 9, 2, 6, 2); },
  llave_dorada: c => { circ(c, 7, 12, 4, gold); c.clearRect(6, 11, 2, 2); px(c, gold, 10, 11, 11, 2, 17, 13, 2, 3, 20, 13, 1, 3); },
  llave_roja: c => { circ(c, 7, 12, 4, red); c.clearRect(6, 11, 2, 2); px(c, red, 10, 11, 11, 2, 17, 13, 2, 3, 20, 13, 1, 3); },
  llave_azul: c => { circ(c, 7, 12, 4, '#3a8aff'); c.clearRect(6, 11, 2, 2); px(c, '#3a8aff', 10, 11, 11, 2, 17, 13, 2, 3, 20, 13, 1, 3); },
  tarjeta: c => { px(c, '#e8e8f0', 3, 6, 18, 12); px(c, '#222', 3, 9, 18, 3); px(c, gold, 5, 13, 4, 3); px(c, '#3a8aff', 12, 14, 7, 1); },
  botella: c => { px(c, '#3aa05a', 9, 9, 6, 12); px(c, '#3aa05a', 10, 4, 4, 5); px(c, '#9affb0', 10, 11, 1, 7); px(c, wood, 10, 2, 4, 2); },
  petardo: c => { px(c, red, 6, 8, 12, 12); px(c, '#ffd24a', 6, 12, 12, 2); line(c, 12, 8, 15, 3, '#888'); px(c, '#ffd24a', 15, 2, 2, 2); px(c, '#ff8a3a', 16, 1, 1, 1); },
  bengala: c => { line(c, 6, 20, 15, 7, red, 3); circ(c, 16, 6, 3, '#ffffa0'); px(c, '#ff5030', 17, 3, 3, 2); },
  lata: c => { px(c, steel, 7, 6, 10, 14); px(c, '#3a8aff', 7, 9, 10, 7); px(c, blade, 7, 5, 10, 2); px(c, '#ffffff', 9, 11, 2, 3); },
  moneda: c => { circ(c, 12, 12, 8, '#b8860b'); circ(c, 12, 12, 6, gold); px(c, '#b8860b', 11, 8, 2, 8); },
  dado: c => { px(c, '#ffffff', 5, 5, 14, 14); px(c, '#ccc', 5, 17, 14, 2); px(c, '#222', 7, 7, 2, 2, 15, 7, 2, 2, 11, 11, 2, 2, 7, 15, 2, 2, 15, 15, 2, 2); },
  linterna: c => { px(c, dark, 4, 9, 11, 6); px(c, steel, 14, 7, 4, 10); px(c, '#ffffa0', 18, 8, 2, 8); px(c, red, 7, 10, 2, 1); },
  radio: c => { px(c, '#5a4a3a', 3, 8, 18, 12); circ(c, 8, 14, 3, '#2a2a2a'); px(c, '#ffd24a', 13, 11, 6, 2); px(c, '#ccc', 13, 15, 6, 1, 13, 17, 6, 1); line(c, 15, 8, 19, 2, steel); },
  libro: c => { px(c, '#7a2a2a', 4, 4, 16, 17); px(c, '#f0e8d8', 6, 5, 13, 15); px(c, '#7a2a2a', 4, 4, 3, 17); px(c, gold, 10, 9, 6, 1, 10, 12, 6, 1); },
  foto: c => { px(c, '#ffffff', 3, 4, 18, 16); px(c, '#6a8aa0', 5, 6, 14, 10); circ(c, 9, 11, 2, '#f0d0b0'); circ(c, 15, 11, 2, '#f0d0b0'); line(c, 13, 9, 17, 13, '#222'); },
  patito: c => { circ(c, 11, 15, 6, '#ffd800'); circ(c, 15, 8, 4, '#ffd800'); px(c, '#ff8a00', 18, 8, 4, 2); px(c, '#222', 16, 7, 1, 1); },
  calavera: c => { circ(c, 12, 10, 7, '#f0ece0'); px(c, '#f0ece0', 8, 15, 8, 4); px(c, '#222', 8, 9, 3, 3, 13, 9, 3, 3, 11, 13, 2, 2); px(c, '#222', 9, 18, 1, 1, 11, 18, 1, 1, 13, 18, 1, 1); },
  brujula: c => { circ(c, 12, 12, 8, '#b8860b'); circ(c, 12, 12, 6, '#f0ece0'); line(c, 12, 7, 12, 12, red, 2); line(c, 12, 12, 12, 17, '#222', 2); },
  gema: c => { for (let j = 0; j < 6; j++) px(c, '#3affd0', 12 - j - 2, 4 + j, (j + 2) * 2, 1); for (let j = 0; j < 9; j++) px(c, '#20b090', 4 + j, 10 + j, 16 - j * 2, 1); px(c, '#caffff', 9, 6, 2, 2); },
  walkie: c => { px(c, '#2a2a2a', 7, 6, 10, 16); px(c, '#5affc8', 9, 8, 6, 4); px(c, '#555', 9, 14, 6, 6); line(c, 9, 6, 9, 1, '#2a2a2a', 2); },
  cubo: c => { const cols = [red, '#3a8aff', gold, '#4aba3a', '#ffffff', '#ff8a3a']; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) px(c, cols[(i + j * 2) % 6], 5 + i * 5, 5 + j * 5, 4, 4); },
  cartuchos: c => { for (let i = 0; i < 3; i++) { px(c, red, 5 + i * 5, 7, 4, 10); px(c, gold, 5 + i * 5, 15, 4, 4); px(c, '#ff8a80', 6 + i * 5, 8, 1, 6); } },
};

const iconCache = new Map(), texCache = new Map();
// canvas 24×24 con contorno oscuro automático (look pixel art)
export function itemIconCanvas(id) {
  if (iconCache.has(id)) return iconCache.get(id);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  (PAINT[id] || ((x) => px(x, '#ff00ff', 6, 6, 12, 12)))(c);
  const img = c.getImageData(0, 0, S, S), d = img.data, out = new Uint8ClampedArray(d);
  const a = (x, y) => (x < 0 || y < 0 || x >= S || y >= S) ? 0 : d[(y * S + x) * 4 + 3];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    if (d[i + 3] > 0) continue;
    if (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1)) { out[i] = 12; out[i + 1] = 14; out[i + 2] = 20; out[i + 3] = 255; }
  }
  c.putImageData(new ImageData(out, S, S), 0, 0);
  iconCache.set(id, cv);
  return cv;
}
export function itemIconURL(id) { const cv = itemIconCanvas(id); return cv._url || (cv._url = cv.toDataURL()); }
export function itemTexture(id) {
  if (texCache.has(id)) return texCache.get(id);
  const t = new THREE.CanvasTexture(itemIconCanvas(id));
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  texCache.set(id, t);
  return t;
}
