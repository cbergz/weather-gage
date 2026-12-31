// On foot: walking the planks and the beaches, leaping from one deck to another, and swimming when it goes wrong.
// The host moves the real player with this. An online client moves its own copy with the same code, so the legs answer at once.
import { LAYOUT, WORLD_RADIUS } from './content.ts';
import { approach, clamp, fwdX, fwdZ, lerp, toLocal, toWorld, wrap } from './math.ts';
import { waveHeight } from './sea.ts';
import { TERRAIN, islandById, walkHeight } from './terrain.ts';
import type { IslandId, PlayerInput, PlayerState, ShipClassId, ShipState } from './types.ts';

/** metres and seconds. up and fall: about 1.9 m high and a second in the air. rail: how high the boots must be to clear the side. lost: falling faster than this, the rail and rigging keep you aboard. climb: hauling yourself up a hull. */
export const JUMP = { up: 7.8, fall: 16, run: 9.5, rail: .8, lost: -3, climb: 6 };
/** sunk: how far the boots hang below the surface */
export const SWIM = { speed: 2.6, dash: 3.8, sunk: 1.3 };
/** ground lower than this is under water too deep to wade */
const WADE = -.75;

/** half-width and height of the walkable deck at forward position f */
export function deckAt(cls: ShipClassId, f: number): { half: number; y: number; min: number; max: number } {
  const d = LAYOUT[cls].deck, n = d.length - 1, min = d[0][0], max = d[n][0], u = clamp((f - min) / (max - min)) * n, i = Math.min(n - 1, Math.floor(u)), t = u - i;
  return { half: lerp(d[i][1], d[i + 1][1], t), y: lerp(d[i][2], d[i + 1][2], t), min, max };
}
/** hull half-width near the waterline, for collisions and hits */
export const hullHalf = (cls: ShipClassId, f: number) => { const L = LAYOUT[cls], q = Math.abs(f) / (L.length / 2 + 1); return q >= 1 ? 0 : (L.beam / 2) * Math.pow(1 - Math.pow(q, 3.2), .6); };
/** is this spot over the planks? m widens them */
const onDeck = (cls: ShipClassId, st: number, f: number, m = 0) => { const d = deckAt(cls, f); m += 1e-4; return f > d.min + .3 - m && f < d.max - .3 + m && Math.abs(st) < Math.max(.1, d.half) + m; };

/**
 * Just enough of a player to move one.
 * In the air: air counts seconds, vy is the climb. Until the boots touch something you stay in the frame of the ship you left, so you carry her speed with you.
 * air below zero: landed with the key still down, and it has to come up before the next jump.
 */
export type Boots = Pick<PlayerState, 'px' | 'pz' | 'py' | 'yaw' | 'moving' | 'air' | 'vy' | 'airX' | 'airZ' | 'busy' | 'station' | 'island' | 'kit' | 'aboard' | 'shipId' | 'aloft' | 'climbAxis' | 'bot'>;
/** The ladder runs up the aft side, clear of the two existing mast platforms.
 * Use the same dimensions for the model, prompt and authoritative movement. */
export function lookout(cls: ShipClassId) {
  const L = LAYOUT[cls], main = L.masts.length > 1 ? 1 : 0, mast = L.masts[main];
  const radius = Math.max(1.45, 3.5 * (mast.r - .25) + .2);
  const f = mast.f - radius, base = deckAt(cls, f - .38).y;
  return { main, centre: mast.f, f, rung: f - .38, radius, base, top: L.flags[main][1] - .25 };
}

export function nearLadder(p: Boots, cls: ShipClassId) {
  if (p.station !== 'deck' || p.aloft || p.air > 0 || p.busy > 0) return false;
  const L = lookout(cls);
  return Math.hypot(p.px, p.pz - L.rung) <= 1.8 && p.pz < L.rung + .28;
}

export const onLadder = (p: Pick<PlayerState, 'aloft'>) => p.aloft === 'up' || p.aloft === 'down';

/** Only attach when walking into the face of the ladder or out through the
 * gap at the top. Passing alongside, jumping and knockback never grab a rung. */
function enteringLadder(p: Boots, s: ShipState, i: PlayerInput, dt: number) {
  if (p.bot || p.station !== 'deck' || p.busy > 0 || p.air > 0 || i.jump || s.sinking) return false;
  if (Math.abs(p.px) > .62 || Math.hypot(i.x, i.y) < .1) return false;
  const L = lookout(s.cls), angle = Math.atan2(i.x, i.y);
  const forward = Math.cos(i.aimYaw + angle - s.heading);
  const down = p.aloft === 'nest';
  if (down) {
    if (forward > -.55 || p.pz > L.f + .36 + dt * 2.3) return false;
  } else {
    const gap = L.rung - p.pz;
    if (forward < .55 || gap < -.28 || gap > (i.run ? JUMP.run : 5.2) * dt + .08) return false;
  }
  p.aloft = down ? 'down' : 'up';
  p.climbAxis = wrap(angle + (down ? Math.PI : 0));
  p.air = p.vy = 0;
  return true;
}

/** Carry the approach straight onto the rungs, even walking backwards through
 * the opening. After a stop, W and S work independently of the camera. */
function climbMast(p: Boots, cls: ShipClassId, i: PlayerInput, dt: number) {
  const L = lookout(cls);
  const axis = i.y * Math.cos(p.climbAxis) + i.x * Math.sin(p.climbAxis);
  p.moving = 0;
  p.yaw = 0;
  if (Math.hypot(i.x, i.y) < .05) { p.climbAxis = 0; return; }
  if (Math.abs(axis) < .1) return;
  const up = axis > 0, step = dt * 4;
  p.aloft = up ? 'up' : 'down';
  p.moving = 1;
  const steppingOff = up && p.py >= L.top - .001;
  const goal = steppingOff ? L.f + .4 : L.rung;
  p.px = approach(p.px, 0, step);
  p.pz = approach(p.pz, goal, step);
  if (p.px !== 0 || p.pz !== goal) return;
  if (steppingOff) {
    p.py = L.top;
    p.aloft = 'nest';
    // A held jump on the last rung must not immediately vault the railing.
    p.air = i.jump ? -1 : 0;
    p.climbAxis = 0;
    return;
  }
  const speed = (3.4 + (L.top - L.base) * .07) * Math.min(1, Math.abs(axis));
  p.py = approach(p.py, up ? L.top : L.base, speed * dt);
  if (!up && p.py === L.base) { p.aloft = ''; p.climbAxis = 0; }
}

function stayOnPlatform(p: Boots, cls: ShipClassId) {
  const L = lookout(cls), f = p.pz - L.centre, r = Math.hypot(p.px, f);
  const k = clamp(r, .49, L.radius - .23) / (r || 1);
  p.px *= k;
  p.pz = L.centre + (r ? f * k : -.49);
  p.py = L.top;
}

export function walk(p: Boots, s: ShipState, i: PlayerInput, dt: number) {
  if (!i.jump && p.air < 0) p.air = 0;
  if (onLadder(p) || enteringLadder(p, s, i, dt)) { climbMast(p, s.cls, i, dt); return; }
  if (p.aloft === 'nest') {
    if (i.jump && p.air === 0) p.aloft = 'jump';
    else {
      const mag = Math.min(1, Math.hypot(i.x, i.y));
      p.moving = mag > .05 ? 1 : 0;
      if (p.moving) stride(p, s, i.aimYaw + Math.atan2(i.x, i.y), 2.3 * dt * mag);
      p.yaw = wrap(i.aimYaw - s.heading);
      return;
    }
  }
  const swim = p.station === 'swim', mag = Math.hypot(i.x, i.y), v = swim ? (i.run ? SWIM.dash : SWIM.speed) : (i.run ? JUMP.run : 5.2) * (p.kit === 'seaboots' ? 1.1 : 1); p.moving = 0;
  const high = p.aloft === 'jump';
  const takeoff = i.jump && p.air === 0 && !swim;
  if (takeoff) { p.air = .0001; p.vy = JUMP.up; }
  // Vault the railing even from rest. Direction keys choose the launch
  // bearing, otherwise the captain leaps where the camera is looking.
  const speed = high && takeoff ? (i.run ? JUMP.run : 6.5) : mag > .05 ? v * Math.min(1, mag) : 0;
  let yaw = i.aimYaw + Math.atan2(i.x, i.y), step = speed * dt;
  if (p.air > 0 && p.station === 'deck') {
    // Keep the run through the leap. Steering still works in mid-air but
    // releasing a key no longer kills all forward motion above the water.
    const drag = high ? (speed ? 2.5 : .32) : (speed ? 10 : .55);
    const k = takeoff ? 1 : 1 - Math.exp(-drag * dt);
    p.airX = lerp(p.airX ?? 0, fwdX(yaw) * speed, k);
    p.airZ = lerp(p.airZ ?? 0, fwdZ(yaw) * speed, k);
    yaw = Math.atan2(p.airX, -p.airZ);
    step = Math.hypot(p.airX, p.airZ) * dt;
  }
  if (step > 1e-6) {
    p.moving = i.run ? 2 : 1;
    p.yaw = p.station === 'deck' ? wrap(yaw - s.heading) : wrap(yaw);
    const x = p.px, z = p.pz;
    stride(p, s, yaw, step);
    if (p.air <= 0 && Math.hypot(p.px - x, p.pz - z) < step * .08) p.moving = 0;
  }
  if (!swim) fall(p, s, i.jump, dt);
}
/** up, down, and back on to whatever we are standing over */
function fall(p: Boots, s: ShipState, jump: boolean, dt: number) {
  if (p.air > 0) { p.air += dt; p.py += p.vy * dt - JUMP.fall * dt * dt / 2; p.vy -= JUMP.fall * dt; }
  if (p.aloft === 'jump') return; // touchdown tests every deck at the actual landing height
  const beach = p.station === 'ashore'; if (!beach && !onDeck(s.cls, p.px, p.pz)) return; // over the side: touchdown() decides
  const floor = beach ? walkHeight(p.px, p.pz) : deckAt(s.cls, p.pz).y;
  if (p.air > 0) {
    if (p.py > floor || (beach && floor < WADE)) return; if (p.vy > 0 && floor - p.py < .5) { p.py = floor; return; }
    p.air = jump ? -1 : 0; p.vy = 0;
  }
  p.py = beach ? floor : approach(p.py, floor, dt * 9);
}
/** one step in a world direction: kept on the planks or the beach and out of masts and rocks, unless we are jumping clear */
export function stride(p: Boots, s: ShipState, yaw: number, step: number) {
  if (onLadder(p)) return;
  if (p.aloft === 'nest') {
    p.px += Math.sin(yaw - s.heading) * step;
    p.pz += Math.cos(yaw - s.heading) * step;
    stayOnPlatform(p, s.cls);
    return;
  }
  if (p.station === 'swim') { const x = p.px + fwdX(yaw) * step, z = p.pz + fwdZ(yaw) * step; if (walkHeight(x, z) < 2.4) { p.px = x; p.pz = z; } return; }
  if (p.station === 'ashore') {
    const go = (dx: number, dz: number) => { const y1 = walkHeight(p.px + dx, p.pz + dz), y0 = walkHeight(p.px, p.pz), d = Math.hypot(dx, dz); if (p.air > 0 ? y1 > p.py + .4 : y1 < WADE || (y1 - y0) / d > 1.35) return false; p.px += dx; p.pz += dz; return true; };
    const dx = fwdX(yaw) * step, dz = fwdZ(yaw) * step; if (!go(dx, dz) && !(Math.abs(dx) > .001 && go(dx, 0)) && Math.abs(dz) > .001) go(0, dz);
    for (const [x, z, r] of islandById(p.island!).solids) { const ex = p.px - x, ez = p.pz - z, d = Math.hypot(ex, ez), m = r + .35; if (d < m && d > .001) { p.px = x + ex / d * m; p.pz = z + ez / d * m; } }
    return;
  }
  const out = !onDeck(s.cls, p.px, p.pz), local = wrap(yaw - s.heading); p.px += Math.sin(local) * step; p.pz += Math.cos(local) * step; if (p.aloft === 'jump' || (out && p.air > 0)) return;
  const L = LAYOUT[s.cls]; for (const m of L.masts) { const d = Math.hypot(p.px, p.pz - m.f), r = m.r + .35; if (d < r && d > .001) { p.px *= r / d; p.pz = m.f + (p.pz - m.f) * r / d; } }
  const d = deckAt(s.cls, p.pz); if (p.air > 0 && p.vy > JUMP.lost && p.py > d.y + JUMP.rail) return; // over the rail, while the leap still has some spring in it
  p.pz = clamp(p.pz, d.min + .3, d.max - .3); const h = Math.max(.1, deckAt(s.cls, p.pz).half); p.px = clamp(p.px, -h, h);
}

/** hand over hand up the side and in over the rail. Also settles the boots on the planks while a post is being taken. */
export function haul(p: Boots, s: ShipState, dt: number) {
  const d = deckAt(s.cls, p.pz), h = Math.max(.1, d.half - .1), z = clamp(p.pz, d.min + .3, d.max - .3), out = Math.abs(p.px) > h + .01 || Math.abs(p.pz - z) > .01; p.moving = 0;
  if (!out) { p.py = approach(p.py, d.y, dt * 9); return; }
  p.py = approach(p.py, d.y + JUMP.rail, dt * JUMP.climb); if (p.py > d.y + JUMP.rail - .25) { p.px = approach(p.px, clamp(p.px, -h, h), dt * 4); p.pz = approach(p.pz, z, dt * 4); }
}
/** still hanging on her side? */
export const climbing = (p: Pick<PlayerState, 'station' | 'busy' | 'px' | 'pz' | 'py'>, cls: ShipClassId) => { if (p.station !== 'deck' || p.busy <= 0) return false; const d = deckAt(cls, p.pz); return Math.abs(p.px) > d.half || p.py < d.y - .3; };

export type Touch = { ship: ShipState; rise: number } | { shore: IslandId } | { water: true };
const beach = (p: Boots, y: number): Touch => {
  let best = TERRAIN[0], d = Infinity; for (const i of TERRAIN) { const e = Math.min(Math.hypot(p.px - i.x, p.pz - i.z), Math.hypot(p.px - i.dock[0], p.pz - i.dock[1])); if (e < d) { d = e; best = i; } }
  p.aloft = ''; p.station = 'ashore'; p.aboard = 0; p.island = best.id; p.py = y; p.vy = 0; p.air = 0; return { shore: best.id };
};
/** Call after walk(). A leap ends on another deck, up the side of a hull, on a beach, or in the water. A swim ends when the feet find the bottom. */
export function touchdown(p: Boots, ships: ShipState[], time: number, jump = false, dt = 1 / 30): Touch | undefined {
  if (p.station === 'swim') {
    for (const q of ships) { const [st, f] = toLocal(q.heading, p.px - q.x, p.pz - q.z), half = hullHalf(q.cls, f) + .4; if (half > .4 && Math.abs(st) < half) { const [dx, dz] = toWorld(q.heading, (st < 0 ? -1 : 1) * half, f); p.px = q.x + dx; p.pz = q.z + dz; } }
    const r = Math.hypot(p.px, p.pz) / WORLD_RADIUS; if (r > 1) { p.px /= r; p.pz /= r; } p.py = waveHeight(p.px, p.pz, time) - SWIM.sunk; const y = walkHeight(p.px, p.pz); return y > WADE ? beach(p, y) : undefined;
  }
  if (!(p.air > 0) || (p.station !== 'deck' && p.station !== 'ashore')) return undefined;
  const high = p.aloft === 'jump';
  const s = p.station === 'deck' ? ships.find((q) => q.id === (p.aboard || p.shipId)) : undefined; let x = p.px, z = p.pz, yaw = p.yaw;
  if (p.station === 'deck') { if (!s || (!high && onDeck(s.cls, p.px, p.pz))) return undefined; const [dx, dz] = toWorld(s.heading, p.px, p.pz); x = s.x + dx; z = s.z + dz; yaw += s.heading; }
  for (const q of ships) {
    if ((!high && q === s) || q.sinking) continue;
    const [st, f] = toLocal(q.heading, x - q.x, z - q.z);
    const d = deckAt(q.cls, f), rise = d.y - p.py, up = rise > .6;
    // A leap from the nest can cross several ships. Only catch the deck
    // crossed by the descending boots this step, never a rail overhead.
    if (high) {
      if (p.vy >= 0 || rise < 0 || rise > -p.vy * dt + .1 || !onDeck(q.cls, st, f)) continue;
      p.aloft = '';
      p.aboard = q.id === p.shipId ? 0 : q.id;
      p.px = st;
      p.pz = f;
      p.py = d.y;
      p.yaw = wrap(yaw - q.heading);
      p.air = jump ? -1 : 0;
      p.vy = 0;
      p.airX = p.airZ = 0;
      return { ship: q, rise };
    }
    // A tall hull bulges out below the rail. The extra reach is for a
    // handhold only. Above the planks, finish the arc under normal gravity.
    const lip = up ? Math.max(.4, hullHalf(q.cls, f) + .25 - d.half) : .4;
    if (!onDeck(q.cls, st, f, lip)) continue;
    if (p.vy > 0 && rise < p.vy * p.vy / (2 * JUMP.fall)) continue;
    // Transfer to the new deck once its rail will contain this jump.
    // Before that a reversed input could send us back over the same rail.
    if (rise < 0 && (p.vy > JUMP.lost || !onDeck(q.cls, st, f))) continue;

    const h = Math.max(.1, d.half - .1), hanging = up && Math.abs(st) > d.half - .5;
    p.station = 'deck';
    p.aboard = q.id === p.shipId ? 0 : q.id;
    p.island = null;
    p.px = rise < 0 ? st : hanging ? Math.sign(st) * (d.half + lip) : clamp(st, -h, h);
    p.pz = up ? f : clamp(f, d.min + .3, d.max - .3);
    p.yaw = hanging ? -Math.sign(st) * Math.PI / 2 : wrap(yaw - q.heading);
    if (rise >= 0) {
      p.vy = 0;
      p.air = jump ? -1 : 0;
      p.busy = up ? .1 + (rise + JUMP.rail) / JUMP.climb + (lip + .1) / 4 : 0;
    }
    return { ship: q, rise };
  }
  const g = walkHeight(x, z); if (s && g > WADE && p.py <= g) { p.px = x; p.pz = z; p.yaw = wrap(yaw); return beach(p, g); }
  const w = waveHeight(x, z, time); if (p.py > w - .5) return undefined;
  p.aloft = ''; p.station = 'swim'; p.aboard = 0; p.island = null; p.px = x; p.pz = z; p.py = w - SWIM.sunk; p.yaw = wrap(yaw); p.vy = 0; p.air = 0; return { water: true };
}
