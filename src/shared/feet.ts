// On foot: walking the planks and the beaches, leaping from one deck to another, and swimming when it goes wrong.
// The host moves the real player with this. An online client moves its own copy with the same code, so the legs answer at once.
import { LAYOUT, WORLD_RADIUS } from './content.ts';
import { approach, clamp, fwdX, fwdZ, lerp, toLocal, toWorld, wrap } from './math.ts';
import { waveHeight } from './sea.ts';
import { TERRAIN, islandById, walkHeight } from './terrain.ts';
import type { IslandId, PlayerInput, PlayerState, ShipClassId, ShipState } from './types.ts';

/** metres and seconds. up and fall: about 1.9 m high and a second in the air. rail: how high the boots must be to clear the side. lost: falling faster than this, the rail and rigging keep you aboard. climb: hauling yourself up a hull. */
export const JUMP = { up: 7.8, fall: 16, rail: .8, lost: -3, climb: 6 };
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
export type Boots = Pick<PlayerState, 'px' | 'pz' | 'py' | 'yaw' | 'moving' | 'air' | 'vy' | 'busy' | 'station' | 'island' | 'kit' | 'aboard' | 'shipId'>;
export function walk(p: Boots, s: ShipState, i: PlayerInput, dt: number) {
  const swim = p.station === 'swim', mag = Math.hypot(i.x, i.y), v = swim ? (i.run ? SWIM.dash : SWIM.speed) : (i.run ? 9.5 : 5.2) * (p.kit === 'seaboots' ? 1.1 : 1); p.moving = 0;
  if (!i.jump && p.air < 0) p.air = 0;
  if (i.jump && p.air === 0 && !swim) { p.air = .0001; p.vy = JUMP.up; }
  if (mag > .05) {
    const yaw = i.aimYaw + Math.atan2(i.x, i.y), step = v * Math.min(1, mag) * dt; p.moving = i.run ? 2 : 1;
    p.yaw = p.station === 'deck' ? wrap(yaw - s.heading) : wrap(yaw); stride(p, s, yaw, step);
  }
  if (!swim) fall(p, s, i.jump, dt);
}
/** up, down, and back on to whatever we are standing over */
function fall(p: Boots, s: ShipState, jump: boolean, dt: number) {
  if (p.air > 0) { p.air += dt; p.py += p.vy * dt - JUMP.fall * dt * dt / 2; p.vy -= JUMP.fall * dt; }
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
  if (p.station === 'swim') { const x = p.px + fwdX(yaw) * step, z = p.pz + fwdZ(yaw) * step; if (walkHeight(x, z) < 2.4) { p.px = x; p.pz = z; } return; }
  if (p.station === 'ashore') {
    const go = (dx: number, dz: number) => { const y1 = walkHeight(p.px + dx, p.pz + dz), y0 = walkHeight(p.px, p.pz), d = Math.hypot(dx, dz); if (p.air > 0 ? y1 > p.py + .4 : y1 < WADE || (y1 - y0) / d > 1.35) return false; p.px += dx; p.pz += dz; return true; };
    const dx = fwdX(yaw) * step, dz = fwdZ(yaw) * step; if (!go(dx, dz) && !(Math.abs(dx) > .001 && go(dx, 0)) && Math.abs(dz) > .001) go(0, dz);
    for (const [x, z, r] of islandById(p.island!).solids) { const ex = p.px - x, ez = p.pz - z, d = Math.hypot(ex, ez), m = r + .35; if (d < m && d > .001) { p.px = x + ex / d * m; p.pz = z + ez / d * m; } }
    return;
  }
  const out = !onDeck(s.cls, p.px, p.pz), local = wrap(yaw - s.heading); p.px += Math.sin(local) * step; p.pz += Math.cos(local) * step; if (out && p.air > 0) return;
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
  p.station = 'ashore'; p.aboard = 0; p.island = best.id; p.py = y; p.vy = 0; p.air = 0; return { shore: best.id };
};
/** Call after walk(). A leap ends on another deck, up the side of a hull, on a beach, or in the water. A swim ends when the feet find the bottom. */
export function touchdown(p: Boots, ships: ShipState[], time: number, jump = false): Touch | undefined {
  if (p.station === 'swim') {
    for (const q of ships) { const [st, f] = toLocal(q.heading, p.px - q.x, p.pz - q.z), half = hullHalf(q.cls, f) + .4; if (half > .4 && Math.abs(st) < half) { const [dx, dz] = toWorld(q.heading, (st < 0 ? -1 : 1) * half, f); p.px = q.x + dx; p.pz = q.z + dz; } }
    const r = Math.hypot(p.px, p.pz) / WORLD_RADIUS; if (r > 1) { p.px /= r; p.pz /= r; } p.py = waveHeight(p.px, p.pz, time) - SWIM.sunk; const y = walkHeight(p.px, p.pz); return y > WADE ? beach(p, y) : undefined;
  }
  if (!(p.air > 0) || (p.station !== 'deck' && p.station !== 'ashore')) return undefined;
  const s = p.station === 'deck' ? ships.find((q) => q.id === (p.aboard || p.shipId)) : undefined; let x = p.px, z = p.pz, yaw = p.yaw;
  if (p.station === 'deck') { if (!s || onDeck(s.cls, p.px, p.pz)) return undefined; const [dx, dz] = toWorld(s.heading, p.px, p.pz); x = s.x + dx; z = s.z + dz; yaw += s.heading; }
  for (const q of ships) {
    if (q === s || q.sinking) continue; const [st, f] = toLocal(q.heading, x - q.x, z - q.z), d = deckAt(q.cls, f), rise = d.y - p.py, over = rise < 0, up = rise > .6, lip = up ? Math.max(.4, hullHalf(q.cls, f) + .25 - d.half) : .4; if (!onDeck(q.cls, st, f, lip)) continue; // her side bulges out below the rail if (over && (p.vy > 0 || !onDeck(q.cls, st, f))) continue;
    // coming down over her planks: from here on we move with her, and drop on to the deck. Lower than that, we have caught her rail and climb.
    const h = Math.max(.1, d.half - .1), side = up && Math.abs(st) > d.half - .5 ? Math.sign(st) * (d.half + lip) : clamp(st, -h, h); p.station = 'deck'; p.aboard = q.id === p.shipId ? 0 : q.id; p.island = null; p.px = side; p.pz = up ? f : clamp(f, d.min + .3, d.max - .3); p.yaw = wrap(yaw - q.heading); if (over) p.vy = Math.min(p.vy, JUMP.lost); else { p.vy = 0; p.air = jump ? -1 : 0; p.busy = up ? .1 + (rise + JUMP.rail) / JUMP.climb + (lip + .1) / 4 : 0; } return { ship: q, rise };
  }
  const g = walkHeight(x, z); if (s && g > WADE && p.py <= g) { p.px = x; p.pz = z; p.yaw = wrap(yaw); return beach(p, g); }
  const w = waveHeight(x, z, time); if (p.py > w - .5) return undefined;
  p.station = 'swim'; p.aboard = 0; p.island = null; p.px = x; p.pz = z; p.py = w - SWIM.sunk; p.yaw = wrap(yaw); p.vy = 0; p.air = 0; return { water: true };
}
