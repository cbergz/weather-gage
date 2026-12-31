import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIVERY, ISLANDS, LAYOUT, LOST, SHIPS, WORLD_RADIUS } from '../src/shared/content.ts';
import { TERRAIN, groundHeight, walkHeight } from '../src/shared/terrain.ts';
import { World, idleInput } from '../src/shared/world.ts';
import { GameServer } from '../src/shared/server.ts';
import { idealBrace, pointOfSail, trimQuality, windOff } from '../src/shared/sea.ts';
import { bearing, wrap } from '../src/shared/math.ts';
import type { IslandId, Profile, ShipClassId, Snapshot } from '../src/shared/types.ts';

import { JUMP, deckAt } from '../src/shared/feet.ts';
import { jumpToPier, leap } from './leap.ts';

const profile = (ship: ShipClassId = 'brig', assist = true): Profile => ({ playerName: 'Test', captain: 'nelson', ship, livery: DEFAULT_LIVERY.nelson, assist });
function solo(ship: ShipClassId = 'brig', assist = true) {
  const w = new World(3); w.spawnBots = false; const p = w.join('me', profile(ship, assist)), s = w.ships.get(p.shipId)!;
  s.x = 250; s.z = 60; s.anchored = false; return { w, p, s, run: (sec: number, i = {}) => { w.setInput('me', { ...idleInput(), ...i }); for (let k = 0; k < sec * 30; k++) w.step(); } };
}

test('a player at the helm cannot fire, and a player at the guns cannot steer', () => {
  const { w, p, s, run } = solo();
  run(1, { fire: true, aimYaw: s.heading + Math.PI / 2 }); assert.equal(w.shots.length, 0, 'helm must not fire');
  w.act('me', { type: 'station', to: 'guns' }); assert.equal(p.station, 'guns');
  const r = s.rudder; run(1, { x: 1, aimYaw: s.heading + Math.PI / 2 }); assert.equal(s.rudder, r, 'guns must not move the rudder');
  run(.3, { fire: true, x: -1, aimYaw: s.heading + Math.PI / 2 }); assert.ok(w.shots.length > 0, 'guns must fire'); assert.equal(s.rudder, r);
});
test('the helm stays lashed at its last angle while you man the guns', () => {
  const { w, s, run } = solo(); s.sail = s.sailTarget = 1; run(3, { x: 1 }); w.act('me', { type: 'station', to: 'guns' }); const h = s.heading; run(3); assert.ok(Math.abs(wrap(s.heading - h)) > .3);
});
test('assisted sailing makes way on every heading, manual stalls in irons', () => {
  for (let k = 0; k < 12; k++) { const { s, w, run } = solo('frigate'); s.x = 280; s.z = -40; s.heading = (k / 12) * 6.283; s.sailTarget = 1; run(6); assert.ok(s.speed > 1.5, 'heading ' + k + ' speed ' + s.speed.toFixed(1)); }
  const { s, w, run } = solo('frigate', false); s.sailTarget = 1; s.heading = w.wind.from; run(10); assert.ok(s.speed < .5, 'in irons: ' + s.speed);
});
test('manual sailing: good trim beats the assist, bad trim is much slower', () => {
  const go = (assist: boolean, brace: (off: number) => number) => { const { s, w, run } = solo('brig', assist); s.x = 300; s.z = 40; s.heading = wrap(w.wind.from - 1.7); s.sail = s.sailTarget = 1; for (let k = 0; k < 14; k++) { if (!assist) s.brace = brace(windOff(s.heading, w.wind.from)); run(.7); } return s.speed; };
  const crew = go(true, () => 0), good = go(false, idealBrace), bad = go(false, (o) => idealBrace(o) + .8); assert.ok(good > crew * 1.05, good + ' vs ' + crew); assert.ok(bad < good * .5, bad + ' vs ' + good);
});
test('sail theory is symmetric and peaks at the ideal brace', () => {
  for (const o of [.9, 1.5, 2.4, 3.1]) { assert.ok(Math.abs(idealBrace(o) + idealBrace(-o)) < 1e-9); assert.ok(trimQuality(idealBrace(o), o) > .99); }
  for (const c of Object.values(SHIPS)) assert.ok(pointOfSail(0, c.closest) < 0 && pointOfSail(2, c.closest) === 1);
});
test('every pier is deep enough for a man-of-war and every treasure can be walked to', () => {
  for (const i of TERRAIN) {
    assert.ok(groundHeight(...i.dock) < -LAYOUT.manowar.draught, i.id + ' dock depth ' + groundHeight(...i.dock));
    if (!ISLANDS[i.id].item) continue;
    const q: [number, number][] = [i.dock], seen = new Set<string>(), S = .8; let ok = false;
    while (q.length) {
      const [x, z] = q.pop()!; if (Math.hypot(x - i.treasure[0], z - i.treasure[1]) < 3.4) { ok = true; break; }
      for (const [a, b] of [[S, 0], [-S, 0], [0, S], [0, -S]]) { const nx = x + a, nz = z + b, k = Math.round((nx - i.dock[0]) / S) + ',' + Math.round((nz - i.dock[1]) / S); if (seen.has(k)) continue; const y = walkHeight(nx, nz); if (y < -.7 || (y - walkHeight(x, z)) / S > 1.3 || i.solids.some(([c, d, r]) => Math.hypot(nx - c, nz - d) < r + .35)) continue; seen.add(k); q.push([nx, nz]); }
    }
    assert.ok(ok, i.id + ' treasure unreachable');
  }
});
test('the full treasure loop: land, open the chest, gain the item, sail away', () => {
  const { w, p, s, run } = solo(); const i = TERRAIN.find((t) => t.id === 'sable')!; s.x = i.dock[0] + 14; s.z = i.dock[1] + 6; s.speed = 0;
  jumpToPier(w, 'me', i); [p.px, p.pz] = [i.treasure[0], i.treasure[1] + 2]; w.act('me', { type: 'use' }); assert.ok(p.progress.items.includes('keg'));
  w.act('me', { type: 'recall' }); assert.equal(p.station, 'ashore'); [p.px, p.pz] = i.dock; w.act('me', { type: 'recall' }); assert.equal(p.station, 'helm'); w.act('me', { type: 'tool', tool: 'keg' }); assert.equal(w.mines.length, 1); run(1);
});
test('ships cannot sail through islands', () => {
  for (const i of TERRAIN) for (let k = 0; k < 8; k++) { const { s, run } = solo('cutter'); const a = k * .785; s.x = i.x + Math.cos(a) * 190; s.z = i.z + Math.sin(a) * 190; s.heading = bearing(i.x - s.x, i.z - s.z); s.sail = s.sailTarget = 1; run(22); assert.ok(groundHeight(s.x, s.z) < -.5, i.id + ' ' + k + ' ship at ' + groundHeight(s.x, s.z)); }
});
test('two humans share one JSON-only server; bots fight and nothing goes NaN for ten minutes', () => {
  const srv = new GameServer(11), last: Snapshot[] = [], conns = [0, 1].map((n) => srv.attach((m) => { if (m.t === 'snap') last[n] = JSON.parse(JSON.stringify(m.s)); }));
  conns.forEach((c, n) => c.receive({ t: 'join', profile: profile(n ? 'frigate' : 'brig') })); const seen = { fire: 0, hit: 0, sunk: 0 } as Record<string, number>;
  const [a, b] = [...srv.world.players.values()]; for (const [p, x, z] of [[a, 260, -60], [b, -250, 0]] as const) { const s = srv.world.ships.get(p.shipId)!; s.x = x; s.z = z; s.anchored = false; s.sailTarget = 1; }
  for (let k = 0; k < 30 * 600; k++) { if (k % 200 === 0) conns.forEach((c) => c.receive({ t: 'input', input: { ...idleInput(), x: Math.sin(k), y: 1 } })); srv.tick(1 / 30 + 1e-9); for (const e of last[0]?.events ?? []) seen[e.type] = (seen[e.type] ?? 0) + 1;
    if (k % 30 === 0) for (const s of last[0].ships) assert.ok([s.x, s.z, s.speed, s.heading, s.hull, s.brace].every(Number.isFinite), 'NaN'); }
  assert.equal(last[0].tick, last[1].tick); assert.ok(seen.fire > 50 && seen.hit > 5, JSON.stringify(seen)); console.log('   events in 10 min:', JSON.stringify(seen), 'snapshot', JSON.stringify(last[0]).length, 'bytes');
});
test('the server rejects junk from clients', () => {
  const { w, p, s } = solo(); w.setInput('me', { ...idleInput(), x: NaN, y: 1e9, aimYaw: Infinity }); w.step(); assert.ok(Number.isFinite(s.rudder) && s.sailTarget <= 1);
  w.act('me', { type: 'buy', id: 'oak' }); assert.equal(p.progress.upgrades.oak, 0); assert.equal(w.cleanLivery({ ...DEFAULT_LIVERY.nelson, name: '<img src=x>', hull: 'red;' }, 'nelson').name, 'img srcx');
  w.act('me', { type: 'ammo', ammo: 'heated' }); assert.equal(s.ammo, 'round');
});
test('the Flying Dutchman is waiting when a captain returns with all six treasures, until she is beaten', () => {
  const boss = (victory: boolean) => { const w = new World(5), p = w.join('me', profile('manowar')); p.progress.items = ['chain', 'heated', 'horn', 'keg', 'bell', 'ram']; p.progress.victory = victory; for (let k = 0; k < 300; k++) w.step(); return { w, p, b: [...w.ships.values()].filter((s) => s.role === 'boss') }; };
  const { w, p, b } = boss(false); assert.equal(b.length, 1); w.damage(b[0], 9999, p.shipId); assert.equal(p.progress.victory, true); for (let k = 0; k < 1200; k++) w.step(); assert.equal([...w.ships.values()].filter((s) => s.role === 'boss').length, 0, 'she stays down');
  assert.equal(boss(true).b.length, 0);
});

// ---------------------------------------------------------------- on foot
import { makeBot } from '../src/shared/bots.ts';
import { boardTarget, hullGap } from '../src/shared/world.ts';
import { ARMS, SHOULDER } from '../src/shared/content.ts';
/** me in open water with one enemy brig alongside */
function alongside(role: 'raider' | 'boss' = 'raider', gap = 6) {
  const g = solo('brig'), q = makeBot(g.w, role), foe = g.w.players.get(q.owner)!; g.s.heading = q.heading = 0; g.s.speed = q.speed = 6; q.x = g.s.x + (LAYOUT.brig.beam + LAYOUT[q.cls].beam) / 2 + gap; q.z = g.s.z;
  return { ...g, q, foe };
}
/** a person playing: face the enemy, shoot once, then close and slash */
function brawl(g: ReturnType<typeof alongside>, seconds: number, act = true) {
  for (let k = 0; k < seconds * 30 && !g.foe.down && !g.p.down; k++) { const a = g.w.where(g.p), b = g.w.where(g.foe), to = Math.atan2(b.x - a.x, -(b.z - a.z)), d = Math.hypot(b.x - a.x, b.z - a.z);
    g.w.setInput('me', act ? { ...idleInput(), aimYaw: d > 3 ? to - Math.asin(Math.min(1, SHOULDER / d)) : to, aimPitch: Math.atan2(b.y + 1.2 - a.y - 1.95, d), y: d > 1.9 ? 1 : 0, shoot: d > 2.5 && d < 12, fire: d < 2.3 } : idleInput()); g.w.step(); }
  g.w.setInput('me', idleInput());
}
test('pistol and cutlass work on foot only: never at the wheel or the guns', () => {
  const { w, p, s, run } = solo(); const count = (t: string) => w.events.filter((e) => e.type === t).length;
  run(1, { fire: true, shoot: true }); assert.equal(count('slash') + count('pistol'), 0, 'helm');
  w.act('me', { type: 'station', to: 'guns' }); run(1, { shoot: true, aimYaw: s.heading + Math.PI / 2 }); assert.equal(count('slash') + count('pistol'), 0, 'guns');
  w.act('me', { type: 'station', to: 'deck' }); const r = s.rudder; run(.3, { x: 1, shoot: true }); assert.equal(count('pistol'), 1); assert.equal(s.rudder, r, 'no steering on foot'); run(1.5, { fire: true }); assert.ok(count('slash') >= 2); assert.equal(count('fire'), 0, 'no broadside on foot'); assert.equal(p.station, 'deck');
});
test('the pistol holds one shot, reloads slowly, and only while you are on foot', () => {
  const { w, p, run } = solo(); w.act('me', { type: 'station', to: 'deck' }); const shots = () => w.events.filter((e) => e.type === 'pistol').length;
  run(ARMS.pistol.reload - .5, { shoot: true }); assert.equal(shots(), 1); run(1.2, { shoot: true }); assert.equal(shots(), 2);
  w.act('me', { type: 'station', to: 'helm' }); const left = p.pistol; run(4); assert.equal(p.pistol, left, 'no reloading at the wheel');
});
test('boarding: come alongside, throw the grapnels, jump across, beat the captain, take the prize', () => {
  const g = alongside(), { w, p, s, q, foe } = g; assert.equal(boardTarget(s, w.ships.values())?.id, q.id);
  w.act('me', { type: 'grapple' }); assert.equal(p.aboard, 0, 'Grapnels do not carry you across'); assert.equal(p.station, 'deck'); assert.equal(s.grappled, q.id); assert.ok(leap(w, 'me', q.id, { hook: false }) > 0); assert.equal(p.aboard, q.id); assert.equal(s.grappled, q.id);
  w.act('me', { type: 'station', to: 'guns' }); assert.equal(p.station, 'deck', 'their guns are not ours'); w.step(); assert.equal(foe.station, 'deck', 'their captain leaves the wheel to fight');
  brawl(g, 60); assert.ok(foe.down > 0, 'captain beaten, hp left ' + foe.hp + ' mine ' + p.hp); assert.ok(q.struck > 0); assert.ok(w.crates.reduce((t, c) => t + c.gold, 0) + p.progress.gold >= 100, 'her gold is in the crates'); assert.equal(p.progress.taken, 1); assert.ok(hullGap(s, q) < 3, 'hauled together: ' + hullGap(s, q)); assert.ok(Math.abs(s.speed) < .5);
  w.act('me', { type: 'recall' }); assert.equal(p.station, 'helm'); assert.equal(p.aboard, 0); for (let k = 0; k < 200; k++) w.step(); assert.ok(q.sinking > 0, 'scuttled'); assert.equal(s.grappled, 0); assert.ok(!s.sinking);
});
test('the grapnels will not hold a ship too far off or too fast', () => {
  const far = alongside('raider', 16); far.w.act('me', { type: 'grapple' }); assert.equal(far.s.grappled, 0);
  const fast = alongside(); fast.q.heading = Math.PI; fast.w.act('me', { type: 'grapple' }); assert.equal(fast.s.grappled, 0);
});
test('enemy captains fight back: stand idle and you lose the ship, some gold, and your place on the chart', () => {
  const g = alongside(); g.p.progress.gold = 200; assert.ok(leap(g.w, 'me', g.q.id) > 0); brawl(g, 90, false); assert.ok(g.p.down > 0, 'hp ' + g.p.hp); assert.equal(g.p.progress.gold, 170);
  const at = { x: g.s.x, z: g.s.z }, was = g.p.shipId; for (let k = 0; k < 150; k++) g.w.step(); assert.ok(g.p.respawn > 0, 'not straight away'); for (let k = 0; k < 30 * LOST; k++) g.w.step();
  const n = g.w.ships.get(g.p.shipId)!; assert.notEqual(g.p.shipId, was); assert.equal(g.p.station, 'helm'); assert.equal(g.p.aboard, 0); assert.equal(g.p.hp, 100); assert.equal(n.cls, 'brig'); assert.equal(n.hull, n.hullMax); assert.equal(g.q.struck, 0); assert.equal(g.p.progress.gold, 170, 'charged once');
  assert.ok(Math.hypot(n.x, n.z) > WORLD_RADIUS - 120, 'at the edge'); assert.ok(Math.hypot(n.x - at.x, n.z - at.z) > 600, 'a long way back');
});
test('if the ship under you sinks you get home', () => {
  const g = alongside(); assert.ok(leap(g.w, 'me', g.q.id) > 0); g.w.damage(g.q, 9999, 0); g.w.step(); assert.equal(g.p.aboard, 0); assert.equal(g.p.station, 'helm'); g.w.step(); assert.equal(g.s.grappled, 0);
});
test('an island guard comes ashore to hold the chest, unless you sank his ship', () => {
  for (const i of TERRAIN) { const item = ISLANDS[i.id].item; if (!item) continue;
    const g = solo(), q = makeBot(g.w, 'guard', undefined, i.id), foe = g.w.players.get(q.owner)!; const land = () => { jumpToPier(g.w, 'me', i); };
    land(); assert.equal(foe.station, 'ashore', i.id); assert.ok(Math.hypot(foe.px - i.treasure[0], foe.pz - i.treasure[1]) < 8); assert.ok(walkHeight(foe.px, foe.pz) > 0);
    [g.p.px, g.p.pz] = [i.treasure[0], i.treasure[1] + 2]; g.w.act('me', { type: 'use' }); assert.ok(!g.p.progress.items.includes(item), 'guarded'); g.p.hp = g.p.hpMax = 1000;
    brawl({ ...g, q, foe }, 60); assert.ok(foe.down > 0, i.id + ' guard hp ' + foe.hp); [g.p.px, g.p.pz] = [i.treasure[0], i.treasure[1] + 2]; g.w.act('me', { type: 'use' }); assert.ok(g.p.progress.items.includes(item), 'free to open'); }
  const g = solo(), i = TERRAIN.find((t) => t.id === 'sable')!, q = makeBot(g.w, 'guard', undefined, 'sable'); g.w.damage(q, 9999, g.s.id); jumpToPier(g.w, 'me', i); assert.equal(g.w.players.get(q.owner)!.station, 'helm');
});
test('duels are a fair fight: a steady player usually wins, and never without a scratch', () => {
  let won = 0, hp = 0; const N = 40; for (let n = 0; n < N; n++) { const g = alongside(); for (let k = 0; k < n * 7; k++) g.w.rng.next(); assert.ok(leap(g.w, 'me', g.q.id) > 0); brawl(g, 60); if (g.foe.down) { won++; hp += g.p.hp; } }
  console.log('   duels won', won, 'of', N, 'average health left', Math.round(hp / won)); assert.ok(won > N * .6); assert.ok(hp / won < 92);
});
test('beating the Dutchman hand to hand wins the game too, and two players can duel', () => {
  const g = alongside('boss', 5); g.p.hp = g.p.hpMax = 2000; assert.ok(leap(g.w, 'me', g.q.id) > 0); brawl(g, 120); assert.ok(g.foe.down > 0); assert.equal(g.p.progress.victory, true);
  const w = new World(9); w.spawnBots = false; const a = w.join('a', profile()), b = w.join('b', profile()), sa = w.ships.get(a.shipId)!, sb = w.ships.get(b.shipId)!; Object.assign(sa, { x: 250, z: 60, heading: 0, anchored: false }); Object.assign(sb, { x: 262, z: 60, heading: 0, anchored: false });
  assert.ok(leap(w, 'a', sb.id) > 0); assert.equal(a.aboard, sb.id); w.act('b', { type: 'station', to: 'deck' }); b.px = a.px - 1; b.pz = a.pz; for (let k = 0; k < 30 * 9 && !b.down; k++) { const p = w.where(a), q = w.where(b); w.setInput('a', { ...idleInput(), aimYaw: Math.atan2(q.x - p.x, -(q.z - p.z)), fire: true, y: Math.hypot(q.x - p.x, q.z - p.z) > 1.8 ? 1 : 0 }); w.step(); } assert.ok(b.down > 0); assert.ok(sb.struck > 0, 'nobody left to hold her'); for (let k = 0; k < 30 * (LOST + 1); k++) w.step(); const nb = w.ships.get(b.shipId)!; assert.notEqual(nb.id, sb.id); assert.ok(Math.hypot(nb.x - sa.x, nb.z - sa.z) > 450); assert.equal(a.aboard, 0, 'the winner got clear'); assert.equal(sa.grappled, 0);
  JSON.parse(JSON.stringify(w.snapshot()));
});

const pair = (a: ShipClassId, b: ShipClassId, gap: number, speed = 0) => {
  const w = new World(9); w.spawnBots = false; const p = w.join('a', profile(a)); w.join('b', profile(b)); const s = w.ships.get(p.shipId)!, q = w.ships.get(w.players.get('b')!.shipId)!;
  Object.assign(s, { x: 250, z: 60, heading: 0, speed, sail: speed ? 1 : 0, sailTarget: speed ? 1 : 0, anchored: !speed }); Object.assign(q, { x: 250 + (LAYOUT[a].beam + LAYOUT[b].beam) / 2 + gap, z: 60, heading: 0, speed, sail: speed ? 1 : 0, sailTarget: speed ? 1 : 0, anchored: !speed }); return { w, p, s, q };
};
test('a jump rises about two metres and one press is one jump', () => {
  const { w, p, run } = solo(); w.act('me', { type: 'station', to: 'deck' }); run(.5); const y = p.py; let top = 0, hops = 0, was = 0; for (let k = 0; k < 90; k++) { w.setInput('me', { ...idleInput(), jump: true }); w.step(); top = Math.max(top, p.py - y); if (p.air > 0 && was <= 0) hops++; was = p.air; }
  assert.ok(top > 1.6 && top < 2.1, 'height ' + top); assert.equal(hops, 1); assert.ok(Math.abs(p.py - y) < .01); run(.1); run(.1, { jump: true }); assert.ok(p.air > 0, 'and again after letting go');
});
test('you cannot walk off the ship, only jump; in the water you swim, and B brings you back', () => {
  const { w, p, s, run } = solo(); s.sailTarget = 1; w.act('me', { type: 'station', to: 'deck' }); run(3, { x: 1, run: true }); assert.equal(p.station, 'deck'); assert.ok(Math.abs(p.px) <= deckAt('brig', p.pz).half + .01);
  assert.equal(p.moving, 0, 'stop the running animation when pushing into a rail');
  run(2.5, { x: 1, run: true, jump: true }); assert.equal(p.station, 'swim'); assert.ok(w.events.some((e) => e.type === 'overboard')); assert.equal(s.sailTarget, 0, 'an empty ship heaves to'); const x = p.px; run(2, { x: 1, fire: true, shoot: true }); assert.ok(p.px - x > 4, 'swims'); assert.equal(p.swing, 0); assert.equal(p.pistol, 0);
  w.act('me', { type: 'station', to: 'guns' }); assert.equal(p.station, 'swim'); w.act('me', { type: 'recall' }); assert.equal(p.station, 'helm'); assert.ok(p.busy > .5); run(1.5, { y: 1 }); assert.equal(s.sailTarget, 1);
});
test('a leap from any ship reaches any other once she is hooked, there and back', () => {
  const all: ShipClassId[] = ['cutter', 'brig', 'frigate', 'manowar']; for (const a of all) for (const b of all) { const g = pair(a, b, 7); assert.ok(leap(g.w, 'a', g.q.id) > 0, a + ' to ' + b); assert.equal(g.p.aboard, g.q.id); assert.ok(leap(g.w, 'a', g.s.id, { hook: false }) > 0, 'and back from ' + b); assert.equal(g.p.aboard, 0); assert.equal(g.p.station, 'deck'); }
});
test('without grapnels a running jump clears a good gap under way, and falls short of a wide one', () => {
  const g = pair('brig', 'brig', 5, 8); assert.ok(leap(g.w, 'a', g.q.id, { hook: false }) > 0); assert.equal(g.s.grappled, g.q.id, 'the lines go over with the first boarder'); const f = pair('brig', 'brig', 14); assert.equal(leap(f.w, 'a', f.q.id, { hook: false }), -1); assert.equal(f.p.station, 'swim');
  const slow = pair('brig', 'brig', 9); assert.equal(leap(slow.w, 'a', slow.q.id, { hook: false, run: false }), -1, 'a walk is not enough');
});
test('grapnels nobody uses part after ten seconds and need coiling before the next throw', () => {
  const g = pair('brig', 'brig', 6); g.w.act('a', { type: 'grapple' }); assert.equal(g.s.grappled, g.q.id); for (let k = 0; k < 9 * 30; k++) g.w.step(); assert.equal(g.s.grappled, g.q.id); for (let k = 0; k < 45; k++) g.w.step(); assert.equal(g.s.grappled, 0); assert.equal(g.q.grappled, 0);
  g.w.act('a', { type: 'grapple' }); assert.equal(g.s.grappled, 0); for (let k = 0; k < 6 * 30; k++) g.w.step(); g.w.act('a', { type: 'grapple' }); assert.equal(g.s.grappled, g.q.id);
});
test('you can swim ashore on every island, and jump off a pier', () => {
  for (const i of TERRAIN) { const g = solo(); Object.assign(g.p, { station: 'swim', px: i.dock[0] + 25, pz: i.dock[1] + 8 }); let k = 0; for (; k < 60 * 30 && g.p.station === 'swim'; k++) { g.w.setInput('me', { ...idleInput(), y: 1, run: true, aimYaw: bearing(i.pier.ax - g.p.px, i.pier.az - g.p.pz) }); g.w.step(); } assert.equal(g.p.station, 'ashore', i.id); assert.equal(g.p.island, i.id); assert.ok(g.p.py > -.8); }
  const g = solo(), i = TERRAIN.find((t) => t.id === 'sable')!; jumpToPier(g.w, 'me', i); assert.equal(g.p.station, 'ashore'); g.s.x += 60; // the ship is out of the way
  for (let k = 0; k < 6 * 30 && g.p.station === 'ashore'; k++) { g.w.setInput('me', { ...idleInput(), y: 1, run: true, jump: k % 2 === 0, aimYaw: bearing(i.dock[0] - i.pier.ax, i.dock[1] - i.pier.az) }); g.w.step(); } assert.equal(g.p.station as string, 'swim', 'off the end of the pier');
});
test('a low ship climbs a high one by the side: outside the hull, then over the rail', () => {
  const g = pair('cutter', 'manowar', 4); assert.ok(leap(g.w, 'a', g.q.id) > 0); const d = deckAt('manowar', g.p.pz); assert.ok(Math.abs(g.p.px) <= d.half); g.w.step(); g.w.step(); for (let k = 0; k < 10; k++) g.w.step(); assert.ok(Math.abs(g.p.py - d.y) < .05, 'on her deck');
});

test('a press and release between simulation steps fires once, locally and online', () => {
  for (const online of [false, true]) {
    const w = new World(5);
    w.spawnBots = false;
    const p = w.join('a', profile());
    w.act(p.id, { type: 'station', to: 'deck' });
    for (let j = 0; j < 30; j++) w.step();
    w.setInput(p.id, { ...idleInput(), fire: true, seq: online ? 1 : undefined });
    w.setInput(p.id, { ...idleInput(), seq: online ? 2 : undefined });
    w.step();
    assert.ok(p.swing > 0, 'a tap survives until the next step');
    if (online) assert.equal(w.ack(p.id)[0], 2);
    for (let j = 0; j < 60; j++) w.step();
    assert.equal(w.events.filter((e) => e.type === 'slash').length, 1, 'no phantom second attack');
    assert.equal(w.inputs.get(p.id)?.fire, false);
  }
});

test('a close leap keeps its rising arc across the gap without a downward snap', () => {
  const { w, p, s, q } = pair('brig', 'brig', 1.5);
  const d = deckAt(s.cls, 0);
  Object.assign(p, { station: 'deck', px: d.half - .8, pz: 0, py: d.y });
  w.setInput('a', { ...idleInput(), x: 1, run: true, jump: true });
  let peak = p.py;
  for (let k = 0; k < 40; k++) {
    const before = p.vy;
    w.step();
    peak = Math.max(peak, p.py);
    if (before > 0) assert.ok(Math.abs(p.vy - before + JUMP.fall / 30) < .001, 'no forced descent at the new rail');
  }
  assert.ok(peak > d.y + 1.85);
  assert.equal(p.aboard, q.id);
  assert.equal(w.events.filter((e) => e.type === 'boarded').length, 1);
  assert.ok(p.air <= 0);
});

test('once clear of a rail, releasing run carries you across and stops you on landing', () => {
  const { w, p, s, q } = pair('brig', 'brig', 4);
  const d = deckAt(s.cls, 0);
  Object.assign(p, { station: 'deck', px: d.half - 1, pz: 0, py: d.y });
  w.setInput('a', { ...idleInput(), x: 1, run: true, jump: true });
  for (let k = 0; k < 9; k++) w.step();
  assert.ok(p.px > d.half && !p.aboard);
  w.setInput('a', idleInput());
  for (let k = 0; k < 45; k++) w.step();
  assert.equal(p.aboard, q.id);
  assert.equal(p.station, 'deck');
  const x = p.px;
  for (let k = 0; k < 10; k++) w.step();
  assert.equal(p.px, x);
  assert.equal(p.moving, 0);
});
