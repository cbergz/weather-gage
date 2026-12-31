import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIVERY, FELLED, HULL_PRICE, ISLANDS, PORTS, RACE, SHIPS, WORLD_RADIUS, fitOut, refitCost, repairCost } from '../src/shared/content.ts';
import { Room } from '../src/shared/room.ts';
import type { RoomIn, RoomOut } from '../src/shared/room.ts';
import { TERRAIN, groundHeight, islandById } from '../src/shared/terrain.ts';
import type { ItemId, Profile, ShipClassId, UpgradeId } from '../src/shared/types.ts';
import { World, idleInput } from '../src/shared/world.ts';
import { leap } from './leap.ts';

const profile = (ship: ShipClassId = 'brig', extra: Partial<Profile> = {}): Profile => ({ playerName: 'Test', captain: 'nelson', ship, livery: { ...DEFAULT_LIVERY.nelson }, assist: true, ...extra });
/** four crews of one, no sea traffic */
function race(ships: ShipClassId[] = ['brig', 'brig', 'brig', 'brig'], seed = 5, fit?: Profile['fit']) {
  const w = new World(seed); w.spawnBots = false; w.startRace(ships.map((s, k) => ({ id: 'crew' + k, hands: [{ id: 'p' + k, profile: profile(s, { fit }) }] }))); w.match!.truce = 0;
  const p = (k: number) => w.players.get('p' + k)!, ship = (k: number) => w.ships.get(p(k).shipId)!, run = (sec: number) => { for (let k = 0; k < Math.round(sec * 30); k++) w.step(); };
  const give = (k: number, item: ItemId) => { p(k).progress.items.push(item); w.match!.treasures = [{ item, island: 'zephyr', at: 'hold', crew: p(k).crew, ports: [...PORTS] }]; };
  const moor = (k: number, port: (typeof PORTS)[number]) => { const d = islandById(port).dock, a = islandById(port); Object.assign(ship(k), { x: d[0] + (d[0] - a.x) * .15, z: d[1] + (d[1] - a.z) * .15, speed: 0, anchored: true, sailTarget: 0, sail: 0 }); }; return { w, p, ship, run, give, moor };
}

// ---------------------------------------------------------------- losing the ship
test('a lost ship comes back somewhere new on the rim, in deep water, far from every other crew', () => {
  const seen: [number, number][] = [];
  for (let seed = 1; seed <= 40; seed++) {
    const { w, ship, run } = race(undefined, seed); [[260, 60], [300, 90], [900, 420], [-700, -700]].forEach(([x, z], k) => Object.assign(ship(k), { x, z, grace: 0, anchored: true })); run(.1); w.damage(ship(0), 9999, ship(1).id); run(RACE.lost + .1);
    const s = ship(0); seen.push([s.x, s.z]); assert.ok(Math.hypot(s.x, s.z) > WORLD_RADIUS - 115 && Math.hypot(s.x, s.z) < WORLD_RADIUS, 'radius ' + Math.hypot(s.x, s.z)); assert.ok(groundHeight(s.x, s.z) < -7);
    for (const k of [1, 2, 3]) assert.ok(Math.hypot(ship(k).x - s.x, ship(k).z - s.z) > 440, 'seed ' + seed + ' is ' + Math.hypot(ship(k).x - s.x, ship(k).z - s.z) + ' m from crew ' + k); assert.ok(s.grace > 0);
  }
  const quarters = new Set(seen.map(([x, z]) => (x > 0 ? 'e' : 'w') + (z > 0 ? 's' : 'n'))); assert.ok(quarters.size >= 3, 'spread round the chart'); assert.equal(new Set(seen.map((s) => Math.round(s[0] / 20) + ',' + Math.round(s[1] / 20))).size > 30, true, 'not the same few spots');
});
test('two crews lost together do not wake up side by side', () => {
  for (let seed = 1; seed <= 20; seed++) { const { w, ship, run } = race(undefined, seed); for (const k of [0, 1, 2, 3]) Object.assign(ship(k), { x: 240 + k * 40, z: 60, grace: 0 }); run(.1); for (const k of [0, 1, 2]) w.damage(ship(k), 9999, ship(3).id); run(RACE.lost + .2); for (const a of [0, 1, 2]) for (const b of [0, 1, 2, 3]) if (a !== b) assert.ok(Math.hypot(ship(a).x - ship(b).x, ship(a).z - ship(b).z) > 440); }
});
test('with six crews at sea a lost ship still comes back well clear of the rest', () => {
  for (let seed = 1; seed <= 20; seed++) { const { w, ship, run } = race(['brig', 'brig', 'brig', 'brig', 'brig', 'brig'], seed); [0, 1, 2, 3, 4, 5].forEach((k) => Object.assign(ship(k), { x: Math.cos(k) * (k ? 700 : 100), z: Math.sin(k) * (k ? 700 : 100), grace: 0, anchored: true })); run(.1); w.damage(ship(0), 9999, ship(1).id); run(RACE.lost + .1); const near = Math.min(...[1, 2, 3, 4, 5].map((k) => Math.hypot(ship(k).x - ship(0).x, ship(k).z - ship(0).z))); assert.ok(near > 380, 'seed ' + seed + ': ' + near); }
});
test('beaten sword in hand: the ship goes too, the treasure is taken, and the upgrades are kept', () => {
  const { w, p, ship, run, give } = race(['brig', 'cutter', 'brig', 'brig'], 9, { oak: 1 }); give(0, 'horn'); Object.assign(ship(0), { x: 260, z: 60, heading: 0, grace: 0 }); Object.assign(ship(1), { x: 271, z: 60, heading: 0, grace: 0 }); run(.1); assert.ok(leap(w, 'p1', ship(0).id) > 0); const old = ship(0).id, gold = p(0).progress.gold;
  w.act('p0', { type: 'station', to: 'deck' }); p(0).px = p(1).px + 1; p(0).pz = p(1).pz; p(0).py = p(1).py; p(0).hp = 5; for (let k = 0; k < 90 && !p(0).down; k++) { const a = w.where(p(1)), b = w.where(p(0)); w.setInput('p1', { ...idleInput(), aimYaw: Math.atan2(b.x - a.x, -(b.z - a.z)), fire: true }); w.step(); } w.setInput('p1', idleInput());
  assert.ok(p(0).down > 0 && p(0).respawn > 3); assert.equal(w.crates.reduce((t, c) => t + c.gold, 0), Math.round(195 * 1.6), 'a prize taken by the sword pays more than one sunk'); assert.deepEqual(p(1).progress.items, ['horn']); assert.ok(ship(0).struck > 0); run(RACE.lost + .2); const s = ship(0); assert.notEqual(s.id, old); assert.ok(!w.ships.has(old) || w.ships.get(old)!.sinking > 0); assert.equal(p(1).aboard, 0); assert.equal(p(1).station, 'helm'); assert.ok(Math.hypot(s.x, s.z) > WORLD_RADIUS - 115); assert.equal(p(0).progress.upgrades.oak, 1); assert.ok(p(0).progress.gold > gold * .6);
});
test('a duel lost to an island guard sets the treasure adrift: dying never carries it off', () => {
  const { w, p, ship, run, give } = race(); give(0, 'bell'); Object.assign(ship(0), { x: 260, z: 60, grace: 0 }); run(.1); p(0).hp = 1; const foe = p(1); (w as unknown as { wound(q: object, by: object, d: number, gun: boolean, at: object): void }).wound(p(0), foe, 50, false, { x: 0, y: 0, z: 0 });
  assert.deepEqual(p(0).progress.items, []); assert.equal(w.crates.filter((c) => c.item === 'bell').length, 1); assert.equal(w.match!.treasures[0].at, 'sea');
});
test('while a shipmate still holds the deck, a fallen hand is only out of it for a while', () => {
  const w = new World(5); w.spawnBots = false; w.startRace([{ id: 'one', hands: [{ id: 'a', profile: profile() }, { id: 'b', profile: profile() }] }, { id: 'two', hands: [{ id: 'c', profile: profile() }] }]); const a = w.players.get('a')!, b = w.players.get('b')!, c = w.players.get('c')!, id = a.shipId, hit = (q: typeof a) => (w as unknown as { wound(q: typeof a, by: typeof a, d: number, gun: boolean, at: object): void }).wound(q, c, 500, false, { x: 0, y: 0, z: 0 });
  Object.assign(w.ships.get(id)!, { x: 260, z: 60, grace: 0 }); hit(b); assert.equal(b.respawn, 0); assert.equal(w.ships.get(id)!.struck, 0); for (let k = 0; k < 30 * (FELLED - 1); k++) w.step(); assert.ok(b.down > 0, 'a real wait'); for (let k = 0; k < 45; k++) w.step(); assert.equal(b.down, 0); assert.equal(b.shipId, id); hit(b); hit(a); assert.ok(a.respawn > 0 && b.respawn > 0, 'now nobody is left'); for (let k = 0; k < 30 * (RACE.lost + 1); k++) w.step(); assert.notEqual(a.shipId, id); assert.equal(a.shipId, b.shipId);
});

// ---------------------------------------------------------------- the Dutchman
test('the Dutchman comes with three minutes left and is worth one treasure, so she cannot win a race alone', () => {
  const { w, p, ship } = race(), boss = () => [...w.ships.values()].find((s) => s.role === 'boss'); w.spawnBots = true; w.match!.left = 5 * 60; for (let k = 0; k < 60; k++) w.step(); assert.equal(boss(), undefined, 'not at five minutes'); w.match!.left = 3 * 60 + 1; for (let k = 0; k < 60; k++) w.step(); assert.ok(boss());
  const c = w.crewOf(p(0).crew)!; c.score = 1; w.damage(boss()!, 99999, ship(0).id); assert.equal(c.score, 2); assert.equal(RACE.goal, 3); assert.equal(w.match!.winner, '', 'two is not three');
});

// ---------------------------------------------------------------- money
test('the starting gold buys any ship, and a smaller one leaves more for upgrades', () => {
  const all: Record<UpgradeId, number> = { copper: 3, oak: 3, drill: 3, shot: 3 }, sum = (k: ShipClassId) => Object.values(fitOut(k, all).upgrades).reduce((a, b) => a + b, 0), kinds: ShipClassId[] = ['cutter', 'brig', 'frigate', 'manowar'];
  for (const k of kinds) { assert.ok(HULL_PRICE[k] <= RACE.startGold, k); assert.ok(fitOut(k, all).gold >= 0); } for (let i = 1; i < 4; i++) assert.ok(sum(kinds[i - 1]) > sum(kinds[i]), kinds.map(sum).join()); assert.ok(sum('manowar') >= 2); const full = 4 * RACE.fit.reduce((a, b) => a + b, 0); for (const k of kinds) { const f = fitOut(k, all), left = full - (RACE.startGold - HULL_PRICE[k]); assert.ok(left >= 1000, k + ' has something left to sail for: ' + left); assert.ok(sum(k) <= 7, k + ' starts with ' + sum(k)); void f; } assert.deepEqual(fitOut('manowar', { oak: 1e9, shot: -5, copper: NaN } as never).upgrades.shot, 0);
});
test('any ship can start a race, paid for and fitted out as planned', () => {
  for (const k of Object.keys(SHIPS) as ShipClassId[]) { const { p, ship, w } = race([k, 'cutter'], 5, { drill: 2, shot: 1 }), f = fitOut(k, { drill: 2, shot: 1 }); assert.equal(ship(0).cls, k); assert.equal(p(0).progress.gold, f.gold); assert.deepEqual(p(0).progress.upgrades, f.upgrades); assert.equal(ship(0).hull, ship(0).hullMax); w.step(); assert.equal(w.crewOf('crew0')!.gold, 0, 'spending is not earning'); }
  const room = new Room('ABCDEF', 7), got: RoomOut[] = [], c = room.connect({ send: (t) => got.push(JSON.parse(t)), close() {} }), say = (m: RoomIn) => c.receive(JSON.stringify(m)); say({ t: 'join', token: 'token-1234', profile: profile('manowar', { fit: { oak: 99, shot: 'x' } as never }) }); say({ t: 'ready', on: true }); for (let k = 0; k < 40; k++) room.tick(.1); const me = [...room.world!.players.values()].find((q) => !q.bot)!; assert.equal(room.world!.ships.get(me.shipId)!.cls, 'manowar'); assert.ok(me.progress.gold >= 0);
});
test('trading hulls or buying upgrades never changes what a crew has earned', () => {
  const { w, p, ship, run } = race(['cutter', 'brig']); p(0).progress.gold += 77; run(.1); assert.equal(w.crewOf('crew0')!.gold, 77); w.act('p0', { type: 'refit', profile: profile('frigate') }); assert.equal(ship(0).cls, 'frigate'); assert.equal(p(0).progress.gold, RACE.startGold + 77 - HULL_PRICE.frigate); w.act('p0', { type: 'buy', id: 'oak' }); run(.1); assert.equal(w.crewOf('crew0')!.gold, 77);
  w.act('p0', { type: 'refit', profile: profile('cutter') }); run(.1); assert.equal(ship(0).cls, 'cutter'); assert.equal(p(0).progress.gold, RACE.startGold + 77 - refitCost('oak', 0, true)!); assert.equal(w.crewOf('crew0')!.gold, 77); p(1).progress.gold = 10; w.act('p1', { type: 'refit', profile: profile('manowar') }); assert.equal(ship(1).cls, 'brig', 'no credit');
});

test('the crew share one chest, and only the captain spends it', () => {
  const w = new World(5); w.spawnBots = false; w.startRace([{ id: 'one', hands: [{ id: 'a', profile: profile('cutter') }, { id: 'b', profile: profile('manowar') }] }, { id: 'two', hands: [{ id: 'c', profile: profile() }] }]); w.match!.truce = 0; const a = w.players.get('a')!, b = w.players.get('b')!, s = () => w.ships.get(a.shipId)!; assert.equal(s().cls, 'cutter', "the captain's ship"); assert.equal(a.progress, b.progress);
  w.act('b', { type: 'buy', id: 'oak' }); w.act('b', { type: 'refit', profile: profile('manowar') }); assert.equal(a.progress.gold, RACE.startGold); assert.equal(s().cls, 'cutter'); assert.equal(w.events.filter((e) => e.type === 'note' && e.player === 'b' && /Only the captain/.test(e.text)).length, 2); w.act('a', { type: 'buy', id: 'oak' }); assert.equal(b.progress.gold, RACE.startGold - refitCost('oak', 0, true)!); assert.ok(w.events.some((e) => e.type === 'note' && e.player === 'b' && /bought/.test(e.text)), 'and the crew hear of it');
  w.leave('a'); w.act('b', { type: 'buy', id: 'oak' }); assert.equal(b.progress.upgrades.oak, 2, 'the next in line becomes captain');
});
test('sinking a player pays by the size of her ship, and a fifth of the chest on top', () => {
  for (const [k, n] of [['cutter', 105], ['brig', 195], ['frigate', 390], ['manowar', 780]] as const) { const { w, p, ship, run } = race([k, 'brig']); p(0).progress.gold = 0; Object.assign(ship(0), { x: 260, z: 60, grace: 0 }); run(.1); w.damage(ship(0), 1e6, ship(1).id); assert.equal(w.crates.reduce((t, c) => t + c.gold, 0), n, k); }
  const { w, p, ship, run } = race(); Object.assign(ship(0), { x: 260, z: 60, grace: 0 }); Object.assign(ship(1), { x: 262, z: 90, grace: 0, anchored: true }); p(0).progress.gold = 503; run(.1); w.damage(ship(0), 9999, ship(1).id); assert.equal(p(0).progress.gold, 402); assert.equal(w.crates.reduce((t, c) => t + c.gold, 0), 101 + 195); assert.ok(w.crates.length >= 3); const was = p(1).progress.gold; for (const c of w.crates) Object.assign(c, { x: ship(1).x, z: ship(1).z }); run(1.5); assert.equal(p(1).progress.gold - was, 101 + 195);
});

// ---------------------------------------------------------------- refitting ports
test('there are several refitting ports, spread out, and no two islands share a patch of sea', () => {
  assert.ok(PORTS.length >= 4); for (const a of TERRAIN) for (const b of TERRAIN) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= (a.size + b.size) / 2 || Math.abs(a.z - b.z) >= (a.size + b.size) / 2, a.id + ' and ' + b.id);
  for (const a of PORTS) for (const b of PORTS) if (a !== b) assert.ok(Math.hypot(ISLANDS[a].x - ISLANDS[b].x, ISLANDS[a].z - ISLANDS[b].z) > 700); for (const i of TERRAIN) if (ISLANDS[i.id].item && i.id !== 'sable') assert.ok(Math.min(...PORTS.map((k) => Math.hypot(ISLANDS[k].x - i.x, ISLANDS[k].z - i.z))) < 620, i.id + ' is far from any port');
});
test('at every port you can unload treasure, upgrade, change ship and pay for repairs', () => {
  for (const port of PORTS) {
    const { w, p, ship, run, give, moor } = race(['cutter', 'cutter']); p(0).progress.gold = 3000; give(0, 'horn'); moor(0, port); run(RACE.bankTime + .5); assert.equal(w.crewOf('crew0')!.score, 1, port); p(0).progress.gold = 3000; assert.equal(w.portFor(ship(0))?.id, port); w.act('p0', { type: 'buy', id: 'oak' }); assert.equal(p(0).progress.upgrades.oak, 1, port); assert.equal(p(0).progress.gold, 3000 - refitCost('oak', 0, true)!);
    for (const k of ['manowar', 'frigate', 'brig', 'cutter'] as const) { w.act('p0', { type: 'refit', profile: profile(k) }); const s = ship(0); assert.equal(s.cls, k); assert.equal(w.portFor(s)?.id, port, 'still in port as a ' + k); const x = s.x, z = s.z; run(1); assert.ok(Math.hypot(s.x - x, s.z - z) < .5, k + ' afloat at ' + port); assert.ok(s.hull > SHIPS[k].hull); } assert.equal(p(0).progress.gold, 3000 - refitCost('oak', 0, true)!, 'trade-ins are even');
    const s = ship(0), gold = p(0).progress.gold, won = () => { run(.1); return w.crewOf('crew0')!.gold; }, was = won(); s.hull = 20; s.rig = 40; s.calm = 0; run(5); w.act('p0', { type: 'repair' }); assert.equal(s.hull, 20, 'no carpenters under fire'); run(20); assert.equal(s.hull, 20, 'and nothing for nothing'); const bill = repairCost(s); w.act('p0', { type: 'repair' }); assert.equal(s.hull, s.hullMax, 'mended at ' + port); assert.equal(s.rig, 100); assert.equal(bill, Math.round((s.hullMax - 20) / 2)); assert.equal(p(0).progress.gold, gold - bill); assert.equal(won(), was, 'gold spent on repairs was still won'); w.act('p0', { type: 'repair' }); assert.equal(p(0).progress.gold, gold - bill, 'charged once'); }
  const { w, p, ship } = race(['cutter', 'cutter']); Object.assign(ship(0), { x: 260, z: 60 }); w.act('p0', { type: 'buy', id: 'oak' }); w.act('p0', { type: 'refit', profile: profile('frigate') }); assert.equal(p(0).progress.upgrades.oak, 0, 'not at sea'); assert.equal(ship(0).cls, 'cutter');
});
test('with too little gold a port does what it can, and only for the captain', () => {
  const { w, p, ship, run, moor } = race(['brig', 'cutter']); moor(0, 'heron'); const s = ship(0); s.hull = 50; s.calm = 30; p(0).progress.gold = 25; w.act('p0', { type: 'repair' }); assert.equal(p(0).progress.gold, 0); assert.equal(s.hull, 100, 'two points of hull for a piece of gold'); w.act('p0', { type: 'repair' }); assert.equal(s.hull, 100);
  p(0).progress.gold = 900; Object.assign(s, { x: 260, z: 60 }); w.act('p0', { type: 'repair' }); assert.equal(s.hull, 100, 'not at sea'); run(60); assert.ok(s.hull <= 100, 'and no hull mends itself');
  moor(0, 'heron'); w.enlist('mate', profile('brig'), 'crew0'); w.act('mate', { type: 'repair' }); assert.equal(ship(0).hull, s.hull); assert.equal(p(0).progress.gold, 900);
});
test('changing ships in port is no way out of a fight, or of paying for repairs', () => {
  const { w, p, ship, moor } = race(['cutter', 'cutter']); moor(0, 'careen'); const s = ship(0); s.hull = s.hullMax * .3; s.grace = 0; s.wary = 9; s.calm = 0; w.act('p0', { type: 'refit', profile: profile('manowar') }); assert.equal(ship(0).cls, 'cutter', 'not under fire'); s.calm = 11; s.cooldowns.horn = 20; p(0).progress.gold = 800 + repairCost(s) - 1; w.act('p0', { type: 'refit', profile: profile('manowar') }); assert.equal(ship(0).cls, 'cutter', 'her repairs are part of the price'); p(0).progress.gold++; w.act('p0', { type: 'refit', profile: profile('manowar') });
  const n = ship(0); assert.equal(n.cls, 'manowar'); assert.equal(p(0).progress.gold, 0); assert.equal(n.hull, n.hullMax); assert.equal(n.grace, 0); assert.equal(n.wary, 9); assert.equal(n.cooldowns.horn, 20, 'and powers are no fresher');
});
test('you can step ashore at every port and walk into town', () => {
  for (const port of PORTS) { const w = new World(3); w.spawnBots = false; const p = w.join('me', profile('manowar')), i = islandById(port); Object.assign(w.ships.get(p.shipId)!, (w as unknown as { berth(i: object, c: string, k: number): object }).berth(i, 'manowar', 0)); w.step(); w.act('me', { type: 'station', to: 'pump' }); w.act('me', { type: 'use' }); assert.equal(p.station, 'ashore', port); assert.equal(p.island, port); const d0 = Math.hypot(p.px - i.x, p.pz - i.z); for (let k = 0; k < 30 * 9; k++) { w.setInput('me', { ...idleInput(), y: 1, aimYaw: Math.atan2(i.treasure[0] - p.px, -(i.treasure[1] - p.pz)) }); w.step(); } assert.ok(Math.hypot(p.px - i.x, p.pz - i.z) < d0 - 25, port + ' walked ' + (d0 - Math.hypot(p.px - i.x, p.pz - i.z))); }
});
test("the sea's own ships leave a player lying in port alone", () => {
  for (const port of PORTS) { const w = new World(12), p = w.join('me', profile()), i = islandById(port), s = () => w.ships.get(p.shipId)!; Object.assign(s(), { x: i.dock[0] + (i.dock[0] - i.x) * .12, z: i.dock[1] + (i.dock[1] - i.z) * .12, anchored: true, speed: 0 }); let hits = 0; for (let k = 0; k < 30 * 180; k++) { w.step(); hits += w.events.filter((e) => e.type === 'hit' && e.ship === s().id).length; w.events.length = 0; } assert.ok(hits < 4, port + ' was hit ' + hits + ' times'); }
});
