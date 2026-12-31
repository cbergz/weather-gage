// Transport-agnostic game host. Local play connects through an in-memory pipe (client/link.ts);
// for multiplayer, wrap each WebSocket in the same attach() call and run tick() on a timer in Node.
import { TICK, World } from './world.ts';
import type { ClientMsg, ServerMsg } from './types.ts';

export interface Connection { receive(m: ClientMsg): void; close(): void }

export class GameServer {
  world: World; private outs = new Map<string, (m: ServerMsg) => void>(); private n = 0; private acc = 0;
  constructor(seed?: number) { this.world = new World(seed); }
  attach(push: (m: ServerMsg) => void): Connection {
    const id = 'p' + ++this.n; this.outs.set(id, push);
    return {
      receive: (m) => {
        // On a public server progress must come from storage, never from the client.
        if (m.t === 'join') { this.world.join(id, m.profile, m.progress); push({ t: 'welcome', id }); }
        else if (m.t === 'input') this.world.setInput(id, m.input);
        else if (m.t === 'act') this.world.act(id, m.act);
      },
      close: () => { this.outs.delete(id); this.world.leave(id); },
    };
  }
  /** The fraction of a step already elapsed, in seconds, for local rendering. */
  get remainder() { return this.acc; }
  /** advance by real seconds in fixed steps; one snapshot per step */
  tick(seconds: number) {
    this.acc = Math.min(this.acc + seconds, .25);
    while (this.acc >= TICK) { this.acc -= TICK; this.world.step(TICK); const s = this.world.snapshot(); for (const push of this.outs.values()) push({ t: 'snap', s }); }
  }
}
