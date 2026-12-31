// A person at the keyboard, for the tests: leave the wheel, run at the rail and jump.
import { LAYOUT } from '../src/shared/content.ts';
import assert from 'node:assert/strict';
import type { Island } from '../src/shared/terrain.ts';
import { bearing, toLocal, toWorld } from '../src/shared/math.ts';
import { deckAt } from '../src/shared/feet.ts';
import type { World } from '../src/shared/world.ts';
import { idleInput } from '../src/shared/world.ts';

/** Cross from the deck you are on to another ship. Resolves to the seconds it took, or -1 if you got wet or ran out of time. */
export function leap(w: World, id: string, to: number, { run = true, hook = true, seconds = 14 } = {}): number {
  const p = w.players.get(id)!; if (hook) w.act(id, { type: 'grapple' }); if (p.station !== 'deck') w.act(id, { type: 'station', to: 'deck' }); const goal = to === p.shipId ? 0 : to;
  for (let k = 0; k < seconds * 30; k++) {
    if (p.station === 'swim') return -1; if (p.aboard === goal && p.air <= 0 && p.busy <= 0 && k > 3) { w.setInput(id, idleInput()); return k / 30; }
    const s = w.ships.get(p.aboard || p.shipId)!, q = w.ships.get(to)!, a = w.where(p), [st] = toLocal(s.heading, q.x - s.x, q.z - s.z), side = Math.sign(st) || 1, edge = deckAt(s.cls, p.pz).half - side * p.px;
    // step out from the masts, walk to the waist, then run straight at her
    const spot = [0, 2, -2, 3.5, -3.5, 5, -5].find((x) => LAYOUT[s.cls].masts.every((m) => Math.abs(m.f - x) > 1.3)) ?? 0, out = side * p.px > 1.1, ready = p.air > 0 || Math.abs(p.pz - spot) < .8;
    w.setInput(id, { ...idleInput(), aimYaw: ready || !out ? s.heading + side * Math.PI / 2 : s.heading + (p.pz < spot ? 0 : Math.PI), y: 1, run: ready && run, jump: ready && edge < 1.2 && p.air <= 0 && p.busy <= 0 && p.aboard !== goal && k % 2 === 0 }); w.step();
  }
  return -1;
}

/** Start at the port rail alongside the pier, then use normal movement to land. */
export function jumpToPier(w: World, id: string, i: Island) {
  const p = w.players.get(id)!, s = w.ships.get(p.shipId)!;
  const heading = bearing(i.pier.bx - i.pier.ax, i.pier.bz - i.pier.az);
  const forward = LAYOUT[s.cls].length * .28;
  const [dx, dz] = toWorld(heading, (LAYOUT[s.cls].beam + i.pier.w) / 2 + 2.5, forward);
  Object.assign(s, { x: i.dock[0] + dx, z: i.dock[1] + dz, speed: 0, sway: 0, turn: 0, heading, sail: 0, sailTarget: 0, anchored: true });
  w.act(id, { type: 'station', to: 'deck' });
  const pz = -forward - 2, d = deckAt(s.cls, pz);
  Object.assign(p, { px: -d.half + .1, pz, py: d.y, air: 0, busy: 0 });
  w.setInput(id, { ...idleInput(), x: -1, jump: true, aimYaw: heading });
  for (let n = 0; n < 50 && p.station === 'deck'; n++) w.step();
  w.setInput(id, idleInput());
  assert.equal(p.station, 'ashore', s.cls + ' → ' + i.id);
  assert.equal(p.island, i.id);
  assert.equal(p.py, i.pier.y);
}
