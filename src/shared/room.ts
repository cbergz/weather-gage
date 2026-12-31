// One private game: who is in it, which ship they are on, what they say, and the race itself.
// Knows nothing about sockets or Cloudflare, so the tests can run a whole game in Node. The host calls connect() and tick().
import { CAPTAINS, CREW_COLOURS, RACE, SHIPS, TRAFFIC, cleanArm, fitOut } from './content.ts';
import { cleanKit, cleanLook } from './unlocks.ts';
import { Packer } from './wire.ts';
import type { Pack } from './wire.ts';
import { TICK, World, cleanLivery } from './world.ts';
import type { Action, CaptainId, CrewState, Livery, PlayerInput, Profile, ShipClassId, UpgradeId } from './types.ts';

export interface MemberInfo { id: string; name: string; captain: CaptainId; /** which of the six crews, or -1 while still choosing */ crew: number; mic: boolean; away: boolean; rank: number; ready: boolean }
/** gold and upgrades: how the captain means to start the race */
export interface CrewInfo { name: string; ship: ShipClassId; livery: Livery; skipper: string; gold: number; upgrades: Record<UpgradeId, number> }
export interface Results { winner: string; crews: CrewState[] }
export interface RoomInfo { code: string; phase: 'lobby' | 'sea'; host: string; /** computer ships, as a place in TRAFFIC */ traffic: number; kits: boolean; /** seconds until we cast off, once everyone is ready */ count: number; members: MemberInfo[]; crews: (CrewInfo | null)[]; results: Results | null }

export type RoomIn =
  | { t: 'join'; token: string; profile: Profile; rank?: number } | { t: 'profile'; profile: Profile; rank?: number } | { t: 'crew'; crew: number }
  | { t: 'options'; traffic: number; kits: boolean } | { t: 'ready'; on: boolean } | { t: 'leave' } | { t: 'kick'; id: string }
  | { t: 'input'; input: PlayerInput } | { t: 'act'; act: Action }
  | { t: 'chat'; to: 'all' | 'crew'; text: string } | { t: 'mic'; on: boolean } | { t: 'rtc'; to: string; data: unknown } | { t: 'ping'; at: number };
export type RoomOut =
  | { t: 'hello'; id: string } | { t: 'room'; room: RoomInfo } | { t: 's'; a: [number, number]; b: Pack }
  | { t: 'chat'; from: string; name: string; crew: number; to: 'all' | 'crew' | 'room'; text: string } | { t: 'rtc'; from: string; data: unknown } | { t: 'pong'; at: number } | { t: 'no'; why: string };

export interface Wire { send(text: string): void; close(): void }
interface Member extends MemberInfo { token: string; profile: Profile; wire: Wire | null; awayFor: number; /** when they joined their crew: the longest aboard is captain */ since: number; fresh: boolean; budget: number; talk: number }

const AWAY = 45, MAX_TEXT = 40000;
export const crewId = (k: number) => 'crew' + (k + 1);
/** no control characters, no invisible or direction-flipping ones, no walls of space */
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export class Room {
  members = new Map<string, Member>(); world?: World; phase: 'lobby' | 'sea' = 'lobby'; host = ''; traffic = 2; kits = true; results: Results | null = null;
  private n = 0; private packer = new Packer(); private acc = 0; private over = 0; private count = 0; private banned = new Set<string>(); private odd = false; code: string; private seed: number;
  constructor(code: string, seed = 1) { this.code = code; this.seed = seed; }
  /** nobody here, and nobody expected back in a moment */
  get empty() { return this.members.size === 0; }

  /** a socket has opened. Nothing happens until it says who it is. */
  connect(wire: Wire): { receive(text: string): void; close(): void } {
    let me: Member | undefined; const no = (why: string) => { wire.send(JSON.stringify({ t: 'no', why } satisfies RoomOut)); wire.close(); };
    return {
      receive: (text) => {
        if (typeof text !== 'string' || text.length > MAX_TEXT) return; let m: RoomIn; try { m = JSON.parse(text) as RoomIn; } catch { return; } if (!m || typeof m !== 'object') return;
        if (m.t === 'join') { if (!me) { const r = this.join(wire, m); if (typeof r === 'string') no(r); else me = r; } return; }
        if (!me || me.wire !== wire || --me.budget < 0) return;
        try { this.handle(me, m); } catch (e) { console.warn('bad message', m.t, e); }
      },
      close: () => { if (me && me.wire === wire) { me.wire = null; me.away = true; me.awayFor = 0; me.mic = false; this.idle(me); this.tell(); } },
    };
  }
  private join(wire: Wire, m: Extract<RoomIn, { t: 'join' }>): Member | string {
    const token = clean(m.token, 64); if (token.length < 8 || !m.profile) return 'That did not work. Reload the page and try again.'; if (this.banned.has(token)) return 'You were put ashore from this game.';
    let me = [...this.members.values()].find((x) => x.token === token);
    if (me) { const old = me.wire; me.wire = wire; old?.close(); } // back after a dropped connection, or in a second tab
    else {
      if (this.members.size >= RACE.players) return 'This game is full: ' + RACE.players + ' players aboard already.';
      // whoever starts the game has a crew to begin with. Everyone else is asked: join one, or start their own?
      me = { id: 'm' + ++this.n, token, wire, name: '', captain: 'aubrey', crew: this.members.size ? -1 : 0, since: this.n, mic: false, away: false, rank: 1, ready: false, awayFor: 0, fresh: true, budget: 60, talk: 5, profile: m.profile }; this.setProfile(me, m.profile, m.rank);
      const base = me.name; for (let k = 2; [...this.members.values()].some((x) => x.name === me!.name); k++) me.name = base.slice(0, 20) + ' ' + k;
      this.members.set(me.id, me); this.say(me.name + ' has come aboard');
    }
    me.away = false; me.fresh = true; me.budget = 60; if (!this.host) this.host = me.id; this.send(me, { t: 'hello', id: me.id }); this.tell(); return me;
  }
  /** everyone in a crew, captain first */
  private crew(k: number) { return [...this.members.values()].filter((m) => m.crew === k).sort((a, b) => a.since - b.since); }
  /** Join crew k, or start it if nobody is in it. -1 steps ashore to choose again. During a race you can come aboard, but not change ships. */
  private enrol(me: Member, k: number) {
    if (!(k >= -1 && k < RACE.crews) || k === me.crew) return; const there = k < 0 ? [] : this.crew(k), sea = this.phase === 'sea'; if (there.length >= RACE.crewMax || (sea && me.crew >= 0)) return;
    me.crew = k; me.since = ++this.n; me.ready = false;
    if (sea) { const w = this.world!, p = this.fair(me); if (there.length ? w.enlist(me.id, p, crewId(k)) : w.enter(this.entry(k))) me.fresh = true; else me.crew = -1; } this.tell();
  }
  private entry(k: number) { return { id: crewId(k), colour: CREW_COLOURS[k], hands: this.crew(k).map((m) => ({ id: m.id, profile: this.fair(m) })) }; }
  private setProfile(me: Member, p: Profile, rank?: number) {
    me.profile = { playerName: clean(p.playerName, 24), captain: p.captain in CAPTAINS ? p.captain : 'aubrey', ship: p.ship in SHIPS ? p.ship : 'brig', fit: fitOut(p.ship in SHIPS ? p.ship : 'brig', p.fit).upgrades, livery: p.livery ?? {}, assist: p.assist !== false, look: cleanLook(p.look), arm: cleanArm(p.arm), ...cleanKit(p) }; me.captain = me.profile.captain; me.rank = Math.max(1, Math.min(15, Math.floor(Number(rank) || me.rank))); if (!me.name) me.name = me.profile.playerName || CAPTAINS[me.captain].name;
  }
  /** the profile as this game allows it */
  private fair(me: Member): Profile { return { ...me.profile, playerName: me.name, ...(this.kits ? {} : { kit: '', fitting: '' }) }; }

  private handle(me: Member, m: RoomIn) {
    const w = this.world;
    switch (m.t) {
      case 'input': w?.setInput(me.id, m.input); break;
      case 'act': if (m.act && m.act.type !== 'spend' && !(m.act.type === 'refit' && !m.act.profile)) w?.act(me.id, m.act.type === 'refit' ? { type: 'refit', profile: { ...this.fair(me), ship: m.act.profile.ship in SHIPS ? m.act.profile.ship : 'brig', assist: !!m.act.profile.assist } } : m.act); break;
      case 'ping': this.send(me, { t: 'pong', at: Number(m.at) || 0 }); break;
      case 'chat': {
        const text = clean(m.text, 200), to = m.to === 'crew' ? 'crew' : 'all'; if (!text) break; if (me.talk < 1) { this.send(me, { t: 'chat', from: '', name: '', crew: -1, to: 'room', text: 'Steady on. Wait a moment before saying more.' }); break; } me.talk--;
        for (const x of this.members.values()) if (to === 'all' || x.crew === me.crew) this.send(x, { t: 'chat', from: me.id, name: me.name, crew: me.crew, to, text }); break;
      }
      case 'mic': me.mic = !!m.on; this.tell(); break;
      case 'rtc': { const x = this.members.get(String(m.to)); if (x && x !== me) this.send(x, { t: 'rtc', from: me.id, data: m.data }); break; }
      case 'profile': if ((this.phase === 'lobby' || me.crew < 0) && m.profile) { this.setProfile(me, m.profile, m.rank); me.ready = false; this.tell(); } break;
      case 'crew': this.enrol(me, Math.floor(Number(m.crew))); break;
      case 'options': if (me.id === this.host && this.phase === 'lobby') { this.traffic = Math.max(0, Math.min(TRAFFIC.length - 1, Math.floor(Number(m.traffic) || 0))); this.kits = !!m.kits; this.tell(); } break;
      case 'kick': { const x = this.members.get(String(m.id)); if (me.id !== this.host || !x || x === me) break; this.banned.add(x.token); this.send(x, { t: 'no', why: 'The host put you ashore.' }); x.wire?.close(); x.wire = null; this.remove(x); break; }
      case 'leave': { const w = me.wire; me.wire = null; this.remove(me); w?.close(); break; }
      case 'ready': if (this.phase === 'lobby' && me.crew >= 0 && me.ready !== !!m.on) { me.ready = !!m.on; this.tell(); } break;
    }
  }
  /** Cast off when everyone here is ready, after a short count. Anyone who changes their mind, joins or drops out stops it. */
  private muster(seconds: number) {
    if (!this.members.size || [...this.members.values()].some((m) => !m.ready || m.away)) { if (this.count) { this.count = 0; this.tell(); } return; }
    if (!this.count) { this.count = RACE.count; this.tell(); return; } const was = Math.ceil(this.count); this.count = Math.max(0, this.count - seconds);
    if (!this.count) this.start(); else if (Math.ceil(this.count) !== was) this.tell();
  }
  /** cast off */
  start() {
    const crews = Array.from({ length: RACE.crews }, (_, k) => this.entry(k)).filter((c) => c.hands.length); if (!crews.length) return;
    this.world = new World((this.seed = (this.seed * 16807 + 11) % 2147483647)); this.packer = new Packer(); this.over = 0; this.acc = 0; this.odd = false;
    this.world.traffic = TRAFFIC[this.traffic]; this.world.startRace(crews);
    for (const m of this.members.values()) { m.fresh = true; m.ready = false; if (m.away) this.idle(m); } this.phase = 'sea'; this.results = null; this.tell();
  }
  /** let go of the wheel so a shipmate can take it */
  private idle(m: Member) { const p = this.world?.players.get(m.id); if (!p) return; this.world!.inputs.set(m.id, { x: 0, y: 0, trim: 0, aimYaw: p.aimYaw, aimPitch: 0, fire: false, shoot: false, run: false, jump: false }); if (p.station !== 'ashore' && !p.aboard) this.world!.act(m.id, { type: 'station', to: 'deck' }); }
  private remove(m: Member) { this.members.delete(m.id); this.world?.leave(m.id); if (this.host === m.id) this.host = ([...this.members.values()].find((x) => !x.away) ?? [...this.members.values()][0])?.id ?? ''; this.say(m.name + ' has gone ashore'); if (this.empty) { this.world = undefined; this.phase = 'lobby'; } this.tell(); }

  /** advance by real seconds */
  tick(seconds: number) {
    for (const m of [...this.members.values()]) { m.budget = Math.min(120, m.budget + seconds * 60); m.talk = Math.min(5, m.talk + seconds * .8); if (m.away && (m.awayFor += seconds) > (this.phase === 'sea' ? AWAY : 12)) this.remove(m); }
    if (this.phase === 'lobby') return this.muster(seconds); const w = this.world; if (!w) return; this.acc = Math.min(this.acc + seconds, .3);
    while (this.acc >= TICK) { this.acc -= TICK; w.step(TICK); if ((this.odd = !this.odd)) this.broadcast(w); }
    if (w.match?.winner && (this.over += seconds) > 9) { this.results = { winner: w.match.winner, crews: structuredClone(w.match.crews) }; this.world = undefined; this.phase = 'lobby'; this.tell(); }
  }
  private broadcast(w: World) {
    const s = w.snapshot(), pack = JSON.stringify(this.packer.next(s)); let whole = '';
    for (const m of this.members.values()) { if (!m.wire || !w.players.has(m.id)) continue; if (m.fresh) { whole ||= JSON.stringify(Packer.whole(s)); m.fresh = false; this.snap(m, w, whole); } else this.snap(m, w, pack); }
  }
  private snap(m: Member, w: World, body: string) { const [seq, age] = w.ack(m.id); this.push(m, '{"t":"s","a":[' + seq + ',' + age.toFixed(3) + '],"b":' + body + '}'); }
  private push(m: Member, text: string) { try { m.wire?.send(text); } catch { /* the close event will follow */ } }
  private send(m: Member, o: RoomOut) { this.push(m, JSON.stringify(o)); }
  private say(text: string) { for (const m of this.members.values()) this.send(m, { t: 'chat', from: '', name: '', crew: -1, to: 'room', text }); }
  info(): RoomInfo {
    const members = [...this.members.values()], crews = Array.from({ length: RACE.crews }, (_, k) => { const s = this.crew(k)[0]; if (!s) return null; const livery = cleanLivery(s.profile.livery, s.profile.captain); return { name: livery.name, ship: s.profile.ship, livery, skipper: s.id, ...fitOut(s.profile.ship, s.profile.fit) }; });
    return { code: this.code, phase: this.phase, host: this.host, traffic: this.traffic, kits: this.kits, count: Math.ceil(this.count), results: this.results, crews, members: members.map(({ id, name, captain, crew, mic, away, rank, ready }) => ({ id, name, captain, crew, mic, away, rank, ready })) };
  }
  private tell() { const o: RoomOut = { t: 'room', room: this.info() }; for (const m of this.members.values()) this.send(m, o); }
}
