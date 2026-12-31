import { GameServer } from '../shared/server.ts';
import { lerp, wrap } from '../shared/math.ts';
import type { MemberInfo, RoomIn, RoomInfo, RoomOut } from '../shared/room.ts';
import type { ClientMsg, GameEvent, PlayerInput, PlayerState, Profile, ServerMsg, ShipState, Snapshot } from '../shared/types.ts';
import { Unpacker } from '../shared/wire.ts';
import { TICK } from '../shared/world.ts';
import { haul, onLadder, touchdown, walk } from '../shared/feet.ts';
import type { Boots } from '../shared/feet.ts';

const onFoot = (p: PlayerState) => (p.station === 'deck' || p.station === 'ashore' || p.station === 'swim') && p.down <= 0 && p.respawn <= 0;
/** which deck, beach or sea these boots are measured from */
const frameOf = (p: Boots) => [p.station, p.aboard, p.shipId, p.island, onLadder(p) ? 'ladder' : p.aloft].join();

/** The only thing the client knows about the game host */
export interface Link { online: boolean; readonly remainder?: number; send(m: ClientMsg): void; onMessage(cb: (m: ServerMsg, ack?: [number, number]) => void): void; /** local: run the simulation. online: keep the line warm */ pump(dt: number): void; close(): void }

export class LocalLink implements Link {
  online = false; server = new GameServer(Math.floor(Math.random() * 1e6)); private cb: (m: ServerMsg) => void = () => {}; private conn = this.server.attach((m) => this.cb(m));
  send(m: ClientMsg) { this.conn.receive(m); }
  onMessage(cb: (m: ServerMsg) => void) { this.cb = cb; }
  get remainder() { return this.server.remainder; }
  pump(dt: number) { this.server.tick(dt); }
  close() { this.conn.close(); }
}

type Chat = Extract<RoomOut, { t: 'chat' }>;
/** One seat in an online game. Reconnects by itself; the seat is kept for 45 seconds. */
export class Online implements Link {
  online = true; id = ''; room?: RoomInfo; lost = false; ping = 0;
  onRoom: (r: RoomInfo) => void = () => {}; onChat: (c: Chat) => void = () => {}; onRtc: (from: string, data: unknown) => void = () => {}; onIce: (servers: RTCIceServer[]) => void = () => {}; onEnd: (why: string) => void = () => {};
  private ws?: WebSocket; private cb: (m: ServerMsg, ack?: [number, number]) => void = () => {}; private rx = new Unpacker(); private tries = 0; private done = false; private beat = 0; private timer = 0; code: string; private seat: string; private who: () => { profile: Profile; rank: number };
  constructor(code: string, who: () => { profile: Profile; rank: number }) {
    this.code = code; this.who = who; let seat = ''; try { seat = sessionStorage.getItem('weather-gage:seat') ?? ''; } catch { /* private window */ } if (!seat) { seat = crypto.randomUUID(); try { sessionStorage.setItem('weather-gage:seat', seat); } catch { /* lasts until reload */ } } this.seat = seat; this.connect();
  }
  private connect() {
    const ws = (this.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/games/' + this.code));
    ws.onopen = () => this.tell({ t: 'join', token: this.seat, ...this.who() });
    ws.onmessage = (e) => { if (ws === this.ws) this.hear(JSON.parse(String(e.data)) as RoomOut | { t: 'ice'; servers: RTCIceServer[] }); };
    ws.onclose = () => { if (this.done || ws !== this.ws) return; if (++this.tries > 8) { this.finish(this.id ? 'The connection was lost and could not be mended.' : 'Could not reach the game. Check your connection and try again.'); return; } this.lost = true; this.timer = window.setTimeout(() => this.connect(), Math.min(6000, 400 * 2 ** (this.tries - 1))); };
  }
  private hear(m: RoomOut | { t: 'ice'; servers: RTCIceServer[] }) {
    switch (m.t) {
      case 's': { const s = this.rx.read(m.b); if (s) this.cb({ t: 'snap', s }, m.a); break; }
      case 'hello': this.id = m.id; Online.remember(this.code); this.lost = false; this.tries = 0; this.cb({ t: 'welcome', id: m.id }); break;
      case 'room': this.room = m.room; this.onRoom(m.room); break; case 'chat': this.onChat(m); break; case 'rtc': this.onRtc(m.from, m.data); break; case 'ice': this.onIce(m.servers); break;
      case 'pong': this.ping = Math.round(performance.now() - m.at); break; case 'no': this.finish(m.why); break;
    }
  }
  /** the game this tab was last in, so a reload goes straight back aboard */
  static remember(code: string) { try { if (code) sessionStorage.setItem('weather-gage:game', code); else sessionStorage.removeItem('weather-gage:game'); } catch { /* private window */ } }
  static get last() { try { return sessionStorage.getItem('weather-gage:game') ?? ''; } catch { return ''; } }
  private finish(why: string) { if (this.done) return; this.close(); this.onEnd(why); }
  get mine(): MemberInfo | undefined { return this.room?.members.find((m) => m.id === this.id); }
  tell(m: RoomIn) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  send(m: ClientMsg) { if (m.t !== 'join') this.tell(m); }
  onMessage(cb: (m: ServerMsg, ack?: [number, number]) => void) { this.cb = cb; }
  pump(dt: number) { this.beat -= dt; if (this.beat <= 0) { this.beat = 4; this.tell({ t: 'ping', at: performance.now() }); } }
  close() { this.done = true; clearTimeout(this.timer); this.ws?.close(1000); }
}

/** news worth hearing late, after the tab has been in the background. Old gunfire is not. */
const KEEP = new Set<GameEvent['type']>(['xp', 'over', 'sighted', 'banked', 'treasure', 'boss']);

/**
 * Keeps the last few snapshots and draws the world a moment behind them, so there is always one on either side to blend.
 * Online, our own walking is run ahead of the server and gently corrected, so legs answer the keys at once.
 */
export class ClientWorld {
  // The interpolation clock keeps advancing during a gap in snapshots.
  // Hit detection needs the time of the frame the player actually saw.
  private shown?: number;
  me = ''; last?: Snapshot; link: Link; private buf: Snapshot[] = []; private events: { at: number; e: GameEvent }[] = []; private clock = NaN; private delay: number;
  constructor(link: Link, me = '') {
    this.link = link; this.me = me; this.delay = link.online ? .1 : TICK;
    link.onMessage((m, ack) => {
      if (m.t === 'welcome') { this.me = m.id; return; } const s = m.s; if (this.last && s.time < this.last.time) this.buf = [];
      this.last = s; this.buf.push(s); if (this.buf.length > 14) this.buf.shift(); for (const e of s.events) this.events.push({ at: s.time, e }); if (ack) this.correct(s, ack);
      if (link.online && this.clock > s.time) this.delay = Math.min(.3, this.delay + .02); // that one came late: hang back a little more
    });
  }
  /** the moment on screen */
  get now() { return this.clock; }
  /** With a background tab the lobby can return before another animation frame.
   * Deliver outstanding rewards once even when the render clock never ran. */
  drain(through = this.clock) {
    const out: GameEvent[] = [];
    let count = 0;
    for (const { at, e } of this.events) {
      if (!(at <= through + .001)) break;
      if (at > through - 3 || KEEP.has(e.type)) out.push(e);
      count++;
    }
    if (count) this.events.splice(0, count);
    return out;
  }
  view(dt: number): Snapshot | undefined {
    if (!this.last || !this.buf.length) return undefined; if (this.link.online) this.delay = Math.max(.09, this.delay - dt * .002);
    // Locally we know the exact time between ticks. A network clock
    // correction here made alternate frames long and short at 60 Hz.
    const goal = this.last.time - this.delay;
    if (this.link.remainder !== undefined) this.clock = goal + this.link.remainder;
    else {
      this.clock += dt;
      const err = goal - this.clock;
      if (!(Math.abs(err) < .6)) this.clock = goal;
      else if (dt > 0) this.clock += err * Math.min(1, dt * 1.5);
    }
    let b = this.buf[this.buf.length - 1], a = b; for (let i = this.buf.length - 1; i > 0; i--) { b = this.buf[i]; a = this.buf[i - 1]; if (a.time <= this.clock) break; } const k = b.time > a.time ? Math.max(0, Math.min(1, (this.clock - a.time) / (b.time - a.time))) : 1;
    const old = new Map(a.ships.map((s) => [s.id, s])), op = new Map(a.players.map((p) => [p.id, p])), os = new Map(a.shots.map((s) => [s.id, s])), ang = (x: number, y: number) => x + wrap(y - x) * k;
    const out: Snapshot = { ...b, time: lerp(a.time, b.time, k),
      wind: { from: ang(a.wind.from, b.wind.from), strength: lerp(a.wind.strength, b.wind.strength, k) },
      ships: b.ships.map((s): ShipState => {
        const o = old.get(s.id);
        if (!o || Math.hypot(o.x - s.x, o.z - s.z) >= 20) return s;
        return {
          ...s, x: lerp(o.x, s.x, k), z: lerp(o.z, s.z, k), heading: ang(o.heading, s.heading),
          turn: lerp(o.turn, s.turn, k), sway: lerp(o.sway ?? 0, s.sway ?? 0, k), speed: lerp(o.speed, s.speed, k), drive: lerp(o.drive, s.drive, k),
          brace: lerp(o.brace, s.brace, k), sail: lerp(o.sail, s.sail, k), rudder: lerp(o.rudder, s.rudder, k),
        };
      }),
      players: b.players.map((p): PlayerState => { const o = op.get(p.id); return o && o.station === p.station && o.aboard === p.aboard && Math.hypot(o.px - p.px, o.pz - p.pz) < 4 ? { ...p, px: lerp(o.px, p.px, k), pz: lerp(o.pz, p.pz, k), py: lerp(o.py, p.py, k), yaw: ang(o.yaw, p.yaw), air: p.air > 0 ? lerp(o.air, p.air, k) : 0 } : p; }),
      shots: b.shots.map((s) => { const o = os.get(s.id); return o ? { ...s, age: lerp(o.age, s.age, k), vy: lerp(o.vy, s.vy, k), x: lerp(o.x, s.x, k), y: lerp(o.y, s.y, k), z: lerp(o.z, s.z, k) } : s; }) };
    this.shown = out.time;
    if (this.link.online && dt > 0 && !out.match?.winner) this.stepAhead(out, dt); return out;
  }

  // --- our own two feet
  // Apply a server correction to the simulation immediately. Spread the
  // visible adjustment over several frames in the same deck's coordinates.
  private offset = { x: 0, y: 0, z: 0, on: '' };
  private feet?: Boots; private sent: { seq: number; t: number }[] = []; private track: { t: number; x: number; y: number; z: number; on: string }[] = []; private t = 0; private held?: PlayerInput; private seq = 0; private hostOn = ''; private apart = 0; private landed = -9;
  /** send controls to the host, numbered so its answer can be matched to where we thought we were */
  input(i: PlayerInput) { this.held = i; i = { ...i, seen: this.shown }; if (this.link.online) { i.seq = ++this.seq; this.sent.push({ seq: this.seq, t: this.t }); if (this.sent.length > 90) this.sent.shift(); } this.link.send({ t: 'input', input: i }); }
  private stepAhead(out: Snapshot, dt: number) {
    this.t += dt; const idx = out.players.findIndex((p) => p.id === this.me), p = out.players[idx], real = this.last!.players.find((q) => q.id === this.me); if (!p || !real) return;
    if (!onFoot(real) || !(p.station === 'deck' || p.station === 'ashore' || p.station === 'swim')) { this.feet = undefined; this.offset.on = ''; return; }
    // We leap before the host has heard of it, so for a moment we may be on another deck than it says. If it moves us somewhere else, or never agrees, it is right.
    const on = frameOf(real), f = this.feet, agree = !!f && frameOf(f) === on, moved = on !== this.hostOn; this.hostOn = on; this.apart = agree ? 0 : this.apart + dt;
    if (!f || (!agree && (moved || this.apart > .9))) { this.feet = { ...real, busy: 0 }; this.track = []; this.apart = 0; this.landed = -9; }
    const me = this.feet!, ship = () => out.ships.find((q) => q.id === (me.aboard || me.shipId)), s = ship(); if (!s) return;
    if (me.busy > 0) { me.busy = Math.max(0, me.busy - dt); haul(me, s, dt); this.landed = this.t; }
    else if (real.busy > 0 && this.t - this.landed > 1) { if (me.station === 'deck') haul(me, s, dt); }
    else if (this.held) {
      // A slow display frame must not skip right through the far rail.
      for (let left = dt; left > 1e-7; left -= TICK) {
        const step = Math.min(left, TICK);
        walk(me, s, this.held, step);
        if (touchdown(me, out.ships, out.time - left + step, this.held.jump, step)) { this.landed = this.t; break; }
      }
    }
    this.track.push({ t: this.t, x: me.px, y: me.py, z: me.pz, on: frameOf(me) }); while (this.track.length > 2 && this.track[0].t < this.t - 1.5) this.track.shift();
    const { station, aboard, island, px, pz, py, moving, air, vy } = me;
    const offset = this.offset, decay = offset.on === frameOf(me) ? Math.exp(-dt * 16) : 0;
    offset.x *= decay;
    offset.y *= decay;
    offset.z *= decay;
    out.players[idx] = {
      ...p, station, aboard, island, aloft: me.aloft, climbAxis: me.climbAxis,
      px: px + offset.x, pz: pz + offset.z, py: py + offset.y, moving, air, vy,
      busy: Math.max(me.busy, agree ? p.busy : 0),
      yaw: agree && (p.swing > 0 || p.shot > 0) ? p.yaw : me.yaw,
    };
  }
  /** the host says where we stood when it had held input [seq] for [age] seconds. Compare with where we thought we were then. */
  private correct(s: Snapshot, [seq, age]: [number, number]) {
    const p = s.players.find((q) => q.id === this.me), at = this.sent.find((x) => x.seq === seq), f = this.feet; if (!p || !f || !at || !this.track.length || frameOf(f) !== frameOf(p)) return;
    const t = at.t + age; let was = this.track[this.track.length - 1]; for (let k = this.track.length - 1; k >= 0; k--) { was = this.track[k]; if (was.t <= t) break; } if (was.on !== frameOf(p)) return;
    // Deck and jump heights come from local geometry and gravity. On a
    // ladder height is player-controlled and needs the same checks as x/z.
    const ex = p.px - was.x, ez = p.pz - was.z, ey = onLadder(p) ? p.py - was.y : 0;
    const d = Math.hypot(ex, ey, ez);
    if (d < .04) return;
    const gain = d > 3.5 ? 1 : .22, dx = ex * gain, dy = ey * gain, dz = ez * gain;
    f.px += dx;
    f.py += dy;
    f.pz += dz;
    for (const k of this.track) if (k.on === was.on) { k.x += dx; k.y += dy; k.z += dz; }
    const offset = this.offset;
    if (offset.on !== was.on) { offset.x = offset.y = offset.z = 0; offset.on = was.on; }
    offset.x -= dx;
    offset.y -= dy;
    offset.z -= dz;
    // Large corrections, such as a respawn, must not drag us through a hull.
    if (Math.hypot(offset.x, offset.y, offset.z) > .5) offset.x = offset.y = offset.z = 0;
  }
}
