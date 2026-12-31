// AI captains. They fill in the same PlayerInput a human sends, so they obey the same rules: helm or guns, never both.
import { velocity } from './handling.ts';
import { CAPTAINS, CUTLASS, DEFAULT_LIVERY, AMMO, ELEVATION, GRAVITY, GUN_ARC, ISLANDS, LAYOUT, SHIPS, SHOULDER, WORLD_RADIUS, captainHp, newProgress } from './content.ts';
import { bearing, clamp, fwdX, fwdZ, wrap } from './math.ts';
import { TERRAIN, groundHeight, haven, islandById } from './terrain.ts';
import type { CaptainId, IslandId, Livery, PlayerInput, PlayerState, Role, ShipClassId, ShipState } from './types.ts';
import { plainLook } from './unlocks.ts';
import { fresh, idleInput } from './world.ts';
import type { World } from './world.ts';

/** How one of the computer's ships behaves in a race. shy: runs from players. steady: goes about her business. bold: comes after a player who sails too near. Attack any of them and she shoots back. */
export type Mood = 'shy' | 'steady' | 'bold';
export interface BotMind { role: Role; mood: Mood; home: { x: number; z: number; r: number }; island: IslandId | null; wp: { x: number; z: number }; think: number; want: number; angry: number; bias: number; /** duelling: seconds to the next stroke, and of giving ground */ hand: number; back: number; /** the player's ship that last picked a fight with this one, and in a race the one she has turned to face */ foe: number; stand: number }

/** seconds a captain stays angry */
export const GRUDGE = 20;
const SHY = 170, CIVIL = 60, ELBOW = 170; // metres a shy ship and any other keep from players, and all of them from each other, in a race
const HUNT = 230, LULL = 30; // how near a bold one lets you come, and seconds of peace after one hunter before the next

const NAMES = {
  pirate: ['Red Marrow', 'Gallows Bird', "Widow's Grin", 'Black Tern', 'Sour Fortune', 'Old Hob', 'Rusted Crown', 'Magpie', 'Ill Omen', "Devil's Tithe"],
  navy: ['HMS Halcyon', 'HMS Resolve', 'HMS Candour', 'HMS Bellwether', 'HMS Stalwart', 'HMS Peregrine', 'HMS Gauntlet', 'HMS Meridian', 'HMS Tempest Fox'],
  merchant: ['Good Intent', 'Amber Rose', 'Patience', 'Lady Marchmont', 'Honest Tom', 'Sugar Moth', 'Fair Penny'],
};
const PIRATE: Omit<Livery, 'name'>[] = [
  { hull: '#2b2320', stripe: '#8c1f1f', sail: '#33303a', emblem: 'skull', flag: 'jolly', figurehead: 'skull' }, { hull: '#4a2c1c', stripe: '#1c1a1d', sail: '#8f2a25', emblem: 'skull', flag: 'jolly', figurehead: 'dragon' }, { hull: '#3b3a2c', stripe: '#6b7a34', sail: '#cbbd97', emblem: 'kraken', flag: 'jolly', figurehead: 'none' },
];
const NAVY: Omit<Livery, 'name'>[] = [{ hull: '#26231f', stripe: '#dcb24c', sail: '#f3ead4', emblem: 'none', flag: 'ensign', figurehead: 'lion' }, { hull: '#1f2f4c', stripe: '#e8e0cc', sail: '#f3ead4', emblem: 'crown', flag: 'ensign', figurehead: 'lion' }];
const MERCHANT: Omit<Livery, 'name'>[] = [{ hull: '#7a5230', stripe: '#cfe0c8', sail: '#efe2c0', emblem: 'sun', flag: 'merchant', figurehead: 'mermaid' }, { hull: '#6a4326', stripe: '#3f6e93', sail: '#e6ecee', emblem: 'anchor', flag: 'merchant', figurehead: 'none' }];

const deep = (x: number, z: number, d = -7) => groundHeight(x, z) < d;
/** nothing to run aground on within a ship's length */
export const clearWater = (x: number, z: number) => [[0, 0], [35, 0], [-35, 0], [0, 35], [0, -35]].every(([a, b]) => deep(x + a, z + b));
export function openWater(w: World, cx: number, cz: number, r0: number, r1: number, clear = 0): { x: number; z: number } {
  for (let i = 0; i < 60; i++) {
    const a = w.rng.range(0, 6.283), r = w.rng.range(r0, r1), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (Math.hypot(x, z) > WORLD_RADIUS - 60 || haven(x, z, -40) || !clearWater(x, z)) continue;
    if (clear && [...w.ships.values()].some((s) => Math.hypot(s.x - x, s.z - z) < (s.role === 'player' ? clear : 60))) continue;
    return { x, z };
  }
  return { x: 300, z: 0 };
}

/** the emptiest of several stretches of water, so that ships are spread over the whole chart */
function roomy(w: World, x: number, z: number, r0: number, r1: number) {
  let best = { x: 300, z: 0 }, most = -1; for (let k = 0; k < 14; k++) { const p = openWater(w, x, z, r0, r1, 380); let d = 1e9; for (const s of w.ships.values()) if (s.role !== 'player') d = Math.min(d, Math.hypot(s.x - p.x, s.z - p.z)); if (d > most) { most = d; best = p; } } return best;
}

export function makeBot(w: World, role: Role, near?: PlayerState, island: IslandId | null = null): ShipState {
  // you are hunted by the other side
  const human = [...w.players.values()].find((p) => !p.bot), pirates = !human || CAPTAINS[human.captain].side === 'navy', side = role === 'merchant' ? 'merchant' : pirates ? 'pirate' : 'navy';
  const r = w.rng, id = 'bot' + w.id(), used = new Set([...w.ships.values()].map((s) => s.livery.name));
  let cls: ShipClassId = role === 'merchant' ? r.pick(['brig', 'brig', 'cutter']) : r.pick(['cutter', 'cutter', 'brig', 'brig', 'frigate']);
  let livery: Livery = { ...r.pick(side === 'merchant' ? MERCHANT : side === 'pirate' ? PIRATE : NAVY), name: r.pick(NAMES[side].filter((n) => !used.has(n))) ?? 'Nameless' };
  let captain: CaptainId = side === 'navy' ? r.pick(['nelson', 'aubrey']) : r.pick(['blackbeard', 'bonny', 'zheng', 'omalley']);
  let at = w.match ? roomy(w, 0, 0, 200, WORLD_RADIUS - 120) : openWater(w, 0, 0, 200, WORLD_RADIUS - 120, 380), home = { ...at, r: w.match ? 260 : 420 };
  if (role === 'guard' && island) { const i = ISLANDS[island], d = islandById(island).dock; cls = island === 'sable' || island === 'zephyr' ? 'cutter' : island === 'frostfang' || island === 'ember' ? 'frigate' : 'brig'; at = openWater(w, d[0], d[1], 60, 190, 120); home = { x: d[0], z: d[1], r: 170 }; void i; }
  if (role === 'boss') { cls = 'manowar'; captain = 'blackbeard'; livery = { name: 'Flying Dutchman', hull: '#1d2b2a', stripe: '#3f8f7c', sail: '#7fd6bd', emblem: 'skull', flag: 'jolly', figurehead: 'skull' }; at = openWater(w, 0, 100, 60, 260, 150); home = { x: 0, z: 100, r: 600 }; }
  const ship = w.addShip(id, cls, livery, role, at.x, at.z, r.range(-3, 3));
  ship.sail = ship.sailTarget = role === 'merchant' ? .7 : 1; ship.reloadTime = { cutter: 3.4, brig: 4.4, frigate: 5.8, manowar: 7.6 }[ship.cls]; if (role === 'boss') { ship.hullMax = ship.hull = w.match ? 900 : 1100; ship.reloadTime = 7; } // the computer's crews are slower at the guns than a player's
  if (role === 'guard' || role === 'raider') ship.hull = ship.hullMax = Math.round(SHIPS[cls].hull * .72);
  w.players.set(id, { id, name: CAPTAINS[captain].name, captain, shipId: ship.id, bot: true, crew: '', look: plainLook(), arm: 'pistol', kit: '', station: 'helm', busy: 0, px: 0, pz: LAYOUT[cls].helm.f, py: LAYOUT[cls].helm.y, yaw: 0, moving: 0, air: 0, vy: 0, aimYaw: 0, aimPitch: 0, island: null, progress: newProgress(), respawn: 0, ...fresh(captainHp(role, cls)) });
  w.inputs.set(id, idleInput());
  const mood: Mood = !w.match ? 'steady' : role === 'merchant' ? r.pick(['shy', 'shy', 'steady']) : r.pick(['shy', 'steady', 'bold']);
  w.minds.set(id, { role, mood, home, island, wp: openWater(w, home.x, home.z, 40, home.r), think: 0, want: ship.heading, angry: 0, bias: r.pick([-1, 1]), hand: 1, back: 0, foe: 0, stand: 0 });
  return ship;
}

/** keep the sea stocked: raiders, merchants, and alone a guard at every island whose treasure someone still wants. In a race the guard comes with the treasure. */
export function populate(w: World, dt: number) {
  w.stock -= dt; if (w.stock > 0 && w.tick > 1) return; w.stock = 4;
  const humans = [...w.players.values()].filter((p) => !p.bot); if (!humans.length) return;
  const n = (r: Role) => [...w.ships.values()].filter((s) => s.role === r && !s.sinking).length;
  w.wakeBoss(); const each = w.match ? w.traffic : 4; if (!each) return;
  if (n('raider') < each) makeBot(w, 'raider'); if (n('merchant') < each) makeBot(w, 'merchant');
  if (!w.match) for (const id of Object.keys(ISLANDS) as IslandId[]) {
    const item = ISLANDS[id].item; if (!item || !humans.some((p) => w.stocked(p, item))) continue;
    if (![...w.minds.values()].some((m) => m.island === id) && (w.tick < 5 || w.rng.next() < .06)) makeBot(w, 'guard', undefined, id);
  }
}

/** low-arc elevation that drops a ball at distance d */
export function elevationFor(d: number, v: number, drop: number) {
  let e = .5 * Math.asin(clamp((GRAVITY * d) / (v * v), 0, 1)); for (let i = 0; i < 3; i++) { const t = d / (v * Math.cos(e)), y = Math.sin(e) * v * t - .5 * GRAVITY * t * t; e -= (y + drop) / d * .9; }
  return e;
}

/** Sword in hand: level the pistol if there is room, close, strike, and give ground now and then. Returns false when there is nobody to fight. */
export function duel(w: World, p: PlayerState, s: ShipState, m: BotMind, i: PlayerInput, dt: number): boolean {
  let foe: PlayerState | undefined, d = 1e9; const a = w.where(p);
  for (const q of w.players.values()) if (!q.bot && q.down <= 0 && q.respawn <= 0 && (p.station === 'ashore' ? q.station === 'ashore' && q.island === p.island : q.aboard === s.id)) { const b = w.where(q), e = Math.hypot(b.x - a.x, b.z - a.z); if (e < d) { d = e; foe = q; } }
  if (!foe) return false; const b = w.where(foe), to = bearing(b.x - a.x, b.z - a.z), sharp = m.role === 'boss' ? .72 : m.role === 'merchant' ? 1.5 : 1;
  if (p.station !== 'deck' && p.station !== 'ashore') { w.act(p.id, { type: 'station', to: 'deck' }); m.hand = 1; }
  Object.assign(i, { x: 0, y: 0, trim: 0, aimYaw: to, aimPitch: 0, fire: false, shoot: false, run: false, jump: false }); m.hand -= dt; m.back -= dt;
  if (p.station === 'ashore' && d > 24 && p.hurt > 6) { p.aiming = false; return true; } // stand guard until they come close
  // Keep a firing angle on a boarder in the rigging instead of swinging at their shadow.
  if (foe.aloft && b.y > a.y + 2 && d <= 4.5) {
    p.aiming = false;
    i.y = -.8;
    return true;
  }
  if (p.pistol <= 0 && d > 4.5 && d < 20) { // the pistol comes up a full second before it goes off: time to dodge or close in
    if (!p.aiming) { p.aiming = true; m.hand = 1.15 * sharp; } else if (m.hand <= 0) { i.aimYaw = to - Math.asin(clamp(SHOULDER / d)) + w.rng.range(-.07, .07); i.aimPitch = Math.atan2(b.y + 1.2 - a.y - 1.95, d); i.shoot = true; m.hand = .4; }
    return true;
  }
  p.aiming = false;
  if (m.back > 0) { i.y = -.75; i.x = m.bias * .6; }
  else if (d > CUTLASS.reach * .8) { i.y = 1; i.run = d > 7; i.x = Math.sin(w.time * 1.7 + s.id) * .3; }
  else { i.x = m.bias * .35; if (m.hand <= 0) { i.fire = true; m.hand = w.rng.range(.85, 1.5) * sharp; if (w.rng.next() < .35) { m.back = .7; m.bias *= -1; } } }
  return true;
}

export function driveBot(w: World, id: string, m: BotMind, dt: number) {
  const p = w.players.get(id), s = p && w.ships.get(p.shipId); m.stand = 0; if (!p || !s || s.sinking || s.struck) return;
  const i = w.inputs.get(id)!; m.think -= dt; m.angry = Math.max(0, m.angry - dt); i.fire = i.shoot = false; if (s.calm < .1 && !w.match) m.angry = 25;
  if (duel(w, p, s, m, i, dt)) return; i.x = i.y = 0; p.aiming = false; if (p.station === 'ashore') w.act(id, { type: 'recall' });
  // hooked, but nobody has come over: he waits for the boarders, then loses patience and goes to his guns
  if (s.grappled) { const o = w.ships.get(s.grappled); if (o && o.hooked > 0 && o.hooked < 5 && m.role !== 'merchant') gunnery(w, p, s, i, o, Math.hypot(o.x - s.x, o.z - s.z), 165); return; }
  if (w.match && m.role !== 'boss') return roam(w, p, s, m, i);
  const range = m.role === 'boss' ? 900 : m.role === 'merchant' ? 170 : (m.angry > 0 ? 420 : m.role === 'guard' ? 210 : 260);
  let foe: ShipState | undefined, fd = range;
  for (const q of w.ships.values()) if (q.role === 'player' && w.hostile(s, q) && (m.role === 'boss' || !haven(q.x, q.z))) { const d = Math.hypot(q.x - s.x, q.z - s.z); if (d < fd) { fd = d; foe = q; } }
  // --- gunnery: go to the guns only when a target bears, then straight back to the wheel
  if (foe && (m.role !== 'merchant' || m.angry > 0) && gunnery(w, p, s, i, foe, fd, m.role === 'boss' ? 210 : 165)) return;
  if (p.station !== 'helm') w.act(id, { type: 'station', to: 'helm' });
  // --- steering
  if (m.think <= 0) {
    m.think = .25 + w.rng.next() * .1; let want: number;
    const weak = s.hull < s.hullMax * .25 && m.role === 'raider';
    if (foe && (m.role === 'merchant' || weak)) want = bearing(s.x - foe.x, s.z - foe.z);
    else if (foe) want = engage(s, foe, fd);
    else { if (Math.hypot(m.wp.x - s.x, m.wp.z - s.z) < 45) m.wp = openWater(w, m.home.x, m.home.z, 40, m.home.r); want = bearing(m.wp.x - s.x, m.wp.z - s.z); }
    steer(s, m, want, m.role !== 'boss');
  }
  helm(s, m, i);
  s.sailTarget = m.role === 'merchant' && !foe ? .65 : foe && fd < 60 ? .75 : 1; s.anchored = false;
}
/** With friends aboard the sea belongs to the players. The computer's ships leave the treasure alone and keep apart from each other. What they make of you depends on their mood,
 *  but only one at a time ever turns on a player: the rest shoot as they run, and only if you attacked them. */
function roam(w: World, p: PlayerState, s: ShipState, m: BotMind, i: PlayerInput) {
  const fit = s.hull > s.hullMax * .4, away = (q: ShipState) => Math.hypot(q.x - s.x, q.z - s.z), alone = (q: ShipState) => ![...w.minds.values()].some((o) => o !== m && o.stand === q.id), hurt = m.angry > 0 ? w.ships.get(m.foe) : undefined;
  let foe = hurt && w.hostile(s, hurt) && away(hurt) < 330 ? hurt : undefined; if (foe && m.role !== 'merchant' && m.mood !== 'shy' && fit && alone(foe)) m.stand = foe.id;
  if (!foe && m.mood === 'bold' && fit) for (const q of w.ships.values()) { // looking for trouble
    if (q.role !== 'player' || !w.hostile(s, q) || haven(q.x, q.z) || !alone(q)) continue; const h = w.hunts.get(q.id), mine = h?.by === p.id && w.time < h.until, d = away(q); if (d > (mine ? 330 : HUNT) || (h && !mine && w.time < h.until)) continue;
    if (!mine) for (const c of w.hands(q)) w.emit({ type: 'note', player: c.id, text: s.livery.name + ' is coming for you' }); w.hunts.set(q.id, { by: p.id, until: w.time + LULL }); foe = q; m.stand = q.id; break;
  }
  const fd = foe ? away(foe) : 1e9; if (foe && gunnery(w, p, s, i, foe, fd, 165)) return;
  if (p.station !== 'helm') w.act(p.id, { type: 'station', to: 'helm' });
  if (m.think <= 0) {
    m.think = .25 + w.rng.next() * .1; if (Math.hypot(m.wp.x - s.x, m.wp.z - s.z) < 45) m.wp = openWater(w, m.home.x, m.home.z, 40, m.home.r);
    const lead = m.stand ? engage(s, foe!, fd) : bearing(m.wp.x - s.x, m.wp.z - s.z), room = m.mood === 'shy' || foe || !fit ? SHY : CIVIL; let x = fwdX(lead), z = fwdZ(lead), run = false;
    for (const q of w.ships.values()) {
      const player = q.role === 'player', far = player ? room : ELBOW, d = away(q) || 1; if (q === s || q.sinking || d > far || (player && (m.stand || !w.hostile(s, q)))) continue;
      const push = player ? 1.5 + 4 * (1 - d / far) : 2.5 * (1 - d / ELBOW); x += (s.x - q.x) / d * push; z += (s.z - q.z) / d * push; run ||= player;
    }
    steer(s, m, bearing(x, z), true); s.sailTarget = m.stand ? (fd < 60 ? .75 : 1) : run ? .6 : .5; s.anchored = false; // never under full sail when she runs, so she can be caught
  }
  helm(s, m, i);
}
/** turn the wheel towards the heading we settled on */
export function helm(s: ShipState, m: BotMind, i: PlayerInput) { const e = wrap(m.want - s.heading); i.x = clamp(e * 2.4, -1, 1); i.y = 0; i.aimYaw = s.heading; }
/** close to gun range, then lie alongside */
export function engage(s: ShipState, foe: ShipState, fd: number) {
  const b = bearing(foe.x - s.x, foe.z - s.z); if (fd > 130) return b;
  const l = wrap(b - Math.PI / 2 - s.heading), r = wrap(b + Math.PI / 2 - s.heading), sgn = Math.abs(l) < Math.abs(r) ? -1 : 1; return b + sgn * (Math.PI / 2 + (fd < 48 ? .45 : fd > 90 ? -.4 : 0));
}
/** look ahead over the sea bed and take the clear heading nearest the one we want. reach: how far ahead matters, less when putting in to a pier */
export function steer(s: ShipState, m: BotMind, want: number, shy: boolean, reach = 1e9) {
  const clear = (h: number) => { for (const d of [LAYOUT[s.cls].length * .6, 42, 72, 105]) { if (d > reach) break; const x = s.x + fwdX(h) * d, z = s.z + fwdZ(h) * d; if (!deep(x, z, -4.5) || Math.hypot(x, z) > WORLD_RADIUS - 10 || (shy && haven(x, z, 20))) return false; } return true; };
  m.want = want; if (!clear(want)) for (let k = 1; k < 10; k++) { const a = want + m.bias * k * .33, b = want - m.bias * k * .33; if (clear(a)) { m.want = a; break; } if (clear(b)) { m.want = b; m.bias *= -1; break; } }
}
/** Go to the guns only when a target bears. True while the captain is there and not at the wheel. */
export function gunnery(w: World, p: PlayerState, s: ShipState, i: PlayerInput, foe: ShipState, fd: number, reach: number): boolean {
    const id = p.id, v = AMMO[s.ammo].speed, t = fd / v;
    const [vx, vz] = velocity(s), [tx, tz] = velocity(foe);
    const px = foe.x + (tx - vx) * t, pz = foe.z + (tz - vz) * t;
    const aim = bearing(px - s.x, pz - s.z), side = w.sideOf(s, aim), off = Math.abs(wrap(aim - s.heading) - (side === 'port' ? -1 : 1) * Math.PI / 2);
    if (s.reload[side] <= 0 && off < GUN_ARC * .85 && fd < reach) {
      i.aimYaw = aim + w.rng.range(-.09, .09); i.aimPitch = clamp(elevationFor(Math.hypot(px - s.x, pz - s.z) * w.rng.range(.78, 1.2), v, LAYOUT[s.cls].guns[0].y - 1.2), ELEVATION.min, ELEVATION.max); p.aimYaw = i.aimYaw;
      if (p.station !== 'guns') w.act(id, { type: 'station', to: 'guns' }); else if (p.busy <= 0) i.fire = true;
      return true;
    }
    return false;
}
export { TERRAIN };
