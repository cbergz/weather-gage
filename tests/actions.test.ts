import assert from 'node:assert/strict';
import { test } from 'node:test';
import { postForKey, prompts } from '../src/client/ui/actions.ts';
import { DEFAULT_LIVERY, LAYOUT } from '../src/shared/content.ts';
import { islandById, TERRAIN } from '../src/shared/terrain.ts';
import type { Profile, ShipClassId } from '../src/shared/types.ts';
import { World } from '../src/shared/world.ts';
import { jumpToPier } from './leap.ts';

function voyage(ship: ShipClassId = 'brig') {
  const w = new World(5);
  w.spawnBots = false;
  const profile: Profile = { playerName: 'Sam', captain: 'nelson', ship, livery: DEFAULT_LIVERY.nelson, assist: true, arm: 'rifle' };
  const p = w.join('sam', profile), s = w.ships.get(p.shipId)!;
  Object.assign(s, { x: 250, z: 60, heading: 0, anchored: true });
  const visible = () => prompts(w.snapshot(), p, s, 0, p.progress.items);
  return { w, p, s, profile, visible };
}

test('each post key takes that post or steps onto deck, and L leaves any post', () => {
  const { w, p, s } = voyage();
  const [x, z] = islandById('sable').dock;
  Object.assign(s, { x, z });
  for (const station of ['helm', 'guns', 'pump', 'deck'] as const) {
    for (const [code, to] of [['KeyF', 'helm'], ['KeyG', 'guns'], ['KeyP', 'pump'], ['KeyL', 'deck']] as const) {
      w.act(p.id, { type: 'station', to: station });
      const destination = postForKey(code, p);
      if (destination) w.act(p.id, { type: 'station', to: destination });
      assert.equal(p.station, station === to ? 'deck' : to, station + ' + ' + code);
      assert.equal(p.island, null);
    }
  }
});

test('the nest only offers a jump, and the command line clears during aiming and flight', () => {
  const { p, visible } = voyage();
  assert.deepEqual(visible(), []);
  Object.assign(p, { station: 'deck', aloft: 'nest', busy: 0 });
  assert.deepEqual(visible(), [['Space', 'Jump out']]);
  for (const k of ['KeyF', 'KeyG', 'KeyP', 'KeyL']) assert.equal(postForKey(k, p), undefined);
  p.aiming = true;
  assert.deepEqual(visible(), []);
  Object.assign(p, { aiming: false, aloft: 'jump', air: 1 });
  assert.deepEqual(visible(), []);
});

test('grapnels have a separate command, only offered when ready and within reach', () => {
  const { w, p, s, profile, visible } = voyage();
  const q = w.ships.get(w.join('bob', profile).shipId)!;
  Object.assign(q, { x: 290, z: 60, heading: 0, anchored: true });
  w.act(p.id, { type: 'grapple' });
  assert.equal(p.station, 'helm');
  assert.deepEqual(visible(), []);
  q.x = 263;
  s.grapnelsReadyAt = w.time + 6;
  assert.deepEqual(visible(), []);
  w.act(p.id, { type: 'grapple' });
  assert.equal(s.grappled, 0);
  s.grapnelsReadyAt = w.time;
  assert.deepEqual(visible(), [['Y', 'Grapple ' + q.livery.name]]);
  w.act(p.id, { type: 'use' });
  assert.equal(s.grappled, 0);
  w.act(p.id, { type: 'grapple' });
  assert.equal(s.grappled, q.id);
  assert.equal(p.station, 'deck');
  assert.deepEqual(visible(), []);
});

test('no command puts the captain ashore and every hull can jump onto every pier', () => {
  for (const cls of Object.keys(LAYOUT) as ShipClassId[]) for (const island of TERRAIN) {
    const { w, s, p } = voyage(cls);
    Object.assign(s, { x: island.dock[0] + 12, z: island.dock[1] });
    for (const station of ['helm', 'guns', 'pump', 'deck'] as const) {
      w.act(p.id, { type: 'station', to: station });
      w.act(p.id, { type: 'use' });
      w.act(p.id, { type: 'grapple' });
      assert.equal(p.station, station);
    }
    jumpToPier(w, p.id, island);
    assert.equal(postForKey('KeyF', p), undefined);
    assert.equal(p.hp, p.hpMax);
    w.act(p.id, { type: 'recall' });
    assert.equal(p.station, 'helm');
  }
});

test('ashore prompts require a waiting ship or an unguarded, stocked chest', () => {
  const { w, p, s, profile, visible } = voyage();
  const i = islandById('sable');
  jumpToPier(w, p.id, i);
  assert.deepEqual(visible(), [['B', 'Back aboard']]);
  s.x += 150;
  assert.deepEqual(visible(), []);
  [p.px, p.pz] = i.treasure;
  const guard = w.join('bob', profile);
  Object.assign(guard, { station: 'ashore', island: i.id, px: p.px, pz: p.pz });
  assert.deepEqual(visible(), []);
  guard.down = 1;
  assert.deepEqual(visible(), [['F', 'Open chest']]);
  w.act(p.id, { type: 'use' });
  assert.equal(p.loot, 'keg');
  assert.deepEqual(visible(), []);
});
