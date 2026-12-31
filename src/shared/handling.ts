import { LAYOUT, SHIPS } from './content.ts';
import { approach, clamp, lerp, smooth, toLocal, toWorld, wrap } from './math.ts';
import type { ShipState } from './types.ts';

/** Hull velocity in world space. A broadside inherits the sideways motion too. */
export const velocity = (s: ShipState) => toWorld(s.heading, s.sway ?? 0, s.speed);
export const speedThroughWater = (s: { speed: number; sway?: number }) => Math.hypot(s.speed, s.sway ?? 0);

/** Signed load on the outside rail, shared by the hull, spray and wake. */
export function turnLoad(s: ShipState) {
  return clamp((.7 * s.turn * s.speed - 1.2 * (s.sway ?? 0)) / 10, -1, 1);
}

/** Only an occupied helm moves the rudder. Leaving the post lashes the wheel. */
export function steer(s: ShipState, helm: number, dt: number) {
  // The water helps return the rudder to centre. Pay that resistance
  // again as soon as the blade passes through centre on a reversal.
  const rate = 7.5 - SHIPS[s.cls].tau * .34;
  const step = dt * rate;
  if (s.rudder * helm < 0) {
    const travel = Math.abs(s.rudder) / 1.6;
    s.rudder = travel < step ? approach(0, helm, step - travel) : approach(s.rudder, 0, step * 1.6);
  } else s.rudder = approach(s.rudder, helm, step * (Math.abs(helm) < Math.abs(s.rudder) ? 1.6 : 1));
}

/** Resolve thrust along the keel, rotate momentum into the new heading,
 * then let water resistance arrest the slide. Right turns throw the stern left.
 * Local games and the room host use the same fixed step. */
export function advanceHull(s: ShipState, target: number, tau: number, turnMod: number, off: number, dt: number) {
  const c = SHIPS[s.cls], pinned = s.anchored || !!s.grappled || s.grabbed > 0;
  const accelerating = target > s.speed;
  // A fresh pull as the sails fill. Ease back to the hull's usual acceleration
  // near cruising speed. Leave braking, in-irons and anchor drag alone.
  const fill = !pinned && accelerating && target > 0 && s.speed >= 0
    ? lerp(.35, 1, smooth(.13, .78, s.speed / c.speed)) : 1;
  s.speed += (target - s.speed) * clamp(dt / (tau * (accelerating ? fill : .75)));

  const way = Math.abs(s.speed) / c.speed;
  const bite = .26 + .74 * clamp(way / .42);
  const sweeps = s.fitting === 'sweeps' && way < .45 ? 1.25 : 1;
  const want = s.grappled || (s.anchored && Math.abs(s.speed) < .4) ? 0 :
    s.rudder * c.turn * turnMod * sweeps * bite * (s.grabbed > 0 ? .15 : 1);
  // Short corrections should settle without a long trailing turn.
  // Keep each hull's steady rate and a little more inertia in heavy ships.
  const braking = want * s.turn < 0 || Math.abs(want) < Math.abs(s.turn);
  const response = (10.5 - c.tau * .62) * (braking ? 1.35 : 1);
  s.turn += (want - s.turn) * (1 - Math.exp(-response * dt));
  const yaw = s.turn * dt;
  s.heading = wrap(s.heading + yaw);

  const side = s.sway, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const across = side * cos - s.speed * sin;
  s.speed = s.speed * cos + side * sin;
  const lee = pinned ? 0 : -.35 * s.sail * Math.sin(off);
  const grip = pinned ? 9 : 6.6 - c.tau * .45;
  s.sway = lee + (across - lee) * Math.exp(-grip * dt);
  if (Math.abs(s.sway) < .0001) s.sway = 0;
  const [vx, vz] = velocity(s);
  s.x += vx * dt;
  s.z += vz * dt;
}

/** Closest points on the two keel segments. Continuous sides let hulls slide
 * past each other without catching on the edges of individual sample circles. */
export function hullContact(a: ShipState, b: ShipState, span = .36) {
  const A = LAYOUT[a.cls], B = LAYOUT[b.cls];
  const ax = Math.sin(a.heading), az = -Math.cos(a.heading);
  const bx = Math.sin(b.heading), bz = -Math.cos(b.heading);
  const x = a.x - b.x, z = a.z - b.z;
  const u = ax * x + az * z, v = bx * x + bz * z, c = ax * bx + az * bz;
  const halfA = span * A.length, halfB = span * B.length;
  // When parallel, use a point in the middle of the overlapping length.
  let fa = clamp(1 - c * c < 1e-6 ? -u / 2 : (c * v - u) / (1 - c * c), -halfA, halfA);
  const fb = clamp(v + c * fa, -halfB, halfB);
  fa = clamp(c * fb - u, -halfA, halfA);
  const dx = x + ax * fa - bx * fb, dz = z + az * fa - bz * fb;
  const d = Math.hypot(dx, dz);
  // Recover even when ships have spawned with their centre lines crossing.
  const fallback = d < .0001 ? Math.hypot(x, z) : 0;
  const nx = d >= .0001 ? dx / d : fallback ? x / fallback : 1;
  const nz = d >= .0001 ? dz / d : fallback ? z / fallback : 0;
  return { gap: d - (A.beam + B.beam) / 2, nx, nz, fa, fb,
    cx: b.x + bx * fb + nx * B.beam / 2, cz: b.z + bz * fb + nz * B.beam / 2 };
}

/** Nearly inelastic contact along the normal. The impulse leaves motion
 * along the rail alone. A hit near either end also turns the ship. */
export function resolveContact(a: ShipState, b: ShipState, contact: ReturnType<typeof hullContact>) {
  const { nx, nz, fa, fb } = contact;
  const [sa, forwardA] = toLocal(a.heading, nx, nz);
  const [sb, forwardB] = toLocal(b.heading, nx, nz);
  const armA = fa * sa, armB = fb * sb;
  const closing = (b.speed * forwardB + b.sway * sb) - (a.speed * forwardA + a.sway * sa);
  const approach = closing + b.turn * armB - a.turn * armA;
  if (approach <= 0 || a.grappled === b.id) return 0;

  const ma = SHIPS[a.cls].mass, mb = SHIPS[b.cls].mass;
  const ia = yawInertia(a), ib = yawInertia(b);
  const impulse = 1.04 * approach / (1 / ma + 1 / mb + armA * armA / ia + armB * armB / ib);
  a.speed += impulse * forwardA / ma;
  a.sway += impulse * sa / ma;
  a.turn += impulse * armA / ia;
  b.speed -= impulse * forwardB / mb;
  b.sway -= impulse * sb / mb;
  b.turn -= impulse * armB / ib;
  // Swinging a bow into a neighbour alone should not earn ram damage.
  return Math.max(0, closing);
}

function yawInertia(s: ShipState) {
  const { length, beam } = LAYOUT[s.cls];
  return s.anchored || s.grappled || s.grabbed > 0 ? Infinity : SHIPS[s.cls].mass * (length ** 2 + beam ** 2) / 12;
}
