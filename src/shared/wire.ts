// Snapshots on the wire: whole numbers to three decimals, and only what changed since the last one.
import { GRAVITY } from './content.ts';
import type { Shot, Snapshot } from './types.ts';

type Row = Record<string, unknown>;
type Lists = 'players' | 'ships' | 'mines' | 'crates';
const LISTS: Lists[] = ['players', 'ships', 'mines', 'crates'];
/** f: everything. Otherwise each list holds changed rows, and gone lists the ids that left. */
export interface Pack { f?: 1; k: number; t: number; w: [number, number]; l: Partial<Record<Lists, Row[]>>; gone: Partial<Record<Lists | 'shots', (string | number)[]>>; shots: Shot[]; e: Snapshot['events']; m?: Snapshot['match'] }

const num = (v: number) => Math.round(v * 1000) / 1000;
const slim = (v: unknown): unknown => (typeof v === 'number' ? num(v) : Array.isArray(v) ? v.map(slim) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, slim(x)])) : v);

/** Remembers what was last sent, so one pack serves everybody who is up to date. */
export class Packer {
  private rows: Record<Lists, Map<string | number, Record<string, string>>> = { players: new Map(), ships: new Map(), mines: new Map(), crates: new Map() }; private shots = new Set<number>(); private match = '';
  /** what changed since the last call */
  next(s: Snapshot): Pack {
    const out: Pack = { k: s.tick, t: num(s.time), w: [num(s.wind.from), num(s.wind.strength)], l: {}, gone: {}, shots: [], e: slim(s.events) as Snapshot['events'] };
    for (const name of LISTS) {
      const was = this.rows[name], now = new Map<string | number, Record<string, string>>(), changed: Row[] = [];
      for (const row of s[name] as unknown as Row[]) {
        const id = row.id as string | number, old = was.get(id), text: Record<string, string> = {}, d: Row = { id }; let any = !old;
        for (const k in row) { const v = row[k], q = typeof v === 'number' ? num(v) : v, j = typeof q === 'object' ? JSON.stringify(slim(q)) : String(q); text[k] = j; if (!old || old[k] !== j) { d[k] = typeof q === 'object' ? slim(q) : q; any = true; } }
        if (any) changed.push(d); now.set(id, text);
      }
      const gone = [...was.keys()].filter((id) => !now.has(id)); if (changed.length) out.l[name] = changed; if (gone.length) out.gone[name] = gone; this.rows[name] = now;
    }
    // a ball in flight needs sending once: everybody can work out the arc
    const flying = new Set(s.shots.map((b) => b.id)), landed = [...this.shots].filter((id) => !flying.has(id)); if (landed.length) out.gone.shots = landed; out.shots = s.shots.filter((b) => !this.shots.has(b.id)).map((b) => slim(b) as Shot); this.shots = flying;
    const m = JSON.stringify(s.match && { ...s.match, left: Math.ceil(s.match.left) }); if (m !== this.match) { this.match = m; out.m = JSON.parse(m); }
    return out;
  }
  /** everything, for somebody who has just arrived */
  static whole(s: Snapshot): Pack { return { ...new Packer().next({ ...s, events: [] }), f: 1, m: s.match && { ...s.match, left: Math.ceil(s.match.left) } }; }
}

/** the other end: hands back an ordinary Snapshot */
export class Unpacker {
  private last?: Snapshot;
  read(p: Pack): Snapshot | undefined {
    if (!p.f && !this.last) return undefined; const a: Snapshot = p.f || !this.last ? { tick: 0, time: p.t, wind: { from: 0, strength: 1 }, players: [], ships: [], shots: [], mines: [], crates: [], events: [], match: null } : this.last, dt = Math.max(0, p.t - a.time);
    const merge = (name: Lists) => { const d = p.l[name], g = p.gone[name]; if (!d && !g) return a[name]; const ch = new Map((d ?? []).map((r) => [r.id, r])), dead = new Set(g), out: Row[] = []; for (const r of a[name] as unknown as Row[]) { if (dead.has(r.id as string)) continue; const c = ch.get(r.id); out.push(c ? { ...r, ...c } : r); ch.delete(r.id); } out.push(...ch.values()); return out; };
    const dead = new Set(p.gone.shots), shots = a.shots.filter((b) => !dead.has(b.id)).map((b) => ({ ...b, x: b.x + b.vx * dt, y: b.y + b.vy * dt - GRAVITY * dt * dt / 2, z: b.z + b.vz * dt, vy: b.vy - GRAVITY * dt, age: b.age + dt })); shots.push(...p.shots);
    return (this.last = { tick: p.k, time: p.t, wind: { from: p.w[0], strength: p.w[1] }, players: merge('players') as unknown as Snapshot['players'], ships: merge('ships') as unknown as Snapshot['ships'], mines: merge('mines') as unknown as Snapshot['mines'], crates: merge('crates') as unknown as Snapshot['crates'], shots, events: p.e, match: p.m === undefined ? a.match : p.m });
  }
}
