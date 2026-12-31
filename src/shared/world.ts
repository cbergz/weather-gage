// The authoritative game. No DOM, no three.js, no wall-clock: the same code runs in a browser tab, in Node tests and in a Cloudflare Durable Object.
import { AMMO, BOARD_GAP, BOARD_SPEED, BOOST, CAPTAINS, CREW_COLOURS, CUTLASS, DEFAULT_LIVERY, ELEVATION, EMBLEMS, FELLED, FIGUREHEADS, FLAGS, GRAVITY, GUN_ARC, HEAL, HULL_PRICE, ISLANDS, ITEMS, LAYOUT, LOST, MEND, ARMS, PORTS, POSTS, PUMP, RACE, REFRESH, SAFE_RADIUS, SHIPS, SHOULDER, TRAFFIC, UPGRADES, WORLD_RADIUS, cleanArm, fitOut, newProgress, prizeOf, refitCost, repairCost, shipWorth } from './content.ts';
import type { Perk } from './content.ts';
import { Rng, approach, bearing, clamp, fwdX, fwdZ, lerp, toLocal, toWorld, wrap } from './math.ts';
import { idealBrace, MAX_BRACE, pointOfSail, trimQuality, waveHeight, windAt, windOff } from './sea.ts';
import { TERRAIN, groundHeight, islandAt, islandById, pierDistance, walkHeight } from './terrain.ts';
import { deckAt, haul, hullHalf, stride, touchdown, walk } from './feet.ts';
import type { Touch } from './feet.ts';
import { GRUDGE, clearWater, driveBot, makeBot, populate } from './bots.ts';
import { cleanKit, cleanLook, cleanTrim, plainLook } from './unlocks.ts';
import type { BotMind } from './bots.ts';
import type { Island } from './terrain.ts';
import type { Action, AmmoId, CaptainId, Crate, CrewState, GameEvent, IslandId, ItemId, Livery, MatchState, Mine, PlayerInput, PlayerState, Profile, Progress, Role, ShipClassId, ShipState, Shot, Side, Snapshot, ToolId, TreasureState, UpgradeId, Wind } from './types.ts';

export { deckAt, hullHalf } from './feet.ts';
/** Beyond the traverse stop the guns fire at the limit until the aim is this far off the beam. */
export const GUN_LIMIT = GUN_ARC + .35;
export const CHEST_GUARD_RANGE = 30;
export const TICK = 1 / 30;
export const idleInput = (): PlayerInput => ({ x: 0, y: 0, trim: 0, aimYaw: 0, aimPitch: 0, fire: false, shoot: false, run: false, jump: false });
const maxHp = (kit: string) => (kit === 'buffcoat' ? 120 : 100);
/** the hand-to-hand half of a new PlayerState */
export const fresh = (hp = 100) => ({ aboard: 0, hp, hpMax: hp, hurt: 99, pistol: 0, swing: 0, shot: 0, aiming: false, down: 0, loot: '' as ItemId | '' });
/** close enough to climb up her side out of the water with a chest on your back */
export const alongside = (s: ShipState, p: { px: number; pz: number }) => Math.hypot(p.px - s.x, p.pz - s.z) < LAYOUT[s.cls].length * .5 + 25;
/** still lying where she put you ashore */
export const atPier = (s: ShipState, i: Island) => Math.hypot(s.x - i.dock[0], s.z - i.dock[1]) < 50 + LAYOUT[s.cls].length * .5;
interface Pending { at: number; ship: number; gun: number; yaw: number; elev: number; ammo: AmmoId; power: number; reach: number }
const HEX = /^#[0-9a-f]{6}$/i;
const HOOK_TIME = 10, HOOK_REST = 6; // seconds the grapnels hold with nobody across, and before they can fly again
const SWITCH_TIME = .55; // seconds to cross the deck between posts

/** open water between two hulls, in metres, measured side to side */
export function hullGap(a: ShipState, b: ShipState): number {
  const A = LAYOUT[a.cls], B = LAYOUT[b.cls]; let best = Infinity;
  for (const f of [-.4, -.2, 0, .2, .4]) for (const g of [-.4, -.2, 0, .2, .4]) { const [ax, az] = toWorld(a.heading, 0, f * A.length), [bx, bz] = toWorld(b.heading, 0, g * B.length); best = Math.min(best, Math.hypot(a.x + ax - b.x - bx, a.z + az - b.z - bz)); }
  return best - (A.beam + B.beam) / 2;
}
/** The ship close and slow enough for the grapnels to hold, if any. The client asks the same question to show the prompt. */
export function boardTarget(s: ShipState, ships: Iterable<ShipState>): ShipState | undefined {
  if (s.sinking || s.sheltered || s.grappled) return undefined; let best: ShipState | undefined, d = BOARD_GAP + (s.fitting === 'grapnels' ? 4 : 0);
  for (const q of ships) {
    if (q.id === s.id || q.sinking || q.sheltered || q.struck || q.wary > 0 || q.grappled || (s.role !== 'player' && q.role !== 'player') || Math.hypot(q.x - s.x, q.z - s.z) > 75) continue;
    if (Math.hypot(fwdX(s.heading) * s.speed - fwdX(q.heading) * q.speed, fwdZ(s.heading) * s.speed - fwdZ(q.heading) * q.speed) > BOARD_SPEED) continue;
    const g = hullGap(s, q); if (g < d) { d = g; best = q; }
  }
  return best;
}

/** which rail a gunner is standing at */
export const railOf = (p: PlayerState): Side => (p.px < 0 ? 'port' : 'starboard');
/** With two at the guns each has a side. This is the side left for p, or undefined while p has them to themselves and may cross over. The client asks the same question. */
export function gunSide(p: PlayerState, players: Iterable<PlayerState>): Side | undefined { for (const q of players) if (q.id !== p.id && q.shipId === p.shipId && q.station === 'guns' && !q.aboard) return railOf(q) === 'port' ? 'starboard' : 'port'; return undefined; }
/** The port whose pier she is lying at. The client asks the same question. */
/** what this player's crew can call on: the treasure they have now, and in a race every one they have banked */
export const powers = (p: PlayerState, m?: MatchState | null): ItemId[] => [...p.progress.items, ...(m?.crews.find((c) => c.id === p.crew)?.bank ?? [])];
export const portFor = (s: ShipState): Island | undefined => (Math.abs(s.speed) < 3 ? TERRAIN.find((i) => ISLANDS[i.id].port && Math.hypot(s.x - i.dock[0], s.z - i.dock[1]) < 60) : undefined);
/** close enough to a pier to step ashore */
export const atDock = (s: { x: number; z: number; cls: ShipClassId }, i: Island) => Math.hypot(s.x - i.dock[0], s.z - i.dock[1]) < 34 + LAYOUT[s.cls].length * .5;
/** The port a ship with this treasure can unload at: she has to be lying at the pier, not sailing past. The client asks the same question. */
export const dropFor = (s: { x: number; z: number; speed: number; cls: ShipClassId }, t: TreasureState): IslandId | undefined => (Math.abs(s.speed) < 3 ? t.ports.find((k) => atDock(s, islandById(k))) : undefined);
/** whoever is still running for the ship with this treasure on them */
export const runnerOf = (t: TreasureState, players: Iterable<PlayerState>): PlayerState | undefined => { if (t.at === 'hold') for (const p of players) if (p.loot === t.item && p.crew === t.crew) return p; return undefined; };
interface Spot { x: number; z: number; heading: number }

/** a livery with nothing in it that we did not expect */
export function cleanLivery(l: Livery, c: CaptainId): Livery {
  const d = DEFAULT_LIVERY[c] ?? DEFAULT_LIVERY.nelson, hex = (v: string, f: string) => (HEX.test(v) ? v : f), one = (v: string, a: readonly string[], f: string) => (a.includes(v) ? v : f);
  return { name: String(l.name ?? '').replace(/[^\p{L}\p{N} '.&-]/gu, '').slice(0, 22) || d.name, hull: hex(l.hull, d.hull), stripe: hex(l.stripe, d.stripe), sail: hex(l.sail, d.sail), emblem: one(l.emblem, EMBLEMS, 'none'), flag: one(l.flag, FLAGS, 'ensign'), figurehead: one(l.figurehead, FIGUREHEADS, 'none'), ...cleanTrim(l) };
}
/** one crew as the race begins */
export interface CrewEntry { id: string; colour?: string; /** the captain first */ hands: { id: string; profile: Profile }[] }

export class World {
  time = 0; tick = 0; rng: Rng; seed: number; wind: Wind;
  players = new Map<string, PlayerState>(); inputs = new Map<string, PlayerInput>(); minds = new Map<string, BotMind>();
  ships = new Map<number, ShipState>(); shots: Shot[] = []; mines: Mine[] = []; crates: Crate[] = []; events: GameEvent[] = [];
  private pending: Pending[] = []; private nextId = 1; private bumps = new Map<string, number>();
  /** set false in tests to sail an empty sea */
  spawnBots = true;
  /** in a race: how many pirates, and how many merchants */
  traffic = TRAFFIC[2];
  /** in a race: which of the computer's ships last went hunting each player's ship, and when another may */ hunts = new Map<number, { by: string; until: number }>();
  match: MatchState | null = null; /** seconds until the sea is restocked */ stock = 0;
  /** the last half second of everyone's footsteps, to judge a stroke by what the player saw when they made it */
  private trail = new Map<string, { t: number; x: number; y: number; z: number }[]>(); private acks = new Map<string, { seq: number; at: number }>();

  constructor(seed = 7) { this.seed = seed; this.rng = new Rng(seed); this.wind = windAt(0, seed); }
  id() { return this.nextId++; }
  emit(e: GameEvent) { this.events.push(e); }

  // ------------------------------------------------------------------ joining
  join(id: string, profile: Profile, progress?: Progress): PlayerState {
    const p = this.recruit(id, profile, id, { ...newProgress(), ...progress }); this.launch(p, profile); return p;
  }
  private recruit(id: string, profile: Profile, crew: string, progress: Progress): PlayerState {
    const { kit } = cleanKit(profile), p: PlayerState = { id, name: String(profile.playerName ?? '').slice(0, 24) || 'Captain', captain: profile.captain in CAPTAINS ? profile.captain : 'nelson', shipId: 0, bot: false, crew, look: cleanLook(profile.look), arm: cleanArm(profile.arm), kit, station: 'helm', busy: 0, px: 0, pz: 0, py: 0, yaw: 0, moving: 0, air: 0, vy: 0, aimYaw: 0, aimPitch: 0, island: null, progress, respawn: 0, ...fresh(maxHp(kit)) };
    this.players.set(id, p); this.inputs.set(id, idleInput()); return p;
  }
  /** everyone whose berth is on this ship, wherever they are standing */
  hands(s: ShipState) { const out: PlayerState[] = []; for (const p of this.players.values()) if (p.shipId === s.id) out.push(p); return out; }
  leave(id: string) {
    const p = this.players.get(id), s = p && this.ships.get(p.shipId); this.players.delete(id); this.inputs.delete(id); this.taps.delete(id); this.minds.delete(id); this.trail.delete(id); this.acks.delete(id); if (!s) return; this.putBack(p);
    const rest = this.hands(s); if (rest.length) { if (s.owner === id) { s.owner = rest[0].id; this.outfit(s); const c = this.crewOf(s.crew); if (c) c.skipper = s.owner; for (const q of rest) this.emit({ type: 'note', player: q.id, text: q === rest[0] ? 'You are the captain now' : rest[0].name + ' is the captain now' }); } return; }
    this.unhook(s); this.ships.delete(s.id); const c = this.crewOf(s.crew); if (c && p) { c.gone = true; c.ship = 0; for (const t of this.match!.treasures) if (t.crew === c.id) { t.at = 'island'; t.crew = ''; } }
  }

  // ------------------------------------------------------------------ the treasure race
  crewOf(id: string): CrewState | undefined { return id ? this.match?.crews.find((c) => c.id === id) : undefined; }
  /** seconds until each treasure still to come is sighted. The players are not told. */ waits: number[] = []; private last: IslandId | '' = ''; /** by crew: seconds left in which whoever opened the chest can walk back to a ship nobody may touch */ private shore = new Map<string, number>();
  /** up to six crews, one treasure at a time, first to bank three */
  startRace(entries: CrewEntry[], minutes = RACE.minutes) {
    this.match = { left: minutes * 60, truce: RACE.truce, goal: RACE.goal, crews: [], treasures: [], boss: false, winner: '' }; this.waits = Array(RACE.treasures).fill(this.rng.range(RACE.first[0], RACE.first[1]));
    for (const e of entries.slice(0, RACE.crews)) this.enter(e)!.grace = RACE.truce;
  }
  /** A crew joins the race with a ship and a full purse: at the start, or later on. A crew that left can be taken up again, with what it had banked. */
  enter(e: CrewEntry): ShipState | undefined {
    const m = this.match; let c = this.crewOf(e.id); if (!m || m.winner || (c && !c.gone) || (!c && m.crews.length >= RACE.crews)) return undefined;
    if (!c) m.crews.push((c = { id: e.id, name: '', colour: e.colour ?? CREW_COLOURS[m.crews.length], skipper: '', ship: 0, score: 0, bank: [], gold: 0, gone: false })); c.gone = false; c.skipper = e.hands[0].id;
    const h0 = e.hands[0].profile, cls = h0.ship in SHIPS ? h0.ship : 'brig', purse = { ...newProgress(), ...fitOut(cls, h0.fit) }; for (const h of e.hands) this.recruit(h.id, h.profile, e.id, purse);
    const p = this.players.get(c.skipper)!, home = islandById('meridian'), k = m.crews.indexOf(c), berths = [k, 0, 1, 2, 3, 4, 5].map((n) => this.berth(home, cls, n)); this.launch(p, h0, berths.find((b) => this.vacant(b, cls)) ?? berths[0]); return this.ships.get(p.shipId)!;
  }
  /** a latecomer climbs aboard */
  enlist(id: string, profile: Profile, crew: string) {
    if (this.match?.winner) return undefined;
    const c = this.crewOf(crew), s = c && this.ships.get(c.ship), mate = s && this.hands(s)[0]; if (!c || !s || !mate) return undefined;
    const p = this.recruit(id, profile, crew, mate.progress); p.shipId = s.id; p.respawn = mate.respawn; this.muster(p, s); return p;
  }
  /** is this island's chest still full, as far as this player is concerned? */
  stocked(p: PlayerState, item: ItemId) { return this.match ? this.match.treasures.some((t) => t.at === 'island' && t.item === item) : !p.progress.items.includes(item); }
  /** the treasure of this kind, if it is in play */
  private prize(item?: ItemId | '') { return item ? this.match?.treasures.find((t) => t.item === item) : undefined; }
  /** A treasure turns up on some island: not where one is already or has just been, nor where a crew happens to be lying. */
  sight(id?: IslandId) {
    const m = this.match!, all = TERRAIN.filter((i) => ISLANDS[i.id].item && i.id !== this.last && !m.treasures.some((t) => t.island === i.id)), fair = all.filter((i) => ![...this.ships.values()].some((s) => s.crew && !s.sinking && Math.hypot(s.x - i.dock[0], s.z - i.dock[1]) < 200)), i = id ? islandById(id) : this.rng.pick(fair.length ? fair : all), item = ISLANDS[i.id].item!;
    const ports = PORTS.map((k) => ({ k, d: Math.hypot(islandById(k).dock[0] - i.dock[0], islandById(k).dock[1] - i.dock[1]) })).sort((a, b) => b.d - a.d).slice(0, RACE.drops).map((o) => o.k);
    // a guard whose chest is empty is a pirate like any other now, and any more pirates than the host asked for sail away, unless somebody is near enough to see them go
    let extra = -this.traffic; const near = (g: ShipState) => [...this.ships.values()].some((s) => s.crew && Math.hypot(s.x - g.x, s.z - g.z) < 500), pirates = [...this.minds].map(([id, m]) => ({ id, m, g: this.ships.get(this.players.get(id)?.shipId ?? 0)! })).filter((o) => o.g && (o.m.role === 'raider' || (o.m.role === 'guard' && !m.treasures.some((t) => t.at === 'island' && t.island === o.m.island))));
    for (const o of pirates) { extra++; o.m.island = null; o.m.role = o.g.role = 'raider'; } for (const o of pirates) if (extra > 0 && !near(o.g)) { this.leave(o.id); extra--; }
    if (this.spawnBots && this.traffic) makeBot(this, 'guard', undefined, i.id);
    this.last = i.id; this.waits.sort((a, b) => a - b).shift(); m.treasures.push({ item, island: i.id, at: 'island', crew: '', ports }); this.emit({ type: 'sighted', item, island: i.id });
  }
  /** what her crew has, aboard or on the run */
  private claims(s: ShipState) { return s.crew ? (this.match?.treasures ?? []).filter((t) => t.at === 'hold' && t.crew === s.crew) : []; }
  /** what is in her hold */
  private cargo(s: ShipState) { return this.claims(s).filter((t) => !runnerOf(t, this.players.values())); }
  private award(crew: string, amount: number, why: string) { for (const p of this.players.values()) if (crew && p.crew === crew && !p.bot) this.emit({ type: 'xp', player: p.id, amount: Math.round(amount), why }); }
  private stepRace(dt: number) {
    const m = this.match; if (!m || m.winner) return; m.left = Math.max(0, m.left - dt); m.truce = Math.max(0, m.truce - dt); for (const [k, v] of this.shore) if (v > dt) this.shore.set(k, v - dt); else this.shore.delete(k); this.waits = this.waits.map((t) => t - dt); while (Math.min(...this.waits) <= 0) this.sight();
    if (!m.boss && m.left <= RACE.bossAt) { m.boss = true; if (this.spawnBots) makeBot(this, 'boss'); this.emit({ type: 'boss' }); }
    for (const c of m.crews) {
      const s = this.ships.get(c.ship); if (!s) continue; const own = this.hands(s); if (own[0]) c.gold = this.earned(own[0].progress, s.cls);
      // boarders with nobody left to stop them empty the hold
      if (s.sinking || s.struck || s.wary > 0 || (s.sheltered && !s.grappled)) continue; const thief = [...this.players.values()].find((p) => p.aboard === s.id && p.crew && p.crew !== s.crew && p.down <= 0 && p.respawn <= 0);
      if (thief && !own.some((p) => p.station !== 'ashore' && p.station !== 'swim' && !p.aboard && p.down <= 0 && p.respawn <= 0)) this.plunder(thief, s, own[0]);
    }
    if (m.left <= 0) { const rank = m.crews.filter((c) => !c.gone).sort((a, b) => b.score - a.score || b.gold - a.gold), [a, b] = rank; this.finish(!a || (b && b.score === a.score && b.gold === a.gold) ? 'draw' : a.id); }
  }
  /** gold won since the start, however it has been spent: buying a hull or trading her in changes nothing */
  private earned(p: Progress, cls: ShipClassId) { return p.gold + (p.mended ?? 0) + shipWorth(cls, p.upgrades, true) - RACE.startGold; }
  private plunder(by: PlayerState, s: ShipState, loser: PlayerState) {
    s.wary = RACE.wary; s.banking = 0; const got = this.cargo(s), items = got.map((t) => t.item), gold = Math.floor(loser.progress.gold * .25), mine = this.ships.get(by.shipId)!; loser.progress.gold -= gold; by.progress.gold += gold; loser.progress.items = loser.progress.items.filter((k) => !items.includes(k)); by.progress.items.push(...items); by.progress.taken++;
    for (const t of got) t.crew = by.crew; this.outfit(s); this.outfit(mine); this.emit({ type: 'plunder', crew: by.crew, from: s.crew, items, gold }); this.award(by.crew, 60 + items.length * 60, 'Prize plundered');
  }
  /** treasure over the rail and on to a pier that takes it: from here on nobody can take it back, and in a while there will be another */
  private bank(s: ShipState) {
    s.banking = 0; const c = this.crewOf(s.crew), own = this.hands(s)[0]; if (!c || !own) return; const done = this.cargo(s).filter((t) => dropFor(s, t)), items = done.map((t) => t.item), m = this.match!; if (!items.length) return;
    own.progress.items = own.progress.items.filter((k) => !items.includes(k)); m.treasures = m.treasures.filter((t) => !done.includes(t)); for (const t of done) { this.last = t.island; this.waits.push(this.rng.range(RACE.gap[0], RACE.gap[1])); } c.bank.push(...items); c.score += items.length; this.outfit(s); this.emit({ type: 'banked', crew: c.id, items, score: c.score }); this.award(c.id, items.length * 120, 'Treasure banked'); this.tally(c);
  }
  private tally(c: CrewState) { if (this.match && c.score >= this.match.goal) this.finish(c.id); }
  private finish(winner: string) {
    const m = this.match!; if (m.winner) return; m.winner = winner;
    const pay = [...this.players.values()].filter((p) => p.crew && !p.bot).map((p) => ({ player: p.id, gold: Math.round((p.crew === winner ? 150 : 50) + Math.max(0, this.crewOf(p.crew)?.gold ?? 0) * RACE.share), xp: p.crew === winner ? 250 : 80 })); this.emit({ type: 'over', winner, pay });
  }

  /** where the k-th ship lies at a pier: either side of it, then further out */
  private berth(port: Island, cls: ShipClassId, k: number): Spot {
    const heading = bearing(port.pier.bx - port.pier.ax, port.pier.bz - port.pier.az), [dx, dz] = toWorld(heading, (k % 2 ? -1 : 1) * (port.pier.w / 2 + LAYOUT[cls].beam / 2 + 2.5 + (k >> 1) * 24), LAYOUT[cls].length * .28); return { x: port.dock[0] + dx, z: port.dock[1] + dz, heading };
  }
  private vacant(b: Spot, cls: ShipClassId, but = 0) { return [...this.ships.values()].every((q) => q.id === but || q.sinking > 0 || Math.hypot(q.x - b.x, q.z - b.z) > 90 || hullGap({ ...q, cls, ...b }, q) > 2); }
  /** a free berth for a ship that has just changed size, or right where she lies */
  private shift(port: Island, cls: ShipClassId, s: ShipState): Spot {
    const spots = [0, 1, 2, 3, 4, 5].map((k) => this.berth(port, cls, k)).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z));
    return spots.find((b) => this.vacant(b, cls, s.id)) ?? { x: s.x, z: s.z, heading: s.heading };
  }
  /** Lost ships come back at the rim of the chart, a long sail from other crews, from trouble, and from where they went down. Somewhere new every time. */
  farShore(s: ShipState): Spot {
    const good: Spot[] = []; let best: Spot | undefined, most = -1;
    for (let k = 0; k < 60 && good.length < 8; k++) {
      const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(WORLD_RADIUS - 110, WORLD_RADIUS - 40), x = Math.cos(a) * r, z = Math.sin(a) * r; if (!clearWater(x, z)) continue;
      let room = Math.hypot(x - s.x, z - s.z) / 600; for (const q of this.ships.values()) if (q.id !== s.id && !q.sinking) room = Math.min(room, Math.hypot(q.x - x, q.z - z) / (q.crew ? 450 : q.role === 'merchant' ? 90 : 280));
      const at = { x, z, heading: bearing(-x, -z) }; if (room >= 1) good.push(at); if (room > most) { most = room; best = at; }
    }
    return good.length ? this.rng.pick(good) : best ?? { x: 0, z: WORLD_RADIUS - 60, heading: 0 };
  }

  /** a ship for a player and their crew: at the home pier unless told otherwise */
  private launch(p: PlayerState, profile: Profile, at?: Spot, refitting = false) {
    const c = this.crewOf(p.crew), k = c ? this.match!.crews.indexOf(c) : [...new Set([...this.players.values()].filter((q) => q.crew).map((q) => q.crew))].indexOf(p.crew) * 2;
    const cls = profile.ship in SHIPS ? profile.ship : 'brig', spot = at ?? this.berth(islandById('meridian'), cls, k), s = this.addShip(p.id, cls, this.cleanLivery(profile.livery, profile.captain), 'player', spot.x, spot.z, spot.heading);
    s.crew = p.crew; s.fitting = cleanKit(profile).fitting; s.anchored = true; s.assist = !!profile.assist; s.grace = c ? RACE.grace : 0; p.captain = profile.captain in CAPTAINS ? profile.captain : 'nelson'; p.look = cleanLook(profile.look); p.arm = cleanArm(profile.arm); p.kit = cleanKit(profile).kit;
    if (c) { c.ship = s.id; c.name = s.livery.name; }
    for (const q of this.players.values()) {
      if (q.crew !== p.crew) continue;
      q.shipId = s.id;
      // An absent hand still belongs to the new ship, but must return in person.
      if (refitting && (q.station === 'ashore' || q.station === 'swim' || q.aboard)) continue;
      q.island = null;
      q.respawn = 0;
      Object.assign(q, fresh(maxHp(q.kit)));
      q.station = 'deck';
    }
    p.station = 'helm';
    this.placeAt(p, 'helm');
    for (const q of this.hands(s)) if (q.station === 'deck' && !q.aboard) this.muster(q, s);
    this.outfit(s);
    s.hull = s.hullMax;
  }
  /** on deck by the wheel, out of the helmsman's way */
  private muster(p: PlayerState, s: ShipState) { const n = Math.max(0, this.hands(s).indexOf(p)), L = LAYOUT[s.cls]; p.station = 'deck'; p.pz = L.helm.f + 1.7; p.px = (n % 2 ? 1 : -1) * Math.min(1.3 + (n >> 1) * .9, deckAt(s.cls, p.pz).half - .3); p.py = deckAt(s.cls, p.pz).y; p.yaw = 0; p.air = p.vy = 0; }
  cleanLivery(l: Livery, c: CaptainId): Livery { return cleanLivery(l, c); }
  addShip(owner: string, cls: ShipClassId, livery: Livery, role: Role | 'player', x: number, z: number, heading: number): ShipState {
    const c = SHIPS[cls] ?? SHIPS.brig, s: ShipState = { id: this.id(), owner, crew: '', fitting: '', grace: 0, banking: 0, wary: 0, cls: SHIPS[cls] ? cls : 'brig', livery, role, x, z, heading, speed: 0, turn: 0, rudder: 0, sail: 0, sailTarget: 0, brace: 0, trim: 0, drive: 0, assist: true, hull: c.hull, hullMax: c.hull, rig: 100, burning: 0, anchored: false, sheltered: false, reload: { port: 0, starboard: 0 }, reloadTime: c.reload, ammo: 'round', cooldowns: { chain: 0, heated: 0, horn: 0, keg: 0, bell: 0, ram: 0 }, blessed: 0, grabbed: 0, ram: false, sinking: 0, calm: 99, grappled: 0, hooked: 0, struck: 0 };
    this.ships.set(s.id, s); return s;
  }
  perk(s: ShipState): Perk { const p = this.players.get(s.owner); return p?.crew ? CAPTAINS[p.captain].mods : {}; }
  private level(s: ShipState, u: UpgradeId) { return this.players.get(s.owner)?.progress.upgrades[u] ?? 0; }
  /** fit the ship for whoever commands her, with whatever is in the hold or has been banked */
  private outfit(s: ShipState) {
    const p = this.players.get(s.owner); if (!p?.crew) return; const own = powers(p, this.match); if (s.ammo !== 'round' && !own.includes(s.ammo)) s.ammo = 'round';
    const frac = s.hull / s.hullMax, m = CAPTAINS[p.captain].mods;
    s.hullMax = Math.round(SHIPS[s.cls].hull * (m.hull ?? 1) * (1 + BOOST.oak * p.progress.upgrades.oak)); s.hull = s.hullMax * frac;
    s.reloadTime = SHIPS[s.cls].reload * (m.reload ?? 1) * (1 - BOOST.drill * p.progress.upgrades.drill); s.ram = own.includes('ram');
  }

  // ------------------------------------------------------------------ player commands
  // A press can start and end inside one tick. Keep it for that step only,
  // separate from the latest held state (including a release).
  private taps = new Map<string, Pick<PlayerInput, 'fire' | 'shoot' | 'jump'>>();
  releaseInput(id: string) {
    this.taps.delete(id);
    const p = this.players.get(id);
    if (p) this.inputs.set(id, { ...idleInput(), aimYaw: p.aimYaw });
  }
  setInput(id: string, i: PlayerInput) {
    if (!this.players.has(id)) return;
    if (i.fire || i.shoot || i.jump) {
      const prev = this.taps.get(id);
      this.taps.set(id, { fire: !!i.fire || !!prev?.fire, shoot: !!i.shoot || !!prev?.shoot, jump: !!i.jump || !!prev?.jump });
    }
    const n = (v: number, a: number, b: number) => (Number.isFinite(v) ? clamp(v, a, b) : 0);
    this.inputs.set(id, { x: n(i.x, -1, 1), y: n(i.y, -1, 1), trim: n(i.trim, -1, 1), aimYaw: wrap(n(i.aimYaw, -1e4, 1e4)), aimPitch: n(i.aimPitch, -1.5, 1.5), fire: !!i.fire, shoot: !!i.shoot, run: !!i.run, jump: !!i.jump, scope: !!i.scope, seen: Number.isFinite(i.seen) ? clamp(i.seen!, this.time - .4, this.time) : this.time });
    if (Number.isFinite(i.seq)) this.acks.set(id, { seq: i.seq!, at: this.tick });
  }
  /** the last input we have from this player and how many seconds ago it took effect */
  ack(id: string): [number, number] { const a = this.acks.get(id); return a ? [a.seq, (this.tick - a.at) * TICK] : [0, 0]; }
  act(id: string, a: Action) {
    if (this.match?.winner) return;
    const p = this.players.get(id), s = p && this.ships.get(p.shipId);
    if (!p || !s || p.respawn > 0 || p.down > 0) return;
    const note = (text: string) => this.emit({ type: 'note', player: id, text });
    if (s.sinking) return; const away = p.station === 'ashore' || p.station === 'swim' || p.aboard > 0; if (p.air > 0 && ['station', 'use', 'anchor'].includes(a.type)) return; // not in mid-air
    switch (a.type) {
      case 'station': if (!away && p.station !== a.to) this.takePost(p, s, a.to); break;
      case 'use':
        if (p.station !== 'swim') { this.use(p, s); break; }
        // In the water F and B both mean climb aboard.
        // fall through
      case 'recall': // out of the water or off another deck, never off dry land, and nobody swims a chest home from the nearest beach
        if (!away) break; if (p.station === 'ashore' && !p.bot) { note('Nobody will fetch you. Go back to the pier'); break; } if (p.loot && !alongside(s, p)) { note('Too far off, with the treasure on your back. Get closer to your ship'); break; }
        this.board(p, s); break;
      case 'anchor':
        if (away) break;
        s.anchored = !s.anchored; s.sailTarget = s.anchored ? 0 : 1; note(s.anchored ? 'Anchor away!' : 'Anchor up. Make sail!'); break;
      case 'assist': s.assist = !!a.on; note(s.assist ? 'Assisted sailing: the crew minds the sails, you steer' : 'Manual sailing: Q and E haul the yards to the wind'); break;
      case 'ammo':
        if (!AMMO[a.ammo]) break; if (a.ammo !== 'round') { if (!powers(p, this.match).includes(a.ammo)) { note(AMMO[a.ammo].name + ' not found yet'); break; } if (this.resting(p, s, a.ammo)) break; }
        s.ammo = a.ammo; break;
      case 'tool': this.useTool(p, s, a.tool); break;
      case 'buy': {
        const u = UPGRADES[a.id], cost = u && refitCost(a.id, p.progress.upgrades[a.id], !!this.match); if (!cost || p.aboard || !this.portFor(s)) break; if (s.owner !== id) { note('Only the captain spends the ship\'s gold'); break; }
        if (p.progress.gold < cost) { note('Not enough gold'); break; }
        p.progress.gold -= cost; p.progress.upgrades[a.id]++; this.outfit(s); for (const q of this.hands(s)) this.emit({ type: 'note', player: q.id, text: (q === p ? '' : p.name + ' bought: ') + u.name + ' fitted, ' + cost + ' gold' }); break;
      }
      case 'repair': {
        const bill = repairCost(s); if (p.aboard || s.grappled || !bill || !this.portFor(s)) break; if (s.owner !== id) { note('Only the captain spends the ship\'s gold'); break; }
        if (s.calm < MEND.quiet) { note('No repairs until the guns have been quiet for ' + MEND.quiet + ' seconds'); break; } const pay = Math.min(bill, Math.floor(p.progress.gold)); if (pay <= 0) { note('Not enough gold'); break; }
        this.pay(p, pay); s.hull = pay < bill ? s.hull + pay / MEND.price : s.hullMax; s.rig = 100; s.burning = 0; for (const q of this.hands(s)) this.emit({ type: 'note', player: q.id, text: (pay < bill ? 'Patched up as far as the gold went, ' : 'Good as new, ') + pay + ' gold' }); break;
      }
      case 'refit': {
        const port = this.portFor(s), f = a.profile; if (away || !port || !f || !(f.ship in SHIPS)) break; const assist = !!f.assist, swap = f.ship !== s.cls;
        if (this.match && !swap) { s.assist = assist; break; } if (s.owner !== id) { note('Only the captain can change the ship'); break; } if (s.banking || s.grappled) break;
        // a damaged ship is repaired before the yard takes her, at the usual price, so changing ships is not a way out of a fight or of the bill
        const bill = swap ? repairCost(s) : 0, cost = HULL_PRICE[f.ship] - HULL_PRICE[s.cls]; if (bill && s.calm < MEND.quiet) { note('The yard will not take a damaged ship under fire'); break; } if (p.progress.gold < cost + bill) { note('Not enough gold'); break; } p.progress.gold -= cost; this.pay(p, bill);
        const at = swap ? this.shift(port, f.ship, s) : { x: s.x, z: s.z, heading: s.heading }; this.ships.delete(s.id); this.launch(p, { ...f, assist }, at, true); const n = this.ships.get(p.shipId)!; n.hull = bill ? n.hullMax : n.hullMax * s.hull / s.hullMax; Object.assign(n, { rig: bill ? 100 : s.rig, cooldowns: s.cooldowns, grace: s.grace, wary: s.wary, calm: s.calm, reload: { port: Math.max(s.reload.port, 1), starboard: Math.max(s.reload.starboard, 1) } }); for (const q of this.hands(n)) this.emit({ type: 'note', player: q.id, text: swap ? (q === p ? 'Your ' : p.name + ' has changed ship. Your ') + SHIPS[f.ship].name.toLowerCase() + ' is ready for sea' : 'Fitted out and ready for sea' }); break;
      }
      case 'spend': if (!this.match && a.gold > 0 && p.progress.gold >= a.gold) p.progress.gold -= Math.round(a.gold); break;
    }
  }
  /** the port this ship is lying in, if any: Port Meridian or one of the refitting ports */
  portFor(s: ShipState) { return portFor(s); }
  /** the pier this ship could land at, if any */
  dockFor(s: ShipState) { return Math.abs(s.speed) < 3.2 ? TERRAIN.find((i) => atDock(s, i)) : undefined; }

  /** Leaving a post lashes everything as it was: the helm keeps its rudder angle while you fight the guns. */
  private takePost(p: PlayerState, s: ShipState, to: 'helm' | 'guns' | 'pump' | 'deck') {
    if (!(to in POSTS)) return; const there = this.hands(s).filter((q) => q !== p && q.station === to && !q.aboard); if (there.length >= POSTS[to]) return this.emit({ type: 'note', player: p.id, text: there[0].name + (to === 'helm' ? ' has the wheel' : to === 'guns' ? ' and another hand are already at the guns' : ' and another hand are already at the pump') });
    p.busy = to === 'deck' ? .15 : SWITCH_TIME; p.swing = p.shot = 0; p.aiming = false; p.station = to; this.placeAt(p, to);
    if (to === 'guns' && there.length) for (const [q, o] of [[p, there[0]], [there[0], p]]) this.emit({ type: 'note', player: q.id, text: 'You have the ' + railOf(q) + ' guns, ' + o.name + ' the ' + railOf(o) });
  }
  private placeAt(p: PlayerState, to: 'helm' | 'guns' | 'pump' | 'deck') {
    const s = this.ships.get(p.shipId)!, L = LAYOUT[s.cls], n = this.hands(s).filter((q) => q !== p && q.station === to && !q.aboard).length;
    if (to === 'helm') { p.px = 0; p.pz = L.helm.f; p.py = L.helm.y; p.yaw = 0; }
    if (to === 'guns') { const side = (gunSide(p, this.players.values()) ?? this.sideOf(s, p.aimYaw)) === 'port' ? -1 : 1; p.px = side * L.gunStation.x; p.pz = L.gunStation.f; p.py = L.gunStation.y; p.yaw = side * Math.PI / 2; }
    if (to === 'pump') { const side = n ? -1 : 1; p.px = side * 1.05; p.pz = PUMP[s.cls]; p.py = deckAt(s.cls, p.pz).y; p.yaw = -side * Math.PI / 2; }
    p.air = p.vy = 0;
  }
  /** the Dutchman sails while anyone holds all six treasures and has not beaten her yet, including after a reload */
  wakeBoss() {
    if (this.match || [...this.ships.values()].some((q) => q.role === 'boss')) return;
    const p = [...this.players.values()].find((q) => !q.bot && q.progress.items.length === 6 && !q.progress.victory);
    if (p) { makeBot(this, 'boss', p); this.emit({ type: 'boss' }); }
  }
  private use(p: PlayerState, s: ShipState) {
    if (p.station === 'ashore') {
      const i = islandById(p.island!);
      if (Math.hypot(p.px - i.treasure[0], p.pz - i.treasure[1]) < 4) {
        const item = ISLANDS[i.id].item, guard = [...this.players.values()].find((q) => this.foes(p, q) && Math.hypot(q.px - p.px, q.pz - p.pz) < CHEST_GUARD_RANGE);
        if (guard && item && this.stocked(p, item)) return this.emit({ type: 'note', player: p.id, text: guard.name + ' will not let you near it' });
        if (item && this.stocked(p, item)) {
          p.progress.items.push(item); p.progress.gold += 120; const t = this.prize(item); p.loot = item; if (t) { t.at = 'hold'; t.crew = p.crew; this.shore.set(p.crew, RACE.shore); } this.outfit(s); this.emit({ type: 'treasure', player: p.id, crew: p.crew, item, island: i.id }); this.award(p.crew, 80, 'Treasure found');
          this.wakeBoss();
          return;
        }
      }
      if (Math.hypot(p.px - i.dock[0], p.pz - i.dock[1]) < 9) { if (atPier(s, i)) this.board(p, s); else this.emit({ type: 'note', player: p.id, text: 'Your ship is not at the pier. Wait for her, or swim out' }); }
      return;
    }
    if (p.aboard) return;
    const free = (to: 'helm' | 'guns' | 'pump') => this.hands(s).filter((q) => q !== p && q.station === to && !q.aboard).length < POSTS[to], byWheel = p.station === 'deck' && Math.hypot(p.px, p.pz - LAYOUT[s.cls].helm.f) < 2.4;
    if (byWheel && free('helm')) return this.takePost(p, s, 'helm');
    const prize = p.bot ? undefined : boardTarget(s, this.ships.values()); if (prize) return this.lash(p, s, prize);
    if (p.station === 'deck') {
      const L = LAYOUT[s.cls];
      const d = deckAt(s.cls, p.pz);
      if (d.half - Math.abs(p.px) < 1.6 && Math.abs(p.pz - L.gunStation.f) < L.length * .3 && free('guns')) { p.aimYaw = s.heading + Math.sign(p.px) * Math.PI / 2; return this.takePost(p, s, 'guns'); }
      if (Math.hypot(p.px, p.pz - PUMP[s.cls]) < 1.9 && free('pump')) return this.takePost(p, s, 'pump');
    }
    const i = this.dockFor(s);
    if (i) { s.anchored = true; s.sailTarget = 0; p.station = 'ashore'; s.sheltered = s.grace > 0 || this.hands(s).every((q) => q.station === 'ashore'); p.island = i.id; const run = Math.hypot(i.pier.ax - i.dock[0], i.pier.az - i.dock[1]) || 1; p.px = i.dock[0] + (i.pier.ax - i.dock[0]) / run * 7; p.pz = i.dock[1] + (i.pier.az - i.dock[1]) / run * 7; p.py = walkHeight(p.px, p.pz); p.air = p.vy = 0; p.yaw = bearing(i.pier.ax - i.pier.bx, i.pier.az - i.pier.bz); p.busy = .3; if (!p.bot) this.postGuard(i, p); return; }
    if (p.station !== 'deck') this.takePost(p, s, 'deck'); else if (byWheel) this.takePost(p, s, 'helm'); // which says who has it
  }
  /** back to our own wheel, from the shore, the water or another deck. If a shipmate has it, to the deck beside them. */
  private board(p: PlayerState, s: ShipState) { const wet = p.station === 'swim'; s.sheltered = false; this.stow(p, s); p.island = null; p.aboard = 0; p.swing = p.shot = 0; p.aiming = false; if (this.hands(s).some((q) => q !== p && q.station === 'helm')) this.muster(p, s); else { p.station = 'helm'; this.placeAt(p, 'helm'); } p.busy = wet ? .9 : .4; if (!(s.hooked > 0) && !((this.ships.get(s.grappled)?.hooked ?? 0) > 0) && ![...this.players.values()].some((q) => q.aboard === s.id || (q.shipId === s.id && q.aboard))) this.unhook(s); }

  /** the treasure comes aboard with whoever carried it down, and only now is it the ship's */
  private stow(p: PlayerState, s: ShipState) { if (!p.loot) return; p.loot = ''; if (!this.match) return; if (this.shore.delete(p.crew)) s.grace = Math.max(s.grace, RACE.start); this.emit({ type: 'stowed', player: p.id, crew: p.crew }); }
  /** whoever was running with it will not make it: the treasure goes back to its chest */
  private putBack(p: PlayerState) {
    const t = this.prize(p.loot); p.loot = ''; if (!t || t.at !== 'hold') return; p.progress.items = p.progress.items.filter((k) => k !== t.item); t.at = 'island'; t.crew = ''; this.shore.delete(p.crew); const s = this.ships.get(p.shipId); if (s) this.outfit(s); this.emit({ type: 'dropped', player: p.id, name: p.name, item: t.item, island: t.island });
  }

  // ------------------------------------------------------------------ boarding and hand to hand
  /** Grapnels over. The lines hold the two ships together for a few seconds: time to run at the rail and jump. */
  private lash(p: PlayerState, s: ShipState, q: ShipState) {
    if (this.bumps.has('lash' + s.id)) return this.emit({ type: 'note', player: p.id, text: 'The hands are still coiling the lines' });
    s.grappled = q.id; q.grappled = s.id; s.hooked = HOOK_TIME; s.grace = 0; q.calm = 0; this.provoke(q, s.id); if (p.station !== 'deck') this.takePost(p, s, 'deck'); this.emit({ type: 'grappled', ship: q.id, by: s.id });
  }
  /** a leap has ended somewhere */
  private arrive(p: PlayerState, s: ShipState, t: Touch | undefined) {
    if (!t) return; if ('ship' in t && t.ship.id === s.id) return this.stow(p, s);
    // whoever is left aboard keeps her going; an empty ship heaves to and waits
    const left = this.hands(s).filter((h) => !h.aboard && h.station !== 'ashore' && h.station !== 'swim'); if (!left.some((h) => h.station === 'helm')) s.sailTarget = 0; if (!left.length && !('ship' in t)) s.anchored = true;
    if ('water' in t) { p.swing = p.shot = 0; p.aiming = false; this.emit({ type: 'splash', x: p.px, z: p.pz }); this.emit({ type: 'overboard', player: p.id }); return; }
    if ('shore' in t) { if (!p.bot) this.postGuard(islandById(t.shore), p); return; }
    const q = t.ship; if (q.sheltered || q.struck) return this.emit({ type: 'note', player: p.id, text: q.struck ? 'She has struck already' : q.grace > 0 ? 'She is fresh from port. No fighting yet' : 'Nobody aboard: her captain is ashore' });
    s.grace = 0; q.calm = 0; this.provoke(q, s.id); if (!s.grappled && !q.grappled && !(q.wary > 0) && hullGap(s, q) < 16) { s.grappled = q.id; q.grappled = s.id; } s.hooked = 0; this.emit({ type: 'boarded', player: p.id, ship: q.id });
  }
  private unhook(s: ShipState) { const o = this.ships.get(s.grappled); if (o && o.grappled === s.id) { o.grappled = 0; o.hooked = 0; } s.grappled = 0; s.hooked = 0; }
  /** the lines hold while somebody is across, and for a few seconds after they are thrown; they haul the hulls together */
  private stepGrapples(dt: number) {
    for (const s of this.ships.values()) {
      if (!s.grappled) continue; const o = this.ships.get(s.grappled), was = s.hooked; s.hooked = Math.max(0, s.hooked - dt);
      if (!o || o.sinking || s.sinking || (!s.hooked && !o.hooked && ![...this.players.values()].some((p) => p.aboard === s.id || p.aboard === o.id))) { if (was > 0 && o && !o.sinking && !s.sinking) { this.bumps.set('lash' + s.id, this.time + HOOK_REST); for (const h of this.hands(s)) this.emit({ type: 'note', player: h.id, text: 'The lines have parted' }); } this.unhook(s); continue; }
      if (s.id > o.id || hullGap(s, o) < 1.2) continue;
      const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz) || 1, ms = SHIPS[s.cls].mass, mo = SHIPS[o.cls].mass, v = 2.6 * dt / (ms + mo); s.x += dx / d * v * mo; s.z += dz / d * v * mo; o.x -= dx / d * v * ms; o.z -= dz / d * v * ms;
    }
  }
  /** where a player's boots are, in the world */
  where(p: PlayerState): { x: number; y: number; z: number } {
    if (p.station === 'ashore' || p.station === 'swim') return { x: p.px, y: p.py, z: p.pz };
    const s = this.ships.get(p.aboard) ?? this.ships.get(p.shipId)!, [dx, dz] = toWorld(s.heading, p.px, p.pz); return { x: s.x + dx, y: p.py + waveHeight(s.x, s.z, this.time) * .6, z: s.z + dz };
  }
  /** the same, at the moment another player last saw them: online, everyone sees a little of the past */
  private past(q: PlayerState, seen = this.time) { const h = this.trail.get(q.id); if (h && seen < this.time - .02) for (let k = h.length - 1; k > 0; k--) if (h[k - 1].t <= seen) { const a = h[k - 1], b = h[k], u = clamp((seen - a.t) / (b.t - a.t || 1)); return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) }; } return this.where(q); }
  /** can p hurt q right now? Bots never fight each other, and nobody fights a shipmate. far: with a rifle, which reaches from a ship to a beach and back, but not aboard a ship nobody may touch */
  foes(p: PlayerState, q: PlayerState, far = false) {
    if (p === q || (p.bot && q.bot) || (p.crew && p.crew === q.crew) || q.down > 0 || q.respawn > 0 || p.down > 0 || p.station === 'swim' || q.station === 'swim' || (!far && ((p.station === 'ashore') !== (q.station === 'ashore') || p.island !== q.island))) return false;
    if (far && q.station !== 'ashore' && (this.ships.get(q.aboard || q.shipId)?.sheltered ?? true)) return false; const s = this.ships.get(q.aboard || q.shipId), own = this.ships.get(p.aboard || p.shipId); return !!s && !!own && !s.sinking && !own.sinking && !(p.aboard && s.grace > 0) && !(q.aboard && own.grace > 0);
  }
  /** Cutlass, and pistol or rifle. Only reachable on foot, so nobody can steer, fire the guns and fight at once. Reloading takes both hands too: it waits while you are at a post. */
  private fight(p: PlayerState, i: PlayerInput, dt: number) {
    p.pistol = Math.max(0, p.pistol - dt); p.shot = Math.max(0, p.shot - dt); if (!p.bot) p.aiming = !!i.scope && p.arm === 'rifle' && p.swing <= 0;
    if (p.swing > 0) { const at = CUTLASS.time - CUTLASS.strike, was = p.swing; p.swing = Math.max(0, was - dt); if (was > at && p.swing <= at) this.cut(p); }
    else if (i.fire && p.shot <= .2) { p.swing = CUTLASS.time; p.aiming = false; this.emit({ type: 'slash', player: p.id }); }
    else if (i.shoot && p.pistol <= 0 && !this.match?.truce) this.pull(p);
  }
  private cut(p: PlayerState) {
    const a = this.where(p), seen = this.inputs.get(p.id)?.seen; let q: PlayerState | undefined, d = CUTLASS.reach;
    for (const o of this.players.values()) if (this.foes(p, o)) { const b = this.past(o, seen), e = Math.hypot(b.x - a.x, b.z - a.z); if (e < d && Math.abs(b.y - a.y) < 1.8 && (e < .7 || Math.abs(wrap(bearing(b.x - a.x, b.z - a.z) - p.aimYaw)) < CUTLASS.arc)) { d = e; q = o; } }
    if (!q) return; const b = this.past(q, seen), at = { x: (a.x + b.x) / 2, y: b.y + 1.35, z: (a.z + b.z) / 2 }, to = bearing(b.x - a.x, b.z - a.z);
    // blades meet if the other captain is facing us and already mid-stroke; bots also parry now and then
    const faced = (q.station === 'deck' || q.station === 'ashore') && Math.abs(wrap(to + Math.PI - q.aimYaw)) < 1.1;
    if (faced && (q.swing > CUTLASS.time - CUTLASS.strike || (q.bot && !q.aiming && this.rng.next() < .24))) this.emit({ type: 'clash', ...at });
    else this.wound(q, p, CUTLASS.damage * (p.bot ? .5 : 1), false, at);
    this.nudge(q, to, .55);
  }
  /** How far a rifle ball gets before a hull, a mast, a rock or the sea stops it. Canvas does not. Judged by where the marksman saw the ships. */
  private clearTo(reach: number, o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, seen?: number): number {
    for (let t = 1; t < reach; t++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < 0 || groundHeight(x, z) > y || islandAt(x, z)?.solids.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r * .8)) { reach = t; break; } }
    const c = d.x * d.x + d.z * d.z; if (c < .01) return reach;
    for (const s of this.ships.values()) {
      if (s.sinking > 3) continue; const L = LAYOUT[s.cls], rider = [...this.players.values()].find((q) => (q.aboard || q.shipId) === s.id && q.station !== 'ashore' && q.station !== 'swim' && q.respawn <= 0), now = rider && this.where(rider), was = rider && this.past(rider, seen), sx = s.x + (was ? was.x - now!.x : 0), sz = s.z + (was ? was.z - now!.z : 0), mid = ((sx - o.x) * d.x + (sz - o.z) * d.z) / c, half = (L.length / 2 + 2) / Math.sqrt(c), rail = L.railY - L.deckY - .1, swell = waveHeight(s.x, s.z, this.time) * .6;
      if (mid + half < 0 || mid - half > reach || Math.hypot(o.x + d.x * mid - sx, o.z + d.z * mid - sz) > L.length / 2 + 2) continue;
      for (const m of L.masts) { const [mx, mz] = toWorld(s.heading, 0, m.f), t = ((sx + mx - o.x) * d.x + (sz + mz - o.z) * d.z) / c; if (t > .5 && t < reach && Math.hypot(o.x + d.x * t - sx - mx, o.z + d.z * t - sz - mz) < m.r * .8 && o.y + d.y * t < L.topY) reach = t; }
      for (let t = Math.max(0, mid - half); t < Math.min(reach, mid + half); t += .25) { const [st, f] = toLocal(s.heading, o.x + d.x * t - sx, o.z + d.z * t - sz); if (Math.abs(st) < hullHalf(s.cls, f) && o.y + d.y * t - swell < deckAt(s.cls, f).y + rail) { reach = t; break; } }
    }
    return reach;
  }
  /** the one shot, straight down the crosshair */
  private pull(p: PlayerState) {
    const A = ARMS[p.arm], far = p.arm === 'rifle', a = far ? this.past(p, this.inputs.get(p.id)?.seen) : this.where(p), y = p.aimYaw, c = Math.cos(p.aimPitch), dx = fwdX(y) * c, dy = Math.sin(p.aimPitch), dz = fwdZ(y) * c, ox = a.x + Math.cos(y) * SHOULDER, oy = a.y + 1.95, oz = a.z + Math.sin(y) * SHOULDER;
    const seen = this.inputs.get(p.id)?.seen; p.pistol = A.reload * (p.kit === 'flask' ? .8 : 1); p.shot = .55; p.aiming = false; let range = A.range, head = false, q: PlayerState | undefined; const own = this.ships.get(p.aboard || p.shipId);
    if (far) { range = this.clearTo(range, { x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz }, seen); if (own && p.station === 'deck') own.grace = 0; } // no sniping from under a flag of truce
    else if (p.station === 'ashore') { const solids = islandById(p.island!).solids; for (let t = 1; t < range; t += .5) { const x = ox + dx * t, z = oz + dz * t; if (groundHeight(x, z) > oy + dy * t || solids.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r * .8)) { range = t; break; } } }
    for (const o of this.players.values()) if (this.foes(p, o, far)) { const b = this.past(o, seen), t = ((b.x - ox) * dx + (b.z - oz) * dz) / (c * c), h = oy + dy * t, off = Math.hypot(ox + dx * t - b.x, oz + dz * t - b.z); if (t > 0 && t < range && off < .55 && h > b.y - .1 && h < b.y + 2.1) { range = t; q = o; head = off < .32 && h > b.y + 1.45; } }
    this.emit({ type: 'pistol', player: p.id, arm: p.arm, x: a.x + dx * .8, y: a.y + 1.45, z: a.z + dz * .8, dx, dy, dz, range });
    if (q) this.wound(q, p, lerp(A.damage, A.far, clamp((range - A.near) / (A.range - A.near))) * (head ? A.head : 1) * (p.bot ? .5 : 1), true, { x: ox + dx * range, y: oy + dy * range, z: oz + dz * range }, head && far);
  }
  private wound(q: PlayerState, by: PlayerState, dmg: number, gun: boolean, at: { x: number; y: number; z: number }, head = false) {
    q.hp = Math.max(0, q.hp - dmg); q.hurt = 0; this.emit({ type: 'wound', player: q.id, by: by.id, ...at, dmg, gun, head }); if (q.bot) this.provoke(this.ships.get(q.shipId)!, by.shipId); if (q.hp > 0) return;
    if (q.station !== 'ashore') q.station = 'deck'; // the wheel, the guns or the pump are free for somebody else
    const s = this.ships.get(q.shipId)!; q.swing = q.shot = 0; q.aiming = false; q.moving = 0; this.emit({ type: 'down', player: q.id, by: by.id });
    if (!q.crew) { q.down = 1e6; this.take(by, s, q); return; }
    this.putBack(q); q.down = FELLED; const lost = Math.floor(q.progress.gold * (this.match ? .08 : .15)); q.progress.gold -= lost; if (by.crew) { by.progress.gold += lost; this.award(by.crew, 30, 'Duel won'); }
    if (!this.hands(s).some((h) => h.down <= 0 && h.respawn <= 0)) this.strikeTo(by, s, q);
  }
  /** nobody is left on their feet: she strikes, goes down, and her crew begin again far away */
  private strikeTo(by: PlayerState, s: ShipState, q: PlayerState) {
    if (s.sinking || s.struck) return; if (this.match && by.crew && by.aboard === s.id && !(s.wary > 0)) this.plunder(by, s, q);
    if (this.match && by.crew) this.spill(s, Math.round(prizeOf(s, !!this.match) * (by.aboard === s.id ? 1.6 : 1)));
    s.struck = .001; s.sailTarget = 0; s.anchored = true; s.burning = 0; s.grabbed = 0; this.castAway(s);
  }
  /** the crew take to the boats, and any race treasure still aboard floats free for whoever is quickest */
  private castAway(s: ShipState) {
    const own = this.hands(s); for (const h of own) this.putBack(h); const items = this.match ? own[0]?.progress.items.splice(0) ?? [] : []; for (const h of own) h.respawn = this.match ? RACE.lost : LOST; this.unhook(s); s.banking = 0; if (!items.length) return;
    items.forEach((item, k) => { const a = k * 2.4 + 1, t = this.prize(item)!; t.at = 'sea'; t.crew = ''; this.crates.push({ id: this.id(), x: s.x + Math.cos(a) * (6 + k * 2), z: s.z + Math.sin(a) * (6 + k * 2), gold: 0, age: 0, item }); }); this.emit({ type: 'adrift', crew: s.crew, items });
  }
  /** her captain is beaten: she strikes, and all her gold goes over the side in crates, more of it than if she had been sunk, unless he was shot from another ship */
  private take(by: PlayerState, s: ShipState, loser: PlayerState) {
    s.struck = .001; s.sailTarget = 0; s.anchored = true; s.burning = 0; s.grabbed = 0; if (!by.crew) return;
    const gold = Math.round(prizeOf(s, !!this.match) * (by.aboard === s.id || loser.station === 'ashore' ? 1.6 : 1)); this.spill(s, gold); by.progress.taken++;
    this.emit({ type: 'taken', ship: s.id, player: by.id, captain: loser.name, name: s.livery.name, gold }); this.award(by.crew, 40 + SHIPS[s.cls].bounty / 6, s.livery.name + ' taken'); if (s.role === 'boss') this.win(by);
  }
  /** gold in crates, for whoever sails over it */
  private spill(s: ShipState, total: number) {
    const L = LAYOUT[s.cls], n = 3 + Math.floor(SHIPS[s.cls].mass / 2); if (total < 1) return;
    for (let i = 0; i < n; i++) { const [dx, dz] = toWorld(s.heading, (i % 2 ? -1 : 1) * (L.beam / 2 + this.rng.range(1.5, 6)), this.rng.range(-.35, .35) * L.length); this.crates.push({ id: this.id(), x: s.x + dx, z: s.z + dz, gold: Math.floor(total / n) + (i < Math.floor(total) % n ? 1 : 0), age: 0 }); }
  }
  private win(p: PlayerState) {
    this.award(p.crew, 400, 'The Dutchman beaten'); const c = this.crewOf(p.crew); if (c) { c.score += RACE.bossWorth; this.emit({ type: 'dutchman', crew: c.id }); this.tally(c); return; }
    p.progress.victory = true; p.progress.gold += 2000; this.emit({ type: 'victory', player: p.id }); }
  /** the captain of the island's guard ship rows in and stands over the chest. Sink that ship first and nobody comes. */
  private postGuard(i: Island, p: PlayerState) {
    const item = ISLANDS[i.id].item; if (!item || !this.stocked(p, item)) return;
    for (const [id, m] of this.minds) {
      const q = this.players.get(id), s = q && this.ships.get(q.shipId); if (m.island !== i.id || !q || !s || s.sinking || s.struck || s.grappled || q.down || q.station === 'ashore') continue;
      let best = 1e9, x = i.treasure[0], z = i.treasure[1]; const y = walkHeight(x, z);
      for (const r of [4, 5.5, 7]) for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, u = i.treasure[0] + Math.cos(a) * r, v = i.treasure[1] + Math.sin(a) * r, d = Math.hypot(u - i.dock[0], v - i.dock[1]) + r; if (d < best && walkHeight(u, v) > .3 && Math.abs(walkHeight(u, v) - y) < 1.6 && !i.solids.some(([c, e, w]) => Math.hypot(u - c, v - e) < w + .6)) { best = d; x = u; z = v; } }
      s.anchored = true; s.sailTarget = 0; s.sheltered = true; q.station = 'ashore'; q.island = i.id; q.px = x; q.pz = z; q.py = walkHeight(x, z); q.yaw = q.aimYaw = bearing(i.dock[0] - x, i.dock[1] - z); q.busy = 0; q.swing = q.shot = 0; q.hp = q.hpMax;
      this.emit({ type: 'challenge', player: p.id, captain: q.name, island: i.id }); return;
    }
  }

  /** gold spent on repairs is still gold won */
  private pay(p: PlayerState, gold: number) { p.progress.gold -= gold; p.progress.mended = (p.progress.mended ?? 0) + gold; }
  /** says so if a power is not ready to be used again */
  private resting(p: PlayerState, s: ShipState, t: ItemId) { const left = s.cooldowns[t]; if (left > 0) this.emit({ type: 'note', player: p.id, text: ITEMS[t].name + ': ready again in ' + Math.ceil(left) + ' s' }); return left > 0; }
  private useTool(p: PlayerState, s: ShipState, t: ToolId) {
    if (!['horn', 'keg', 'bell'].includes(t) || p.station === 'ashore' || p.station === 'swim' || p.aboard) return;
    if (!powers(p, this.match).includes(t)) return this.emit({ type: 'note', player: p.id, text: 'You have not found that yet' });
    if (this.resting(p, s, t)) return;
    if (t === 'horn') s.blessed = 14;
    if (t === 'keg') { const [dx, dz] = toWorld(s.heading, 0, -LAYOUT[s.cls].length / 2 - 3); this.mines.push({ id: this.id(), ship: s.id, x: s.x + dx, z: s.z + dz, age: 0 }); }
    if (t === 'bell') {
      const foe = this.nearestFoe(s, 210); if (!foe) return this.emit({ type: 'note', player: p.id, text: 'Nothing in range for the kraken to grab' });
      foe.grabbed = 7; foe.calm = 0; this.provoke(foe, s.id);
    }
    s.cooldowns[t] = REFRESH[t]; this.emit({ type: 'tool', ship: s.id, tool: t });
  }
  /** bots fight players; players fight bots (and, on a server, each other) */
  hostile(a: ShipState, b: ShipState) { return a.id !== b.id && !b.sinking && !b.sheltered && !b.struck && (a.role === 'player' || b.role === 'player'); }
  nearestFoe(s: ShipState, range: number) {
    let best: ShipState | undefined, d = range;
    for (const q of this.ships.values()) if (this.hostile(s, q)) { const e = Math.hypot(q.x - s.x, q.z - s.z); if (e < d) { d = e; best = q; } }
    return best;
  }

  // ------------------------------------------------------------------ simulation
  step(dt = TICK) {
    // Keep advancing the clock so the final snapshot and rewards reach the
    // interpolating clients, but no more damage, XP or banking after the result.
    this.tick++;
    this.time += dt;
    if (this.match?.winner) return;
    this.wind = windAt(this.time, this.seed);
    if (this.spawnBots) populate(this, dt);
    for (const [id, m] of this.minds) driveBot(this, id, m, dt);
    for (const p of this.players.values()) this.stepPlayer(p, dt);
    this.taps.clear();
    for (const s of this.ships.values()) this.stepShip(s, dt);
    this.stepGrapples(dt); this.collideShips(dt); this.stepGuns(dt); this.stepSea(dt); this.stepRace(dt);
    for (const p of this.players.values()) { let h = this.trail.get(p.id); if (!h) this.trail.set(p.id, (h = [])); if (this.ships.has(p.shipId)) h.push({ t: this.time, ...this.where(p) }); if (h.length > 15) h.shift(); }
    for (const [k, v] of this.bumps) if (v < this.time) this.bumps.delete(k);
  }

  private stepPlayer(p: PlayerState, dt: number) {
    const s = this.ships.get(p.shipId), held = this.inputs.get(p.id)!, taps = this.taps.get(p.id);
    const i = taps ? { ...held, ...taps } : held;
    if (s && p.aboard && (p.down > 0 || p.respawn > 0) && !((this.ships.get(p.aboard)?.sinking ?? 1) === 0)) { p.aboard = 0; this.muster(p, s); } // the deck they fell on has gone
    if (p.respawn > 0) { // the skipper brings the new hull round for everybody
      p.respawn -= dt; if (p.respawn > 0) return; if (!s || s.owner !== p.id) { p.respawn = .001; return; }
      const l = { playerName: p.name, captain: p.captain, ship: s.cls, livery: s.livery, assist: s.assist, look: p.look, arm: p.arm, kit: p.kit, fitting: s.fitting }, at = this.farShore(s); if (s.sinking) s.owner = s.crew = ''; /* nobody's now, and still going down */ else this.ships.delete(s.id); this.launch(p, l, at); for (const q of this.hands(this.ships.get(p.shipId)!)) this.emit({ type: 'respawn', player: q.id }); return;
    }
    if (!s) return;
    p.aimYaw = i.aimYaw; p.aimPitch = i.aimPitch; p.moving = 0; p.busy = Math.max(0, p.busy - dt); p.hurt += dt;
    if (p.down > 0) { if (!p.crew) return; if (p.air > 0) this.move(p, s, idleInput(), dt); p.down -= dt; if (p.down <= 0) { p.down = 0; p.hp = p.hpMax; this.board(p, s); this.emit({ type: 'note', player: p.id, text: 'Back on your feet' }); } return; }
    if (p.hurt > HEAL.wait) p.hp = Math.min(p.hpMax, p.hp + HEAL.rate * (p.kit === 'salve' ? 2 : 1) * dt);
    if (p.aboard) { const d = this.ships.get(p.aboard); if (!d || d.sinking) { this.board(p, s); this.emit({ type: 'note', player: p.id, text: 'You leap clear as she goes down' }); return; } }
    if (p.busy > 0 || s.sinking) { if (p.station === 'deck' && p.air <= 0) haul(p, this.ships.get(p.aboard) ?? s, dt); return; }
    // --- exactly one branch runs: that is the "steer or fire, never both" rule ---
    if (p.station === 'helm') {
      s.rudder = approach(s.rudder, i.x, dt * 2.6);
      if (i.y > 0 && s.anchored) { s.anchored = false; }
      if (s.assist) { if (i.y > 0) s.sailTarget = 1; else if (i.y < 0) s.sailTarget = clamp(s.sailTarget - dt * .9); }
      else { s.sailTarget = clamp(s.sailTarget + i.y * dt * .7); s.brace = clamp(s.brace + i.trim * dt * .85, -MAX_BRACE, MAX_BRACE); }
    } else if (p.station === 'guns') {
      const side = gunSide(p, this.players.values()) ?? this.sideOf(s, p.aimYaw), g = LAYOUT[s.cls].gunStation, sx = side === 'port' ? -1 : 1; p.px = approach(p.px, sx * g.x, dt * 14); p.yaw = sx * Math.PI / 2;
      if (i.fire) this.fire(p, s, side);
    } else if (p.station === 'pump') this.pump(s, dt);
    else { this.move(p, s, i, dt); if (p.station === 'swim') return; const d = this.ships.get(p.aboard) ?? s; this.fight(p, i, dt); if (p.bot || p.swing > 0 || p.shot > 0) p.yaw = p.station === 'ashore' ? p.aimYaw : wrap(p.aimYaw - d.heading); }
  }

  private move(p: PlayerState, s: ShipState, i: PlayerInput, dt: number) { walk(p, this.ships.get(p.aboard) ?? s, i, dt); if (p.air > 0 || p.station === 'swim') this.arrive(p, s, touchdown(p, [...this.ships.values()], this.time, i.jump)); }
  private nudge(p: PlayerState, yaw: number, d: number) { const s = this.ships.get(p.aboard || p.shipId); if (s && (p.station === 'deck' || p.station === 'ashore')) stride(p, s, yaw, d); }
  /** steady work, even under fire, but both hands are on the brake */
  private pump(s: ShipState, dt: number) { s.burning = Math.max(0, s.burning - 1.5 * dt); s.hull = Math.min(Math.max(s.hull, s.hullMax * MEND.most), s.hull + s.hullMax * MEND.pump * (s.fitting === 'chainpump' ? 1.5 : 1) * dt); s.rig = Math.min(100, s.rig + MEND.splice * dt); }

  private stepShip(s: ShipState, dt: number) {
    const c = SHIPS[s.cls], L = LAYOUT[s.cls], m = this.perk(s);
    if (s.sinking) { s.sinking += dt; s.speed *= 1 - dt; s.x += fwdX(s.heading) * s.speed * dt; s.z += fwdZ(s.heading) * s.speed * dt; const p = this.players.get(s.owner); if (s.sinking > 10 && !p?.crew) { this.ships.delete(s.id); this.leave(s.owner); } return; }
    if (s.crew) {
      s.grace = Math.max(0, s.grace - dt); s.wary = Math.max(0, s.wary - dt); const own = this.hands(s); s.sheltered = s.grace > 0 || (own.length > 0 && own.every((q) => q.station === 'ashore') && (!this.claims(s).length || this.shore.has(s.crew))); // nobody hides on a beach with the treasure
      if (!s.grappled && this.cargo(s).some((t) => dropFor(s, t))) { if ((s.banking += dt) >= RACE.bankTime) this.bank(s); } else s.banking = 0;
    }
    for (const k of ['port', 'starboard'] as const) s.reload[k] = Math.max(0, s.reload[k] - dt / this.terror(s));
    for (const k in s.cooldowns) s.cooldowns[k as ItemId] = Math.max(0, s.cooldowns[k as ItemId] - dt);
    s.blessed = Math.max(0, s.blessed - dt); s.calm += dt;
    // a beaten ship is scuttled once the boarders are clear
    if (s.struck) { s.struck += dt; if (s.struck > 4 && (s.crew || ![...this.players.values()].some((p) => p.aboard === s.id))) { s.hull = 0; s.sinking = .001; this.emit({ type: 'sunk', ship: s.id, by: 0, name: s.livery.name }); return; } }
    // sails and wind
    const off = windOff(s.heading, this.wind.from), closest = c.closest + (m.closest ?? 0), top = c.speed * (m.speed ?? 1) * (1 + BOOST.copper * this.level(s, 'copper')) * (this.cargo(s).length ? RACE.laden : 1);
    s.sail = approach(s.sail, s.anchored ? 0 : s.sailTarget, dt * .5);
    if (s.assist) s.brace = approach(s.brace, idealBrace(off), dt * 1.1);
    const q = trimQuality(s.brace, off); s.trim = q;
    let drive = pointOfSail(off, closest);
    // assisted: always a usable push, even upwind. manual: a perfect trim beats the crew by ~12%, a poor one stalls you.
    drive = s.assist ? Math.max(c.beat, drive * .92 * Math.max(.4, q)) : q < 0 ? q * .6 : drive * q * (q > .965 ? 1.04 : 1);
    if (s.blessed > 0) drive = 1.4;
    s.drive = drive; const rig = .3 + .7 * (s.rig / 100);
    let target = top * drive * s.sail * this.wind.strength * rig * (1 - .16 * Math.abs(s.rudder)), tau = c.tau;
    if (s.anchored) { target = 0; tau = 1.1; } if (s.grappled) { target = 0; tau = .8; }
    if (s.grabbed > 0) { s.grabbed -= dt; target = 0; tau = .35; this.damage(s, s.hullMax * (s.role === 'boss' ? .022 : .06) * dt, 0, true); }
    s.speed += (target - s.speed) / (target > s.speed ? tau : tau * .75) * dt;
    const bite = .22 + .78 * clamp(Math.abs(s.speed) / (c.speed * .42)), want = s.grappled || (s.anchored && Math.abs(s.speed) < .4) ? 0 : s.rudder * c.turn * (m.turn ?? 1) * (s.fitting === 'sweeps' && Math.abs(s.speed) < c.speed * .45 ? 1.25 : 1) * bite * (s.grabbed > 0 ? .15 : 1);
    s.turn += (want - s.turn) * Math.min(1, dt * 2.6); s.heading = wrap(s.heading + s.turn * dt);
    const ox = s.x, oz = s.z, lee = s.anchored || s.grappled ? 0 : .35 * s.sail * Math.sin(-off);
    const [lx, lz] = toWorld(s.heading, lee, s.speed); s.x += lx * dt; s.z += lz * dt;
    this.ground(s, ox, oz, L, dt);
    // edge of the chart: the current carries you home
    const r = Math.hypot(s.x, s.z); if (r > WORLD_RADIUS) { const k = Math.min(1, (r - WORLD_RADIUS) / 60); s.x -= (s.x / r) * k * 20 * dt; s.z -= (s.z / r) * k * 20 * dt; }
    // fire, and splicing the rigging: only the pump and a port's carpenters mend a hull
    if (s.burning > 0) { s.burning = Math.max(0, s.burning - dt); this.damage(s, 2.2 * dt * (1 + s.hullMax / 500), 0, true); }
    if (s.calm > (s.role === 'player' ? 10 : 12)) s.rig = Math.min(100, s.rig + (s.role !== 'player' ? 3 : s.fitting === 'canvas' ? 10 : 5) * dt);
  }
  private terror(s: ShipState) { for (const q of this.ships.values()) if (q.role === 'player' && q.id !== s.id && !q.sinking) { const t = this.perk(q).terror; if (t && Math.hypot(q.x - s.x, q.z - s.z) < 130) return t; } return 1; }

  /** Run aground on the real sea bed, and bounce off piers. */
  private ground(s: ShipState, ox: number, oz: number, L: (typeof LAYOUT)[ShipClassId], dt: number) {
    const isl = islandAt(s.x, s.z) ?? islandAt(s.x + 40, s.z) ?? islandAt(s.x - 40, s.z) ?? islandAt(s.x, s.z + 40) ?? islandAt(s.x, s.z - 40); if (!isl) return;
    const need = -L.draught * .62; let hit = false;
    for (const [a, f] of [[0, .47], [0, -.45], [.45, .2], [-.45, .2], [.45, -.2], [-.45, -.2]]) {
      const [dx, dz] = toWorld(s.heading, a * L.beam, f * L.length), x = s.x + dx, z = s.z + dz;
      const g = groundHeight(x, z);
      if (g > need) { const e = 3, nx = groundHeight(x - e, z) - groundHeight(x + e, z), nz = groundHeight(x, z - e) - groundHeight(x, z + e), n = Math.hypot(nx, nz) || 1, push = Math.min(.5, (g - need) * .5) + .03; s.x += nx / n * push; s.z += nz / n * push; hit = true; }
      const p = pierDistance(isl, x, z); if (p.d < isl.pier.w / 2 + .7 && p.t > -.1) { const d = p.d || 1; const k = isl.pier.w / 2 + .7 - p.d; s.x += (x - p.cx) / d * k; s.z += (z - p.cz) / d * k; s.speed *= 1 - 1.5 * dt; }
    }
    if (hit) {
      if (Math.abs(s.speed) > 4 && this.bump('g' + s.id, 2.5)) { this.damage(s, s.hullMax * .012 * Math.min(4, Math.abs(s.speed) / 4), 0, true); this.emit({ type: 'aground', ship: s.id }); }
      s.speed *= Math.pow(.12, dt);
    }
  }
  private bump(k: string, cool: number) { if (this.bumps.has(k)) return false; this.bumps.set(k, this.time + cool); return true; }

  private collideShips(dt: number) {
    const list = [...this.ships.values()].filter((s) => s.sinking < 2.5);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], A = LAYOUT[a.cls], B = LAYOUT[b.cls]; if (Math.hypot(a.x - b.x, a.z - b.z) > (A.length + B.length) / 2 + 3 || a.sheltered || b.sheltered) continue;
      let best = 0, nx = 0, nz = 0, fa = 0, fb = 0, cx = 0, cz = 0;
      for (const f of [-.36, -.12, .12, .36]) for (const g of [-.36, -.12, .12, .36]) {
        const [ax, az] = toWorld(a.heading, 0, f * A.length), [bx, bz] = toWorld(b.heading, 0, g * B.length), dx = a.x + ax - b.x - bx, dz = a.z + az - b.z - bz, d = Math.hypot(dx, dz) || .01, o = (A.beam + B.beam) * .5 + 1 - d;
        if (o > best) { best = o; nx = dx / d; nz = dz / d; fa = f; fb = g; cx = b.x + bx + nx * B.beam * .5; cz = b.z + bz + nz * B.beam * .5; }
      }
      if (best <= 0) continue;
      const ma = SHIPS[a.cls].mass, mb = SHIPS[b.cls].mass, k = Math.min(best, 12 * dt + best * .25); a.x += nx * k * mb / (ma + mb); a.z += nz * k * mb / (ma + mb); b.x -= nx * k * ma / (ma + mb); b.z -= nz * k * ma / (ma + mb);
      const rel = -((fwdX(a.heading) * a.speed - fwdX(b.heading) * b.speed) * nx + (fwdZ(a.heading) * a.speed - fwdZ(b.heading) * b.speed) * nz);
      if (rel > 2.5 && a.grappled !== b.id && this.bump('r' + a.id + ':' + b.id, 1.6)) {
        const hitBy = (q: ShipState, o: ShipState, f: number) => { const lead = f > .3 && q.speed > 2, base = rel * 1.9 * Math.sqrt(SHIPS[q.cls].mass); const tusk = lead && q.ram && !(q.cooldowns.ram > 0); if (tusk) q.cooldowns.ram = REFRESH.ram; return base * (tusk ? 3 : lead ? 1 : .35) * (o.ram ? .35 : 1); };
        const da = hitBy(b, a, fb), db = hitBy(a, b, fa); this.damage(a, da * (b.role === 'player' ? 1 : .6), b.id); this.damage(b, db * (a.role === 'player' ? 1 : .6), a.id);
        this.emit({ type: 'ram', a: a.id, b: b.id, x: cx, z: cz, force: rel });
      }
      a.speed *= 1 - 2.2 * dt * mb / (ma + mb); b.speed *= 1 - 2.2 * dt * ma / (ma + mb);
    }
  }

  // ------------------------------------------------------------------ gunnery
  sideOf(s: ShipState, yaw: number): Side { return wrap(yaw - s.heading) < 0 ? 'port' : 'starboard'; }
  /** Fire the whole broadside in a ripple. Only reachable from the 'guns' branch of stepPlayer. */
  private fire(p: PlayerState, s: ShipState, side: Side) {
    if (s.reload[side] > 0 || this.match?.truce) return;
    const beam = side === 'port' ? -Math.PI / 2 : Math.PI / 2, rel = wrap(p.aimYaw - s.heading - beam); if (Math.abs(rel) > GUN_LIMIT) return;
    const yaw = clamp(rel, -GUN_ARC, GUN_ARC) + beam, elev = clamp(p.aimPitch, ELEVATION.min, ELEVATION.max), sgn = side === 'port' ? -1 : 1, foe = p.bot ? .55 : SHIPS[s.cls].shot;
    let n = 0; LAYOUT[s.cls].guns.forEach((g, k) => { if (g.side === sgn) this.pending.push({ at: this.time + n++ * .055 + this.rng.next() * .05, ship: s.id, gun: k, yaw: yaw + this.rng.range(-.016, .016), elev: elev + this.rng.range(-.01, .01), ammo: s.ammo, power: foe, reach: p.bot ? 1 : SHIPS[s.cls].reach }); });
    s.reload[side] = s.reloadTime; s.calm = 0; s.grace = 0; if (s.ammo !== 'round') { s.cooldowns[s.ammo] = REFRESH[s.ammo]; s.ammo = 'round'; } // the special shot was all in that broadside
  }
  private power = new Map<number, number>();
  private stepGuns(dt: number) {
    for (const q of this.pending) {
      if (q.at > this.time) continue;
      const s = this.ships.get(q.ship); if (!s || s.sinking) continue;
      const g = LAYOUT[s.cls].guns[q.gun], [ox, oz] = toWorld(s.heading, g.x + g.side * .9, -g.z), yaw = s.heading + q.yaw, v = AMMO[q.ammo].speed * Math.sqrt(q.reach), h = Math.cos(q.elev) * v, id = this.id(), y = g.y + waveHeight(s.x, s.z, this.time) * .6;
      this.shots.push({ id, ship: s.id, ammo: q.ammo, x: s.x + ox, y, z: s.z + oz, vx: fwdX(yaw) * h + fwdX(s.heading) * s.speed, vy: Math.sin(q.elev) * v, vz: fwdZ(yaw) * h + fwdZ(s.heading) * s.speed, age: 0, torn: false });
      this.power.set(id, q.power); this.emit({ type: 'fire', ship: s.id, x: s.x + ox, y, z: s.z + oz, dx: fwdX(yaw), dz: fwdZ(yaw), ammo: q.ammo });
    }
    this.pending = this.pending.filter((q) => q.at > this.time);
    const SUB = 3, h = dt / SUB;
    this.shots = this.shots.filter((b) => {
      b.age += dt;
      for (let k = 0; k < SUB; k++) { b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.vy -= GRAVITY * h; if (this.strike(b)) { this.power.delete(b.id); return false; } }
      return b.age < 9 || (this.power.delete(b.id), false);
    });
  }
  private strike(b: Shot): boolean {
    const src = this.ships.get(b.ship), A = AMMO[b.ammo];
    for (const s of this.ships.values()) {
      if (s.id === b.ship || s.sinking > 3 || s.sheltered) continue;
      const L = LAYOUT[s.cls], dx = b.x - s.x, dz = b.z - s.z; if (dx * dx + dz * dz > L.length * L.length * .36) continue;
      if (src && src.role !== 'player' && s.role !== 'player') continue; // bots do not hurt each other
      const [st, f] = toLocal(s.heading, dx, dz), y = b.y - waveHeight(s.x, s.z, this.time) * .6, rail = deckAt(s.cls, f).y + 1.1;
      const mult = (this.power.get(b.id) ?? 1) * this.gunPower(src, s);
      if (y < rail && y > -1.2 && Math.abs(st) < hullHalf(s.cls, f)) { const d = A.hull * mult; this.damage(s, d, b.ship); s.rig = Math.max(0, s.rig - A.rig * .4 * mult * this.rigScale(s)); if (A.burn) s.burning = Math.min(9, s.burning + A.burn); this.emit({ type: 'hit', ship: s.id, by: b.ship, x: b.x, y: b.y, z: b.z, ammo: b.ammo, rig: false, dmg: d }); return true; }
      if (!b.torn && y >= rail + 1 && y < L.topY * .92 && Math.abs(f) < L.length * .4 && Math.abs(st) < L.beam * (1.05 - y / L.topY * .5)) {
        b.torn = true; s.rig = Math.max(0, s.rig - A.rig * mult * this.rigScale(s)); s.calm = 0; this.provoke(s, b.ship); this.emit({ type: 'hit', ship: s.id, by: b.ship, x: b.x, y: b.y, z: b.z, ammo: b.ammo, rig: true, dmg: A.rig * mult }); if (b.ammo === 'chain') return true;
      }
    }
    if (b.y < waveHeight(b.x, b.z, this.time)) { if (groundHeight(b.x, b.z) < 0) this.emit({ type: 'splash', x: b.x, z: b.z }); else this.emit({ type: 'thud', x: b.x, y: b.y, z: b.z }); return true; }
    if (b.y < 45 && islandAt(b.x, b.z) && groundHeight(b.x, b.z) > b.y) { this.emit({ type: 'thud', x: b.x, y: b.y, z: b.z }); return true; }
    return false;
  }
  private rigScale(s: ShipState) { return 1.6 / Math.sqrt(SHIPS[s.cls].mass); }
  private gunPower(src: ShipState | undefined, dst: ShipState) { if (!src) return 1; const m = this.perk(src); return (1 + BOOST.shot * this.level(src, 'shot')) * (m.close && Math.hypot(src.x - dst.x, src.z - dst.z) < 70 ? m.close : 1); }

  damage(s: ShipState, amount: number, by: number, quiet = false) {
    if (s.sinking || s.sheltered || s.struck) return;
    s.hull -= amount; if (!quiet) s.calm = 0;
    if (by) this.provoke(s, by); if (s.hull > 0) return;
    s.hull = 0; s.sinking = .001; s.burning = 0; s.grabbed = 0; const killer = this.ships.get(this.lastHit.get(s.id) ?? 0), kp = killer && this.players.get(killer.owner), victim = this.players.get(s.owner);
    this.emit({ type: 'sunk', ship: s.id, by: killer?.id ?? 0, name: s.livery.name });
    if (kp?.crew) { kp.progress.sunk++; this.award(kp.crew, 25 + SHIPS[s.cls].bounty / 8, s.livery.name + ' sunk'); if (s.role === 'boss') this.win(kp); }
    if (victim?.crew) {
      for (const q of this.hands(s)) { q.aboard = 0; q.island = null; q.down = 0; if (q.station === 'ashore' || q.station === 'swim') { q.station = 'deck'; q.px = q.pz = 0; } q.air = q.vy = 0; }
      const lost = Math.ceil(victim.progress.gold * .2); victim.progress.gold -= lost; if (this.match) this.spill(s, lost + prizeOf(s, !!this.match)); this.castAway(s); return;
    }
    this.spill(s, prizeOf(s, !!this.match));
  }
  private lastHit = new Map<number, number>();
  /** somebody has picked a fight with her. If it was a player, her captain remembers who. */
  private provoke(s: ShipState, by: number) { this.lastHit.set(s.id, by); const m = this.minds.get(s.owner); if (m && this.ships.get(by)?.role === 'player') { m.foe = by; m.angry = GRUDGE; } }

  private stepSea(dt: number) {
    this.mines = this.mines.filter((m) => {
      m.age += dt; if (m.age > 75) return false; if (m.age < 1.4) return true; const owner = this.ships.get(m.ship);
      let trip = false; for (const s of this.ships.values()) if (s.id !== m.ship && !s.sinking && !s.sheltered && (!owner || this.hostile(owner, s))) { const [st, f] = toLocal(s.heading, m.x - s.x, m.z - s.z); if (Math.abs(f) < LAYOUT[s.cls].length / 2 + 3 && Math.abs(st) < LAYOUT[s.cls].beam / 2 + 3) trip = true; }
      if (!trip) return true;
      this.emit({ type: 'boom', x: m.x, z: m.z });
      for (const s of this.ships.values()) { const d = Math.hypot(s.x - m.x, s.z - m.z) - LAYOUT[s.cls].length * .4; if (s.id !== m.ship && d < 14) { this.damage(s, 62, m.ship); s.burning = Math.min(9, s.burning + 3); } }
      return false;
    });
    this.crates = this.crates.filter((c) => {
      const t = this.prize(c.item);
      c.age += dt; if (c.age > (t ? RACE.adrift : 120)) { if (t) { t.at = 'island'; t.crew = ''; } return false; } if (c.age < 1) return true;
      for (const p of this.players.values()) { const s = this.ships.get(p.shipId); if (!p.crew || !s || s.sinking || s.owner !== p.id) continue; if (Math.hypot(s.x - c.x, s.z - c.z) < LAYOUT[s.cls].length * .5 + 6) { if (t) { p.progress.items.push(t.item); t.at = 'hold'; t.crew = p.crew; this.outfit(s); this.emit({ type: 'salvage', crew: p.crew, item: t.item }); return false; } const g = Math.round(c.gold * (CAPTAINS[p.captain].mods.gold ?? 1)); p.progress.gold += g; for (const q of this.hands(s)) this.emit({ type: 'loot', player: q.id, gold: g, x: c.x, z: c.z }); return false; } }
      return true;
    });
  }

  /** Fresh, detached, JSON-safe copy of everything a client needs. Drains the event queue. */
  snapshot(): Snapshot {
    const events = this.events; this.events = [];
    return structuredClone({ tick: this.tick, time: this.time, wind: this.wind, players: [...this.players.values()], ships: [...this.ships.values()], shots: this.shots, mines: this.mines, crates: this.crates, events, match: this.match });
  }
}
export { SAFE_RADIUS };
