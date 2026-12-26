// Lienzos de "Camanchaca · la noche larga": menú, objetivo, pausa, muerte y final.
import { defaultElement } from '../../js/ui/model.js';
const A = (x0, y0, x1 = x0, y1 = y0) => ({ min: [x0, y0], max: [x1, y1] });
const T = (value, o = {}) => ({ value, font: 'Georgia, serif', ...o });
const boton = (txt, actions, parent, w = 210, name = txt, anim) => defaultElement('boton', { name, parent, size: [w, 40], style: { fill: '#16242e', alpha: 0.94, radius: 2, border: 1, borderColor: '#6f93a6', block: true },
  text: T(txt, { size: 18, color: '#d7e6ee' }), button: { normal: '#16242e', hover: '#24404f', pressed: '#0d1820', press: 0.97, sound: 'interruptor', actions }, ...(anim ? { anim } : {}) });
const base = { ref: [640, 360], match: 1, mode: 'escalar', pixel: false, font: 'NextcoPixel' };

export function menuUI(nivel) {
  const el = [defaultElement('panel', { name: 'Velo', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#05090d', alpha: 0.6, fill2: '#0d1820', gradAngle: 90, radius: 0 } }),
    defaultElement('texto', { name: 'Título', anchor: A(0.5, 0.74), size: [600, 86], text: T('CAMANCHACA', { size: 60, color: '#d7e6ee', color2: '#7fa6bb', outline: 1, outlineColor: '#000000', shadow: 6, glow: 10, glowColor: '#28506b' }), anim: { enter: 'aparecer', dur: 1.4 } }),
    defaultElement('texto', { name: 'Subtítulo', anchor: A(0.5, 0.6), size: [600, 30], text: T('la noche larga · demo de Nextco Engine', { size: 17, color: '#93adbd' }), anim: { enter: 'aparecer', dur: 1.6, delay: 0.6 } })];
  const col = defaultElement('grupo', { name: 'Botones', anchor: A(0.5, 0.5), pivot: [0.5, 1], size: [240, 150], layout: { mode: 'vertical', gap: 9, pad: 0, align: 'stretch' } }); el.push(col);
  const an = (delay) => ({ enter: 'aparecer', dur: 0.5, delay });
  el.push(boton('Empezar la noche', [{ do: 'escena', p: { escena: nivel } }], col.id, 240, undefined, an(1)), boton('Continuar', [{ do: 'cargar_partida', p: {} }], col.id, 240, undefined, an(1.15)), boton('Cómo se juega', [{ do: 'alternar', p: { elemento: 'Ayuda' } }], col.id, 240, undefined, an(1.3)));
  const ay = defaultElement('panel', { name: 'Ayuda', show: 'oculto', anchor: A(0.5, 0.5), size: [470, 226], style: { fill: '#0b141a', alpha: 0.97, radius: 2, border: 1, borderColor: '#6f93a6' }, layout: { mode: 'vertical', gap: 8, pad: 16, align: 'stretch' }, anim: { enter: 'zoom', dur: 0.25 } });
  el.push(ay, defaultElement('texto', { name: 'Ayuda cuerpo', parent: ay.id, size: [430, 136], text: T('La cámara es fija: caminas y el plano cambia solo.<br><color=#9fd8f0>Disparar</color> ataca con lo que lleves y apunta hacia el enemigo que tengas al frente.<br><color=#9fd8f0>Usar</color> abre puertas, toma objetos y guarda en el libro de huéspedes.<br>Las balas son pocas: a veces conviene pasar de largo.', { size: 14, align: 'left', valign: 'top', color: '#b9ccd8', lineH: 1.4 }) }), boton('Entendido', [{ do: 'ocultar', p: { elemento: 'Ayuda' } }], ay.id));
  return { ...base, menuCam: 'paneo', elements: el, hud: { show: { salud: false, info: false, arma: false, efectos: false, notas: false, mira: false, ar: false, borde: false, guantes: false, controles: false } } };
}
export function nivelUI() {
  const el = [];
  const marco = defaultElement('panel', { name: 'Objetivo', show: 'jugando', anchor: A(0.5, 1), pivot: [0.5, 1], pos: [10, -10], size: [290, 26], style: { fill: '#07121a', alpha: 0.6, radius: 2, border: 1, borderColor: '#4d7488' } });
  el.push(marco, defaultElement('texto', { name: 'Objetivo texto', parent: marco.id, anchor: A(0, 0.5), pivot: [0, 0.5], pos: [9, 0], size: [274, 20], text: T('{var:objetivo}', { size: 12, align: 'left', color: '#cfe4ef' }) }));
  const caja = (show, titulo, color, botones, extra = {}) => {
    const velo = defaultElement('panel', { name: titulo + ' · velo', show, anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#02070a', alpha: 0.66, frost: show === 'pausa' ? 4 : 0, radius: 0 }, ...extra });
    const c = defaultElement('panel', { name: titulo + ' · caja', parent: velo.id, size: [300, 66 + botones.length * 49], style: { fill: '#0b141a', alpha: 0.96, radius: 2, border: 1, borderColor: '#6f93a6' }, layout: { mode: 'vertical', gap: 9, pad: 15, align: 'stretch' } });
    el.push(velo, c, defaultElement('texto', { name: titulo + ' · título', parent: c.id, size: [270, 30], text: T(titulo, { size: 22, color }) }), ...botones.map(([t, a]) => boton(t, a, c.id, 210, titulo + ' · ' + t)));
  };
  caja('pausa', 'PAUSA', '#9fd8f0', [['Seguir', [{ do: 'continuar', p: {} }]], ['Cargar partida', [{ do: 'cargar_partida', p: {} }]], ['Volver al menú', [{ do: 'escena', p: { escena: 'Menú' } }]]]);
  caja('muerto', 'LA NOCHE TE ALCANZÓ', '#e0705a', [['Reintentar este lugar', [{ do: 'reiniciar', p: {} }]], ['Cargar partida', [{ do: 'cargar_partida', p: {} }]], ['Volver al menú', [{ do: 'escena', p: { escena: 'Menú' } }]]], { anim: { enter: 'aparecer', dur: 1 } });
  const v = defaultElement('panel', { name: 'Fin · velo', show: 'victoria', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#0b1a24', alpha: 0.6, fill2: '#000000', gradAngle: 90, radius: 0 }, anim: { enter: 'aparecer', dur: 1.2 } });
  el.push(v, defaultElement('texto', { name: 'Fin · texto', parent: v.id, anchor: A(0.5, 0.58), size: [520, 110], text: T('El barco vira a tiempo.<br><size=65%>Punta Ánimas vuelve a tener faro.</size>', { size: 30, color: '#dcebf3', lineH: 1.5, glow: 8, glowColor: '#3a7fa8' }), anim: { enter: 'aparecer', dur: 1.6, delay: 0.5 } }));
  const bf = boton('Volver al menú', [{ do: 'escena', p: { escena: 'Menú' } }], v.id, 210, 'Fin · menú'); bf.anchor = A(0.5, 0.26); el.push(bf);
  return { ...base, elements: el, hud: { color: '#cfe4ef', glow: '#3a7fa8', bar: '#9fd8f0', mira: 'punto', miraColor: '#9fd8f0', scale: 1, opacity: 1, tilt: 1, controls: 1, show: { salud: true, info: false, arma: true, efectos: true, notas: true, mira: false, ar: true, borde: true, guantes: false, controles: true } } };
}
