import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIVERY, GUN_ARC, ISLANDS } from '../src/shared/content.ts';
import { chartHeights, seaHeights } from '../src/client/render/seabed.ts';
import { islandById, groundHeight } from '../src/shared/terrain.ts';
import { World } from '../src/shared/world.ts';
import { Impacts, gunStatus, shoreBearing } from '../src/client/ui/instruments.ts';
import { Input } from '../src/client/input.ts';
import { Voice } from '../src/client/voice.ts';
import { ClientWorld, LocalLink, type Online } from '../src/client/link.ts';

function mockBrowserProperty(t: TestContext, obj: object, name: string, value: unknown) {
  const old = Object.getOwnPropertyDescriptor(obj, name);
  Object.defineProperty(obj, name, { configurable: true, value });
  t.after(() => { if (old) Object.defineProperty(obj, name, old); else Reflect.deleteProperty(obj, name); });
}

test('unlocked clicks and drags are distinct, and focus changes clear all controls', (t) => {
  const win = new EventTarget(), canvas = new EventTarget();
  mockBrowserProperty(t, globalThis, 'addEventListener', win.addEventListener.bind(win));
  mockBrowserProperty(t, globalThis, 'document', new EventTarget());
  const input = new Input(canvas as HTMLElement);
  input.enabled = true;
  const click = () => canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
  const lift = () => win.dispatchEvent(Object.assign(new Event('mouseup'), { button: 0 }));
  const drag = () => win.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 12, movementY: -1 }));
  click(); lift();
  assert.ok(input.taps.delete('Fire'));
  click(); drag(); lift();
  assert.equal(input.taps.size, 0);
  assert.equal(input.dx, 12);
  for (const code of ['KeyW', 'KeyV', 'Space']) win.dispatchEvent(Object.assign(new Event('keydown'), { code }));
  click();
  canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 1 }));
  win.dispatchEvent(new Event('blur'));
  drag(); lift();
  assert.deepEqual(input.take(), { dx: 0, dy: 0, wheel: 0 });
  assert.equal(input.keys.size + input.taps.size, 0);
  assert.equal(input.glass, false);
  input.release();
  win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Space' }));
  click(); lift();
  assert.equal(input.keys.size + input.taps.size, 0);
});

test('releasing push-to-talk during the permission prompt keeps the microphone silent', async (t) => {
  const track = { enabled: true, stop() {} };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  let grant!: () => void;
  const permission = new Promise<typeof stream>((resolve) => { grant = () => resolve(stream); });
  t.mock.getter(Voice, 'possible', () => true);
  mockBrowserProperty(t, navigator, 'mediaDevices', { getUserMedia: () => permission });
  const voice = new Voice({ tell() {} } as unknown as Online, () => undefined);
  voice.hold = true;
  const down = voice.key(true);
  await voice.key(false);
  grant();
  await down;
  assert.equal(voice.live, false);
  assert.equal(track.enabled, false);
  await voice.key(true);
  assert.equal(track.enabled, true);
  await voice.key(false);
  assert.equal(track.enabled, false);
  voice.close();
});

test('a tab that misses the last frames can collect pending rewards exactly once', () => {
  const link = new LocalLink(), client = new ClientWorld(link);
  link.server.world.spawnBots = false;
  link.server.world.events.push({ type: 'xp', player: 'a', amount: 50, why: 'Victory' });
  link.pump(.1);
  link.server.world.events.push({ type: 'over', winner: 'blue', pay: [{ player: 'a', gold: 120, xp: 250 }] });
  link.pump(.1);
  assert.deepEqual(client.drain(), []);
  assert.deepEqual(client.drain(client.last!.time).map((e) => e.type), ['xp', 'over']);
  assert.deepEqual(client.drain(client.last!.time), []);
});

test('the compass switches from chest to pier, then to the actual ship in the water', () => {
  const w = new World(5);
  w.spawnBots = false;
  const p = w.join('a', { playerName: 'Ann', captain: 'nelson', livery: DEFAULT_LIVERY.nelson, ship: 'brig', assist: true });
  const ship = w.ships.get(p.shipId)!;
  assert.equal(shoreBearing(p, ship, [], 0), undefined);
  const i = islandById('zephyr'), item = ISLANDS[i.id].item!;
  p.station = 'ashore'; p.island = i.id;
  [p.px, p.pz] = i.dock;
  const chest = shoreBearing(p, ship, [], 0)!;
  assert.equal(chest.label, 'Chest');
  assert.ok(chest.angle < 0);
  assert.equal(shoreBearing(p, ship, [item], 0)?.label, 'Pier');
  p.loot = item;
  [p.px, p.pz] = i.treasure;
  const pier = shoreBearing(p, ship, [], 0)!;
  assert.equal(pier.label, 'Pier');
  assert.ok(pier.angle > 0);
  assert.equal(pier.distance, chest.distance);
  p.station = 'swim'; p.island = null;
  ship.x = p.px + 3; ship.z = p.pz + 4;
  assert.equal(shoreBearing(p, ship, [], 0)?.distance, 5);
});

test('gun guidance distinguishes truce, changing posts, reloading and the traverse stops', () => {
  assert.match(gunStatus('port', 0, 0, .5, 1.01).text, /Truce · 2/);
  assert.equal(gunStatus('port', 0, 0, .2, 0).ready, false);
  assert.match(gunStatus('starboard', 0, .01, 0, 0).text, /Reloading 0.1/);
  assert.equal(gunStatus('port', GUN_ARC, 0, 0, 0).ready, true);
  assert.match(gunStatus('port', GUN_ARC + .12, 0, 0, 0).text, /limit · Aim left/);
  assert.match(gunStatus('port', -2, 0, 0, 0).text, /Aim right/);
});

test('the impact report groups a ripple of hits and clears between exchanges', () => {
  const hits = new Impacts();
  hits.record(2, true); hits.record(2.2, false); hits.record(2.5, false);
  assert.equal(hits.label(3), 'Hull ×2 · Rigging ×1');
  assert.equal(hits.label(4), '');
  hits.record(5, true);
  assert.equal(hits.label(5), 'Rigging ×1');
});

test('chart and foam heights match the collision surface including coastlines', () => {
  const n = 129, span = 2700;
  const encode = (h: number) => Math.round((h + 20) * 100);
  const chart = chartHeights(n, span), foam = seaHeights(n, span, encode);
  const at = (i: number) => (i / n - .5) * span;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * n + x;
    assert.equal(chart[k], Math.fround(groundHeight(at(x), at(y))));
    const heights = [.25, .75].flatMap((a) => [.25, .75].map((b) => groundHeight(at(x + a), at(y + b))));
    assert.equal(foam[k], encode(Math.max(...heights)));
  }
});
