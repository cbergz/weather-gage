// Compass convention everywhere: heading 0 = north (-z), clockwise positive, x = east.
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** wrap to (-PI, PI] */
export const wrap = (a: number) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const approach = (a: number, b: number, step: number) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
export const bearing = (dx: number, dz: number) => Math.atan2(dx, -dz);
export const fwdX = (h: number) => Math.sin(h);
export const fwdZ = (h: number) => -Math.cos(h);
/** ship-local (starboard, forward) to world offset */
export const toWorld = (h: number, s: number, f: number): [number, number] => [Math.cos(h) * s + Math.sin(h) * f, Math.sin(h) * s - Math.cos(h) * f];
export const toLocal = (h: number, dx: number, dz: number): [number, number] => [Math.cos(h) * dx + Math.sin(h) * dz, Math.sin(h) * dx - Math.cos(h) * dz];

/** mulberry32: seeded so a server can replay or sync the world */
export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next() { let t = (this.s += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
}
