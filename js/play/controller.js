// Controlador del jugador: movimiento con peso e inercia (referencia: Lorn's Lure).
// Estados: suelo · aire · deslizar · escalar · trepar (subir un borde) · noclip
// Todo se configura en el componente "Jugador" del Spawn (Inspector).
import * as THREE from 'three';

export const CONTROLLER_DEFAULTS = {
  preset: 'inercia',
  speed: 5.2, sprint: 1.6, crouchSpeed: 0.5,
  accel: 6, decel: 4.5, airControl: 0.22, airDrag: 0.05,
  jump: 7.4, gravity: 22, fallGravity: 1.4, coyote: 0.14, jumpBuffer: 0.14,
  slide: true, slideBoost: 1.3, slideFriction: 1.1,
  mantle: true, mantleHeight: 1.35,
  climb: 'todo', climbSpeed: 2.6, climbCost: 22, wallJump: true,
  dash: true, dashForce: 9, dashCount: 1, doubleJump: false,
  fallDamage: true, fallSafe: 17,
  lookSmooth: 28, sens: 1, bob: 1, tilt: 1, fovKick: 10, weight: 1.3,
};

export const CONTROLLER_PRESETS = {
  clasico: { label: 'Clásico (DOOM)', speed: 7, sprint: 1.35, accel: 30, decel: 30, airControl: 1, jump: 6, fallGravity: 1, slide: false, mantle: false, climb: 'no', dash: false, doubleJump: false, fallDamage: false, lookSmooth: 0, bob: 0.6, tilt: 0.3, fovKick: 0, weight: 0.6 },
  agil: { label: 'Ágil (arcade)', speed: 6.2, sprint: 1.5, accel: 14, decel: 10, airControl: 0.6, jump: 7.2, fallGravity: 1.3, coyote: 0.16, jumpBuffer: 0.16, slide: true, slideBoost: 1.35, mantle: true, climb: 'no', dash: true, dashCount: 1, doubleJump: true, fallDamage: false, lookSmooth: 40, bob: 0.8, tilt: 1, fovKick: 9, weight: 0.9 },
  inercia: { label: 'Peso e inercia (tipo Lorn\'s Lure)' },
  realista: { label: 'Realista', speed: 4, sprint: 1.7, accel: 5, decel: 6, airControl: 0.1, jump: 5.5, fallGravity: 1.2, slide: false, mantle: true, mantleHeight: 1.1, climb: 'escalable', climbSpeed: 1.6, climbCost: 30, dash: false, fallDamage: true, fallSafe: 9, lookSmooth: 22, bob: 1.3, tilt: 1.2, fovKick: 4, weight: 1.6 },
};
export function controllerFromPreset(name) { return { ...CONTROLLER_DEFAULTS, ...(CONTROLLER_PRESETS[name] || {}), preset: name }; }
export const CONTROLLER_LABELS = {
  speed: 'Velocidad (m/s)', sprint: 'Sprint (×)', crouchSpeed: 'Agachado (×)', accel: 'Aceleración', decel: 'Frenado', airControl: 'Control en el aire',
  airDrag: 'Roce en el aire', jump: 'Fuerza de salto', gravity: 'Gravedad', fallGravity: 'Caída más pesada (×)', coyote: 'Tiempo coyote (s)',
  jumpBuffer: 'Memoria de salto (s)', slideBoost: 'Impulso al deslizar (×)', slideFriction: 'Roce al deslizar', mantleHeight: 'Altura para trepar (m)',
  climbSpeed: 'Velocidad al escalar', climbCost: 'Estamina al escalar (/s)', dashForce: 'Fuerza del dash', dashCount: 'Dashes en el aire',
  fallSafe: 'Caída segura (m/s)', lookSmooth: 'Suavizado de mirada (0 = directo)', sens: 'Sensibilidad', bob: 'Balanceo de cámara',
  tilt: 'Inclinación de cámara', fovKick: 'Efecto de velocidad (FOV)', weight: 'Peso (aterrizajes)',
};

const STAND = 1.7, CROUCH = 1.0, EYE_STAND = 1.58, EYE_CROUCH = 0.92, R = 0.35, STEP = 0.45;
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
const _v = new THREE.Vector3();

export function initController(P, cfg) {
  P.ctrl = { ...CONTROLLER_DEFAULTS, ...(cfg || {}) };
  P.moveState = 'suelo';
  P.coyote = 0; P.jumpBuf = 0; P.dashes = P.ctrl.dashCount; P.usedDouble = false;
  P.height = STAND; P.eyeOff = EYE_STAND; P.crouchWas = false; P.sprintOn = false;
  P.mantleT = null; P.wall = null; P.speedFx = 0; P.dashT = 0;
}

// busca una pared delante del jugador (devuelve caja, normal y altura de su borde superior)
function wallAhead(P, fx, fz, reach = 0.18) {
  let best = null;
  for (const b of P.colliders) {
    if (b.max.y <= P.pos.y + STEP || b.min.y >= P.pos.y + P.height) continue;
    const cx = Math.max(b.min.x, Math.min(P.pos.x, b.max.x)), cz = Math.max(b.min.z, Math.min(P.pos.z, b.max.z));
    const dx = P.pos.x - cx, dz = P.pos.z - cz, d = Math.hypot(dx, dz);
    if (d > R + reach || d < 1e-5) continue;
    const nx = dx / d, nz = dz / d;
    if (-(nx * fx + nz * fz) < 0.55) continue;      // la pared debe estar de frente
    if (!best || d < best.d) best = { b, nx, nz, d, top: b.max.y, cx, cz };
  }
  return best;
}
function canClimb(P, w) {
  const mode = P.ctrl.climb;
  if (mode === 'todo') return true;
  if (mode !== 'escalable') return false;
  const g = P.boxOwner?.get(w.b);
  return g?.userData.entity?.tag === 'Escalable';
}
// intenta subir a un borde: devuelve true si empezó la animación de trepar
function tryMantle(P, fx, fz) {
  const C = P.ctrl; if (!C.mantle) return false;
  const w = wallAhead(P, fx, fz, 0.3); if (!w) return false;
  // altura del borde en un punto un poco dentro de la superficie
  const px = w.cx - w.nx * 0.45, pz = w.cz - w.nz * 0.45;
  const top = P.groundAt(px, pz, 0.12, P.pos.y + C.mantleHeight + 0.01);
  if (!(top > P.pos.y + STEP * 0.9) || top > P.pos.y + C.mantleHeight + 0.01) return false;
  if (P.ceilingAt(px, pz, 0.2, top + 0.05) - top < CROUCH) return false;     // sin espacio arriba
  P.mantleT = { t: 0, dur: 0.32 + (top - P.pos.y) * 0.12, from: P.pos.clone(), to: new THREE.Vector3(px, top, pz) };
  P.moveState = 'trepar'; P.vel.set(0, 0, 0); P.vy = 0;
  P.sfx?.('salto', 0.3, 0.8);
  return true;
}

export function stepMovement(P, dt, inp) {
  const C = P.ctrl, game = P.game;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  const fx = -sy, fz = -cy;                                   // adelante (horizontal)
  const mag = Math.min(1, inp.move.length());
  let wx = fx * inp.move.y + cy * inp.move.x, wz = fz * inp.move.y - sy * inp.move.x;
  const wl = Math.hypot(wx, wz); if (wl > 1e-4) { wx /= wl; wz /= wl; }
  const feet = P.pos.y, hspeed = Math.hypot(P.vel.x, P.vel.z);
  const crouchHeld = inp.crouch, crouchEdge = crouchHeld && !P.crouchWas; P.crouchWas = crouchHeld;

  // sprint: botón alterna (en el aire, si hay dash disponible, el botón hace dash)
  if (inp.sprintTap) {
    if (P.moveState === 'aire' && C.dash && P.dashes > 0) doDash(P, wx, wz, wl, fx, fz);
    else P.sprintOn = !P.sprintOn;
  }
  if (inp.dash && P.moveState === 'aire' && C.dash && P.dashes > 0) doDash(P, wx, wz, wl, fx, fz);
  const wantSprint = (P.sprintOn || inp.sprintHeld) && inp.move.y > 0.2;
  const canSprint = wantSprint && (P.stamina > 1 || P.cheats.infStamina);

  // memoria de salto y tiempo coyote (saltos más permisivos = sensación ágil)
  P.jumpBuf = inp.jump ? C.jumpBuffer : P.jumpBuf - dt;
  P.coyote = P.onGround ? C.coyote : P.coyote - dt;
  P.dashT = Math.max(0, P.dashT - dt);

  // ---------- noclip ----------
  if (P.cheats.noclip) {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    const sp = C.speed * 1.8 * (canSprint ? C.sprint : 1);
    P.vel.copy(dir.multiplyScalar(inp.move.y * sp)).add(_v.set(cy, 0, -sy).multiplyScalar(inp.move.x * sp));
    P.pos.addScaledVector(P.vel, dt); P.vy = 0; P.onGround = false; P.moveState = 'noclip';
    return { sprinting: false };
  }

  // ---------- trepar un borde (animación) ----------
  if (P.moveState === 'trepar') {
    const m = P.mantleT; m.t = Math.min(1, m.t + dt / m.dur);
    const k = m.t * m.t * (3 - 2 * m.t);
    P.pos.lerpVectors(m.from, m.to, k);
    P.pos.y = THREE.MathUtils.lerp(m.from.y, m.to.y, Math.min(1, k * 1.6));   // primero sube, luego avanza
    if (m.t >= 1) { P.moveState = 'suelo'; P.onGround = true; P.mantleT = null; P.land = Math.max(P.land, 0.06 * C.weight); }
    return { sprinting: false };
  }

  // ---------- escalar ----------
  if (P.moveState === 'escalar' && !P.wall) P.moveState = 'aire';
  if (P.moveState === 'escalar') {
    const w = wallAhead(P, -P.wall.nx, -P.wall.nz, 0.3);
    const cost = (Math.abs(inp.move.y) + Math.abs(inp.move.x) > 0.1 ? 1 : 0.35) * C.climbCost;
    if (!P.cheats.infStamina) P.stamina = Math.max(0, P.stamina - cost * dt);
    if (P.jumpBuf > 0 && C.wallJump) {   // salto en pared: empuja hacia afuera y arriba
      P.jumpBuf = 0; P.vy = C.jump * 0.92;
      P.vel.set(P.wall.nx * C.speed * 0.95 + wx * C.speed * 0.4, 0, P.wall.nz * C.speed * 0.95 + wz * C.speed * 0.4);
      P.moveState = 'aire'; P.wallCooldown = 0.25; P.sfx?.('salto', 0.45, 1.1);
      return { sprinting: false };
    }
    if (!w || P.stamina <= 0 || inp.move.y < -0.6) { P.moveState = 'aire'; P.wallCooldown = 0.35; return { sprinting: false }; }
    P.wall = w;
    // subir/bajar y moverse de lado sobre la pared
    const tx = -w.nz, tz = w.nx;
    P.vy = inp.move.y * C.climbSpeed;
    P.vel.set(tx * inp.move.x * C.climbSpeed * 0.8, 0, tz * inp.move.x * C.climbSpeed * 0.8);
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.pos.y += P.vy * dt;
    // pegado a la pared
    P.pos.x = w.cx + w.nx * (R + 0.02); P.pos.z = w.cz + w.nz * (R + 0.02);
    P.collide(P.pos, R, P.pos.y, P.height);
    P.climbBob = (P.climbBob || 0) + dt * Math.abs(P.vy) * 3;
    if (inp.move.y > 0.2 && w.top - P.pos.y < C.mantleHeight && tryMantle(P, -w.nx, -w.nz)) return { sprinting: false };
    const g = P.groundAt(P.pos.x, P.pos.z, R * 0.7, P.pos.y + 0.05);
    if (g > -Infinity && P.pos.y <= g) { P.pos.y = g; P.moveState = 'suelo'; P.onGround = true; }
    return { sprinting: false };
  }

  // ---------- altura (agacharse / levantarse) ----------
  const wantLow = crouchHeld || P.moveState === 'deslizar';
  if (!wantLow && P.height < STAND) {
    const ceil = P.ceilingAt(P.pos.x, P.pos.z, R * 0.7, P.pos.y + P.height - 0.01);
    if (ceil - P.pos.y >= STAND) P.height = STAND;           // solo si hay espacio
  } else if (wantLow) P.height = CROUCH;
  const low = P.height < STAND;

  // ---------- deslizamiento ----------
  if (P.moveState !== 'deslizar' && C.slide && crouchEdge && P.onGround && hspeed > C.speed * 0.75) {
    P.moveState = 'deslizar';
    const boost = Math.min(C.slideBoost, (C.speed * C.sprint * C.slideBoost) / Math.max(hspeed, 0.01));
    P.vel.x *= boost; P.vel.z *= boost;
    P.sfx?.('salto', 0.25, 0.6); P.fxDust?.(1.4);
  }

  // ---------- velocidad horizontal ----------
  const target = C.speed * (canSprint && !low ? C.sprint : 1) * (low && P.moveState !== 'deslizar' ? C.crouchSpeed : 1);
  if (P.moveState === 'deslizar') {
    const f = Math.exp(-C.slideFriction * dt);
    P.vel.x *= f; P.vel.z *= f;
    // pendiente: acelera cuesta abajo
    if (hspeed > 0.1) {
      const dxn = P.vel.x / hspeed, dzn = P.vel.z / hspeed;
      const h0 = P.groundAt(P.pos.x, P.pos.z, 0.1, feet + STEP), h1 = P.groundAt(P.pos.x + dxn * 0.4, P.pos.z + dzn * 0.4, 0.1, feet + STEP);
      if (h0 > -Infinity && h1 > -Infinity && h1 < h0 - 0.02) { const a = (h0 - h1) / 0.4 * C.gravity * 0.6 * dt; P.vel.x += dxn * a; P.vel.z += dzn * a; }
    }
    // girar un poco hacia donde apuntas
    if (mag > 0.1) { const sp = Math.hypot(P.vel.x, P.vel.z); P.vel.x = damp(P.vel.x, wx * sp, 1.5, dt); P.vel.z = damp(P.vel.z, wz * sp, 1.5, dt); }
    if (Math.hypot(P.vel.x, P.vel.z) < C.speed * 0.45 || !crouchHeld || !P.onGround) P.moveState = P.onGround ? 'suelo' : 'aire';
    if (Math.random() < dt * 12) P.fxDust?.(0.4);
  } else if (P.onGround) {
    if (mag > 0.05) { P.vel.x = damp(P.vel.x, wx * mag * target, C.accel, dt); P.vel.z = damp(P.vel.z, wz * mag * target, C.accel, dt); }
    else { P.vel.x = damp(P.vel.x, 0, C.decel, dt); P.vel.z = damp(P.vel.z, 0, C.decel, dt); }
  } else {
    // en el aire: conserva el impulso, control limitado
    if (mag > 0.05) {
      const keep = Math.max(target, hspeed);
      P.vel.x = damp(P.vel.x, wx * mag * keep, C.accel * C.airControl, dt);
      P.vel.z = damp(P.vel.z, wz * mag * keep, C.accel * C.airControl, dt);
    } else { const f = Math.exp(-C.airDrag * dt); P.vel.x *= f; P.vel.z *= f; }
  }
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
  P.collide(P.pos, R, feet, P.height);
  P.physics.pushFromPlayer(P.pos, P.vel, R, feet, P.height);

  // ---------- salto (con coyote, memoria y doble salto) ----------
  if (P.jumpBuf > 0) {
    if (P.coyote > 0) {
      // en el suelo frente a un borde alto: trepar en vez de saltar
      if (!(P.onGround && inp.move.y > 0.3 && tryMantle(P, fx, fz))) {
        P.vy = C.jump; P.onGround = false; P.coyote = 0; P.moveState = 'aire';
        P.sfx?.('salto', 0.4);
      }
      P.jumpBuf = 0;
      if (P.moveState === 'trepar') return { sprinting: false };
    } else if (P.moveState === 'aire' && C.doubleJump && !P.usedDouble) {
      P.vy = C.jump * 0.9; P.usedDouble = true; P.jumpBuf = 0; P.sfx?.('salto', 0.35, 1.25); P.fxDust?.(0.6);
    }
  }

  // ---------- vertical ----------
  const vyBefore = P.vy;
  P.vy -= C.gravity * (P.vy < 0 ? C.fallGravity : 1) * dt;
  if (P.dashT > 0) P.vy = Math.max(P.vy, -1);               // el dash "flota" un instante
  P.pos.y += P.vy * dt;
  const wasGround = P.onGround;
  const ground = P.groundAt(P.pos.x, P.pos.z, R * 0.7, feet + STEP);
  if (ground > -Infinity && P.pos.y <= ground) {
    P.pos.y = ground; P.vy = 0; P.onGround = true; P.dashes = C.dashCount; P.usedDouble = false;
    if (P.moveState === 'aire') P.moveState = 'suelo';
    if (!wasGround && vyBefore < -3.5) {
      const impact = -vyBefore;
      P.land = Math.min(0.3, impact * 0.022 * C.weight);
      P.sfx?.('aterrizar', Math.min(1, impact / 10));
      if (impact > 6) P.fxDust?.(Math.min(2, impact / 8));
      P.shakeAdd?.(Math.min(0.5, impact * 0.02 * C.weight));
      // caer agachado/deslizando evita el daño (como rodar)
      if (C.fallDamage && impact > C.fallSafe && !crouchHeld) P.damage(Math.round((impact - C.fallSafe) * 8));
      if (crouchHeld && C.slide && hspeed > C.speed * 0.6) P.moveState = 'deslizar';
    }
  } else {
    P.onGround = false;
    if (P.moveState === 'suelo') P.moveState = 'aire';
  }
  if (P.vy > 0) {
    const ceil = P.ceilingAt(P.pos.x, P.pos.z, R * 0.7, feet + P.height - 0.01);
    if (P.pos.y + P.height > ceil) { P.pos.y = ceil - P.height; P.vy = 0; }
  }

  // ---------- agarrarse a una pared / trepar bordes desde el aire ----------
  P.wallCooldown = Math.max(0, (P.wallCooldown || 0) - dt);
  if (P.moveState === 'aire' && inp.move.y > 0.5 && P.wallCooldown <= 0) {
    if (!tryMantle(P, fx, fz) && C.climb !== 'no' && (P.stamina > 5 || P.cheats.infStamina)) {
      const w = wallAhead(P, fx, fz, 0.15);
      if (w && w.top - P.pos.y > C.mantleHeight * 0.8 && canClimb(P, w)) {
        P.moveState = 'escalar'; P.wall = w; P.vel.set(0, 0, 0); P.vy = 0; P.dashes = C.dashCount; P.usedDouble = false;
        P.sfx?.('interruptor', 0.5, 0.6);
      }
    }
  }
  if (P.pos.y < -40) { P.damage(25); if (P.fsm.is('jugando')) P.respawn(); }
  return { sprinting: canSprint && P.onGround && mag > 0.1 && P.moveState === 'suelo' };
}

function doDash(P, wx, wz, wl, fx, fz) {
  const C = P.ctrl;
  const dx = wl > 1e-4 ? wx : fx, dz = wl > 1e-4 ? wz : fz;
  P.vel.x = dx * C.dashForce; P.vel.z = dz * C.dashForce; P.vy = Math.max(P.vy, 1.2);
  P.dashes--; P.dashT = 0.18; P.speedFx = 1;
  P.sfx?.('bola', 0.35, 1.6); P.shakeAdd?.(0.12);
}
