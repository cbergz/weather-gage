import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AMMO, ARMS, DEFAULT_LIVERY, HEAL, ISLANDS, LAYOUT, PORTS, RACE, REFRESH, SHIPS, SHOULDER, prizeOf } from '../src/shared/content.ts';
import { TERRAIN, islandById } from '../src/shared/terrain.ts';
import type { GameEvent, IslandId, ItemId, Profile, ShipClassId } from '../src/shared/types.ts';
import { makeBot } from '../src/shared/bots.ts';
import { World, dropFor, idleInput, powers } from '../src/shared/world.ts';

const profile = (): Profile => ({ playerName: 'Test', captain: 'nelson', ship: 'brig', livery: { ...DEFAULT_LIVERY.nelson }, assist: true });
/** two crews of one, at anchor in open water. all: everything that has happened, in order. */
function hunt(seed = 5, traffic = 0, extra: Partial<Profile> = {}) {
  const w = new World(seed); w.traffic = traffic; w.startRace(['a', 'c'].map((id) => ({ id: 'crew-' + id, hands: [{ id, profile: { ...profile(), ...extra } }] }))); w.match!.truce = 0; const all: GameEvent[] = [];
  const p = (id: string) => w.players.get(id)!, ship = (id: string) => w.ships.get(p(id).shipId)!, run = (sec: number) => { for (let k = 0; k < Math.round(sec * 30); k++) { w.step(); all.push(...w.events); w.events.length = 0; } };
  Object.assign(ship('a'), { x: 260, z: 60, grace: 0, anchored: true }); Object.assign(ship('c'), { x: -300, z: 40, grace: 0, anchored: true });
  /** ashore beside the chest, and it is opened */
  const fetch = (id: string, n = 0) => { const i = islandById(w.match!.treasures[n].island), s = ship(id); Object.assign(s, { x: i.dock[0], z: i.dock[1], speed: 0, sail: 0, sailTarget: 0, anchored: true }); run(.1); w.act(id, { type: 'use' }); assert.equal(p(id).station, 'ashore'); [p(id).px, p(id).pz] = [i.treasure[0], i.treasure[1] + 2]; w.act(id, { type: 'use' }); return i; };
  /** back along the pier and up the side */
  const back = (id: string) => { const i = islandById(p(id).island!); [p(id).px, p(id).pz] = [i.dock[0], i.dock[1]]; w.act(id, { type: 'use' }); assert.equal(p(id).station, 'helm'); };
  return { w, p, ship, run, fetch, back, all };
}

test('for each treasure: a gap, a sighting, and nothing new in its place until it has been banked', () => {
  const { w, p, ship, run, fetch, back, all } = hunt(), sightings = () => all.filter((e) => e.type === 'sighted').length; assert.equal(w.match!.treasures.length, 0, 'nothing at the start'); run(RACE.first[0] - 1); assert.equal(sightings(), 0); run(RACE.first[1] - RACE.first[0] + 1.5); assert.equal(sightings(), 1); assert.equal(w.match!.treasures[0].at, 'island');
  run(200); assert.equal(sightings(), 1, 'it waits to be claimed'); const first = w.match!.treasures[0].island; fetch('a'); assert.equal(w.match!.treasures[0].at, 'hold'); run(120); assert.equal(sightings(), 1, 'and to be banked');
  const d = islandById(w.match!.treasures[0].ports[0]).dock; back('a'); Object.assign(ship('a'), { x: d[0], z: d[1] }); run(RACE.bankTime + .2); assert.equal(w.crewOf('crew-a')!.score, 1); assert.deepEqual(p('a').progress.items, []); assert.equal(w.match!.treasures.length, 0);
  run(RACE.gap[0] - 1); assert.equal(sightings(), 1, 'a real lull'); run(RACE.gap[1] - RACE.gap[0] + 1.5); assert.equal(sightings(), 2); assert.notEqual(w.match!.treasures[0].island, first);
});
test('nobody can guess where or when: every island comes up, never twice running, never under a waiting crew', () => {
  const where: Record<string, number> = {}, when = new Set<number>(); let last = ''; const { w, ship, run } = hunt(11); for (let k = 0; k < 240; k++) { w.match!.left = 600; w.match!.treasures = []; w.sight(); const id = w.match!.treasures[0].island; assert.notEqual(id, last); last = id; where[id] = (where[id] ?? 0) + 1; } assert.equal(Object.keys(where).length, 6); for (const n of Object.values(where)) assert.ok(n > 20 && n < 65, JSON.stringify(where));
  for (let seed = 1; seed <= 20; seed++) when.add(Math.round(hunt(seed).w.waits[0])); assert.ok(when.size >= 6, 'different every race');
  const d = islandById('ember').dock; Object.assign(ship('a'), { x: d[0], z: d[1] }); run(.1); for (let k = 0; k < 120; k++) { w.match!.treasures = []; w.sight(); assert.notEqual(w.match!.treasures[0].island, 'ember', 'camping an island is no use'); }
});
test('the two farthest ports take it, and a ship has to lie at the pier to unload', () => {
  const used = new Set<IslandId>(); for (const i of TERRAIN) { if (!ISLANDS[i.id].item) continue; const { w } = hunt(); w.sight(i.id); const t = w.match!.treasures[0], far = (k: IslandId) => Math.hypot(islandById(k).dock[0] - i.dock[0], islandById(k).dock[1] - i.dock[1]); assert.deepEqual(t.ports, [...PORTS].sort((a, b) => far(b) - far(a)).slice(0, 2)); for (const k of t.ports) { used.add(k); assert.ok(far(k) > 780, i.id + ' to ' + k); } } assert.equal(used.size, 4, 'every port gets its turn');
  const { w, ship, run, fetch, back } = hunt(); w.sight('zephyr'); fetch('a'); back('a'); const t = w.match!.treasures[0], s = ship('a'), at = (k: IslandId, off = 0) => { const i = islandById(k), d = i.dock, r = Math.hypot(d[0] - i.x, d[1] - i.z); Object.assign(s, { x: d[0] + (d[0] - i.x) / r * off, z: d[1] + (d[1] - i.z) / r * off }); }; for (const k of PORTS.filter((q) => !t.ports.includes(q))) { at(k); run(RACE.bankTime + 1); assert.equal(s.banking, 0, k); }
  const [k] = t.ports, d = islandById(k).dock; for (let n = 0; n < 30 * 20; n++) { s.anchored = false; s.speed = 8; s.x = d[0] + 30 * Math.cos(n / 60); s.z = d[1] + 30 * Math.sin(n / 60); run(1 / 30); } assert.equal(s.banking, 0, 'not while sailing past'); s.speed = 0; s.anchored = true; at(k, 34 + LAYOUT.brig.length * .5 + 3); run(RACE.bankTime + 1); assert.equal(s.banking, 0, 'nor from out in the bay'); assert.equal(dropFor(s, t), undefined);
  at(k, 20); run(RACE.bankTime - 1); assert.ok(s.banking > 0); s.x += 200; run(.1); assert.equal(s.banking, 0, 'cast off early and it starts again'); at(k, 20); run(RACE.bankTime - 1); assert.equal(w.crewOf('crew-a')!.score, 0); run(1.2); assert.equal(w.crewOf('crew-a')!.score, 1);
});
test('whoever opens the chest can walk back and get a start, but cannot hide on the beach', () => {
  const { w, p, ship, run, fetch, back } = hunt(); w.sight('ember'); fetch('a'); run(20); assert.equal(ship('a').sheltered, true, 'still walking back'); back('a'); assert.notEqual(p('a').station, 'ashore'); run(.1); assert.equal(ship('a').sheltered, true); run(RACE.start); assert.equal(ship('a').sheltered, false, 'fair game');
  Object.assign(ship('a'), { x: islandById('ember').dock[0], z: islandById('ember').dock[1], speed: 0, anchored: true }); run(.1); w.act('a', { type: 'use' }); assert.equal(p('a').station, 'ashore'); run(.1); assert.equal(ship('a').sheltered, false, 'going ashore again is no refuge'); back('a'); run(.1); assert.equal(ship('a').sheltered, false);
  const b = hunt(); b.w.sight('ember'); b.fetch('c'); b.run(RACE.shore + 1); assert.equal(b.ship('c').sheltered, false, 'nor is staying there');
});
test('with treasure aboard any ship is one to two knots slower', () => {
  const pace = (cls: ShipClassId, laden: boolean) => { const { w, p, ship, run } = hunt(5, 0, { ship: cls }); if (laden) { w.match!.treasures = [{ item: 'bell', island: 'zephyr', at: 'hold', crew: 'crew-a', ports: ['careen'] }]; p('a').progress.items.push('bell'); } else w.waits = []; Object.assign(ship('a'), { x: -900 + 700, z: 250, heading: Math.PI / 2, anchored: false, sail: 1, sailTarget: 1 }); run(25); return ship('a').speed; };
  const all = ['cutter', 'brig', 'frigate', 'manowar'] as const, free = all.map((c) => pace(c, false)), full = all.map((c) => pace(c, true)); assert.ok(free[0] > free[1] && free[1] > free[2] && free[2] > free[3], free.join()); for (const [i, c] of all.entries()) { const off = SHIPS[c].speed * .82 * (1 - RACE.laden); assert.ok(off > .95 && off < 2, c + ' ' + off); assert.ok(Math.abs(full[i] / free[i] - RACE.laden) < .03, c + ' ' + full[i] / free[i]); } assert.deepEqual(all.map((c) => Math.round(SHIPS[c].speed * .82)), [14, 13, 12, 10]);
});
test('sunk with it, the treasure floats for the taking; if nobody does, it goes back to its chest', () => {
  const { w, ship, run, fetch, back } = hunt(); w.sight('kraken'); fetch('a'); back('a'); Object.assign(ship('a'), { x: 260, z: 60, grace: 0 }); run(.1); w.damage(ship('a'), 1e6, ship('c').id); assert.equal(w.match!.treasures[0].at, 'sea'); run(RACE.adrift + 2); assert.equal(w.match!.treasures[0].at, 'island'); assert.equal(w.match!.treasures[0].island, 'kraken'); assert.equal(w.crates.filter((c) => c.item).length, 0);
});
test('the treasure brings its own guard, and the last one goes', () => {
  const { w, run } = hunt(7, 2), guards = () => [...w.minds.values()].filter((m) => m.role === 'guard'); run(5); assert.equal(guards().length, 0, 'no treasure, no guards'); for (const id of ['ember', 'frostfang', 'zephyr', 'sable'] as const) { w.match!.treasures = []; w.sight(id); assert.deepEqual(guards().filter((m) => m.island).map((m) => m.island), [id]); run(2); } assert.equal(guards().length, 1); run(60); w.match!.treasures = []; w.sight('kraken'); run(1); assert.ok([...w.minds.values()].length <= 6, [...w.minds.values()].map((m) => m.role).join());
  const quiet = hunt(7, 0); quiet.w.sight('ember'); quiet.run(5); assert.equal(quiet.w.minds.size, 0, 'the host asked for an empty sea');
});
test('no boat comes for you: off the island by the pier, or out of the water', () => {
  const { w, p, ship, run, fetch, back, all } = hunt(); w.sight('zephyr'); const i = fetch('a'); w.act('a', { type: 'recall' }); assert.equal(p('a').station, 'ashore', 'B does nothing on land'); run(.1); assert.ok(all.some((e) => e.type === 'note' && /pier/.test(e.text)));
  Object.assign(ship('a'), { x: 0, z: 400 }); [p('a').px, p('a').pz] = i.dock; w.act('a', { type: 'use' }); assert.equal(p('a').station, 'ashore', 'the ship has to be there'); Object.assign(p('a'), { station: 'swim', island: null }); w.act('a', { type: 'recall' }); assert.equal(p('a').station, 'swim', 'nor can you swim it home from the nearest beach');
  w.act('a', { type: 'use' });
  assert.equal(p('a').station, 'swim', 'F cannot bypass the return swim either');
  assert.equal(p('a').loot, w.match!.treasures[0].item);
  assert.ok(!w.events.some((e) => e.type === 'stowed'));
  Object.assign(ship('a'), { x: i.dock[0] + 20, z: i.dock[1] }); w.act('a', { type: 'recall' }); assert.equal(p('a').station, 'helm', 'beside her you can'); assert.equal(p('a').loot, ''); Object.assign(p('a'), { station: 'swim', px: 700, pz: 700 }); w.act('a', { type: 'recall' }); assert.equal(p('a').station, 'helm', 'without it, B works from anywhere in the sea'); void back;
});
test('the treasure is not the ship\'s until whoever has it is aboard, and it goes back if they are cut down', () => {
  const w = new World(5); w.traffic = 0; w.startRace([{ id: 'one', hands: ['a', 'b'].map((id) => ({ id, profile: profile() })) }, { id: 'two', hands: [{ id: 'c', profile: profile() }] }]); w.match!.truce = 0; w.sight('sable'); const p = (id: string) => w.players.get(id)!, s = w.ships.get(p('a').shipId)!, i = islandById('sable'), run = (sec: number) => { for (let k = 0; k < sec * 30; k++) w.step(); };
  const land = () => { Object.assign(s, { x: i.dock[0], z: i.dock[1], speed: 0, sail: 0, sailTarget: 0, anchored: true, grace: 0 }); w.act('b', { type: 'use' }); assert.equal(p('b').station, 'ashore'); [p('b').px, p('b').pz] = [i.treasure[0], i.treasure[1] + 2]; w.act('b', { type: 'use' }); assert.ok(p('b').loot); }; if (p('b').station === 'helm') w.act('b', { type: 'station', to: 'deck' });
  land(); const d = islandById(w.match!.treasures[0].ports[0]).dock; Object.assign(s, { x: d[0], z: d[1] }); run(6); assert.equal(w.crewOf('one')!.score, 0, 'a shipmate cannot sail off and bank it'); assert.equal(s.banking, 0);
  (w as unknown as { wound(q: object, by: object, d: number, gun: boolean, at: object): void }).wound(p('b'), p('c'), 500, false, { x: 0, y: 0, z: 0 }); assert.equal(w.match!.treasures[0].at, 'island'); assert.deepEqual(p('a').progress.items, []); assert.equal(p('b').loot, ''); run(12); assert.notEqual(p('b').station, 'ashore', 'on their feet again, without it');
  land(); [p('b').px, p('b').pz] = i.dock; w.act('b', { type: 'use' }); assert.equal(p('b').loot, ''); Object.assign(s, { x: d[0], z: d[1] }); run(RACE.bankTime + .3); assert.equal(w.crewOf('one')!.score, 1, 'now it counts');
  w.sight('ember'); const e = islandById('ember'); Object.assign(s, { x: e.dock[0], z: e.dock[1], speed: 0, anchored: true }); w.act('b', { type: 'use' }); [p('b').px, p('b').pz] = [e.treasure[0], e.treasure[1] + 2]; w.act('b', { type: 'use' }); assert.ok(p('b').loot); s.grace = 0; run(.1); w.damage(s, 1e6, w.ships.get(p('c').shipId)!.id); assert.equal(w.match!.treasures[0].at, 'island', 'sink the ship under a runner and it was never aboard'); assert.equal(w.crates.filter((c) => c.item).length, 0); run(.1); assert.equal(p('b').loot, '');
  const f = hunt(); f.w.sight('sable'); f.fetch('a'); f.w.leave('a'); assert.equal(f.w.match!.treasures[0].at, 'island', 'leaving the game gives it up');
});
/** crew a has banked these */
function banked(...items: ItemId[]) { const g = hunt(); g.w.waits = []; for (const item of items) { const d = islandById('careen').dock; g.p('a').progress.items.push(item); g.w.match!.treasures = [{ item, island: 'zephyr', at: 'hold', crew: 'crew-a', ports: ['careen'] }]; g.w.match!.goal = 9; Object.assign(g.ship('a'), { x: d[0], z: d[1], speed: 0, anchored: true }); g.run(RACE.bankTime + .3); g.w.waits = []; } assert.equal(g.w.crewOf('crew-a')!.score, items.length); return g; }
test('a power is yours once it is banked, even in a new ship, and is lost with the treasure if it is not', () => {
  const { w, p, ship, run } = banked('horn', 'ram'); assert.deepEqual(p('a').progress.items, []); assert.deepEqual(powers(p('a'), w.match), ['horn', 'ram']); assert.deepEqual(powers(p('c'), w.match), []); assert.equal(ship('a').ram, true);
  Object.assign(ship('a'), { x: 260, z: 60, grace: 0 }); run(.1); w.damage(ship('a'), 1e6, 0); run(20); assert.equal(w.match!.treasures.length, 0, 'nothing floats: it is safe ashore'); assert.equal(ship('a').sinking, 0); assert.equal(ship('a').ram, true); w.act('a', { type: 'tool', tool: 'horn' }); assert.ok(ship('a').blessed > 13);
  w.act('c', { type: 'tool', tool: 'horn' }); assert.equal(ship('c').blessed, 0); p('c').progress.items.push('keg'); w.match!.treasures = [{ item: 'keg', island: 'sable', at: 'hold', crew: 'crew-c', ports: ['careen'] }]; w.act('c', { type: 'tool', tool: 'keg' }); assert.equal(w.mines.length, 1, 'in the hold it works too'); w.damage(ship('c'), 1e6, 0); assert.deepEqual(powers(p('c'), w.match), []);
});
test('no power can be used twice within thirty seconds', () => {
  for (const n of Object.values(REFRESH)) assert.ok(n >= 30); const { w, p, ship, run } = banked('keg', 'chain', 'heated', 'ram'), s = ship('a'); Object.assign(s, { x: 260, z: 60, grace: 0 });
  w.act('a', { type: 'tool', tool: 'keg' }); run(29); w.act('a', { type: 'tool', tool: 'keg' }); assert.equal(w.mines.length, 1); run(1.2); w.act('a', { type: 'tool', tool: 'keg' }); assert.equal(w.mines.length, 2);
  // one broadside of chain, then round shot from both sides until thirty seconds are up
  const fired: string[] = [], shoot = (side: number) => { w.setInput('a', { ...idleInput(), aimYaw: s.heading + side * Math.PI / 2, aimPitch: .1, fire: true }); for (let k = 0; k < 30; k++) { w.step(); for (const e of w.events) if (e.type === 'fire' && e.ship === s.id) fired.push(e.ammo); w.events.length = 0; } w.setInput('a', idleInput()); };
  w.act('a', { type: 'station', to: 'guns' }); w.act('a', { type: 'ammo', ammo: 'chain' }); assert.equal(s.ammo, 'chain'); shoot(1); assert.deepEqual([...new Set(fired)], ['chain']); assert.equal(fired.length, 5); assert.equal(s.ammo, 'round'); w.act('a', { type: 'ammo', ammo: 'chain' }); assert.equal(s.ammo, 'round', 'not yet'); fired.length = 0; shoot(-1); assert.deepEqual([...new Set(fired)], ['round']);
  w.act('a', { type: 'ammo', ammo: 'heated' }); assert.equal(s.ammo, 'heated', 'each has its own clock'); w.act('a', { type: 'ammo', ammo: 'round' }); run(29); w.act('a', { type: 'ammo', ammo: 'chain' }); assert.equal(s.ammo, 'chain');
  // the ram strikes three times as hard, once
  const foe = ship('c'), blow = () => { Object.assign(foe, { x: 260, z: -60, heading: Math.PI / 2, hull: 1e4, hullMax: 1e4, anchored: true, speed: 0, grace: 0 }); Object.assign(s, { x: 260, z: -60 + 23, heading: 0, speed: 12, hull: 1e4, hullMax: 1e4, anchored: false, sail: 1, sailTarget: 1 }); w.act('a', { type: 'station', to: 'helm' }); run(1); return 1e4 - foe.hull; }; const first = blow(); assert.ok(first > 0 && s.cooldowns.ram > 28); Object.assign(s, { x: 260, z: 200 }); run(3); const second = blow(); assert.ok(second > 0 && first > second * 2, first + ' then ' + second); assert.equal(p('a').down, 0);
});
test('should there ever be two in play, one ship may carry both, and each is unloaded only where it is wanted', () => {
  const { w, p, ship, run, fetch, back } = hunt(); w.waits = []; w.sight('zephyr'); w.sight('ember'); fetch('a'); back('a'); fetch('a', 1); back('a'); const [z, e] = w.match!.treasures, s = ship('a'); assert.equal(z.crew, 'crew-a'); assert.equal(e.crew, 'crew-a'); assert.equal(p('a').progress.items.length, 2);
  z.ports = ['careen']; e.ports = ['heron']; const lie = (k: IslandId) => { const d = islandById(k).dock; Object.assign(s, { x: d[0], z: d[1], speed: 0, anchored: true }); run(RACE.bankTime + .3); }; lie('careen'); assert.equal(w.crewOf('crew-a')!.score, 1); assert.deepEqual(w.match!.treasures, [e]); assert.deepEqual(p('a').progress.items, [e.item]); lie('heron'); assert.equal(w.crewOf('crew-a')!.score, 2);
  const g = hunt(); g.w.waits = []; g.w.sight('zephyr'); g.w.sight('ember'); g.fetch('a'); g.back('a'); g.fetch('a', 1); g.back('a'); Object.assign(g.ship('a'), { x: 260, z: 60, grace: 0 }); g.run(.1); g.w.damage(g.ship('a'), 1e6, g.ship('c').id); assert.deepEqual(g.w.match!.treasures.map((t) => t.at), ['sea', 'sea']); assert.equal(g.w.crates.filter((c) => c.item).length, 2);
});

test('an empty brig runs down a cutter with treasure aboard, and an empty cutter leaves her behind', () => {
  const chase = (laden: boolean) => { const { w, p, ship, run } = hunt(5, 0, { ship: 'cutter' }); w.waits = []; const c = w.join('hunter', { ...profile(), ship: 'brig' }), b = w.ships.get(c.shipId)!; if (laden) { w.match!.treasures = [{ item: 'bell', island: 'zephyr', at: 'hold', crew: 'crew-a', ports: ['careen'] }]; p('a').progress.items.push('bell'); } Object.assign(ship('a'), { x: 0, z: 900, heading: Math.PI / 2, anchored: false, sail: 1, sailTarget: 1 }); Object.assign(b, { x: -150, z: 940, heading: Math.PI / 2, anchored: false, sail: 1, sailTarget: 1 }); w.wind.from = -Math.PI / 2; run(12); const gap = ship('a').x - b.x; run(20); return ship('a').x - b.x - gap; };
  const full = chase(true), free = chase(false); assert.ok(full < -10, 'closing: ' + full); assert.ok(free > 10, 'opening: ' + free);
});
test('the bigger the ship, the harder each of her guns hits; the computer\'s guns are all alike', () => {
  const hit = (cls: ShipClassId, bot = false) => { const g = hunt(5, 0, { ship: cls, captain: 'aubrey' }); g.w.waits = []; const a = g.ship('a'), c = g.ship('c'); Object.assign(a, { x: 900, z: 900, heading: 0, grace: 0 }); Object.assign(c, { x: 940, z: 900, heading: 0, grace: 0, hull: 1e5, hullMax: 1e5 }); g.w.act('a', { type: 'station', to: 'guns' }); g.run(1.5); if (bot) g.p('a').bot = true; g.w.setInput('a', { ...idleInput(), aimYaw: Math.PI / 2, aimPitch: 0, fire: true }); g.run(.1); g.w.setInput('a', idleInput()); g.run(2.5); const d = g.all.filter((e) => e.type === 'hit' && !e.rig && e.by === a.id).map((e) => e.type === 'hit' ? e.dmg : 0); assert.ok(d.length > 0, cls + ' hits'); return d[0] / AMMO.round.hull; };
  const all = ['cutter', 'brig', 'frigate', 'manowar'] as const; for (const c of all) assert.ok(Math.abs(hit(c) - SHIPS[c].shot) < 1e-9, c); assert.deepEqual(all.map((c) => LAYOUT[c].guns.length / 2 * SHIPS[c].shot * AMMO.round.hull), [30, 65, 128, 280]); assert.ok(Math.abs(hit('manowar', true) - .55) < 1e-9, 'the computer');
});
test('a wounded captain gets no better for twenty seconds, and every new wound starts the wait again', () => {
  const { w, p, run } = hunt(); w.waits = []; const q = p('a'); assert.equal(HEAL.wait, 20); q.hp = 50; q.hurt = 0; run(19); assert.equal(q.hp, 50); q.hurt = 0; run(19); assert.equal(q.hp, 50); run(3); assert.ok(q.hp > 55 && q.hp < 80, String(q.hp)); run(6); assert.equal(q.hp, q.hpMax);
});

// ---------------------------------------------------------------- the sniper rifle
/** two ships side by side, d metres apart, a's captain on deck with a rifle */
function range(d: number, extra: Partial<Profile> = { arm: 'rifle' }) {
  const g = hunt(5, 0, extra); g.w.waits = []; const a = g.ship('a'), c = g.ship('c'); Object.assign(a, { x: 900, z: 900, heading: 0, grace: 0 }); Object.assign(c, { x: 900 + d, z: 900, heading: 0, grace: 0 }); g.w.act('a', { type: 'station', to: 'deck' }); g.w.act('c', { type: 'station', to: 'deck' }); g.run(.2);
  const shoot = (h = 1.2) => { const A = g.w.where(g.p('a')), C = g.w.where(g.p('c')), dx = C.x - A.x, dz = C.z - A.z, D = Math.hypot(dx, dz); g.p('a').pistol = 0; g.w.setInput('a', { ...idleInput(), shoot: true, aimYaw: Math.atan2(dx, -dz) - Math.asin(SHOULDER / D), aimPitch: Math.atan2(C.y + h - A.y - 1.95, Math.sqrt(D * D - SHOULDER * SHOULDER)) }); g.w.step(); g.all.push(...g.w.events); g.w.events.length = 0; g.w.setInput('a', idleInput()); return g.p('c').hp; }; return { ...g, shoot };
}
test('a rifle reaches a captain on another ship, a pistol does not', () => {
  assert.ok(ARMS.rifle.range > 5 * ARMS.pistol.range); const r = range(150), full = r.p('c').hp; assert.equal(r.shoot(), full - ARMS.rifle.damage, 'a body shot'); assert.ok(r.p('a').pistol > 7, 'and a long reload'); assert.equal(range(150, { arm: 'pistol' }).shoot(), full); assert.equal(range(ARMS.rifle.range + 20).shoot(), full, 'out of range');
  const h = range(150); assert.ok(h.shoot(1.75) < full - ARMS.rifle.damage - 20, 'the head counts for more'); assert.ok(h.p('c').hp > 0, 'but nobody healthy falls to one shot'); assert.ok(h.all.some((e) => e.type === 'wound' && e.head)); h.shoot(); assert.ok(h.p('c').down > 0 || h.p('c').respawn > 0, 'the second one does it');
});
test('a hull stops a rifle ball, and so does a flag of truce', () => {
  const r = range(150), full = r.p('c').hp; Object.assign(r.w.ships.get(r.p('a').shipId)!, { grace: 0 }); const wall = r.w.join('wall', { ...profile(), ship: 'manowar' }), q = r.w.ships.get(wall.shipId)!; Object.assign(q, { x: 975, z: 900, heading: 0, grace: 0, anchored: true }); r.run(.1); assert.equal(r.shoot(), full, 'a man-o\'-war in the way');
  const t = range(100); t.ship('c').grace = 9; t.run(.1); assert.equal(t.shoot(), full, 'nobody may touch her yet'); const m = range(100); m.w.match!.truce = 9; assert.equal(m.shoot(), full, 'guns are still tied down'); const own = range(100); own.ship('a').grace = 9; own.run(.1); own.shoot(); assert.equal(own.ship('a').grace, 0, 'no sniping from under your own truce');
});
test('shooting a computer captain from afar takes the ship for her plain price', () => {
  const g = range(100), q = makeBot(g.w, 'raider'), foe = g.w.players.get(q.owner)!; g.ship('c').x = -900; Object.assign(q, { x: 990, z: 900, heading: 0, speed: 0, grace: 0 }); g.run(.1); foe.hp = 1; const A = g.w.where(g.p('a')), C = g.w.where(foe), dx = C.x - A.x, dz = C.z - A.z, D = Math.hypot(dx, dz), pay = prizeOf(q, true);
  g.p('a').pistol = 0; g.w.setInput('a', { ...idleInput(), shoot: true, aimYaw: Math.atan2(dx, -dz) - Math.asin(SHOULDER / D), aimPitch: Math.atan2(C.y + 1.2 - A.y - 1.95, D) }); g.w.step(); assert.ok(foe.down > 0); assert.equal(g.w.crates.reduce((t, c) => t + c.gold, 0), Math.round(pay)); assert.ok(q.struck > 0);
});
test('shoot the captain at the wheel and a shipmate can take it', () => {
  const w = new World(5); w.traffic = 0; w.startRace([{ id: 'one', hands: ['a', 'b'].map((id) => ({ id, profile: profile() })) }, { id: 'two', hands: [{ id: 'c', profile: { ...profile(), arm: 'rifle' } }] }]); w.match!.truce = 0; const p = (id: string) => w.players.get(id)!, [h, o] = p('a').station === 'helm' ? ['a', 'b'] : ['b', 'a']; Object.assign(w.ships.get(p(h).shipId)!, { x: 260, z: 60, grace: 0 });
  (w as unknown as { wound(q: object, by: object, d: number, gun: boolean, at: object): void }).wound(p(h), p('c'), 500, true, { x: 0, y: 0, z: 0 }); assert.notEqual(p(h).station, 'helm'); w.act(o, { type: 'station', to: 'helm' }); assert.equal(p(o).station, 'helm');
});
