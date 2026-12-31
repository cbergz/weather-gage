// All the tunable game content in one place.
import shipLayouts from './data/ships.json' with { type: 'json' };
import type { AmmoId, ArmId, CaptainId, IslandId, ItemId, Livery, Progress, Role, ShipClassId, UpgradeId } from './types.ts';

export interface ShipLayout {
  length: number; beam: number; draught: number; deckY: number; topY: number; railY: number;
  guns: { side: number; x: number; y: number; z: number }[]; deck: number[][]; masts: { f: number; r: number }[];
  helm: { f: number; y: number }; gunStation: { f: number; x: number; y: number }; breaks: number[];
  nameplate: { y: number; z: number; w: number }; flags: number[][]; lanterns: number[][]; ensign: number[]; figurehead: number[]; bow: number;
}
/** Measured from the Blender models by blender/ships.py */
export const LAYOUT = shipLayouts as unknown as Record<ShipClassId, ShipLayout>;

const deg = Math.PI / 180;
export interface ShipClass { name: string; blurb: string; hull: number; /** metres a second; the knots on show are .82 of this: 14, 13, 12 and 10 */ speed: number; /** how hard each of a player's guns hits, against a cutter's, and how many times as far it carries. The computer's guns are all alike */ shot: number; reach: number; turn: number; tau: number; closest: number; /** the least push her sails give when a hand steers and the crew trims, even straight into the wind */ beat: number; reload: number; mass: number; bounty: number }
export const SHIPS: Record<ShipClassId, ShipClass> = {
  cutter:  { name: 'Cutter',     blurb: 'One mast and a bad attitude. Nimble, quick, and sails closer to the wind than anything afloat.', hull: 125, speed: 17.1, shot: 1, reach: 1, turn: .775, tau: 3.4, closest: 36 * deg, beat: .32, reload: 3.4, mass: 1,  bounty: 70 },
  brig:    { name: 'Brig',       blurb: 'Two masts, five guns a side. The all-rounder: fast enough to chase, stout enough to stay.',         hull: 210, speed: 15.9, shot: 1.3, reach: 1.2, turn: .49, tau: 4.6, closest: 37 * deg, beat: .35, reload: 3.9, mass: 2.4, bounty: 130 },
  frigate: { name: 'Frigate',    blurb: 'Three masts, eight guns a side. The cruiser every young captain dreams of.',                       hull: 350, speed: 14.6, shot: 1.6, reach: 1.4, turn: .325, tau: 6.2, closest: 38 * deg, beat: .38, reload: 4.6, mass: 5,  bounty: 260 },
  manowar: { name: "Man-o'-War", blurb: 'Two gun decks, fourteen guns a side. Turns like a cathedral and hits like one too.',               hull: 580, speed: 12.2, shot: 2, reach: 1.6, turn: .18, tau: 8.5, closest: 40 * deg, beat: .42, reload: 5.7, mass: 11, bounty: 520 },
};

export interface Perk { reload?: number; close?: number; hull?: number; turn?: number; closest?: number; gold?: number; terror?: number; speed?: number }
export interface Captain { name: string; title: string; side: 'navy' | 'pirate'; perkName: string; perk: string; mods: Perk; quote: string }
export const CAPTAINS: Record<CaptainId, Captain> = {
  nelson:     { name: 'Lord Nelson',     title: 'Vice-Admiral of the White', side: 'navy',   perkName: 'Engage the Enemy More Closely', perk: '+30% broadside damage inside 70 metres.', mods: { close: 1.3 }, quote: 'England expects that every man will do his duty.' },
  blackbeard: { name: 'Blackbeard',      title: "Terror of the Carolinas",   side: 'pirate', perkName: 'Smoke and Brimstone',           perk: 'Enemy crews within 130 metres reload 30% slower.', mods: { terror: 1.3 }, quote: 'Lit fuses in the beard. Subtle, it was not.' },
  aubrey:     { name: 'Jack Aubrey',     title: 'Post-Captain, Royal Navy',  side: 'navy',   perkName: 'Gunnery Drill',                 perk: 'Your guns reload 22% faster.', mods: { reload: .78 }, quote: 'Three broadsides in five minutes, or no grog.' },
  bonny:      { name: 'Anne Bonny',      title: 'Scourge of the Bahamas',    side: 'pirate', perkName: 'Cutthroat Prices',              perk: '+40% gold from every prize and crate.', mods: { gold: 1.4 }, quote: 'Fight like you mean it or get below.' },
  zheng:      { name: 'Zheng Yi Sao',    title: 'Queen of the Red Flag Fleet', side: 'pirate', perkName: 'Iron Discipline',             perk: '+25% hull strength.', mods: { hull: 1.25 }, quote: 'Eighteen hundred junks. One set of rules. Mine.' },
  omalley:    { name: "Grace O'Malley",  title: 'Sea Queen of Connacht',     side: 'pirate', perkName: 'Born to the Sea',               perk: 'Turns 20% quicker, sails 8° closer to the wind.', mods: { turn: 1.2, closest: -8 * deg, speed: 1.03 }, quote: 'I bow to no crown but the crest of a wave.' },
};

/** port: you can upgrade, change ships and pay for repairs there. */
export interface IslandDef { name: string; x: number; z: number; item: ItemId | null; port?: boolean; blurb: string }
/** World map: x = east, z = south. Terrain shapes come from data/islands.json */
export const ISLANDS: Record<IslandId, IslandDef> = {
  meridian:  { name: 'Port Meridian',    x: 0,    z: 480,  item: null, port: true, blurb: 'Home harbour. Treasure counts once it is ashore here.' },
  zephyr:    { name: 'Zephyr Atoll',     x: -570, z: 250,  item: 'horn',   blurb: 'A ring of white sand around a shell that hums.' },
  calavera:  { name: 'Calavera Cay',     x: -470, z: -330, item: 'chain',  blurb: 'The skull was here before the pirates were.' },
  sable:     { name: 'Fort Sable',       x: 40,   z: -170, item: 'keg',    blurb: 'An abandoned fort. The powder magazine is not empty.' },
  ember:     { name: 'Ember Isle',       x: 590,  z: -430, item: 'heated', blurb: 'The mountain forges the shot for you.' },
  frostfang: { name: 'Frostfang',        x: -40,  z: -800, item: 'ram',    blurb: 'Follow the whale ribs up into the ice.' },
  kraken:    { name: "Kraken's Hollow",  x: 660,  z: 200,  item: 'bell',   blurb: 'Do not ring it by accident.' },
  careen:    { name: 'Careen Cay',       x: -850, z: -60,  item: null, port: true, blurb: 'They haul her over on the sand and copper her while you wait.' },
  lantern:   { name: 'Lantern Rock',     x: 330,  z: -790, item: null, port: true, blurb: 'A light, a foundry, and more cannon than people.' },
  heron:     { name: 'Heron Stilts',     x: 930,  z: -110, item: null, port: true, blurb: 'A town on legs. The best sailmakers on the chart.' },
};
export const WORLD_RADIUS = 1120;
export const SAFE_RADIUS = 270; // hostile ships keep clear of Port Meridian
export const PORT_RADIUS = 180; // and, not so widely, of the refitting ports
export const PORTS = (Object.keys(ISLANDS) as IslandId[]).filter((k) => ISLANDS[k].port);

export const ITEMS: Record<ItemId, { name: string; kind: string; text: string; key: string }> = {
  chain:  { name: 'Chain Shot',        kind: 'Ammunition', text: 'Two balls and a length of chain. Shreds sails and leaves them wallowing. One broadside at a time.', key: '2' },
  heated: { name: 'Heated Shot',       kind: 'Ammunition', text: 'Glowing iron from the volcano forge. Sets ships ablaze. One broadside at a time.', key: '3' },
  horn:   { name: 'Horn of Zephyrs',   kind: 'Tool',       text: 'Calls a private gale: 14 seconds of flying speed whatever the wind.', key: 'Z' },
  keg:    { name: 'Powder Kegs',       kind: 'Tool',       text: 'Roll a spiked keg off the stern. Let them follow you.', key: 'X' },
  bell:   { name: 'Kraken Bell',       kind: 'Tool',       text: 'Summons something large to hold and crush the nearest enemy.', key: 'C' },
  ram:    { name: 'Narwhal Ram',       kind: 'Ship part',  text: 'A frozen tusk for your bow. Triple ramming damage, and you barely feel it.', key: 'always on' },
};
export const AMMO: Record<AmmoId, { name: string; hull: number; rig: number; burn: number; speed: number }> = {
  round:  { name: 'Round Shot',  hull: 10, rig: 2.5, burn: 0, speed: 78 },
  chain:  { name: 'Chain Shot',  hull: 3,  rig: 11,  burn: 0, speed: 66 },
  heated: { name: 'Heated Shot', hull: 7.5, rig: 3,  burn: 1.6, speed: 74 },
};
/** seconds after a wound before a captain starts to get better, and health a second from then on */
export const HEAL = { wait: 20, rate: 9 };
export const GRAVITY = 15;
export const ELEVATION = { min: -6 * deg, max: 20 * deg };
export const GUN_ARC = 34 * deg; // either side of the beam
/** Seconds before a treasure's power can be used again. Special shot is good for one broadside at a time, the ram for one good blow. */
export const REFRESH: Record<ItemId, number> = { chain: 30, heated: 30, horn: 42, keg: 30, bell: 48, ram: 30 };
/** The pump barely keeps up, and leaves the last of the damage to a port, which wants gold for each point of hull and some seconds without a shot. splice: rigging mended at the pump, per second. */
export const MEND = { pump: .002, splice: .75, most: .75, price: .5, quiet: 10 };
export const repairCost = (s: { hull: number; hullMax: number }) => Math.round(Math.max(0, s.hullMax - s.hull) * MEND.price);

/** Hand weapons only work on foot, on a deck or ashore: never at the wheel or the guns. */
/** What a captain carries beside the cutlass. damage falls to far over the range; head: how much more a shot to the head does, never enough to fell anybody in good health at once. */
export const ARMS: Record<ArmId, { name: string; text: string; damage: number; far: number; near: number; range: number; reload: number; head: number }> = {
  pistol: { name: 'Pistol', text: 'Hits hardest up close. The one for boarding.', damage: 60, far: 20, near: 6, range: 30, reload: 7, head: 1 },
  rifle:  { name: 'Sniper Rifle', text: 'Variable 4×–12× scope. Use the wheel to zoom in on distant captains.', damage: 50, far: 50, near: 6, range: 250, reload: 6, head: 1.7 },
};
export const reloadSeconds = (arm: ArmId, kit?: string) => ARMS[arm].reload * (kit === 'flask' ? .8 : 1);
export const cleanArm = (a: unknown): ArmId => (a === 'rifle' ? 'rifle' : 'pistol');
export const CUTLASS = { damage: 24, reach: 2.5, arc: 65 * deg, time: .62, strike: .18 };
export const SHOULDER = .9;     // the camera and the gun both look past the right shoulder
export const BOARD_GAP = 10;    // metres between hulls you can swing across
export const BOARD_SPEED = 9;   // fastest difference in speed the grapnels will hold
/** how much fight a captain has in them; players have 100 */
export const captainHp = (role: Role, cls: ShipClassId) => (role === 'boss' ? 300 : role === 'merchant' ? 90 : { cutter: 90, brig: 110, frigate: 135, manowar: 165 }[cls]);

/** Where the bilge pump stands on each deck (metres forward of midships). Pumping is a post of its own. */
export const PUMP: Record<ShipClassId, number> = { cutter: 3.2, brig: -1.4, frigate: -6.7, manowar: -7.2 };
/** hands wanted at each post */
export const POSTS = { helm: 1, guns: 2, pump: 2, deck: 99 } as const;

/** The treasure race */
export const RACE = { goal: 3, minutes: 20, /** what the first, second and third level of any upgrade costs in a race */ fit: [80, 180, 340], bossAt: 3 * 60, bossWorth: 1, /** seconds a ship has to lie at a pier to unload treasure */ bankTime: 8, /** how many treasures are in play at once */ treasures: 1, /** seconds before the first are sighted, and between one being banked and the one that replaces it */ first: [45, 60], gap: [30, 45], /** whoever opens the chest has this long to walk back to a ship nobody may touch, and a start of this many seconds once aboard */ shore: 45, start: 6, /** a ship carrying treasure sails at this share of her speed: one to two knots slower, whatever she is */ laden: .86, /** this many ports take each treasure, the farthest from it there are. Nobody is told which until somebody has it aboard, and then everybody is: too many to lie in wait at */ drops: 2, /** seconds before a lost crew has a new ship: long enough for whoever sank them to get away */ lost: 20, /** a computer ship carries this many times her usual bounty in a race, and a player's ship this many */ loot: 2, prize: 1.5, /** and this much of what a crew has won goes into each player's own purse at the end */ share: .25, crewMax: 4, crews: 6, players: 8, startGold: 1000, grace: 12, wary: 30, adrift: 90, /** seconds at the start when no gun will fire */ truce: 15, /** seconds between everyone being ready and casting off */ count: 3 };
/** how many pirates, and how many merchants, share the sea with a race */
export const TRAFFIC = [0, 2, 4, 6];
/** seconds before a lost ship is replaced when sailing alone, and before a fallen hand is back on their feet while shipmates still hold the deck */
export const LOST = 5, FELLED = 10;
export const CREW_COLOURS = ['#e8644c', '#58b4e8', '#e9b949', '#79c98c', '#ab8bea', '#f29cc4'];
/** Everyone starts with the same gold: enough for any hull, and nobody can afford to finish her. A big one leaves little for upgrades. A ship trades in for what she cost. */
export const HULL_PRICE: Record<ShipClassId, number> = { cutter: 0, brig: 350, frigate: 600, manowar: 800 };

/** what one level does */
export const BOOST = { copper: .06, oak: .22, drill: .13, shot: .18 };
export const UPGRADES: Record<UpgradeId, { name: string; text: string; cost: number[] }> = {
  copper: { name: 'Copper Sheathing', text: '+6% speed per level', cost: [120, 260, 480] },
  oak:    { name: 'Seasoned Oak',     text: '+22% hull per level', cost: [120, 260, 480] },
  drill:  { name: 'Gun Drill',        text: '-13% reload per level', cost: [150, 300, 540] },
  shot:   { name: 'Heavier Shot',     text: '+18% damage per level', cost: [150, 300, 540] },
};

/** what the next level costs, or undefined when there is none */
export const refitCost = (u: UpgradeId, level: number, race: boolean): number | undefined => { return race ? RACE.fit[level] : UPGRADES[u].cost[level]; };
/** all the gold sunk into a ship: hull and upgrades */
export const shipWorth = (cls: ShipClassId, up: Record<UpgradeId, number>, race: boolean) => { let n = HULL_PRICE[cls]; for (const u of Object.keys(UPGRADES) as UpgradeId[]) for (let k = 0; k < up[u]; k++) n += refitCost(u, k, race) ?? 0; return n; };
/** the gold a ship leaves behind when she is beaten: the bigger she was, the more. A player's also spills a fifth of what is in the chest. */
export const prizeOf = (s: { role: Role | 'player'; cls: ShipClassId }, race: boolean) => Math.round(SHIPS[s.cls].bounty * (s.role === 'merchant' ? 1.7 : 1) * (race ? (s.role === 'player' ? RACE.prize : RACE.loot) : 1));
/** as much of a list of upgrades as the starting gold will cover beside the hull, cheapest first */
export function fitOut(cls: ShipClassId, fit?: Partial<Record<UpgradeId, number>>): { gold: number; upgrades: Record<UpgradeId, number> } {
  let gold = RACE.startGold - HULL_PRICE[cls]; const upgrades = { copper: 0, oak: 0, drill: 0, shot: 0 }, want = (u: UpgradeId) => Math.min(UPGRADES[u].cost.length, Math.max(0, Math.floor(Number(fit?.[u]) || 0)));
  for (;;) { let best: UpgradeId | undefined, c = gold + 1; for (const u of Object.keys(UPGRADES) as UpgradeId[]) if (upgrades[u] < want(u)) { const k = refitCost(u, upgrades[u], true)!; if (k < c) { c = k; best = u; } } if (!best) return { gold, upgrades }; gold -= c; upgrades[best]++; }
}

export const EMBLEMS = ['none', 'skull', 'crown', 'anchor', 'kraken', 'cross', 'sun', 'rose'] as const;
export const FLAGS = ['ensign', 'jolly', 'redflag', 'tricolour', 'merchant', 'gael'] as const;
export const FIGUREHEADS = ['none', 'lion', 'mermaid', 'dragon', 'skull', 'octopus', 'phoenix'] as const;

export const DEFAULT_LIVERY: Record<CaptainId, Livery> = {
  nelson:     { name: 'Victory',              hull: '#2a2522', stripe: '#e0b04a', sail: '#f2e8d0', emblem: 'none',   flag: 'ensign',  figurehead: 'lion' },
  blackbeard: { name: "Queen Anne's Revenge", hull: '#3a2a22', stripe: '#7d1620', sail: '#2c2a2e', emblem: 'skull',  flag: 'jolly',   figurehead: 'skull' },
  aubrey:     { name: 'Surprise',             hull: '#4a2f1d', stripe: '#e6c36a', sail: '#f5ecd6', emblem: 'none',   flag: 'ensign',  figurehead: 'mermaid' },
  bonny:      { name: 'Revenge',              hull: '#5a3a24', stripe: '#2f6b4a', sail: '#e9dcc0', emblem: 'rose',   flag: 'jolly',   figurehead: 'mermaid' },
  zheng:      { name: 'Red Banner',           hull: '#5b1d1a', stripe: '#e0a83c', sail: '#c8402f', emblem: 'sun',    flag: 'redflag', figurehead: 'dragon' },
  omalley:    { name: 'Clew Bay',             hull: '#4b3a2a', stripe: '#1f7f86', sail: '#dfe7d6', emblem: 'anchor', flag: 'gael',    figurehead: 'dragon' },
};
export const newProgress = (): Progress => ({ gold: 0, items: [], upgrades: { copper: 0, oak: 0, drill: 0, shot: 0 }, sunk: 0, taken: 0, mended: 0, victory: false });
