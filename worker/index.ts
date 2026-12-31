// The online half. Each invite code is one Durable Object, which holds one Room and runs its sea at 30 steps a second.
import { DurableObject } from 'cloudflare:workers';
import { Room } from '../src/shared/room.ts';

/** only set when VOICE_RELAY is on in cloudflare.config.ts */
export interface Env { TURN_KEY_ID?: string; TURN_KEY_API_TOKEN?: string }
const rooms = (ctx: ExecutionContext) => (ctx as unknown as { exports: { GameRoom: DurableObjectNamespace<GameRoom> } }).exports.GameRoom;

// no I, L, O, 0 or 1: these get read out loud
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LENGTH = 6, HOUR = 3600e3;
const newCode = () => { let s = ''; while (s.length < LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < LENGTH) s += LETTERS[b % 31]; return s; };

export default {
  async fetch(req, _env, ctx): Promise<Response> {
    const games = rooms(ctx);
    const url = new URL(req.url), from = req.headers.get('Origin'); if (from && new URL(from).host !== url.host) return new Response('Wrong origin', { status: 403 });
    if (url.pathname === '/api/games' && req.method === 'POST') {
      for (let k = 0; k < 5; k++) { const code = newCode(); if (await games.get(games.idFromName(code)).open(code)) return Response.json({ code }); }
      return new Response('Could not start a game', { status: 503 });
    }
    const m = /^\/api\/games\/([A-Z0-9]{6})$/.exec(url.pathname);
    if (m && req.headers.get('Upgrade') === 'websocket') return games.get(games.idFromName(m[1])).fetch(req);
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

export class GameRoom extends DurableObject<Env> {
  private room?: Room; private timer?: ReturnType<typeof setTimeout>; private last = 0; private idle = 0; private ice?: { at: number; servers: unknown[] };

  /** claim a code. False if a game already has it. */
  async open(code: string): Promise<boolean> {
    if (await this.ctx.storage.get('code')) return false;
    await this.ctx.storage.put('code', code); await this.ctx.storage.setAlarm(Date.now() + HOUR); return true;
  }
  async fetch(_req: Request): Promise<Response> {
    const code = await this.ctx.storage.get<string>('code'), { 0: client, 1: server } = new WebSocketPair(); server.accept();
    if (!code) { server.send(JSON.stringify({ t: 'no', why: 'There is no game with that code. Check it, or start a new one.' })); server.close(1000); return new Response(null, { status: 101, webSocket: client }); }
    const room = (this.room ??= new Room(code, Math.floor(Math.random() * 1e9) + 1)), conn = room.connect({ send: (t) => server.send(t), close: () => { try { server.close(1000); } catch { /* already gone */ } } });
    server.addEventListener('message', (e) => { if (typeof e.data === 'string') conn.receive(e.data); }); server.addEventListener('close', () => conn.close()); server.addEventListener('error', () => conn.close());
    this.ctx.waitUntil(this.iceServers().then((servers) => { try { server.send(JSON.stringify({ t: 'ice', servers })); } catch { /* left already */ } }));
    this.run(); return new Response(null, { status: 101, webSocket: client });
  }
  /** 30 times a second at sea, ten in the lobby, not at all once everyone has left */
  private run() {
    this.idle = 0; if (this.timer !== undefined) return; this.last = Date.now();
    const beat = () => {
      const now = Date.now(), room = this.room!, dt = Math.min(1, (now - this.last) / 1000); this.last = now; room.tick(dt);
      // a socket that never says who it is does not keep the lights on
      if (room.empty && (this.idle += dt) > 10) { this.timer = undefined; this.room = undefined; void this.ctx.storage.setAlarm(now + HOUR); return; }
      this.timer = setTimeout(beat, room.phase === 'sea' ? 32 : 100);
    };
    this.timer = setTimeout(beat, 32);
  }
  /** an hour after the last player leaves, the code is forgotten */
  async alarm() { if (this.room && !this.room.empty) await this.ctx.storage.setAlarm(Date.now() + HOUR); else await this.ctx.storage.deleteAll(); }

  /** STUN is free and always on. TURN relays voice for people behind strict firewalls, if a key has been set. */
  private async iceServers(): Promise<unknown[]> {
    const plain = [{ urls: ['stun:stun.cloudflare.com:3478'] }], { TURN_KEY_ID: id, TURN_KEY_API_TOKEN: token } = this.env; if (!id || !token) return plain; if (this.ice && Date.now() - this.ice.at < 6 * HOUR) return this.ice.servers;
    try {
      const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + id + '/credentials/generate-ice-servers', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }) });
      if (!r.ok) throw new Error('TURN said ' + r.status); this.ice = { at: Date.now(), servers: ((await r.json()) as { iceServers: unknown[] }).iceServers }; return this.ice.servers;
    } catch (e) { console.warn('no TURN', e); return plain; }
  }
}
