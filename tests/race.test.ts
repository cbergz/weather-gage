import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CREW_COLOURS, DEFAULT_LIVERY, ISLANDS, LAYOUT, MEND, PORTS, RACE, SHIPS, TRAFFIC, WORLD_RADIUS } from '../src/shared/content.ts';
import { Room } from '../src/shared/room.ts';
import type { RoomIn, RoomOut } from '../src/shared/room.ts';
import { TERRAIN, groundHeight, islandById } from '../src/shared/terrain.ts';
import type { GameEvent, ItemId, PlayerInput, Profile, Snapshot } from '../src/shared/types.ts';
import { UNLOCKS, earned, newCareer, rankOf, unlock, xpFor } from '../src/shared/unlocks.ts';
import { Packer, Unpacker } from '../src/shared/wire.ts';
import { World, gunSide, idleInput, railOf } from '../src/shared/world.ts';
import { leap } from './leap.ts';

const profile = (name = 'Test', extra: Partial<Profile> = {}): Profile => ({ playerName: name, captain: 'nelson', ship: 'brig', livery: { ...DEFAULT_LIVERY.nelson, name: name + "'s ship" }, assist: true, ...extra });
/** two crews: a and b together, c alone */
function race() {
  const w = new World(5); w.spawnBots = false; w.startRace([{ id: 'one', hands: [{ id: 'a', profile: profile('Ann') }, { id: 'b', profile: profile('Bo') }] }, { id: 'two', hands: [{ id: 'c', profile: profile('Cy') }] }]); w.match!.truce = 0;
  const p = (id: string) => w.players.get(id)!, ship = (id: string) => w.ships.get(p(id).shipId)!, run = (sec: number, who: Record<string, Partial<PlayerInput>> = {}) => { for (const id of ['a', 'b', 'c']) if (p(id)) w.setInput(id, { ...idleInput(), ...who[id] }); for (let k = 0; k < sec * 30; k++) w.step(); };
  const events = () => w.snapshot().events, give = (id: string, item: ItemId) => { p(id).progress.items.push(item); w.match!.treasures = [{ item, island: 'zephyr', at: 'hold', crew: p(id).crew, ports: [...PORTS] }]; };
  return { w, p, ship, run, events, give };
}
const types = (e: GameEvent[]) => e.map((x) => x.type);

test('shipmates share one ship: one steers while the other fires, and nobody can do both', () => {
  const { w, p, ship, run } = race(); assert.equal(p('a').shipId, p('b').shipId); assert.notEqual(p('a').shipId, p('c').shipId); assert.equal(p('a').station, 'helm'); assert.equal(p('b').station, 'deck');
  const s = ship('a'); s.x = 260; s.z = 60; s.anchored = false; w.act('b', { type: 'station', to: 'helm' }); assert.equal(p('b').station, 'deck', 'the wheel is taken');
  w.act('b', { type: 'station', to: 'guns' }); assert.equal(p('b').station, 'guns'); run(1); const h = s.rudder;
  run(1, { a: { x: 1, fire: true }, b: { fire: true, x: -1, aimYaw: s.heading + Math.PI / 2 } }); assert.ok(s.rudder > h, 'the helmsman steers'); assert.ok(s.reload.starboard > 0, 'the gunner fires'); assert.equal(s.reload.port, 0);
});
test('two can man the guns, one on each side, and neither can fire the other\'s', () => {
  const { w, p, ship, run } = race(), s = ship('a'); Object.assign(s, { x: 260, z: 60, grace: 0 }); const right = s.heading + Math.PI / 2, left = s.heading - Math.PI / 2; w.setInput('b', { ...idleInput(), aimYaw: right }); w.step(); w.act('b', { type: 'station', to: 'guns' }); assert.equal(railOf(p('b')), 'starboard'); run(1, { b: { aimYaw: left } }); assert.equal(railOf(p('b')), 'port', 'alone at the guns you have both sides'); run(1, { b: { aimYaw: right } });
  w.setInput('a', { ...idleInput(), aimYaw: right }); w.step(); w.act('a', { type: 'station', to: 'guns' }); assert.equal(p('a').station, 'guns'); assert.equal(railOf(p('a')), 'port', 'the side that is free, wherever you look'); assert.equal(railOf(p('b')), 'starboard'); assert.equal(gunSide(p('a'), w.players.values()), 'port'); assert.equal(Math.sign(p('a').px), -Math.sign(p('b').px));
  run(1.5, { a: { aimYaw: right, fire: true }, b: { aimYaw: left, fire: true } }); assert.deepEqual(s.reload, { port: 0, starboard: 0 }, 'not across the deck'); assert.equal(railOf(p('a')), 'port'); run(.3, { a: { aimYaw: left, fire: true } }); assert.ok(s.reload.port > 0); assert.equal(s.reload.starboard, 0); run(.3, { b: { aimYaw: right, fire: true } }); assert.ok(s.reload.starboard > 0, 'both broadsides at once');
  w.act('a', { type: 'station', to: 'helm' }); assert.equal(gunSide(p('b'), w.players.values()), undefined); run(1, { b: { aimYaw: left } }); assert.equal(railOf(p('b')), 'port', 'and both again when the other leaves');
});
test('pumping is a post of its own: it mends the ship but you can do nothing else', () => {
  const { w, p, ship, run } = race(), s = ship('a'); s.x = 260; s.z = 60; s.hull = 50; s.calm = 0; w.act('b', { type: 'station', to: 'pump' }); assert.equal(p('b').station, 'pump'); run(5, { b: { fire: true, shoot: true, x: 1 } }); assert.ok(Math.abs(s.hull - 50 - 5 * MEND.pump * s.hullMax) < 1, 'hull ' + s.hull); const h1 = s.hull; w.act('b', { type: 'station', to: 'deck' }); run(20); assert.equal(s.hull, h1, 'nothing mends on its own'); w.act('b', { type: 'station', to: 'pump' }); run(400); assert.ok(Math.abs(s.hull / s.hullMax - MEND.most) < .01, 'the rest is for a port'); assert.equal(p('b').swing, 0); assert.equal(p('b').pistol, 0); assert.equal(s.rudder, 0);
});
test('six crews are launched in deep water, clear of the pier and each other, even in the biggest ships', () => {
  for (const ship of ['cutter', 'brig', 'manowar'] as const) {
  const w = new World(5); w.startRace([0, 1, 2, 3, 4, 5, 6].map((k) => ({ id: 'k' + k, hands: [{ id: 'h' + k, profile: profile('H' + k, { ship }) }] }))); const s = [...w.ships.values()].filter((q) => q.crew); assert.equal(s.length, 6, 'and no seventh'); assert.equal(new Set(w.match!.crews.map((c) => c.colour)).size, 6);
  for (const q of s) for (const f of [-.45, 0, .45]) assert.ok(groundHeight(q.x, q.z - f * LAYOUT[ship].length) < -LAYOUT[ship].draught, 'depth under ' + ship + ' at ' + q.x); for (const a of s) for (const b of s) if (a !== b) assert.ok(Math.abs(a.x - b.x) > LAYOUT[ship].beam + 2);
  }
});
test('the treasure exists once; banking it scores, gives up its power and leaves the sea empty for a while', () => {
  const { w, p, ship, run, events } = race(); w.sight('sable'); const i = TERRAIN.find((t) => t.id === 'sable')!, s = ship('a'); s.x = i.dock[0] + 14; s.z = i.dock[1] + 6; run(.1); w.act('b', { type: 'use' }); assert.equal(p('b').station, 'ashore'); assert.equal(p('a').station, 'helm'); assert.equal(s.sheltered, s.grace > 0, 'a shipmate aboard means the ship can still be fought');
  [p('b').px, p('b').pz] = [i.treasure[0], i.treasure[1] + 2]; w.act('b', { type: 'use' }); assert.ok(p('a').progress.items.includes('keg'), 'the whole crew has it'); w.act('a', { type: 'tool', tool: 'keg' }); assert.equal(w.mines.length, 1);
  assert.equal(w.stocked(p('c'), 'keg'), false, 'the chest is empty for everybody'); [p('b').px, p('b').pz] = i.dock; w.act('b', { type: 'use' }); assert.equal(p('b').station, 'deck', 'the wheel is taken, so back to the deck');
  const home = TERRAIN.find((t) => t.id === w.match!.treasures[0].ports[0])!; s.x = home.dock[0] + 40; s.z = home.dock[1]; s.speed = 0; s.anchored = true; s.sailTarget = 0; run(RACE.bankTime + .5); assert.equal(w.match!.treasures.length, 0); const c = w.crewOf('one')!; assert.equal(c.score, 1); assert.deepEqual(p('a').progress.items, []); assert.ok(types(events()).includes('banked')); w.act('a', { type: 'tool', tool: 'keg' }); assert.equal(w.mines.length, 1, 'no more kegs');
});
test('sailing off before the treasure is unloaded stops the banking', () => {
  const { w, ship, run, give } = race(); give('a', 'horn'); ship('a').anchored = true; run(1); assert.ok(ship('a').banking > 0); ship('a').z -= 200; run(4); assert.equal(ship('a').banking, 0); assert.equal(w.crewOf('one')!.score, 0);
});
test('three banked treasures win the race and pay everybody', () => {
  const { w, run, give, events } = race(); for (const item of ['horn', 'keg', 'horn'] as const) { assert.equal(w.match!.winner, ''); give('a', item); run(RACE.bankTime + .5); } assert.equal(w.match!.winner, 'one'); assert.deepEqual(w.crewOf('one')!.bank, ['horn', 'keg', 'horn'], 'the same treasure can turn up twice'); const over = events().find((e) => e.type === 'over'); assert.ok(over && over.type === 'over' && over.pay.length === 3 && over.pay[0].xp > over.pay[2].xp);
});
test('a sunk ship spills its treasure for anyone, and the whole crew comes back with a new hull at the edge of the chart', () => {
  const { w, p, ship, run, give, events } = race(); give('a', 'horn'); const s = ship('a'), t = ship('c'); s.x = 260; s.z = 60; s.grace = 0; run(.1); w.damage(s, 9999, t.id); assert.ok(p('a').respawn > 0 && p('b').respawn > 0); assert.deepEqual(p('a').progress.items, []); assert.equal(w.crates.filter((c) => c.item === 'horn').length, 1);
  run(1.2); t.x = 266; t.z = 60; t.grace = 0; run(.5); assert.ok(p('c').progress.items.includes('horn')); assert.ok(types(events()).includes('salvage')); assert.ok(p('a').respawn > 2, 'not straight away'); run(RACE.lost); assert.equal(p('a').respawn, 0); assert.equal(p('a').shipId, p('b').shipId); assert.ok(Math.hypot(ship('a').x, ship('a').z) > WORLD_RADIUS - 120, 'at the edge'); assert.ok(Math.hypot(ship('a').x - t.x, ship('a').z - t.z) > 450, 'far from the crew that sank her'); assert.ok(ship('a').hull > 100); assert.equal(p('a').station, 'helm');
});
test('boarding a crew: the hold is safe until every defender is down', () => {
  const { w, p, ship, run, give, events } = race(); give('a', 'bell'); const s = ship('a'), t = ship('c'); Object.assign(s, { x: 260, z: 60, heading: 0, grace: 0 }); Object.assign(t, { x: 270, z: 60, heading: 0, grace: 0 }); run(.1); assert.ok(leap(w, 'c', s.id) > 0); assert.equal(p('c').aboard, s.id);
  p('a').down = 4; run(.5); assert.ok(p('a').progress.items.includes('bell'), 'Bo is still standing'); p('a').down = p('b').down = 4; run(.3); assert.ok(p('c').progress.items.includes('bell')); assert.deepEqual(p('a').progress.items, []); assert.ok(types(events()).includes('plunder')); assert.ok(s.wary > 20); w.act('c', { type: 'recall' }); assert.equal(p('c').aboard, 0); assert.equal(p('c').station, 'helm');
});
test('a crew that has gone overboard is not defending the hold', () => {
  const { w, p, ship, run, give } = race(); give('a', 'bell'); const s = ship('a'), t = ship('c'); Object.assign(s, { x: 260, z: 60, heading: 0, grace: 0 }); Object.assign(t, { x: 270, z: 60, heading: 0, grace: 0 }); run(.1); assert.ok(leap(w, 'c', s.id) > 0); p('a').down = 4; run(.2); assert.ok(p('a').progress.items.includes('bell'));
  Object.assign(p('b'), { station: 'swim', px: 250, pz: 60 }); assert.equal(w.foes(p('c'), p('b')), false); run(.2); assert.ok(p('c').progress.items.includes('bell'));
});
test('nobody can be fought or robbed on a ship fresh from port', () => {
  const { w, p, ship, run } = race(); const s = ship('a'), t = ship('c'); Object.assign(s, { x: 260, z: 60, heading: 0, grace: 60 }); Object.assign(t, { x: 270, z: 60, heading: 0, grace: 0 }); run(.1); const gold = p('a').progress.gold; assert.ok(leap(w, 'c', s.id) > 0); assert.equal(p('c').aboard, s.id); assert.equal(s.grappled, 0); assert.equal(w.foes(p('c'), p('a')), false); p('a').down = p('b').down = 3; run(1); assert.equal(p('a').progress.gold, gold);
});
test('shipmates cannot hurt each other', () => { const { w, p } = race(); assert.equal(w.foes(p('a'), p('b')), false); p('a').station = p('c').station = 'deck'; assert.equal(w.foes(p('a'), p('c')), true); });
test('when a captain leaves, a shipmate takes command; when a crew is gone its treasure goes back', () => {
  const { w, p, ship, give } = race(); give('a', 'horn'); w.leave('a'); assert.equal(ship('b').owner, 'b'); assert.equal(w.crewOf('one')!.gone, false); w.leave('b'); assert.equal(w.crewOf('one')!.gone, true); assert.equal(w.stocked(p('c'), 'horn'), true); w.step();
});
test('no gun will fire for the first fifteen seconds, and nobody can be robbed', () => {
  const w = new World(5); w.spawnBots = false; w.startRace([{ id: 'one', hands: [{ id: 'a', profile: profile('Ann') }] }, { id: 'two', hands: [{ id: 'c', profile: profile('Cy') }] }]); const a = w.players.get('a')!, s = w.ships.get(a.shipId)!; assert.equal(RACE.truce, 15); let fired = 0;
  const tick = (sec: number) => { for (let k = 0; k < sec * 30; k++) { w.step(); fired += w.events.filter((e) => e.type === 'fire' || e.type === 'pistol').length; w.events.length = 0; } };
  w.act('a', { type: 'station', to: 'guns' }); w.setInput('a', { ...idleInput(), fire: true, aimYaw: s.heading + Math.PI / 2 }); tick(8); w.act('a', { type: 'station', to: 'deck' }); w.setInput('a', { ...idleInput(), shoot: true }); tick(5.5); assert.equal(fired, 0); assert.ok([...w.ships.values()].every((q) => q.sheltered), 'safe while the guns are locked');
  w.act('a', { type: 'station', to: 'guns' }); w.setInput('a', { ...idleInput(), fire: true, aimYaw: s.heading + Math.PI / 2 }); tick(3); assert.ok(fired > 0, 'and then they do');
});
test('a wreck is gone by the time her crew have their new ship', () => {
  const { w, p, ship, run } = race(), s = ship('a'); Object.assign(s, { x: 260, z: 60, grace: 0 }); run(.1); w.damage(s, 9999, ship('c').id); run(RACE.lost + .2); assert.equal(RACE.lost, 20); assert.notEqual(p('a').shipId, s.id); assert.equal(w.hands(s).length, 0); run(1); assert.equal(w.ships.has(s.id), false); assert.equal(p('a').station, 'helm');
});

// ---------------------------------------------------------------- the computer's ships
/** two crews at anchor in open water, with the usual traffic */
function busy(seed: number, traffic = 3) {
  const w = new World(seed); w.traffic = traffic; w.startRace([{ id: 'one', hands: [{ id: 'a', profile: profile('Ann', { ship: 'manowar' }) }] }, { id: 'two', hands: [{ id: 'c', profile: profile('Cy', { ship: 'manowar' }) }] }]); w.match!.truce = 0; const ship = (id: string) => w.ships.get(w.players.get(id)!.shipId)!, npc = () => [...w.ships.values()].filter((s) => s.role !== 'player' && s.role !== 'boss' && !s.sinking && !s.struck);
  Object.assign(ship('a'), { x: 260, z: 60, grace: 0 }); Object.assign(ship('c'), { x: -300, z: 40, grace: 0 }); return { w, ship, npc };
}
test('the computer\'s ships come in three moods, and none of them touches the treasure or crowds the others', () => {
  const moods: Record<string, number> = {}; let close = 0, n = 0; for (let seed = 1; seed <= 8; seed++) {
    const { w, npc } = busy(seed); for (let k = 0; k < 30 * 200; k++) { w.step(); w.events.length = 0; if (k % 30 || k < 900) continue; const s = npc(); for (const [i, q] of s.entries()) { n++; if (s.some((o, j) => j !== i && Math.hypot(q.x - o.x, q.z - o.z) < 60)) close++; } } for (const m of w.minds.values()) moods[m.mood] = (moods[m.mood] ?? 0) + 1; assert.equal(w.match!.treasures[0].at, 'island'); assert.ok([...w.minds.values()].every((m) => m.role !== 'merchant' || m.mood !== 'bold'), 'no bold merchants');
  } console.log('  moods', JSON.stringify(moods), 'within 60 m of each other', (close / n * 100).toFixed(1) + '% of the time'); for (const k of ['shy', 'steady', 'bold']) assert.ok(moods[k] >= 8, k); assert.ok(close / n < .03);
});
test('leave a shy or a steady one alone and she never fires; the shy one keeps her distance', () => {
  for (const mood of ['shy', 'steady'] as const) for (let seed = 1; seed <= 4; seed++) { const { w, ship, npc } = busy(seed); let near = 0, n = 0; for (let k = 0; k < 30 * 120; k++) { for (const m of w.minds.values()) if (m.role !== 'boss') m.mood = mood; w.step(); assert.equal(w.events.filter((e) => e.type === 'fire').length, 0, mood); w.events.length = 0; if (k > 900) for (const q of npc()) { n++; if (['a', 'c'].some((id) => Math.hypot(ship(id).x - q.x, ship(id).z - q.z) < 90)) near++; } } if (mood === 'shy') assert.ok(near / n < .03); }
});
test('a bold one comes for you, but only ever one at a time, with a rest in between', () => {
  let hunts = 0; for (let seed = 1; seed <= 6; seed++) {
    const { w, ship, npc } = busy(seed, 5), me = ship('a'); for (let k = 0; k < 300; k++) w.step(); for (const m of w.minds.values()) if (m.role !== 'merchant') m.mood = 'bold'; me.hull = me.hullMax = 1e6; npc().filter((q) => q.role === 'raider').slice(0, 4).forEach((q, i) => Object.assign(q, { x: me.x + Math.cos(i * 1.57) * 190, z: me.z + Math.sin(i * 1.57) * 190 })); w.events.length = 0;
    const by = new Set<number>(); for (let k = 0; k < 30 * 25; k++) { w.step(); for (const e of w.events) { if (e.type === 'fire') { const o = w.ships.get(e.ship)!, near = (id: string) => Math.hypot(ship(id).x - o.x, ship(id).z - o.z); if (near('a') < near('c')) by.add(e.ship); else assert.ok(near('c') < 200, 'she is after the other player'); } if (e.type === 'note' && / is coming for you/.test(e.text) && e.player === 'a') hunts++; } w.events.length = 0; assert.ok([...w.minds.values()].filter((m) => m.stand === me.id).length <= 1); } assert.ok(by.size <= 1, by.size + ' ships fired');
    const h = [...w.minds.entries()].find(([, m]) => m.stand === me.id); if (!h) continue; w.damage(w.ships.get(w.players.get(h[0])!.shipId)!, 1e6, me.id); for (let k = 0; k < 30 * 24; k++) { w.step(); assert.equal([...w.minds.values()].filter((m) => m.stand === me.id).length, 0, 'a breather after beating one'); }
  } assert.ok(hunts >= 4, hunts + ' hunts');
});
test('attack one and she shoots back: a steady one turns to fight, a shy one shoots as she runs, and nobody else joins in', () => {
  for (const mood of ['steady', 'shy'] as const) { let shot = 0, stood = 0; for (let seed = 1; seed <= 6; seed++) {
    const { w, ship, npc } = busy(seed); for (const m of w.minds.values()) m.mood = mood; for (let k = 0; k < 300; k++) w.step(); const me = ship('a'), [foe, other] = npc().filter((s) => s.role === 'raider'); Object.assign(foe, { x: me.x + 110, z: me.z + 10, hull: 4000, hullMax: 4000 }); Object.assign(other, { x: me.x - 120, z: me.z - 40 }); me.hull = me.hullMax = 1e5; w.events.length = 0;
    for (let k = 0; k < 30 * 45; k++) { if (k % 240 === 0) w.damage(foe, 10, me.id); for (const m of w.minds.values()) m.mood = mood; w.step(); for (const e of w.events) if (e.type === 'fire') { assert.equal(e.ship, foe.id, 'nobody joins in'); shot++; } w.events.length = 0; if ([...w.minds.values()].some((m) => m.stand)) stood++; }
    for (let k = 0; k < 30 * 25; k++) { for (const m of w.minds.values()) m.mood = mood; w.step(); } w.events.length = 0; for (let k = 0; k < 30 * 20; k++) { for (const m of w.minds.values()) m.mood = mood; w.step(); } assert.equal(w.events.filter((e) => e.type === 'fire').length, 0, 'and she lets it go');
  } assert.ok(shot > 10, mood + ' ' + shot + ' shots back'); if (mood === 'shy') assert.equal(stood, 0); else assert.ok(stood > 1000); }
});
test('several under attack at once do not gang up: one turns to fight, the others run', () => {
  const { w, ship, npc } = busy(4, 5); for (let k = 0; k < 900; k++) w.step(); for (const m of w.minds.values()) m.mood = 'bold'; const me = ship('a'), foes = npc().filter((s) => s.role === 'raider').slice(0, 4); assert.equal(foes.length, 4); me.hull = me.hullMax = 1e5; foes.forEach((f, i) => Object.assign(f, { x: me.x + Math.cos(i * 1.57) * 120, z: me.z + Math.sin(i * 1.57) * 120, hull: 4000, hullMax: 4000 }));
  let most = 0; for (let k = 0; k < 30 * 40; k++) { if (k % 200 === 0) for (const f of foes) w.damage(f, 10, me.id); w.step(); most = Math.max(most, [...w.minds.values()].filter((m) => m.stand === me.id).length); } assert.equal(most, 1); assert.ok(foes.filter((f) => Math.hypot(f.x - me.x, f.z - me.z) > 140).length >= 2, 'the rest have cleared off');
});
test('every computer ship leaves gold in crates, however she is beaten, and it goes into the ship\'s chest', () => {
  for (const alone of [true, false]) for (let seed = 1; seed <= 4; seed++) for (const how of ['guns', 'fire', 'sword'] as const) {
    let w: World; if (alone) { w = new World(seed); w.join('a', profile('Ann')); } else w = busy(seed).w; for (let k = 0; k < 60; k++) w.step(); w.spawnBots = false; const p = w.players.get('a')!, me = w.ships.get(p.shipId)!; Object.assign(me, { x: 0, z: 1100, grace: 0 });
    for (const q of [...w.ships.values()].filter((s) => s.role !== 'player')) { w.crates.length = 0; q.sheltered = false; const was = p.progress.gold; if (how === 'sword') (w as unknown as { take(a: object, b: object, c: object): void }).take(p, q, w.players.get(q.owner)!); else w.damage(q, 1e6, how === 'guns' ? me.id : 0, how === 'fire'); const sum = w.crates.reduce((t, c) => t + c.gold, 0); assert.ok(w.crates.length >= 3 && sum >= SHIPS[q.cls].bounty, q.role + ' ' + how + ' left ' + sum); assert.ok(w.crates.every((c) => c.gold > 0)); assert.equal(p.progress.gold, was); }
    const sum = w.crates.reduce((t, c) => t + c.gold, 0), was = p.progress.gold; for (const c of w.crates) Object.assign(c, { x: me.x, z: me.z }); for (let k = 0; k < 45; k++) w.step(); assert.equal(p.progress.gold - was, sum, 'sail over it and it is yours');
  }
});
test('the host can empty the sea of computer ships', () => { const { w, npc } = busy(3, 0); for (let k = 0; k < 900; k++) w.step(); assert.equal(npc().length, 0); });

test('the wire format rebuilds the same sea from changes alone', () => {
  const w = new World(9); w.startRace([{ id: 'one', hands: [{ id: 'a', profile: profile('Ann') }] }, { id: 'two', hands: [{ id: 'c', profile: profile('Cy') }] }]); w.match!.truce = 0; Object.assign(w.ships.get(w.players.get('a')!.shipId)!, { x: 260, z: 60 }); w.act('a', { type: 'station', to: 'guns' }); w.setInput('a', { ...idleInput(), aimYaw: 1.5, fire: true }); const pk = new Packer(), rx = new Unpacker(), late = new Unpacker(); let bytes = 0, n = 0, got: Snapshot | undefined, l: Snapshot | undefined, flown = 0;
  for (let k = 0; k < 30 * 150; k++) { w.step(); if (k % 2) continue; const s = w.snapshot(), wire = JSON.stringify(pk.next(s)); bytes += wire.length; n++; got = rx.read(JSON.parse(n === 1 ? JSON.stringify(Packer.whole(s)) : wire)); if (n >= 900) l = late.read(JSON.parse(n === 900 ? JSON.stringify(Packer.whole(s)) : wire));
    if (k % 300 === 0) { assert.equal(got!.ships.length, s.ships.length); for (const q of s.ships) { const r = got!.ships.find((x) => x.id === q.id)!; for (const f of Object.keys(q) as (keyof typeof q)[]) if (typeof q[f] === 'number') assert.ok(Math.abs((q[f] as number) - (r[f] as number)) < .002, f); else assert.deepEqual(Object.keys(r[f] as object), Object.keys(q[f] as object)); } }
    for (const b of s.shots) { const r = got!.shots.find((x) => x.id === b.id)!; assert.ok(r && Math.hypot(r.x - b.x, r.y - b.y, r.z - b.z) < .6, 'ball drifted'); flown++; } }
  assert.deepEqual(l!.ships.map((s) => s.id).sort(), got!.ships.map((s) => s.id).sort()); assert.ok(flown > 0); console.log('  average update', Math.round(bytes / n), 'bytes, about', Math.round(bytes / n * 15 / 1024), 'KB a second each'); assert.ok(bytes / n < 4000);
});

/** everyone says they are ready, and the count runs out */
function castOff(room: Room, ...who: { say: (m: RoomIn) => void }[]) { for (const c of who) c.say({ t: 'ready', on: true }); for (let k = 0; k < 40 && room.phase === 'lobby'; k++) room.tick(.1); }
/** a pretend browser. crew: what they choose when asked, unless it is left out */
function caller(room: Room, name: string, crew = -1, token = name + '-token-1234') {
  const got: RoomOut[] = []; let open = true; const c = room.connect({ send: (t) => got.push(JSON.parse(t)), close: () => { open = false; } }), say = (m: RoomIn) => c.receive(JSON.stringify(m)); say({ t: 'join', token, profile: profile(name) }); if (crew >= 0) say({ t: 'crew', crew });
  return { got, say, close: () => c.close(), get open() { return open; }, last: <T extends RoomOut['t']>(t: T) => got.filter((m) => m.t === t).at(-1) as Extract<RoomOut, { t: T }> | undefined, get id() { return this.last('hello')?.id ?? ''; } };
}
test('a room: invite, crew up, chat to crew or to all, sail, drop out and come back', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'), b = caller(room, 'Bo'), c = caller(room, 'Cy'); assert.equal(room.members.size, 3); assert.equal(room.host, a.id); assert.deepEqual(a.last('room')!.room.members.map((m) => m.crew), [0, -1, -1], 'friends are asked where they want to sail');
  b.say({ t: 'crew', crew: 0 }); c.say({ t: 'crew', crew: 1 }); a.say({ t: 'chat', to: 'crew', text: '  secret\nplan ' }); assert.equal(b.last('chat')!.text, 'secret plan'); assert.notEqual(c.last('chat')!.text, 'secret plan'); c.say({ t: 'chat', to: 'all', text: 'hello all' }); assert.equal(a.last('chat')!.text, 'hello all');
  c.say({ t: 'rtc', to: a.id, data: { sdp: 'x' } }); assert.equal(a.last('rtc')!.from, c.id); assert.equal(b.last('rtc'), undefined);
  a.say({ t: 'options', traffic: 1, kits: false }); castOff(room, a, b, c); assert.equal(room.phase, 'sea'); assert.equal(room.world!.match!.crews.length, 2); assert.equal(room.world!.traffic, TRAFFIC[1]); room.tick(.2); const first = a.last('s')!; assert.ok(first.b); assert.ok(a.got.some((m) => m.t === 's' && m.b.f)); assert.equal(room.world!.players.get(a.id)!.shipId, room.world!.players.get(b.id)!.shipId);
  a.say({ t: 'input', input: { ...idleInput(), seq: 42 } }); room.tick(.1); assert.equal(a.last('s')!.a[0], 42);
  a.close(); assert.equal(room.world!.players.get(a.id)!.station, 'deck', 'the wheel is free'); room.tick(1); const again = caller(room, 'Ann'); assert.equal(again.id, a.id, 'same captain, same berth'); assert.equal(room.members.size, 3); room.tick(.1); assert.ok(again.got.some((m) => m.t === 's' && m.b.f));
  const late = caller(room, 'Di', 0); assert.equal(room.world!.players.get(late.id)!.crew, 'crew1', 'latecomers climb aboard'); a.close(); again.close(); for (let k = 0; k < 50; k++) room.tick(1); assert.equal(room.members.has(a.id), false, 'gone for good after a while'); assert.equal(room.host, b.id);
});
test('the gun you picked comes with you into a race, and nonsense is a pistol', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'), b = caller(room, 'Bo', 1), c = caller(room, 'Cy', 2); a.say({ t: 'profile', profile: profile('Ann', { arm: 'rifle' }) }); b.say({ t: 'profile', profile: profile('Bo', { arm: 'cannon' as 'rifle' }) }); castOff(room, a, b, c); assert.deepEqual([a, b, c].map((q) => room.world!.players.get(q.id)!.arm), ['rifle', 'pistol', 'pistol']);
});
test('six captains can each have a ship of their own', () => {
  const room = new Room('ABCDEF', 7), all = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'].map((n, k) => caller(room, n, k)); const late = caller(room, 'Gus', 6); assert.equal(room.members.get(late.id)!.crew, -1, 'there is no seventh'); late.say({ t: 'crew', crew: 5 }); assert.equal(all[0].last('room')!.room.crews.filter(Boolean).length, 6);
  castOff(room, ...all, late); assert.equal(room.phase, 'sea'); assert.equal(room.world!.match!.crews.length, 6); assert.equal([...room.world!.ships.values()].filter((s) => s.crew).length, 6); assert.equal(room.world!.players.get(late.id)!.shipId, room.world!.players.get(all[5].id)!.shipId);
});
test('the race starts when everyone is ready, and not before', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'), b = caller(room, 'Bo', 0), wait = (s: number) => { for (let k = 0; k < s * 10; k++) room.tick(.1); }, ready = (c: { say: (m: RoomIn) => void }, on = true) => c.say({ t: 'ready', on });
  a.say({ t: 'start' } as unknown as RoomIn); ready(a); wait(5); assert.equal(room.phase, 'lobby', 'one is not enough, not even the host'); assert.deepEqual(b.last('room')!.room.members.map((m) => m.ready), [true, false]); ready(b); wait(1.5); assert.equal(b.last('room')!.room.count, 2, 'three, two'); ready(a, false); wait(4); assert.equal(room.phase, 'lobby', 'second thoughts stop the count'); assert.equal(a.last('room')!.room.count, 0);
  ready(a); wait(1); const c = caller(room, 'Cy'); wait(4); assert.equal(room.phase, 'lobby', 'so does somebody new'); ready(c); wait(4); assert.equal(room.phase, 'lobby', 'who has to choose a crew first'); c.say({ t: 'crew', crew: 0 }); ready(c); wait(1); c.say({ t: 'crew', crew: 2 }); wait(4); assert.equal(room.phase, 'lobby', 'and changing ships'); ready(c); wait(1); c.close(); wait(4); assert.equal(room.phase, 'lobby', 'someone who dropped out gets a moment to come back'); wait(12); assert.equal(room.members.size, 2); assert.equal(room.phase, 'sea', 'but only a moment');
  const d = caller(room, 'Di', 0); assert.ok(room.world!.players.get(d.id), 'joining a race under way needs no permission'); room.world!.match!.winner = 'draw'; wait(10); assert.equal(room.phase, 'lobby'); assert.ok([...room.members.values()].every((m) => !m.ready), 'and everyone is asked again'); wait(5); assert.equal(room.phase, 'lobby');
});
test('whoever starts a crew is her captain, even when the host joins later; leaving hands it on', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'), b = caller(room, 'Bo', 1), info = () => a.last('room')!.room; assert.equal(info().crews[0]!.skipper, a.id); assert.equal(info().crews[1]!.skipper, b.id); assert.equal(info().crews[1]!.name, "Bo's ship"); assert.equal(info().crews[1]!.gold, 650, 'a brig costs 350 of the 1,000'); assert.equal(info().crews[2], null);
  a.say({ t: 'crew', crew: 1 }); assert.equal(info().crews[0], null); assert.equal(info().crews[1]!.skipper, b.id, 'the host is a hand in this ship'); castOff(room, a, b); const w = room.world!; assert.equal(w.match!.crews.length, 1); assert.equal(w.match!.crews[0].colour, CREW_COLOURS[1], 'the colour from the crew list'); assert.equal(w.ships.get(w.players.get(a.id)!.shipId)!.owner, b.id); w.act(a.id, { type: 'buy', id: 'oak' }); assert.equal(w.players.get(a.id)!.progress.upgrades.oak, 0); w.act(b.id, { type: 'buy', id: 'oak' }); assert.equal(w.players.get(a.id)!.progress.upgrades.oak, 1);
  a.say({ t: 'crew', crew: 2 }); assert.equal(room.members.get(a.id)!.crew, 1, 'no changing ships mid-race'); b.say({ t: 'leave' }); assert.equal(w.ships.get(w.players.get(a.id)!.shipId)!.owner, a.id); assert.equal(info().crews[1]!.skipper, a.id);
});
test('someone who arrives mid-race chooses too: aboard a friend\'s ship, or a ship of their own', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'), b = caller(room, 'Bo', 1); castOff(room, a, b); const w = room.world!; for (let k = 0; k < 200; k++) room.tick(.1); const c = caller(room, 'Cy'), d = caller(room, 'Di'); room.tick(.2); assert.equal(w.players.has(c.id), false); assert.equal(c.last('s'), undefined, 'nothing to see until they choose'); assert.equal(room.phase, 'sea'); c.say({ t: 'ready', on: true }); assert.equal(room.members.get(c.id)!.ready, false);
  c.say({ t: 'profile', profile: profile('Cy', { ship: 'cutter' }) }); c.say({ t: 'crew', crew: 3 }); const p = w.players.get(c.id)!, s = w.ships.get(p.shipId)!; assert.equal(s.owner, c.id); assert.equal(s.cls, 'cutter'); assert.equal(p.progress.gold, RACE.startGold); assert.equal(w.match!.crews.length, 3); assert.equal(w.match!.crews[2].colour, CREW_COLOURS[3]); assert.ok(s.grace > 5); room.tick(.2); assert.ok(c.got.some((m) => m.t === 's' && m.b.f)); for (const q of w.ships.values()) if (q.role === 'player' && q !== s) assert.ok(Math.hypot(q.x - s.x, q.z - s.z) > 10, 'a berth of her own');
  d.say({ t: 'crew', crew: 0 }); assert.equal(w.players.get(d.id)!.shipId, w.players.get(a.id)!.shipId); c.say({ t: 'leave' }); assert.equal(w.crewOf('crew4')!.gone, true); const e = caller(room, 'Ed', 3); assert.equal(w.crewOf('crew4')!.gone, false, 'an empty crew can be taken up again'); assert.equal(w.crewOf('crew4')!.skipper, e.id); assert.equal(w.match!.crews.length, 3); room.tick(.2);
});
test('leaving on purpose gives up the seat, the wheel and the host\'s hat at once', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'), b = caller(room, 'Bo', 0); castOff(room, a, b); room.tick(.2); a.say({ t: 'leave' }); assert.equal(a.open, false); assert.equal(room.members.size, 1); assert.equal(room.host, b.id); const p = room.world!.players.get(b.id)!; assert.equal(room.world!.ships.get(p.shipId)!.owner, b.id); a.say({ t: 'ready', on: true }); a.close(); room.tick(.1); assert.equal(room.members.size, 1); b.say({ t: 'leave' }); assert.equal(room.empty, true); room.tick(.1);
});
test('a room keeps strangers and nonsense out', () => {
  const room = new Room('ABCDEF', 7), a = caller(room, 'Ann'); for (let k = 0; k < 7; k++) caller(room, 'P' + k); const ninth = caller(room, 'Zed'); assert.equal(ninth.open, false); assert.match(ninth.last('no')!.why, /full/);
  const p1 = [...room.members.values()].find((m) => m.name === 'P1')!; a.say({ t: 'kick', id: p1.id }); assert.equal(room.members.size, 7); assert.equal(caller(room, 'P1').open, false, 'and they stay out');
  const c = room.connect({ send() {}, close() {} }); c.receive('{'); c.receive('null'); c.receive('{"t":"ready","on":true}'); assert.equal(room.phase, 'lobby'); a.say({ t: 'crew', crew: 99 } as RoomIn); a.say({ t: 'act' } as unknown as RoomIn); a.say({ t: 'input', input: null } as unknown as RoomIn);
  for (let k = 0; k < 20; k++) a.say({ t: 'chat', to: 'all', text: 'spam ' + k }); assert.ok(a.got.filter((m) => m.t === 'chat' && m.text.startsWith('spam')).length <= 5); room.start(); a.say({ t: 'input', input: { x: 'NaN', aimYaw: 1e999 } } as unknown as RoomIn); a.say({ t: 'act', act: { type: 'refit' } } as unknown as RoomIn); a.say({ t: 'act', act: { type: 'spend', gold: -500 } }); for (let k = 0; k < 10; k++) room.tick(.1); assert.ok(Number.isFinite(room.world!.ships.get(room.world!.players.get(a.id)!.shipId)!.x));
});
test('unlocks: rank and gold open them, and anything not earned is left on the shelf', () => {
  assert.equal(new Set(UNLOCKS.map((u) => u.slot + u.id)).size, UNLOCKS.length); assert.equal(rankOf(0), 1); assert.equal(rankOf(xpFor(5)), 5); assert.equal(rankOf(1e9), 15); const p = profile('T', { look: { hat: 'crown', coat: 'ivory', blade: '', pet: 'dodo' }, kit: 'flask' });
  const poor = earned(newCareer(), p); assert.deepEqual(poor.look, { hat: '', coat: '', blade: '', pet: '' }); assert.equal(poor.kit, ''); const rich = earned({ xp: xpFor(4), owned: ['hat:crown', 'kit:flask'] }, p); assert.equal(rich.look!.hat, 'crown'); assert.equal(rich.look!.coat, 'ivory', 'free at that rank'); assert.equal(rich.kit, 'flask'); assert.ok(unlock('kit', 'flask')!.text); assert.equal(Object.values(ISLANDS).filter((i) => i.item).length, 6);
});

test('wire deltas detect nested changes and round only to wire precision', () => {
  const { w, ship, p } = race(), pk = new Packer();
  const s = w.snapshot(), me = s.players.find((x) => x.id === p('a').id)!;
  const boat = s.ships.find((x) => x.id === ship('a').id)!;
  const first = pk.next(s);
  boat.cooldowns.bell = .0001;
  assert.deepEqual(pk.next(s).l, {});
  boat.cooldowns.bell = .001;
  me.progress.upgrades.copper++;
  me.progress.items.push('keg');
  const d = pk.next(s);
  assert.deepEqual(d.l.ships, [{ id: boat.id, cooldowns: boat.cooldowns }]);
  assert.equal((first.l.ships!.find((q) => q.id === boat.id)!.cooldowns as typeof boat.cooldowns).bell, 0);
  assert.ok(d.l.players?.some((q) => q.id === me.id && q.progress));
  assert.deepEqual(pk.next(s).l, {});
  me.progress.items.length = 0;
  assert.ok(pk.next(s).l.players?.some((q) => q.id === me.id && q.progress));
});

test('a captain trading ships cannot bring a shipmate and the treasure back from the beach', () => {
  const { w, p, ship, run } = race();
  const runner = p('b'), island = islandById('zephyr'), item = ISLANDS[island.id].item!;
  w.sight(island.id);
  Object.assign(runner, { station: 'ashore', island: island.id, px: island.treasure[0], pz: island.treasure[1] });
  w.act('b', { type: 'use' });
  assert.equal(runner.loot, item);
  const port = islandById(w.match!.treasures[0].ports[0]);
  Object.assign(ship('a'), { x: port.dock[0], z: port.dock[1] });
  w.act('a', { type: 'refit', profile: profile('Ann', { ship: 'cutter' }) });
  assert.equal(ship('a').cls, 'cutter');
  assert.equal(runner.shipId, ship('a').id);
  assert.equal(runner.station, 'ashore');
  assert.equal(runner.island, island.id);
  assert.equal(runner.loot, item);
  run(RACE.bankTime + .5);
  assert.equal(w.crewOf('one')!.score, 0);
});

test('the result stays final during the return to the lobby', () => {
  const { w, ship, run, give } = race();
  give('a', 'horn');
  w.match!.left = .1;
  run(.3);
  assert.ok(w.match!.winner);
  const result = structuredClone(w.match!.crews);
  const boat = ship('a');
  run(RACE.bankTime + .4);
  w.act('a', { type: 'anchor' });
  assert.deepEqual(w.match!.crews, result);
  assert.equal(boat.anchored, true);
  assert.equal(w.events.filter((e) => e.type === 'over').length, 1);
});
