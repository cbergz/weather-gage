import { GUN_ARC, ISLANDS } from '../../shared/content.ts';
import { bearing, clamp, toLocal, toWorld, wrap } from '../../shared/math.ts';
import { islandById } from '../../shared/terrain.ts';
import type { ItemId, PlayerState, ShipState, Side } from '../../shared/types.ts';
import { deckAt, JUMP } from '../../shared/feet.ts';
import { GUN_LIMIT } from '../../shared/world.ts';

/** Screen x increases to starboard. Positive helm input turns the bow clockwise. */
export function rudderTip(rudder: number) {
  const a = clamp(rudder, -1, 1) * .75;
  return { x: Math.sin(a) * 19, y: 42 + Math.cos(a) * 19 };
}

/** The shortest route to a rail starts at the player's feet. Using the
 * distance between the two hulls can suggest a jump from the wrong side. */
export function boardingRoute(me: PlayerState, ship: ShipState, other: ShipState, yaw: number) {
  const [dx, dz] = toWorld(ship.heading, me.px, me.pz);
  const [side, along] = toLocal(other.heading, ship.x + dx - other.x, ship.z + dz - other.z);
  const { min, max } = deckAt(other.cls, 0);
  const f = clamp(along, min + .8, max - .8);
  const deck = deckAt(other.cls, f);
  const [x, z] = toWorld(other.heading, clamp(side, -deck.half, deck.half), f);
  const east = other.x + x - ship.x - dx, south = other.z + z - ship.z - dz;
  const distance = Math.hypot(east, south);
  const angle = wrap(bearing(east, south) - yaw);
  // Reserve the time spent clearing our own rail and leave a margin for movement.
  const flight = 2 * JUMP.up / JUMP.fall;
  const reach = (flight - .2) * JUMP.run * (me.kit === 'seaboots' ? 1.1 : 1);
  return { angle, distance: Math.round(distance), label: 'Rail', close: distance <= reach };
}

/** On land the way back is the end of the pier, even if the ship has sailed away. */
export function shoreBearing(me: PlayerState, ship: ShipState, found: ItemId[], yaw: number) {
  let x = ship.x, z = ship.z, label = 'Your ship';
  if (me.station === 'ashore' && me.island) {
    const i = islandById(me.island), item = ISLANDS[me.island].item;
    if (!me.loot && item && !found.includes(item)) {
      [x, z] = i.treasure;
      label = 'Chest';
    } else {
      [x, z] = i.dock;
      label = 'Pier';
    }
  } else if (me.station !== 'swim') return;
  const dx = x - me.px, dz = z - me.pz;
  return { label, x, z, distance: Math.round(Math.hypot(dx, dz)), angle: wrap(bearing(dx, dz) - yaw) };
}

/** Offset is the requested bearing relative to the active broadside, after compensating for ship speed. */
export function gunStatus(rail: Side, offset: number, reload: number, busy: number, truce: number) {
  const side = rail === 'port' ? 'Port' : 'Starboard';
  const angle = Math.abs(offset);
  const aim = offset > 0 ? 'Aim left' : 'Aim right';
  if (truce > 0) return { ready: false, text: 'Truce · ' + Math.ceil(truce) + ' s' };
  if (busy > 0) return { ready: false, text: 'Manning ' + rail + ' guns' };
  if (angle > GUN_LIMIT) return { ready: false, text: side + ' · ' + aim };
  if (reload > 0) return { ready: false, text: side + ' · Reloading ' + (Math.ceil(reload * 10) / 10).toFixed(1) + ' s' };
  if (angle > GUN_ARC) return { ready: false, text: side + ' at limit · ' + aim };
  return { ready: true, text: side + ' · Ready' };
}

/** Count confirmed impacts, not inferred damage. A round can tear sail and then hit a hull. */
export class Impacts {
  private until = -1;
  private rigging = 0;
  private hull = 0;

  record(time: number, rig: boolean) {
    if (time > this.until) this.rigging = this.hull = 0;
    if (rig) this.rigging++;
    else this.hull++;
    this.until = time + 1.25;
  }
  label(time: number) {
    if (time > this.until) return '';
    return [this.hull && 'Hull ×' + this.hull, this.rigging && 'Rigging ×' + this.rigging].filter(Boolean).join(' · ');
  }
}
