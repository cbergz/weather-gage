import { ISLANDS, LAYOUT, MEND, POSTS, PUMP } from '../../shared/content.ts';
import { deckAt, nearLadder, onLadder } from '../../shared/feet.ts';
import { islandById } from '../../shared/terrain.ts';
import type { ItemId, PlayerState, ShipState, Snapshot } from '../../shared/types.ts';
import { alongside, atPier, boardTarget, CHEST_GUARD_RANGE, hullGap, portFor } from '../../shared/world.ts';
import { boardingRoute } from './instruments.ts';

type Post = keyof typeof POSTS;
export type Prompt = string | [string, string];

export function postForKey(code: string, p: PlayerState): Post | undefined {
  if (p.aboard || p.aloft || p.air > 0 || p.down || p.respawn || p.station === 'ashore' || p.station === 'swim') return;
  const target = code === 'KeyF' ? 'helm' : code === 'KeyG' ? 'guns' : code === 'KeyP' ? 'pump' : undefined;
  if (code === 'KeyL') return p.station === 'deck' ? undefined : 'deck';
  return p.station === target ? 'deck' : target;
}

export function postFree(me: PlayerState, post: Post, players: PlayerState[]) {
  let left = POSTS[post];
  for (const p of players) {
    if (p.id !== me.id && p.shipId === me.shipId && !p.aboard && p.station === post && --left === 0) return false;
  }
  return true;
}

/** Keep the action line local to the captain. General controls live in the pause menu. */
export function prompts(s: Snapshot, me: PlayerState, ship: ShipState, yaw: number, found: ItemId[]): Prompt[] {
  if (s.match?.winner || ship.sinking || me.down || me.respawn || me.busy || me.air > 0 || me.aiming || me.swing || me.shot) return [];
  if (me.aloft === 'nest') return [['Space', 'Jump out']];
  if (onLadder(me)) return me.moving ? [] : [['W', 'Up'], ['S', 'Down']];
  if (me.station === 'swim') return me.loot && !alongside(ship, me) ? [] : [['B', 'Climb aboard']];
  if (me.station === 'ashore') {
    const i = islandById(me.island!), item = ISLANDS[i.id].item;
    if (item && !found.includes(item) && Math.hypot(me.px - i.treasure[0], me.pz - i.treasure[1]) < 4) {
      const guard = s.players.some(q => q.id !== me.id && !(q.crew && q.crew === me.crew) &&
        q.station === 'ashore' && q.island === i.id && !q.down && !q.respawn &&
        Math.hypot(q.px - me.px, q.pz - me.pz) < CHEST_GUARD_RANGE);
      return guard ? [] : [['F', 'Open chest']];
    }
    return Math.hypot(me.px - i.dock[0], me.pz - i.dock[1]) < 9 && atPier(ship, i) ? [['B', 'Back aboard']] : [];
  }
  const deck = me.aboard ? s.ships.find(q => q.id === me.aboard) : ship;
  if (deck && !deck.sinking && nearLadder(me, deck.cls)) return ['Walk into ladder to climb'];
  if (me.aboard) return [['B', 'Return to ship']];
  if (ship.banking > 0) return [];
  const free = (post: Post) => postFree(me, post, s.players);
  if (ship.burning > 0 && me.station !== 'pump' && free('pump')) return [['P', 'Fight fire']];
  const near = boardTarget(ship, s.ships);
  const out: Prompt[] = [];
  if (near && s.time >= (ship.grapnelsReadyAt ?? 0)) out.push(['Y', 'Grapple ' + near.livery.name]);
  if (me.station === 'deck') {
    const target = ship.grappled ? s.ships.find(q => q.id === ship.grappled) : near ?? s.ships.find(q =>
      q.id !== ship.id && !q.sinking && !q.struck && !q.sheltered && !q.wary &&
      Math.hypot(q.x - ship.x, q.z - ship.z) < 65 && hullGap(ship, q) < 5.5);
    if (target && !target.struck && !target.sinking && boardingRoute(me, ship, target, yaw).close) {
      const left = Math.ceil(Math.max(ship.hooked, target.hooked));
      out.push(['Space', 'Jump across' + (left ? ' · ' + left + ' s' : '')]);
    }
    if (out.length) return out;
    const L = LAYOUT[ship.cls];
    if (Math.hypot(me.px, me.pz - L.helm.f) < 2.4 && free('helm')) return [['F', 'Take helm']];
    if (deckAt(ship.cls, me.pz).half - Math.abs(me.px) < 1.6 && Math.abs(me.pz - L.gunStation.f) < L.length * .3 && free('guns')) return [['G', 'Take guns']];
    if (Math.hypot(me.px, me.pz - PUMP[ship.cls]) < 1.9 && free('pump')) return [['P', 'Take pump']];
  }
  if (!out.length && !ship.grappled && me.station === 'helm') {
    const port = portFor(ship);
    if (port) out.push(['H', port.id === 'meridian' ? 'Harbour' : 'Shipyard']);
  }
  return out;
}

export function postLabel(me: PlayerState, ship: ShipState, players: PlayerState[], ships: ShipState[]) {
  if (me.aloft === 'nest') return 'Crow’s nest';
  if (me.aloft === 'jump') return '';
  if (onLadder(me)) return me.moving ? (me.aloft === 'up' ? 'Climbing up' : 'Climbing down') : '';
  if (me.aboard) return 'Aboard ' + (ships.find(q => q.id === me.aboard)?.livery.name ?? 'another ship');
  if (me.station === 'pump') return ship.burning ? 'Fighting fire' : ship.hull < ship.hullMax * MEND.most ? 'Mending hull' : ship.rig < 100 ? 'Mending rigging' : 'Pump idle';
  if (ship.burning && me.station !== 'ashore' && me.station !== 'swim') return 'Fire on deck';
  if (me.station === 'helm') return 'Helm';
  if (me.station === 'deck' && players.some(q => q.aboard === ship.id && !q.down)) return 'Boarders';
  return '';
}
