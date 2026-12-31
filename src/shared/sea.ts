// Wind, waves and sail theory. Pure functions of world time, so every client agrees on them for free.
import { clamp, lerp, smooth, wrap } from './math.ts';
import type { Wind } from './types.ts';

/** amplitude, direction x, direction z, wavelength, speed. The water shader is generated from this same table. */
export const WAVES: readonly (readonly [number, number, number, number, number])[] = [
  [.42, .8, .6, 62, 7.2], [.26, -.45, .89, 37, 5.6], [.16, .97, -.24, 23, 4.8], [.08, -.7, -.71, 13, 3.9],
];
export function waveHeight(x: number, z: number, t: number): number {
  let y = 0;
  for (const [a, dx, dz, len, sp] of WAVES) { const k = (Math.PI * 2) / len; y += a * Math.sin((x * dx + z * dz) * k + t * sp * k); }
  return y;
}

export function windAt(t: number, seed = 1): Wind {
  const s = seed * 1.7;
  const from = (285 * Math.PI) / 180 + .75 * (Math.sin(t / 97 + s) - Math.sin(s)) + .35 * (Math.sin(t / 41 + s * 2) - Math.sin(s * 2));
  return { from: wrap(from), strength: 1 + .1 * Math.sin(t / 23 + s) + .05 * Math.sin(t / 7) };
}

export const MAX_BRACE = (66 * Math.PI) / 180;
/** Angle the wind comes from relative to the bow: 0 = head to wind, + = over the starboard side. */
export const windOff = (heading: number, windFrom: number) => wrap(windFrom - heading);
/** The yards should halve the angle between the keel and the wind. 0 = square across the ship. */
export const idealBrace = (off: number) => clamp(wrap(off + Math.PI) / 2, -MAX_BRACE, MAX_BRACE);
/** Best possible speed fraction on this point of sail. */
export function pointOfSail(off: number, closest: number): number {
  const a = Math.abs(off), d = 180 / Math.PI;
  if (a < closest) return .55 * Math.pow(a / closest, 3) - .06;       // in irons
  const x = a * d, c = closest * d;
  if (x < 100) return lerp(.55, 1, smooth(c, 100, x));               // close-hauled to beam reach
  return x < 140 ? 1 : lerp(1, .82, smooth(140, 180, x));            // broad reach to running
}
/** -1..1: how well the yards are braced. Negative = sails aback. */
export function trimQuality(brace: number, off: number): number {
  const phi = wrap(off + Math.PI);
  if (Math.cos(phi - brace) < -.02) return -.25;
  return Math.max(0, Math.cos((brace - idealBrace(off)) * 1.6));
}
export function sailName(off: number, closest: number): string {
  const a = (Math.abs(off) * 180) / Math.PI;
  if (Math.abs(off) < closest) return 'In irons';
  return a < 70 ? 'Close-hauled' : a < 105 ? 'Beam reach' : a < 155 ? 'Broad reach' : 'Running';
}
