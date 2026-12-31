// Everything a captain can earn. Looks are only looks. Kit and fittings help a little, and you carry one of each.
import type { Livery, Look, Profile } from './types.ts';

export type Slot = 'hat' | 'coat' | 'blade' | 'pet' | 'pattern' | 'figurehead' | 'smoke' | 'light' | 'kit' | 'fitting';
/** rank: needed before it is for sale. gold 0: handed to you when you reach that rank. */
export interface Unlock { id: string; slot: Slot; name: string; text: string; rank: number; gold: number; colour?: string }
const u = (slot: Slot, id: string, name: string, rank: number, gold: number, text = '', colour?: string): Unlock => ({ slot, id, name, rank, gold, text, colour });

export const UNLOCKS: Unlock[] = [
  u('hat', 'straw', "Beachcomber's Straw", 1, 60), u('hat', 'bandana', 'Red Bandana', 2, 90), u('hat', 'topper', "Shipowner's Topper", 3, 160), u('hat', 'shark', 'Shark Hood', 5, 320), u('hat', 'octopus', 'Octopus, Living', 7, 500), u('hat', 'crown', "Drowned King's Crown", 11, 1200),
  u('coat', 'midnight', 'Midnight', 1, 80, '', '#232a4d'), u('coat', 'oxblood', 'Oxblood', 2, 120, '', '#6e1a1f'), u('coat', 'ivory', 'Ivory', 4, 0, '', '#ece2cb'), u('coat', 'emerald', 'Emerald', 5, 200, '', '#1f7a52'), u('coat', 'royal', 'Royal Purple', 8, 350, '', '#5d2f86'), u('coat', 'gilded', 'Cloth of Gold', 10, 900, '', '#d9a02e'), u('coat', 'spectral', 'Spectral', 14, 0, '', '#8ff5dc'),
  u('blade', 'rapier', "Duellist's Rapier", 3, 0), u('blade', 'sawfish', 'Sawfish Blade', 4, 260), u('blade', 'axe', 'Boarding Axe', 6, 220), u('blade', 'ember', 'Ember Cutlass', 9, 700),
  u('pet', 'crab', 'Shoulder Crab', 2, 90), u('pet', 'parrot', 'Parrot', 4, 240), u('pet', 'monkey', "Ship's Monkey", 6, 450),
  u('pattern', 'stripes', 'Striped', 1, 60), u('pattern', 'patched', 'Patched', 2, 0), u('pattern', 'halves', 'Halved', 3, 120), u('pattern', 'chequer', 'Chequered', 5, 220), u('pattern', 'stars', 'Night Sky', 8, 600),
  u('figurehead', 'octopus', 'Octopus', 5, 260), u('figurehead', 'phoenix', 'Phoenix', 9, 650),
  u('smoke', 'crimson', 'Crimson', 2, 100, '', '#d8412f'), u('smoke', 'verdigris', 'Verdigris', 4, 180, '', '#45b58c'), u('smoke', 'violet', 'Violet', 6, 300, '', '#8d5bd0'), u('smoke', 'gilt', 'Gilt', 12, 0, '', '#f0b83c'),
  u('light', 'azure', 'Azure', 1, 80, '', '#5cc4ff'), u('light', 'jade', 'Jade', 3, 160, '', '#5df0a0'), u('light', 'violet', 'Violet', 6, 300, '', '#b583ff'),
  u('kit', 'seaboots', 'Sea Boots', 2, 180, 'Run 10% faster.'), u('kit', 'flask', 'Dry Powder Flask', 2, 150, 'Pistol or rifle reloads 20% faster.'), u('kit', 'buffcoat', 'Buff Coat', 3, 220, '20 more health.'), u('kit', 'salve', "Surgeon's Salve", 5, 260, 'Wounds heal twice as fast.'),
  u('fitting', 'canvas', 'Spare Canvas', 2, 150, 'Rigging repairs twice as fast.'), u('fitting', 'grapnels', 'Long Grapnels', 3, 200, 'Board from 14 metres instead of 10.'), u('fitting', 'chainpump', 'Chain Pump', 4, 240, 'The pump mends the hull half as fast again.'), u('fitting', 'sweeps', 'Sweeps', 6, 300, 'Oars for tight corners: turn 25% quicker at low speed.'),
];
export const SLOTS: Record<Slot, string> = { hat: 'Hat', coat: 'Coat', blade: 'Blade', pet: 'Shoulder', pattern: 'Sailcloth', figurehead: 'Figurehead', smoke: 'Gun smoke', light: 'Lantern light', kit: 'Kit: carry one', fitting: 'Ship fitting: carry one' };
export const unlock = (slot: Slot, id: string | undefined) => UNLOCKS.find((x) => x.slot === slot && x.id === id);
const known = (slot: Slot, id: unknown) => (typeof id === 'string' && unlock(slot, id) ? id : '');

export const plainLook = (): Look => ({ hat: '', coat: '', blade: '', pet: '' });
export const cleanLook = (l?: Partial<Look>): Look => ({ hat: known('hat', l?.hat), coat: known('coat', l?.coat), blade: known('blade', l?.blade), pet: known('pet', l?.pet) });
export const cleanKit = (p: Partial<Profile>) => ({ kit: known('kit', p.kit), fitting: known('fitting', p.fitting) });
export const cleanTrim = (l: Partial<Livery>) => ({ pattern: known('pattern', l.pattern), smoke: known('smoke', l.smoke), light: known('light', l.light) });

export const RANKS = ['Powder Monkey', 'Landsman', 'Ordinary Seaman', 'Able Seaman', "Bosun's Mate", 'Bosun', "Master's Mate", 'Midshipman', 'Lieutenant', 'Commander', 'Post-Captain', 'Commodore', 'Rear Admiral', 'Vice Admiral', 'Admiral'];
/** experience needed to hold a rank (1 to 15) */
export const xpFor = (rank: number) => 60 * rank * (rank - 1);
export const rankOf = (xp: number) => { let r = 1; while (r < RANKS.length && xp >= xpFor(r + 1)) r++; return r; };
export const rankName = (rank: number) => RANKS[Math.max(0, Math.min(RANKS.length, rank) - 1)];

export interface Career { xp: number; owned: string[] }
export const newCareer = (): Career => ({ xp: 0, owned: [] });
export const keyOf = (x: Unlock) => x.slot + ':' + x.id;
export const owns = (c: Career, x: Unlock) => c.owned.includes(keyOf(x)) || (x.gold === 0 && rankOf(c.xp) >= x.rank);
/** Strip anything not earned, so trying something on in the shop never leaves port with you. */
export function earned(c: Career, p: Profile): Profile {
  const ok = (slot: Slot, id: string | undefined) => { const x = unlock(slot, id); return x && owns(c, x) ? id! : ''; }, look = cleanLook(p.look), fig = unlock('figurehead', p.livery.figurehead);
  return { ...p, look: { hat: ok('hat', look.hat), coat: ok('coat', look.coat), blade: ok('blade', look.blade), pet: ok('pet', look.pet) }, kit: ok('kit', p.kit), fitting: ok('fitting', p.fitting), livery: { ...p.livery, pattern: ok('pattern', p.livery.pattern), smoke: ok('smoke', p.livery.smoke), light: ok('light', p.livery.light), figurehead: fig && !owns(c, fig) ? 'none' : p.livery.figurehead } };
}
