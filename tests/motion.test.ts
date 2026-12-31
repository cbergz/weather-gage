import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ClientWorld, LocalLink, type Link } from '../src/client/link.ts';
import { FurlingSail, mapJib, rigWind, squareCanvas } from '../src/client/render/rig.ts';
import { boardingRoute, rudderTip } from '../src/client/ui/instruments.ts';
import { DEFAULT_LIVERY } from '../src/shared/content.ts';
import { deckAt } from '../src/shared/feet.ts';
import { idleInput, TICK, World } from '../src/shared/world.ts';
import type { Profile, ServerMsg } from '../src/shared/types.ts';

const profile: Profile = { playerName: 'Sam', captain: 'nelson', ship: 'brig', livery: DEFAULT_LIVERY.nelson, assist: true };

test('helm indicator points toward the turn and centres with the wheel', () => {
  assert.equal(rudderTip(0).x, 0);
  for (const x of [-1, 1]) {
    const w = new World(1);
    w.spawnBots = false;
    const p = w.join('a', profile), ship = w.ships.get(p.shipId)!;
    Object.assign(ship, { x: 250, z: 60, heading: 0, anchored: false, speed: 7 });
    w.setInput('a', { ...idleInput(), x });
    for (let i = 0; i < 20; i++) w.step();
    assert.equal(Math.sign(ship.heading), x);
    assert.equal(Math.sign(rudderTip(ship.rudder).x), x);
  }
});

test('solo rendering advances by exactly one display interval even at uneven refresh rates', () => {
  for (const fps of [[60], [90], [144], [60, 40, 87, 80, 44, 120]]) {
    const link = new LocalLink(), view = new ClientWorld(link);
    link.server.world.spawnBots = false;
    link.pump(3 * TICK);
    let time = view.view(0)!.time;
    for (let i = 0; i < 300; i++) {
      const dt = 1 / fps[i % fps.length];
      link.pump(dt);
      const next = view.view(dt)!.time;
      assert.ok(Math.abs(next - time - dt) < 1e-9);
      time = next;
    }
    link.close();
  }
});

test('the boarding cue measures from the captain to the facing rail, on either tack', () => {
  const w = new World(5);
  const p = w.join('a', profile), q = w.join('b', profile);
  const s = w.ships.get(p.shipId)!, other = w.ships.get(q.shipId)!;
  Object.assign(s, { x: 0, z: 0, heading: 0 });
  Object.assign(p, { station: 'deck', pz: 0 });
  for (const side of [-1, 1]) {
    Object.assign(other, { x: 12 * side, z: 0, heading: Math.PI });
    p.px = -side * deckAt(s.cls, 0).half;
    const far = boardingRoute(p, s, other, 0);
    assert.equal(Math.sign(far.angle), side);
    assert.equal(far.close, false);
    p.px *= -1;
    const near = boardingRoute(p, s, other, side * Math.PI / 2);
    assert.ok(Math.abs(near.angle) < .001);
    assert.equal(near.close, true);
    assert.equal(near.distance, 5);
  }
});

test('a furled square sail stays close to the yard, even under load or aback', () => {
  for (const tier of [0, 1, 2]) {
    for (const fill of [-.5, 0, 1.2]) {
      const furled = squareCanvas(0, tier, fill, 1, 5);
      assert.ok(furled.height < .06 && Math.abs(furled.depth) < .1);
      const open = squareCanvas(1, tier, fill, 0, 0);
      assert.equal(open.height, 1);
      assert.ok(Math.abs(open.depth) > 0);
      if (fill) assert.equal(Math.sign(open.depth), Math.sign(fill));
    }
  }
});

test('apparent wind draws the pennant aft under way and puts the jibs to leeward', () => {
  const w = new World(5), p = w.join('a', profile), s = w.ships.get(p.shipId)!;
  Object.assign(s, { heading: 0, speed: 10, sail: 1, trim: 1 });
  for (const side of [-1, 1]) {
    const wind = { from: side * Math.PI / 2, strength: 1 };
    const rig = rigWind(s, wind);
    assert.equal(Math.sign(rig.side), -side);
    assert.ok(Math.cos(rig.blow) < 0);
    assert.equal(rig.luff, 0);
    assert.ok(rigWind({ ...s, trim: -.25 }, wind).fill < 0);
  }
});

test('all shipped jibs and aft sails furl along a fixed edge without degenerate transforms', async () => {
  let count = 0;
  for (const cls of ['cutter', 'brig', 'frigate', 'manowar']) {
    const file = await readFile(new URL('../public/models/ship_' + cls + '.glb', import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '');
    gltf.scene.traverse((o) => {
      const jib = o.name.startsWith('jib_');
      if (!jib && o.name !== 'spanker_sail') return;
      assert.ok(o instanceof Mesh);
      count++;
      const { position, uv } = o.geometry.attributes;
      if (jib) {
        mapJib(o.geometry);
        for (let i = 0; i < uv.count; i++) {
          assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1);
          assert.ok(uv.getY(i) >= 0 && uv.getY(i) <= 1);
        }
      }
      const sail = new FurlingSail(o, jib);
      sail.set(0, 1);
      assert.equal(o.visible, false);
      for (const billow of [-1, 0, 1]) {
        sail.set(.25, billow);
        assert.ok(Math.abs(o.matrix.determinant()) > 1e-6);
        const pinned = new Set<string>();
        for (let i = 0; i < position.count; i++) {
          const v = new Vector3().fromBufferAttribute(position, i);
          if (v.distanceTo(v.clone().applyMatrix4(o.matrix)) < .001) pinned.add(v.toArray().join());
        }
        assert.ok(pinned.size >= 5, cls + ' ' + o.name + ' has ' + pinned.size + ' fixed points');
      }
      sail.set(1, 1);
      assert.ok(o.matrix.equals(new Matrix4()));
    });
  }
  assert.equal(count, 11);
});

test('an online running jump changes decks once without lurching on delayed acknowledgements', () => {
  for (const hz of [20, 60, 144]) {
    const w = new World(7);
    w.spawnBots = false;
    const p = w.join('a', profile), q = w.join('b', profile);
    const ship = w.ships.get(p.shipId)!, target = w.ships.get(q.shipId)!;
    Object.assign(ship, { x: 250, z: 60, heading: 0 });
    Object.assign(target, { x: 261.8, z: 60, heading: 0 });
    const deck = deckAt(ship.cls, 0);
    Object.assign(p, { station: 'deck', px: deck.half - 1, pz: 0, py: deck.y });

    // 50 ms in each direction and one snapshot every other host tick.
    let time = 0, receive!: (m: ServerMsg, ack?: [number, number]) => void;
    const inbound: { at: number; deliver: () => void }[] = [], outbound: typeof inbound = [];
    const link: Link = {
      online: true, close() {}, pump() {}, onMessage(fn) { receive = fn; },
      send(m) {
        if (m.t === 'input') outbound.push({ at: time + .05, deliver: () => w.setInput('a', m.input) });
      },
    };
    const client = new ClientWorld(link, 'a');
    let lastX = ship.x + p.px, aboard = 0, transfers = 0;
    for (let frame = 0; frame < hz * 4; frame++) {
      time = frame / hz;
      if (frame === Math.floor(.5 * hz)) client.input({ ...idleInput(), x: 1, jump: true, run: true });
      if (frame === Math.floor(.8 * hz)) client.input(idleInput());
      while (w.time + TICK <= time + 1e-6) {
        while (outbound.length && outbound[0].at <= w.time + 1e-6) outbound.shift()!.deliver();
        w.step();
        if (w.tick % 2 === 0) {
          const snap = w.snapshot(), ack = w.ack('a');
          inbound.push({ at: w.time + .05, deliver: () => receive({ t: 'snap', s: snap }, ack) });
        }
      }
      while (inbound.length && inbound[0].at <= time + 1e-6) inbound.shift()!.deliver();
      const view = client.view(1 / hz);
      if (!view) continue;
      const me = view.players.find((player) => player.id === 'a')!;
      const x = view.ships.find((s) => s.id === (me.aboard || me.shipId))!.x + me.px;
      assert.ok(Math.abs(x - lastX) * hz < 11, 'horizontal snap at ' + hz + ' Hz');
      if (me.aboard !== aboard) transfers++;
      aboard = me.aboard;
      lastX = x;
    }
    assert.equal(transfers, 1);
    assert.equal(aboard, target.id);
    assert.equal(p.aboard, target.id);
    assert.ok(Math.abs(target.x + p.px - lastX) < .05);
  }
});
