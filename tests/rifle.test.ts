import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClientWorld } from '../src/client/link.ts';
import type { Link } from '../src/client/link.ts';
import { RifleScope, scopeFov, scopeSensitivity } from '../src/client/render/scope.ts';
import { clearTo, EYE, RIFLE_PITCH, shotRay, sightLine } from '../src/shared/aim.ts';
import { ARMS, DEFAULT_LIVERY, LAYOUT, reloadSeconds } from '../src/shared/content.ts';
import { lookout } from '../src/shared/feet.ts';
import { World, idleInput, TICK } from '../src/shared/world.ts';
import type { Profile } from '../src/shared/types.ts';

function nest(distance = 220) {
  const w = new World(5);
  w.spawnBots = false;
  const profile: Profile = { playerName: 'Sam', ship: 'manowar', captain: 'nelson', livery: DEFAULT_LIVERY.nelson, assist: true, arm: 'rifle' };
  const p = w.join('sam', profile), q = w.join('bob', { ...profile, ship: 'brig' });
  const a = w.ships.get(p.shipId)!, b = w.ships.get(q.shipId)!;
  Object.assign(a, { x: 250, z: 60, heading: 0, anchored: true });
  Object.assign(b, { x: 250 + distance, z: 60, heading: 0, anchored: true });
  const L = lookout(a.cls);
  Object.assign(p, { station: 'deck', aloft: 'nest', px: 0, pz: L.centre - .7, py: L.top });
  const run = (n: number) => { for (let i = 0; i < n; i++) w.step(); };
  run(20);
  function aim(height = 1.2, offset = 0) {
    const to = w.where(q);
    const { yaw, pitch } = sightLine(w.where(p), { ...to, y: to.y + height }, offset)!;
    return { ...idleInput(), aimYaw: yaw, aimPitch: pitch, scope: true, shoot: true, seen: w.time };
  }
  return { w, p, q, a, b, aim, run };
}

test('scope zoom has constant screen sensitivity and recoil settles without changing the aim', () => {
  const scope = new RifleScope();
  for (const power of [4, 6, 8, 10, 12])
    assert.ok(Math.abs(scopeSensitivity(scopeFov(power)) * power - 1) < 1e-8);
  for (let i = 0; i < 10; i++) scope.update(true, -1, 1, TICK);
  assert.equal(scope.power, 12);
  scope.fire();
  assert.ok(scope.recoil > 0);
  for (let i = 0; i < 30; i++) scope.update(true, 1, 1, TICK);
  assert.equal(scope.power, 4);
  assert.ok(scope.recoil < 1e-6);
  assert.equal(scope.update(false, 1, 0, TICK), 17);
  assert.equal(scope.active, false);
});

test('the scope and the ball use the same 3D distance from the highest nest', () => {
  for (const x of [3, 70, 240, 249]) {
    const from = { x: 0, y: 45, z: 0 }, to = { x, y: 3, z: 0 };
    const line = sightLine(from, to)!;
    const { origin, direction } = shotRay(from, line.yaw, line.pitch);
    assert.ok(Math.abs(line.pitch) < RIFLE_PITCH);
    for (const k of ['x', 'y', 'z'] as const) assert.ok(Math.abs(origin[k] + direction[k] * line.distance - to[k]) < 1e-8);
    assert.equal(line.distance < ARMS.rifle.range, x < 249);
  }
  for (const x of [240, 249]) {
    const g = nest(x);
    g.w.setInput(g.p.id, g.aim());
    g.w.step();
    assert.equal(g.q.hp, x === 240 ? 50 : 100);
  }
});

test('rifle shots preserve their lateral offset on both sides of a moving captain', () => {
  for (const side of [-1, 1]) {
    for (const [height, offset, damage] of [
      [1.2, .46, 50], [1.2, .48, 0], // coat edge
      [1.75, .26, 85], [1.75, .28, 50], [1.75, .37, 0], // head, graze, clear miss
      [2.06, 0, 0],
    ]) {
      const { a, b, w, p, q, run, aim } = nest();
      Object.assign(a, { speed: 8, anchored: false, sail: 1, sailTarget: 1, heading: Math.PI });
      Object.assign(b, { speed: 12, anchored: false, sail: 1, sailTarget: 1 });
      run(15);
      const tap = aim(height, offset * side);
      const { origin } = shotRay(w.where(p), tap.aimYaw, tap.aimPitch), target = w.where(q);
      const across = (origin.x - target.x) * Math.cos(tap.aimYaw) + (origin.z - target.z) * Math.sin(tap.aimYaw);
      assert.ok(Math.abs(across - side * offset) < 1e-8);
      run(5);
      w.setInput(p.id, tap);
      run(1);
      assert.equal(q.hp, 100 - damage, `height ${height}, offset ${offset * side}`);
    }
  }
});

test('a tap keeps the bearing and frame at trigger time as both ships move', () => {
  for (const delay of [1, 3, 6, 10]) {
    const { a, b, w, p, q, run, aim } = nest();
    Object.assign(a, { speed: 8, anchored: false, sail: 1, sailTarget: 1, heading: Math.PI });
    Object.assign(b, { speed: 12, anchored: false, sail: 1, sailTarget: 1 });
    run(15);
    const tap = aim(1.75);
    run(delay);
    w.setInput(p.id, tap);
    w.setInput(p.id, { ...idleInput(), aimYaw: tap.aimYaw + .25, seen: w.time });
    run(2);
    assert.equal(q.hp, 15);
    assert.ok(w.events.some(e => e.type === 'wound' && e.head));
    assert.equal(w.events.filter(e => e.type === 'pistol').length, 1);
  }
});

test('during a gap in snapshots the shot uses the last frame actually on screen', () => {
  for (const hz of [20, 60, 144]) {
    const { a, b, w, p, q, run, aim } = nest();
    Object.assign(a, { speed: 8, anchored: false, sail: 1, sailTarget: 1, heading: Math.PI });
    Object.assign(b, { speed: 12, anchored: false, sail: 1, sailTarget: 1 });
    run(15);
    const tap = aim();
    let deliver!: Parameters<Link['onMessage']>[0];
    const client = new ClientWorld({
      online: true, pump() {}, close() {},
      onMessage(cb) { deliver = cb; },
      send(m) { if (m.t === 'input') w.setInput(p.id, m.input); },
    }, p.id);
    deliver({ t: 'snap', s: w.snapshot() });
    for (let i = 0; i < Math.round(.25 * hz); i++) {
      assert.equal(client.view(1 / hz)!.time, tap.seen);
    }
    run(8);
    client.input({ ...tap, seen: undefined });
    run(1);
    assert.equal(q.hp, 50);
  }
});

test('the rifle reloads in six seconds, or 4.8 with the flask, without extra shots', () => {
  for (const kit of ['', 'flask']) {
    const { p, w, run } = nest();
    p.kit = kit;
    const reload = kit ? 4.8 : 6;
    assert.ok(Math.abs(reloadSeconds('rifle', kit) - reload) < 1e-8);
    w.setInput(p.id, { ...idleInput(), shoot: true, scope: true });
    const count = () => w.events.filter(e => e.type === 'pistol').length;
    run(Math.round(reload / TICK));
    assert.equal(count(), 1);
    run(1);
    assert.equal(count(), 2);
  }
});

test('a moving mast blocks the shot where it was when the shooter clicked', () => {
  const { w, p, q, run, aim } = nest();
  const wall = w.join('wall', { playerName: 'Wall', ship: 'manowar', captain: 'nelson', livery: DEFAULT_LIVERY.nelson, assist: true });
  const hull = w.ships.get(wall.shipId)!;
  const mast = LAYOUT[hull.cls].masts[1];
  const initial = aim(), from = w.where(p), ray = shotRay(from, initial.aimYaw, initial.aimPitch);
  const at = 110;
  Object.assign(hull, { heading: 0, anchored: true, x: ray.origin.x + at * ray.direction.x, z: ray.origin.z + at * ray.direction.z + mast.f });
  run(2);
  const tap = aim(), { origin, direction } = shotRay(w.where(p), tap.aimYaw, tap.aimPitch);
  assert.equal(origin.y, w.where(p).y + EYE);
  assert.ok(clearTo(230, origin, direction, [hull], w.time) < 115);
  Object.assign(hull, { speed: 10, sail: 1, sailTarget: 1, anchored: false });
  run(6);
  assert.equal(clearTo(230, origin, direction, [hull], w.time), 230);
  w.setInput(p.id, tap);
  run(1);
  assert.equal(q.hp, 100);
  assert.ok(w.events.some(e => e.type === 'pistol' && e.range < 115));
});
