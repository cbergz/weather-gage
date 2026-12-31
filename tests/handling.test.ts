import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { HullMotion } from '../src/client/render/hull-motion.ts';
import { Wake } from '../src/client/render/wake.ts';
import { ShotCamera } from '../src/client/render/shot-camera.ts';
import { postForKey } from '../src/client/ui/actions.ts';
import { DEFAULT_LIVERY, LAYOUT, SHIPS } from '../src/shared/content.ts';
import { advanceHull, hullContact, resolveContact, velocity } from '../src/shared/handling.ts';
import type { ShipClassId, Shot } from '../src/shared/types.ts';
import { Packer, Unpacker } from '../src/shared/wire.ts';
import { idleInput, TICK, World } from '../src/shared/world.ts';

const classes = Object.keys(SHIPS) as ShipClassId[];

function voyage(ship: ShipClassId = 'brig') {
  const w = new World(5);
  w.spawnBots = false;
  const p = w.join('sam', { playerName: 'Sam', captain: 'nelson', ship, livery: DEFAULT_LIVERY.nelson, assist: true });
  const s = w.ships.get(p.shipId)!;
  Object.assign(s, { x: 250, z: 60, heading: 0, speed: SHIPS[ship].speed * .84, sail: 1, sailTarget: 1, anchored: false });
  const ticks = (n: number) => { for (let i = 0; i < n; i++) w.step(); };
  return { w, s, p, ticks };
}

test('a brig answers from anchor and settles at the same steady sail speed', () => {
  const { w, s, ticks } = voyage();
  Object.assign(s, { speed: 0, sail: 0, sailTarget: 0, anchored: true });
  w.setInput('sam', { ...idleInput(), y: 1 });
  ticks(90);
  assert.ok(!s.anchored && s.sail === 1 && s.speed * .82 > 6);
  for (let i = 0; i < 900; i++) advanceHull(s, 12, SHIPS.brig.tau, 1, 0, TICK);
  assert.ok(Math.abs(12 - s.speed) < .01);
});

test('Shift leaves steering, sideways drift and speed unchanged on every hull', () => {
  for (const cls of classes) {
    const trial = (run: boolean) => {
      const { w, s, ticks } = voyage(cls);
      w.setInput('sam', { ...idleInput(), x: 1, y: 1, run });
      ticks(15);
      assert.ok(s.heading > 0 && s.turn > 0);
      const first = s.heading, sway = s.sway;
      ticks(45);
      w.setInput('sam', idleInput());
      ticks(60);
      assert.ok(Math.abs(s.turn) < .01 && Math.abs(s.sway) < .4);
      return { first, sway, angle: s.heading, speed: s.speed, x: s.x, z: s.z };
    };
    assert.deepEqual(trial(true), trial(false), cls);
  }
});

test('switching to the guns leaves the wheel set even while holding Shift', () => {
  const { s, w, p, ticks } = voyage();
  w.setInput(p.id, { ...idleInput(), run: true, x: -1 });
  ticks(15);
  assert.ok(s.rudder === -1 && s.sway > 0);
  w.act(p.id, { type: 'station', to: 'guns' });
  ticks(2);
  assert.equal(p.station, 'guns');
  assert.equal(s.rudder, -1);
});

test('leaving the helm holds the exact rudder setting and keeps the ship turning', () => {
  for (const cls of classes) for (const key of ['KeyL', 'KeyF', 'KeyG', 'KeyP']) {
    for (const direction of [-1, 1]) {
      const { s, w, p, ticks } = voyage(cls);
      w.setInput(p.id, { ...idleInput(), x: direction });
      ticks(3);
      const rudder = s.rudder, heading = s.heading;
      assert.ok(direction * rudder > 0 && Math.abs(rudder) < 1);
      const to = postForKey(key, p)!;
      w.act(p.id, { type: 'station', to });
      w.releaseInput(p.id);
      ticks(45);
      assert.equal(p.station, to);
      assert.equal(s.rudder, rudder);
      assert.ok((s.heading - heading) * direction > .06 && s.turn * direction > 0);
      w.act(p.id, { type: 'station', to: 'helm' });
      ticks(Math.ceil(p.busy / TICK) + 24);
      assert.equal(s.rudder, 0);
      assert.ok(Math.abs(s.turn) < .01);
    }
  }
});

test('a held wheel reaches the usual turn rate and answers a reversal promptly', () => {
  for (const cls of classes) {
    const { s, w, p, ticks } = voyage(cls);
    w.setInput(p.id, { ...idleInput(), x: 1 });
    ticks(36);
    assert.ok(Math.abs(s.turn / SHIPS[cls].turn - 1) < .01);
    w.setInput(p.id, { ...idleInput(), x: -1 });
    ticks(10);
    assert.ok(s.rudder < 0 && s.turn < 0);
  }
});

test('turns preserve momentum then shed sideways speed without adding energy', () => {
  const { s } = voyage();
  s.speed = 12;
  s.turn = .6;
  s.sail = 0;
  advanceHull(s, 12, 4, 1, 0, TICK);
  const [vx] = velocity(s);
  assert.ok(vx > 0 && vx < Math.sin(s.heading) * s.speed / 3);
  assert.ok(Math.hypot(s.speed, s.sway) <= 12);
  for (let i = 0; i < 60; i++) advanceHull(s, 0, 4, 1, 0, TICK);
  assert.ok(Math.abs(s.sway) < .01);
});

test('parallel ships can slide past at different speeds without losing way or turning', () => {
  const { s: a } = voyage();
  const b = { ...a, id: 99, x: a.x + LAYOUT.brig.beam + .5, speed: 4 };
  for (let offset = -18; offset < 18; offset += .5) {
    b.z = a.z + offset;
    const hit = hullContact(a, b);
    assert.ok(Math.abs(hit.gap - .5) < 1e-6);
    assert.equal(resolveContact(a, b, hit), 0);
  }
  assert.equal(a.speed, SHIPS.brig.speed * .84);
  assert.equal(b.speed, 4);
  assert.equal(a.turn, 0);
});

test('a bow hit turns the other ship, conserves linear momentum and gives a lighter hull a bigger shove', () => {
  function ram(cls: ShipClassId) {
    const { s: a } = voyage();
    const L = LAYOUT[cls], ma = SHIPS.brig.mass, mb = SHIPS[cls].mass;
    const b = { ...a, id: 99, cls, speed: 0, heading: Math.PI / 2, x: a.x - L.length * .2,
      z: a.z - LAYOUT.brig.length * .36 - (LAYOUT.brig.beam + L.beam) / 2 };
    const hit = hullContact(a, b), initial = a.speed;
    assert.ok(Math.abs(hit.gap) < .001);
    assert.ok(resolveContact(a, b, hit) > 10);
    assert.ok(a.speed < initial && b.sway < 0 && b.turn < 0);
    const va = velocity(a), vb = velocity(b);
    assert.ok(Math.abs(ma * va[1] + mb * vb[1] + ma * initial) < 1e-6);
    assert.equal(resolveContact(a, b, hit), 0, 'separating hulls do not take a second impulse');
    return Math.abs(b.sway);
  }
  assert.ok(ram('cutter') > ram('manowar'));
});

test('a broadside keeps its gunner through the delayed ripple and network updates', () => {
  const { w, s, p, ticks } = voyage();
  w.act(p.id, { type: 'station', to: 'guns' });
  ticks(20);
  w.setInput(p.id, { ...idleInput(), aimYaw: Math.PI / 2, aimPitch: .1, fire: true });
  const pack = new Packer(), unpack = new Unpacker();
  unpack.read(Packer.whole(w.snapshot()));
  const frame = () => unpack.read(JSON.parse(JSON.stringify(pack.next(w.snapshot()))))!;
  ticks(4);
  const first = frame();
  assert.ok(first.shots.length > 0);
  ticks(9);
  const second = frame();
  assert.equal(second.shots.length, 5);
  assert.ok(second.shots.every((q) => q.gunner === p.id && q.ship === s.id));
  assert.ok(second.shots[0].age > first.shots[0].age);
});

test('shot view follows only one of my balls, holds its impact and returns on release', () => {
  const view = new ShotCamera(), cam = new PerspectiveCamera(58, 16 / 9, .1, 1500);
  const shot: Shot = { id: 4, gunner: 'sam', ship: 5, x: 3, y: 7, z: -20, vx: 8, vy: -13, vz: -70, age: .3, torn: false, ammo: 'round' };
  const next = { ...shot, id: 5, x: 50 };
  const update = (shots: Shot[], held = true, dt = TICK) => view.update(shots, 'sam', 5, held, dt);
  update([{ ...shot, age: .04 }, { ...shot, gunner: 'ann' }, { ...shot, ship: 9 }]);
  assert.equal(view.active, false);
  update([shot, next]);
  assert.ok(view.active);
  view.apply(cam);
  const screen = new Vector3(shot.x, shot.y, shot.z).project(cam);
  assert.ok(Math.abs(screen.x) < .01 && screen.y < 0 && screen.y > -.5 && screen.z < 1);
  const eye = cam.position.clone();
  update([next]);
  view.apply(cam);
  assert.ok(view.active && cam.position.equals(eye));
  update([next], true, .5);
  update([next]);
  assert.equal(view.active, false);
  update([], false);
  update([next]);
  assert.ok(view.active);
  update([next], false);
  assert.equal(view.active, false);
});

test('hull motion settles to the same trim and recoil at different frame rates', () => {
  for (const cls of classes) {
    const motionAt = (hz: number) => {
      const m = new HullMotion();
      m.shove(.36);
      for (let i = 0; i < hz / 2; i++) m.update(1 / hz, SHIPS[cls].tau, 12, .4, .02, -.13);
      const pose = [m.pitch, m.roll, m.lift];
      assert.ok(m.pitch > 0 && m.roll < 0 && m.lift > 0);
      m.update(0, SHIPS[cls].tau, 8, 0, 0, 0);
      assert.deepEqual([m.pitch, m.roll, m.lift], pose);
      m.update(10, SHIPS[cls].tau, 12, 0, 0, 0);
      assert.ok(Math.max(Math.abs(m.roll), Math.abs(m.pitch), Math.abs(m.lift)) < 1e-5);
      return pose;
    };
    const ref = motionAt(60);
    for (const hz of [20, 144]) motionAt(hz).forEach((v, i) => assert.ok(Math.abs(v - ref[i]) < 1e-8));
  }
});

test('the wake samples a continuous path at any frame rate, fades at rest and resets after a jump', () => {
  const trace = (hz: number) => {
    const { s } = voyage();
    const wake = new Wake(LAYOUT[s.cls].beam), g = wake.mesh.geometry;
    for (let i = 0; i <= hz * 3; i++) {
      s.z = 60 - 12 * i / hz;
      wake.update(s, i / hz, true);
    }
    const result = g.getAttribute('position').array.slice();
    assert.ok(g.drawRange.count > 0 && wake.mesh.visible);
    s.speed = 0;
    for (let i = 1; i <= 100; i++) wake.update(s, 3 + i / 10, true);
    assert.equal(wake.mesh.visible, false);
    assert.equal(g.drawRange.count, 0);
    s.speed = 8;
    for (let i = 1; i <= 10; i++) wake.update(s, 13 + i / 10, true);
    s.x += 400;
    wake.update(s, 14.1, true);
    assert.ok(g.getAttribute('position').getX(0) > 600);
    assert.ok(g.getAttribute('position').getX(11) > 600);
    wake.update(s, 14.2, false);
    assert.equal(g.drawRange.count, 0);
    wake.dispose();
    return result;
  };
  const ref = trace(60);
  for (const hz of [20, 144]) trace(hz).forEach((v, i) => assert.ok(Math.abs(v - ref[i]) < 1e-5));
});
