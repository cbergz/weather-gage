import { LAYOUT, SHOULDER } from './content.ts';
import { deckAt, hullHalf } from './feet.ts';
import { bearing, clamp, fwdX, fwdZ, toLocal, toWorld, wrap } from './math.ts';
import { waveHeight } from './sea.ts';
import { groundHeight, islandAt } from './terrain.ts';
import type { ShipState } from './types.ts';

type Point = { x: number; y: number; z: number };
type Pose = Pick<ShipState, 'x' | 'z' | 'heading'>;
export const EYE = 1.95;
export const RIFLE_PITCH = 1.54; // near-vertical shots to the deck below

/** Shared by the scope and host. Keep some room for moving arms, but
 * taper the silhouette above the shoulders so grazing a hat can miss. */
export function rifleHit(offset: number, height: number) {
  if (height <= 0 || height >= 2.05) return;
  const radius = .47 - .11 * clamp((height - 1.45) / .25);
  if (Math.abs(offset) >= radius) return;
  return height > 1.45 && Math.abs(offset) < .27 ? 'head' : 'body';
}

/** The sight and the ball share a line offset from the captain's centre. */
export function shotRay(at: Point, yaw: number, pitch: number) {
  const c = Math.cos(pitch);
  return {
    origin: { x: at.x + Math.cos(yaw) * SHOULDER, y: at.y + EYE, z: at.z + Math.sin(yaw) * SHOULDER },
    direction: { x: fwdX(yaw) * c, y: Math.sin(pitch), z: fwdZ(yaw) * c },
  };
}

/** Invert shotRay at the target's height, preserving how far the shot
 * passes to its right when converting from a heeling deck to a level one. */
export function sightLine(from: Point, to: Point, offset = 0) {
  const x = to.x - from.x, z = to.z - from.z, y = to.y - from.y - EYE;
  const span = Math.hypot(x, z), side = SHOULDER - offset;
  if (span < 2 || span <= Math.abs(side)) return;
  const forward = Math.sqrt(span * span - side * side);
  return {
    yaw: wrap(bearing(x, z) - Math.asin(side / span)),
    pitch: Math.atan2(y, forward),
    distance: Math.hypot(forward, y),
  };
}

/** First solid along a shot, in metres. The host can sample historic ship
 * positions while a client uses the interpolated ones on screen. */
export function clearTo(reach: number, o: Point, d: Point, ships: Iterable<ShipState>, time: number,
  pose: (s: ShipState) => Pose = s => s): number {
  for (let t = 1; t < reach; t++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < 0 || groundHeight(x, z) > y || islandAt(x, z)?.solids.some(([sx, sz, r]) =>
      (x - sx) ** 2 + (z - sz) ** 2 < (r * .8) ** 2)) {
      reach = t;
      break;
    }
  }
  const c = d.x * d.x + d.z * d.z;
  if (c < 1e-8) return reach;
  for (const s of ships) {
    if (s.sinking > 3) continue;
    const L = LAYOUT[s.cls], { x, z, heading } = pose(s);
    const mid = ((x - o.x) * d.x + (z - o.z) * d.z) / c, half = (L.length / 2 + 2) / Math.sqrt(c);
    if (mid + half < 0 || mid - half > reach || Math.hypot(o.x + d.x * mid - x, o.z + d.z * mid - z) > L.length / 2 + 2) continue;
    const swell = waveHeight(x, z, time) * .6;
    for (const [index, m] of L.masts.entries()) {
      const [mx, mz] = toWorld(heading, 0, m.f);
      const t = ((x + mx - o.x) * d.x + (z + mz - o.z) * d.z) / c;
      const height = o.y + d.y * t - swell, top = L.flags[index][1];
      if (!(t > .5 && t < reach && height < top)) continue;
      const radius = height > L.deckY + (top - L.deckY) * .75 ? (m.r - .25) * .45 : m.r * .8;
      if (Math.hypot(o.x + d.x * t - x - mx, o.z + d.z * t - z - mz) < radius) reach = t;
    }
    const rail = L.railY - L.deckY - .1;
    for (let t = Math.max(0, mid - half); t < Math.min(reach, mid + half); t += .25) {
      const [st, f] = toLocal(heading, o.x + d.x * t - x, o.z + d.z * t - z);
      if (Math.abs(st) < hullHalf(s.cls, f) && o.y + d.y * t - swell < deckAt(s.cls, f).y + rail) { reach = t; break; }
    }
  }
  return reach;
}
