// Plain, JSON-safe data only: everything here can cross a network socket.
export type ShipClassId = 'cutter' | 'brig' | 'frigate' | 'manowar';
export type CaptainId = 'nelson' | 'blackbeard' | 'aubrey' | 'bonny' | 'zheng' | 'omalley';
export type IslandId = 'meridian' | 'ember' | 'calavera' | 'zephyr' | 'frostfang' | 'kraken' | 'sable' | 'careen' | 'lantern' | 'heron';
export type AmmoId = 'round' | 'chain' | 'heated';
export type ToolId = 'horn' | 'keg' | 'bell';
export type ItemId = 'chain' | 'heated' | 'horn' | 'keg' | 'bell' | 'ram';
/** the gun a captain carries on foot */
export type ArmId = 'pistol' | 'rifle';
export type UpgradeId = 'copper' | 'oak' | 'drill' | 'shot';
/** Where a player is. A player holds exactly one post: this is what makes steering and firing exclusive. */
export type Station = 'helm' | 'guns' | 'pump' | 'deck' | 'ashore' | 'swim';
export type Side = 'port' | 'starboard';
export type Role = 'raider' | 'guard' | 'merchant' | 'boss';

export interface Livery { name: string; hull: string; stripe: string; sail: string; emblem: string; flag: string; figurehead: string; pattern?: string; smoke?: string; light?: string }
/** What a captain wears. Ids come from unlocks.ts; '' is what they were born with. */
export interface Look { hat: string; coat: string; blade: string; pet: string }
export interface Profile { playerName: string; captain: CaptainId; ship: ShipClassId; livery: Livery; assist: boolean; look?: Look; arm?: ArmId; kit?: string; fitting?: string; /** upgrades to buy with the starting gold before a race */ fit?: Partial<Record<UpgradeId, number>> }
export interface Progress { gold: number; /** spent on repairs so far, so that it can still count as won */ mended?: number; items: ItemId[]; upgrades: Record<UpgradeId, number>; sunk: number; taken: number; victory: boolean }

/** Held controls, resent whenever they change. Meaning depends on the player's station. */
export interface PlayerInput {
  x: number;        // -1..1  helm: rudder, deck/ashore: strafe
  y: number;        // -1..1  helm: strike/make sail, deck/ashore: walk
  trim: number;     // -1..1  helm, manual sailing: haul the yards round
  aimYaw: number;   // compass radians, where the camera looks
  aimPitch: number; // radians above the horizon
  fire: boolean;    // guns: the broadside. on foot: the cutlass
  shoot: boolean;   // on foot only: the pistol or rifle
  run: boolean; jump: boolean;
  /** on foot with a rifle: eye to the telescope, so others see it levelled */ scope?: boolean;
  /** online only: number of this message, and the game time the player was looking at when they sent it */
  seq?: number; seen?: number;
}

export type Action =
  | { type: 'station'; to: 'helm' | 'guns' | 'pump' | 'deck' }
  | { type: 'use' } | { type: 'grapple' } | { type: 'anchor' } | { type: 'recall' }
  | { type: 'assist'; on: boolean }
  | { type: 'ammo'; ammo: AmmoId } | { type: 'tool'; tool: ToolId }
  | { type: 'buy'; id: UpgradeId } | { type: 'repair' } | { type: 'refit'; profile: Profile } | { type: 'spend'; gold: number };

export interface PlayerState {
  id: string; name: string; captain: CaptainId; shipId: number; bot: boolean;
  /** Who they sail with. Shipmates share one ship and one Progress. '' for the ships that belong to the sea: raiders, guards, merchants, the Dutchman. */
  crew: string; look: Look; arm: ArmId; kit: string;
  station: Station; busy: number;
  /** Mainmast travel. A jump stays aloft until it reaches a landing surface. */
  aloft: '' | 'up' | 'down' | 'nest' | 'jump';
  /** Input direction that leads up while the player holds the same stride. */
  climbAxis: number;
  /** deck: ship-local starboard / forward / height. ashore and swimming: world x / z / height. air: seconds since jumping, vy: rising speed */
  px: number; pz: number; py: number; yaw: number; moving: number; air: number; vy: number;
  /** Velocity from a running leap, in world axes relative to the moving deck. */
  airX?: number; airZ?: number;
  aimYaw: number; aimPitch: number; island: IslandId | null;
  progress: Progress; respawn: number;
  /** id of someone else's ship when standing on her deck, otherwise 0. px/pz are then local to that ship. */
  aboard: number;
  /** hand to hand. Timers are seconds: pistol counts down until the pistol or rifle is loaded, swing and shot are the strokes in progress, down is time spent on the planks */
  hp: number; hpMax: number; hurt: number; pistol: number; swing: number; shot: number; aiming: boolean; down: number; /** the treasure they have on them, fresh from its chest and not yet aboard, or '' */ loot: ItemId | '';
}

export interface ShipState {
  id: number; /** her skipper */ owner: string; crew: string; fitting: string; cls: ShipClassId; livery: Livery; role: Role | 'player';
  x: number; z: number; heading: number; speed: number; turn: number;
  /** Sideways velocity in metres per second, positive to starboard. */
  sway: number;
  rudder: number; sail: number; sailTarget: number; brace: number; trim: number; drive: number; assist: boolean;
  hull: number; hullMax: number; rig: number; burning: number; anchored: boolean; sheltered: boolean;
  reload: { port: number; starboard: number }; reloadTime: number; ammo: AmmoId;
  /** seconds until each power can be used again */ cooldowns: Record<ItemId, number>; blessed: number; grabbed: number; ram: boolean; sinking: number; calm: number;
  /** id of the ship we are hooked on to, or 0 */ grappled: number; /** seconds the grapnels we threw will hold with nobody across */ hooked: number;
  /** Host time when the crew can throw the lines again. */ grapnelsReadyAt?: number;
  /** seconds since her captain was beaten, or 0 */ struck: number;
  /** seconds: safe after launching, unloading treasure at home, and too alert to be boarded again */ grace: number; banking: number; wary: number;
}
export interface Shot { id: number; gunner?: string; ship: number; ammo: AmmoId; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; torn: boolean }
export interface Mine { id: number; ship: number; x: number; z: number; age: number }
export interface Crate { id: number; x: number; z: number; gold: number; age: number; item?: ItemId }
export interface CrewState { id: string; name: string; colour: string; skipper: string; ship: number; score: number; bank: ItemId[]; gold: number; gone: boolean }
/** a treasure in play: in its chest, in somebody's hold, or adrift */
export interface TreasureState { item: ItemId; island: IslandId; at: 'island' | 'hold' | 'sea'; crew: string; /** ports that will take it */ ports: IslandId[] }
/** The treasure race. Absent when sailing alone. */
export interface MatchState { left: number; /** seconds until the guns are unlocked */ truce: number; goal: number; crews: CrewState[]; /** those in play, never two of a kind. Fewer than usual between one being banked and the next being sighted */ treasures: TreasureState[]; boss: boolean; winner: string }
export interface Wind { from: number; strength: number }

export type GameEvent =
  | { type: 'fire'; ship: number; x: number; y: number; z: number; dx: number; dz: number; ammo: AmmoId }
  | { type: 'splash'; x: number; z: number; high?: boolean } | { type: 'thud'; x: number; y: number; z: number }
  | { type: 'hit'; ship: number; by: number; x: number; y: number; z: number; ammo: AmmoId; rig: boolean; dmg: number }
  | { type: 'boom'; x: number; z: number } | { type: 'ram'; a: number; b: number; x: number; z: number; force: number }
  | { type: 'aground'; ship: number } | { type: 'sunk'; ship: number; by: number; name: string }
  | { type: 'loot'; player: string; gold: number; x: number; z: number }
  | { type: 'sighted'; item: ItemId; island: IslandId }
  | { type: 'stowed'; player: string; crew: string } | { type: 'dropped'; player: string; name: string; item: ItemId; island: IslandId }
  | { type: 'treasure'; player: string; crew: string; item: ItemId; island: IslandId }
  | { type: 'banked'; crew: string; items: ItemId[]; score: number } | { type: 'plunder'; crew: string; from: string; items: ItemId[]; gold: number }
  | { type: 'salvage'; crew: string; item: ItemId } | { type: 'adrift'; crew: string; items: ItemId[] } | { type: 'dutchman'; crew: string }
  | { type: 'xp'; player: string; amount: number; why: string } | { type: 'over'; winner: string; pay: { player: string; gold: number; xp: number }[] }
  | { type: 'tool'; ship: number; tool: ToolId } | { type: 'boss' } | { type: 'victory'; player: string }
  | { type: 'slash'; player: string } | { type: 'clash'; x: number; y: number; z: number }
  | { type: 'pistol'; player: string; arm: ArmId; x: number; y: number; z: number; dx: number; dy: number; dz: number; range: number }
  | { type: 'landing'; player: string; dmg: number; x: number; z: number }
  | { type: 'wound'; player: string; by: string; x: number; y: number; z: number; dmg: number; gun: boolean; head?: boolean }
  | { type: 'grappled'; ship: number; by: number } | { type: 'overboard'; player: string; high?: boolean }
  | { type: 'boarded'; player: string; ship: number } | { type: 'down'; player: string; by: string }
  | { type: 'taken'; ship: number; player: string; captain: string; name: string; gold: number } | { type: 'challenge'; player: string; captain: string; island: IslandId }
  | { type: 'note'; player: string; text: string } | { type: 'respawn'; player: string };

export interface Snapshot { tick: number; time: number; wind: Wind; players: PlayerState[]; ships: ShipState[]; shots: Shot[]; mines: Mine[]; crates: Crate[]; events: GameEvent[]; match: MatchState | null }

export type ClientMsg = { t: 'join'; profile: Profile; progress?: Progress } | { t: 'input'; input: PlayerInput } | { t: 'act'; act: Action };
export type ServerMsg = { t: 'welcome'; id: string } | { t: 'snap'; s: Snapshot };
