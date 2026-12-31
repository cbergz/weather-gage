import islandData from './data/islands.json' with { type: 'json' };
import { ISLANDS, PORTS, PORT_RADIUS, SAFE_RADIUS } from './content.ts';
import { clamp } from './math.ts';
import type { IslandId } from './types.ts';

interface Pier { a: number[]; b: number[]; w: number; y: number }
interface Raw { size: number; n: number; heights: number[]; solids: number[][]; pier: Pier; dock: number[]; treasure: number[] }
export interface Island { id: IslandId; x: number; z: number; size: number; n: number; h: Float32Array; solids: number[][]; pier: { ax: number; az: number; bx: number; bz: number; w: number; y: number }; dock: [number, number]; treasure: [number, number, number]; }

export const TERRAIN: Island[] = (Object.keys(ISLANDS) as IslandId[]).map((id) => {
  const r = (islandData as unknown as Record<IslandId, Raw>)[id], { x, z } = ISLANDS[id];
  return {
    id, x, z, size: r.size, n: r.n, h: Float32Array.from(r.heights, (v) => v / 20), solids: r.solids.map(([a, b, c]) => [a + x, b + z, c]),
    pier: { ax: r.pier.a[0] + x, az: r.pier.a[1] + z, bx: r.pier.b[0] + x, bz: r.pier.b[1] + z, w: r.pier.w, y: r.pier.y },
    dock: [r.dock[0] + x, r.dock[1] + z], treasure: [r.treasure[0] + x, r.treasure[1] + z, r.treasure[2]],
  };
});
/** waters the sea's own ships leave alone */
export const haven = (x: number, z: number, slack = 0) => PORTS.some((k) => Math.hypot(x - ISLANDS[k].x, z - ISLANDS[k].z) < (k === 'meridian' ? SAFE_RADIUS : PORT_RADIUS) - slack);
export const islandById = (id: IslandId) => TERRAIN.find((i) => i.id === id)!;
export const islandAt = (x: number, z: number) => TERRAIN.find((i) => Math.abs(x - i.x) < i.size / 2 && Math.abs(z - i.z) < i.size / 2);

export const OPEN_SEA_HEIGHT = -14;

/** Ground height (sea level = 0). Matches the Blender mesh triangle for triangle. */
export function groundHeight(x: number, z: number): number {
  const i = islandAt(x, z);
  if (!i) return OPEN_SEA_HEIGHT;
  const u = clamp(((x - i.x) / i.size + .5) * i.n, 0, i.n - .0001), v = clamp((-(z - i.z) / i.size + .5) * i.n, 0, i.n - .0001);
  const c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, w = i.n + 1, h = i.h;
  const h00 = h[c * w + r], h10 = h[(c + 1) * w + r], h01 = h[c * w + r + 1], h11 = h[(c + 1) * w + r + 1];
  return a + b < 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
}
/** distance to the pier's centre line and progress along it */
export function pierDistance(i: Island, x: number, z: number): { d: number; t: number; cx: number; cz: number } {
  const p = i.pier, dx = p.bx - p.ax, dz = p.bz - p.az, raw = ((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz), t = clamp(raw);
  const cx = p.ax + dx * t, cz = p.az + dz * t;
  return { d: Math.hypot(x - cx, z - cz), t: raw, cx, cz };
}
/** What a pair of boots stands on: terrain, or the planks of the pier */
export function walkHeight(x: number, z: number): number {
  const i = islandAt(x, z), g = groundHeight(x, z);
  if (!i) return g;
  const { d, t } = pierDistance(i, x, z);
  return d < i.pier.w / 2 + .15 && t > -.02 && t < 1.005 ? Math.max(g, i.pier.y) : g;
}
