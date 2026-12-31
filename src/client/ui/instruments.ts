import { GUN_ARC, ISLANDS } from '../../shared/content.ts';
import { bearing, wrap } from '../../shared/math.ts';
import { islandById } from '../../shared/terrain.ts';
import type { ItemId, PlayerState, ShipState, Side } from '../../shared/types.ts';
import { GUN_LIMIT } from '../../shared/world.ts';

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
  const degrees = Math.abs(offset);
  const aim = offset > 0 ? 'Aim left' : 'Aim right';
  if (truce > 0) return { ready: false, text: 'Truce · ' + Math.ceil(truce) + ' s' };
  if (busy > 0) return { ready: false, text: 'Manning ' + rail + ' guns' };
  if (degrees > GUN_LIMIT) return { ready: false, text: side + ' · ' + aim };
  if (reload > 0) return { ready: false, text: side + ' · Reloading ' + (Math.ceil(reload * 10) / 10).toFixed(1) + ' s' };
  if (degrees > GUN_ARC) return { ready: false, text: side + ' at limit · ' + aim };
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
