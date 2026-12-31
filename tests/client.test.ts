import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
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
