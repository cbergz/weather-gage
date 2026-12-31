import type { BufferGeometry, Mesh } from 'three';
import { clamp, lerp, smooth } from '../../shared/math.ts';
import { LAYOUT } from '../../shared/content.ts';
import { lookout } from '../../shared/feet.ts';
import type { ShipClassId, ShipState, Wind } from '../../shared/types.ts';

/** The shipped jibs have metre-scale wood UVs. Project onto the side of the
 * triangular canvas once, before the shared model is cloned for each ship. */
export function mapJib(geometry: BufferGeometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!, { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (max.z - position.getZ(i)) / (max.z - min.z), (max.y - position.getY(i)) / (max.y - min.y));
  }
  uv.needsUpdate = true;
}

/** Gather a jib along its sloping stay or the aft sail along its boom.
 * A shear keeps both ends of the fixed edge pinned throughout the hoist. */
export class FurlingSail {
  private slope: number;
  private intercept: number;
  private mesh: Mesh;
  private jib: boolean;

  constructor(mesh: Mesh, jib: boolean) {
    this.mesh = mesh;
    this.jib = jib;
    const p = mesh.geometry.attributes.position;
    let a = 0, b = 0;
    for (let i = 1; i < p.count; i++) {
      if (jib ? p.getY(i) > p.getY(a) : p.getY(i) < p.getY(a)) a = i;
      if (jib ? p.getZ(i) < p.getZ(b) : p.getZ(i) > p.getZ(b)) b = i;
    }
    const dy = p.getY(a) - p.getY(b), dz = p.getZ(a) - p.getZ(b);
    this.slope = jib ? dz / dy : dy / dz;
    this.intercept = jib ? p.getZ(a) - this.slope * p.getY(a) : p.getY(a) - this.slope * p.getZ(a);
    mesh.matrixAutoUpdate = false;
  }

  set(amount: number, belly: number) {
    const m = this.mesh;
    m.visible = amount > .01;
    if (!m.visible) return;
    const k = (1 - amount) * this.slope, d = (1 - amount) * this.intercept;
    const x = signedDepth(belly * amount);
    if (this.jib) m.matrix.set(x, 0, 0, 0, 0, 1, 0, 0, 0, k, amount, d, 0, 0, 0, 1);
    else m.matrix.set(x, 0, 0, 0, 0, amount, k, d, 0, 0, 1, 0, 0, 0, 0, 1);
    m.matrixWorldNeedsUpdate = true;
  }
}

// Keep normal matrices invertible even at the instant the sail changes sides.
const signedDepth = (v: number) => Math.abs(v) < .006 ? (v < 0 ? -.006 : .006) : v;

/** Visual wind across the moving ship. The flag flies away from the source.
 * Use the game's trim for cloth pressure, including when the sails back. */
export function rigWind(s: ShipState, wind: Wind) {
  const off = wind.from - s.heading;
  const across = -Math.sin(off) * wind.strength - (s.sway ?? 0) / 30;
  const forward = -Math.cos(off) * wind.strength - s.speed / 30;
  const pressure = clamp(Math.hypot(across, forward), .35, 1.25);
  const trim = s.blessed > 0 ? 1 : clamp(s.trim);
  const fill = s.blessed > 0 ? 1.2 : s.trim < 0 ? -.16 : lerp(.06, 1.04, trim) * pressure;
  return { blow: Math.atan2(across, forward), side: Math.tanh(across * 5), fill, luff: (1 - trim) * s.sail };
}

/** The square sails are already curved in the model. Gather their depth
 * with their height so a furled sail rolls tight against its yard. */
export function squareCanvas(sail: number, tier: number, belly: number, luff: number, phase: number) {
  const open = smooth(tier * .17, .64 + tier * .18, sail);
  const ripple = luff * .12 * Math.sin(phase * 11) + .022 * Math.sin(phase * 2.4);
  const depth = clamp(belly + ripple, -.18, 1.25);
  return { height: lerp(.045, 1, open), depth: signedDepth(lerp(.06, depth, open)) };
}

/** Hoist the flags clear of the yard, the masthead finial and a standing
 * lookout. Include the lowest possible vertex under the shader's sag. */
export function mastFlags(cls: ShipClassId) {
  const L = LAYOUT[cls], { main, top, radius } = lookout(cls), size = .06 * L.length + 1.1;
  return L.flags.map((at, i) => {
    const height = size * (i === main ? 1 : .55), pennant = size * (i === main ? .8 : .56);
    const bottom = i === main ? top + 2.65 : at[1] + .42;
    const hoist = bottom + height * 1.22;
    const streamer = hoist + pennant * .95 + .15;
    // A streamer can point straight at a neighbouring staff in a following wind.
    let length = L.length * (i === main ? .5 : .32);
    for (const [j, other] of L.flags.entries()) {
      if (i === j) continue;
      const clearance = Math.abs(other[2] - at[2]) - (j === main ? radius : .3) - .3;
      length = Math.min(length, Math.sqrt(clearance ** 2 - (.7 * pennant) ** 2) - .08);
    }
    return { at, height, hoist, streamer, length, pennant };
  });
}

/** The ship labels and dockyard view also need to clear the new staff. */
const peaks = new Map<ShipClassId, { solo: number; crew: number }>();
export function rigHeight(cls: ShipClassId, crew = false) {
  let peak = peaks.get(cls);
  if (!peak) {
    const f = mastFlags(cls)[lookout(cls).main];
    peak = { solo: f.hoist + .1, crew: f.streamer + f.pennant / 2 + .1 };
    peaks.set(cls, peak);
  }
  return crew ? peak.crew : peak.solo;
}
