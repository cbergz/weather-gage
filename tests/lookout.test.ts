import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIVERY, LAYOUT, SHOULDER } from '../src/shared/content.ts';
import { deckAt, lookout, onLadder } from '../src/shared/feet.ts';
import { bearing } from '../src/shared/math.ts';
import type { ArmId, PlayerInput, PlayerState, Profile, ServerMsg, ShipClassId } from '../src/shared/types.ts';
import { idleInput, TICK, World } from '../src/shared/world.ts';
import { ClientWorld, type Link } from '../src/client/link.ts';
import { mastFlags } from '../src/client/render/rig.ts';
import { lookoutMesh } from '../src/client/render/lookout.ts';

const hulls = Object.keys(LAYOUT) as ShipClassId[];
function sail(ship: ShipClassId = 'brig', arm: ArmId = 'pistol') {
  const w = new World(5);
  w.spawnBots = false;
  const profile: Profile = { playerName: 'Ann', captain: 'nelson', ship, livery: DEFAULT_LIVERY.nelson, assist: true, arm };
  const p = w.join('ann', profile), s = w.ships.get(p.shipId)!, L = lookout(ship);
  Object.assign(s, { x: 250, z: 60, heading: 0, anchored: true });
  const run = (ticks: number, input: Partial<PlayerInput> = {}) => {
    w.setInput(p.id, { ...idleInput(), ...input });
    for (let i = 0; i < ticks; i++) w.step();
  };
  w.act(p.id, { type: 'station', to: 'deck' });
  run(10);
  return { w, s, p, run, L, profile };
}

test('walking from the wheel climbs every mainmast, stops, reverses and returns to deck', () => {
  for (const cls of hulls) {
    const { w, s, p, run, L } = sail(cls);
    run(80, { y: 1 });
    assert.ok(onLadder(p) && p.py > L.base + 1 && p.py < L.top, cls);
    const midway = p.py;
    run(15, { fire: true, shoot: true, jump: true, scope: true });
    assert.equal(p.moving, 0);
    assert.equal(p.py, midway);
    assert.equal(p.air, 0);
    assert.equal(p.pistol + p.swing, 0);
    w.act(p.id, { type: 'grapple' });
    w.act(p.id, { type: 'station', to: 'helm' });
    assert.equal(p.station, 'deck');
    assert.equal(p.aloft, 'up');
    run(5, { y: -1 });
    assert.ok(p.py < midway);
    run(260, { y: 1 });
    assert.equal(p.aloft, 'nest');
    assert.equal(p.py, L.top);
    const a = w.where(p);
    s.x += 9;
    s.z -= 6;
    run(30);
    const b = w.where(p);
    assert.ok(Math.abs(b.x - a.x - 9) < .001 && Math.abs(b.z - a.z + 6) < .001);
    w.act(p.id, { type: 'grapple' });
    assert.equal(p.aloft, 'nest');
    run(28, { y: -1 });
    assert.ok(onLadder(p) && p.py < L.top);
    run(260, { y: -1 });
    assert.equal(p.aloft, '');
    assert.equal(p.py, deckAt(cls, p.pz).y);
    w.act(p.id, { type: 'station', to: 'helm' });
    assert.equal(p.station, 'helm');
  }
});

test('passing the ladder, jumping or using grapnels beside it does not attach the captain', () => {
  const { w, p, run, L } = sail();
  Object.assign(p, { px: -1.3, pz: L.rung, py: L.base });
  run(15, { x: 1 });
  assert.ok(p.px > 1 && !p.aloft);
  p.px = 0;
  w.act(p.id, { type: 'grapple' });
  assert.equal(p.aloft, '');
  run(6, { y: 1, jump: true });
  assert.ok(!p.aloft && p.air > 0);
});

test('the rail keeps a lookout on the platform and walking forward through the aft opening descends', () => {
  const { run, p, L } = sail();
  run(240, { y: 1 });
  run(80, { x: 1, run: true });
  assert.equal(p.aloft, 'nest');
  assert.ok(p.px > .8 && Math.hypot(p.px, p.pz - L.centre) <= L.radius - .22);
  assert.equal(p.py, L.top);
  Object.assign(p, { px: 0, pz: L.f + .5 });
  run(26, { y: 1, aimYaw: Math.PI });
  assert.equal(p.aloft, 'down');
  assert.ok(p.py < L.top - 1);
  const y = p.py;
  run(10);
  assert.equal(p.py, y);
  run(5, { y: 1 });
  assert.ok(p.py > y, 'after a pause, W goes up even when looking aft');
});

test('jumping sideways from every nest clears the rail, splashes once and allows a safe return', () => {
  for (const cls of hulls) {
    const { w, p, run, L } = sail(cls);
    run(310, { y: 1 });
    run(1, { jump: true, x: 1 });
    assert.equal(p.aloft, 'jump', cls);
    assert.ok(p.air > 0 && p.py > L.top);
    run(105);
    assert.equal(p.station, 'swim', cls);
    assert.equal(p.aloft, '');
    assert.equal(p.hp, p.hpMax);
    assert.equal(w.events.filter(e => e.type === 'splash' && e.high).length, 1);
    assert.ok(!w.events.some(e => e.type === 'landing'));
    w.act(p.id, { type: 'recall' });
    assert.equal(p.station, 'helm');
  }
});

test('landing on the original deck hurts once according to the drop and holding Space does not bounce', () => {
  for (const cls of ['brig', 'frigate', 'manowar'] as const) {
    const { w, p, run, L } = sail(cls);
    run(310, { y: 1 });
    run(35, { jump: true });
    assert.equal(p.hp, p.hpMax);
    assert.equal(p.aloft, 'jump');
    run(70, { jump: true });
    assert.equal(p.aloft, '');
    assert.equal(p.station, 'deck');
    assert.equal(p.aboard, 0);
    assert.ok(p.air < 0);
    assert.equal(p.py, deckAt(cls, p.pz).y);
    const damage = Math.round((L.top - p.py) * .85);
    assert.equal(p.hp, p.hpMax - damage);
    assert.deepEqual(w.events.filter(e => e.type === 'landing').map(e => e.dmg), [damage]);
    assert.ok(!w.events.some(e => e.type === 'boarded'));
    run(1);
    run(1, { jump: true });
    run(40);
    assert.equal(p.hp, p.hpMax - damage, 'a normal hop costs no health');
  }
});

test('holding jump on the ladder is safe and even a wounded captain survives a deck landing', () => {
  const { p, run } = sail();
  run(80, { y: 1 });
  run(200, { y: 1, jump: true });
  assert.equal(p.aloft, 'nest');
  run(1);
  p.hp = 4;
  p.hurt = 0;
  run(1, { jump: true });
  run(90);
  assert.equal(p.hp, 1);
  assert.equal(p.down, 0);
  assert.equal(p.station, 'deck');
});

test('a running jump can land on another deck or clear it without catching the rail in midair', () => {
  for (const clear of [false, true]) {
    const { w, p, run, profile } = sail();
    run(280, { y: 1 });
    const other = w.join('bob', profile), target = w.ships.get(other.shipId)!;
    Object.assign(target, { x: clear ? 260 : 265.5, z: 60, heading: 0, anchored: true, grace: 0, sheltered: false });
    const sprint = { x: 1, run: true };
    run(1, { ...sprint, jump: true });
    run(39, clear ? sprint : {});
    assert.equal(p.aloft, 'jump');
    assert.equal(p.aboard, 0);
    assert.equal(p.hp, p.hpMax);
    run(60, clear ? sprint : {});
    assert.equal(p.station, clear ? 'swim' : 'deck');
    assert.equal(p.aboard, clear ? 0 : target.id);
    assert.equal(p.hp < p.hpMax, !clear);
    assert.equal(w.events.filter(e => e.type === 'landing').length, clear ? 0 : 1);
    assert.equal(w.events.filter(e => e.type === 'boarded').length, clear ? 0 : 1);
  }
});

test('the lookout and an opposing player can shoot each other on the tallest ship', () => {
  for (const arm of ['rifle', 'pistol'] as const) {
    const { w, p, run, profile } = sail('manowar', arm);
    const q = w.join('bob', { ...profile, ship: 'cutter' });
    const other = w.ships.get(q.shipId)!;
    Object.assign(other, { x: 272, z: 60, heading: 0, anchored: true });
    run(310, { y: 1 });
    assert.equal(p.aloft, 'nest');
    function fire(from: PlayerState, at: PlayerState) {
      const a = w.where(from), b = w.where(at), x = b.x - a.x, z = b.z - a.z, d = Math.hypot(x, z);
      const yaw = bearing(x, z) - Math.asin(SHOULDER / d);
      const pitch = Math.atan2(b.y + 1.25 - a.y - 1.95, Math.sqrt(d * d - SHOULDER * SHOULDER));
      w.setInput(from.id, { ...idleInput(), aimYaw: yaw, aimPitch: pitch, shoot: true });
      w.step();
      w.setInput(from.id, idleInput());
    }
    w.act(q.id, { type: 'station', to: 'deck' });
    run(10);
    fire(p, q);
    assert.ok(q.hp < q.hpMax, arm + ' from above');
    fire(q, p);
    assert.ok(p.hp < p.hpMax, arm + ' from below');
    assert.equal(p.aloft, 'nest');
    assert.ok(p.pistol > 0);
  }
});

test('each ladder reaches its platform and the entire flag and pennant clear the rig', () => {
  for (const cls of hulls) {
    const L = lookout(cls), layout = LAYOUT[cls], mesh = lookoutMesh(cls);
    assert.equal(mesh.geometry, lookoutMesh(cls).geometry);
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    assert.ok(bounds.min.y < L.base && bounds.max.y > L.top);
    assert.ok(bounds.max.z >= -L.f);
    for (const [i, flag] of mastFlags(cls).entries()) {
      // Worst-case vertical sag in each vertex shader, including the tapered tail.
      const bottom = flag.hoist - 1.22 * flag.height;
      assert.ok(bottom > layout.flags[i][1]);
      if (i === L.main) assert.ok(bottom > L.top + 2.5);
      assert.ok(flag.streamer - .94 * flag.pennant > flag.hoist);
      for (const [j, other] of layout.flags.entries()) if (i !== j) {
        const gap = Math.abs(other[2] - flag.at[2]) - (j === L.main ? L.radius : .3);
        assert.ok(Math.hypot(flag.length + .08, flag.pennant * .7) < gap);
        assert.ok(Math.hypot(flag.height * 1.6 + .08, flag.height * .17) < gap);
      }
    }
  }
});

test('predicted ladder travel agrees with the host after stopping midway and after descending', () => {
  for (const hz of [20, 60, 144]) {
    const { w, p } = sail();
    const start = w.time;
    let time = 0, receive!: (m: ServerMsg, ack?: [number, number]) => void;
    const controls: { at: number; input: PlayerInput }[] = [], replies: { at: number; send: () => void }[] = [];
    const link: Link = {
      online: true, close() {}, pump() {}, onMessage(fn) { receive = fn; },
      send(m) { if (m.t === 'input') controls.push({ at: time + .05, input: m.input }); },
    };
    const client = new ClientWorld(link, p.id);
    const states = new Set<string>();
    let y = p.py;
    for (let frame = 0; frame <= hz * 18; frame++) {
      time = frame / hz;
      if (time === .5 || time === 4) client.input({ ...idleInput(), y: 1 });
      if (time === 3 || time === 10 || time === 17) client.input(idleInput());
      if (time === 11) client.input({ ...idleInput(), y: -1 });
      while (w.time + TICK <= start + time + 1e-6) {
        while (controls.length && controls[0].at <= w.time - start) w.setInput(p.id, controls.shift()!.input);
        w.step();
        if (w.tick % 2 === 0) {
          const snap = w.snapshot(), ack = w.ack(p.id);
          replies.push({ at: w.time - start + .05, send: () => receive({ t: 'snap', s: snap }, ack) });
        }
      }
      while (replies.length && replies[0].at <= time) replies.shift()!.send();
      const me = client.view(1 / hz)?.players[0];
      if (!me) continue;
      states.add(me.aloft);
      assert.ok(Math.abs(y - me.py) * hz < 11, 'height jumped at ' + hz + ' Hz');
      y = me.py;
      if (time === 3.75 || time === 18) assert.ok(Math.abs(y - p.py) < .08);
    }
    assert.deepEqual([...states], ['', 'up', 'nest', 'down']);
    assert.equal(p.aloft, '');
  }
});
