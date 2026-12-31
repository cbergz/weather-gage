import { AMMO, ARMS, CAPTAINS, DEFAULT_LIVERY, EMBLEMS, FIGUREHEADS, FLAGS, HULL_PRICE, ISLANDS, LAYOUT, RACE, SHIPS, UPGRADES, MEND, cleanArm, fitOut, prizeOf, refitCost, repairCost } from '../../shared/content.ts';
import { RANKS, SLOTS, UNLOCKS, newCareer, owns, plainLook, rankName, rankOf, xpFor } from '../../shared/unlocks.ts';
import type { Career, Slot, Unlock } from '../../shared/unlocks.ts';
import type { ArmId, CaptainId, IslandId, Profile, Progress, ShipClassId, UpgradeId } from '../../shared/types.ts';
import { drawEmblem, drawFlag, drawPattern } from '../render/textures.ts';
import { h, hidpi, key } from './dom.ts';

export type Tab = 'captain' | 'ship' | 'livery' | 'stores' | 'sailing' | 'refit';
/** home: between voyages. harbour: calling in while sailing alone. race: calling in during a race. room: dressing up while friends wait */
export type Where = 'home' | 'harbour' | 'race' | 'room';
const ORDER: Slot[] = ['hat', 'coat', 'blade', 'pet', 'pattern', 'smoke', 'light', 'figurehead', 'kit', 'fitting'];
const PAINT = { hull: ['#2a2522', '#4a2f1d', '#6b3f22', '#7a5230', '#5b1d1a', '#1f2f4c', '#1f3d36', '#d8d2c4'], stripe: ['#e0b04a', '#f1e6cb', '#7d1620', '#c8402f', '#2f6b4a', '#1f7f86', '#3f6e93', '#17171b'], sail: ['#f2e8d0', '#ffffff', '#2c2a2e', '#c8402f', '#7d1620', '#24577a', '#3f7d5c', '#e0b04a'] };
const LABEL: Record<string, string> = { none: 'None', skull: 'Skull', crown: 'Crown', anchor: 'Anchor', kraken: 'Kraken', cross: 'Cross', sun: 'Sun', rose: 'Rose', ensign: 'White Ensign', jolly: 'Jolly Roger', redflag: 'Red Flag', tricolour: 'Tricolour', merchant: 'Merchant', gael: 'Gaelic knot', lion: 'Lion', mermaid: 'Mermaid', dragon: 'Dragon', octopus: 'Octopus', phoenix: 'Phoenix' };

export class Dockyard {
  root = h('div.dock', { hidden: true }); tab: Tab = 'captain'; where: Where = 'home'; get harbour() { return this.where === 'harbour' || this.where === 'race'; } progress?: Progress; career: Career = newCareer(); /** the ship lying at the pier, and whether she is ours to change */ hull?: ShipClassId; skipper = true; /** who is, when we are not */ chief = ''; port: IslandId = 'meridian'; /** the state of the ship at the pier */ private timbers = { hull: 1, hullMax: 1, calm: 99 }; /** what was last tried on, so the camera can look at it */ slot: Slot = 'hat'; private thumbs: Record<string, string> = {};
  onChange: () => void = () => {}; onTab: () => void = () => {}; onSail: () => void = () => {}; onBuy: (id: UpgradeId) => void = () => {}; onRepair: () => void = () => {}; onShip: (k: ShipClassId) => void = () => {}; onReset: () => void = () => {}; onFriends: () => void = () => {}; onUnlock: (u: Unlock) => void = () => {}; onTry: (slot: Slot) => void = () => {};
  constructor(public profile: Profile) {}
  setThumbs(t: Record<string, string>) { this.thumbs = t; this.render(); }
  open(where: Where, progress: Progress, career: Career, tab: Tab = where === 'harbour' || where === 'race' ? 'refit' : 'captain') { this.where = where; this.progress = progress; this.career = career; this.tab = tab; this.root.hidden = false; this.render(); this.onTab(); }
  private renameTimer = 0;
  close() { clearTimeout(this.renameTimer); this.root.hidden = true; }
  /** what the carpenters see: drawn again only when it changes anything on the page */
  survey(s: { hull: number; hullMax: number; calm: number }) { const k = () => [this.bill, this.shaken, this.sound].join(), was = k(); this.timbers = { hull: s.hull, hullMax: s.hullMax, calm: s.calm }; if (!this.root.hidden && this.harbour && k() !== was) this.render(); }
  private get bill() { return this.harbour ? repairCost(this.timbers) : 0; }
  private get shaken() { return this.timbers.calm < MEND.quiet; }
  private get sound() { return Math.floor(100 * this.timbers.hull / this.timbers.hullMax); }
  /** a ship that has been paid for */
  pick(ship: ShipClassId) { this.change({ ship }); }
  private change(p: Partial<Profile>, livery: Partial<Profile['livery']> = {}) { this.profile = { ...this.profile, ...p, livery: { ...(p.livery ?? this.profile.livery), ...livery } }; this.render(); this.onChange(); }

  render() {
    const all: [Tab, string][] = [['captain', 'Character'], ['ship', 'Ship'], ['refit', this.harbour ? 'Refit' : 'Upgrades'], ['livery', 'Paint'], ['stores', 'Stores'], ['sailing', 'Sailing']], tabs = all.filter(([t]) => (this.where === 'race' ? t === 'refit' || t === 'ship' || t === 'sailing' : this.where === 'room' && !this.skipper ? t === 'captain' || t === 'stores' || t === 'sailing' : true)), body = h('div.body', this[this.tab]()), old = this.root.querySelector('.body')?.scrollTop ?? 0, focus = (document.activeElement as HTMLElement | null)?.dataset?.f;
    this.root.replaceChildren(h('section.bill', h('header', h('span.kicker', this.harbour ? ISLANDS[this.port].name + (this.port === 'meridian' ? ', home harbour' : ', refitting port') : this.where === 'room' ? 'Changes are kept as you make them' : 'Wanted: a captain of stout heart'), h('h1', 'The Weather Gage')),
      h('nav' + (tabs.length > 5 ? '.many' : ''), { role: 'tablist' }, ...tabs.map(([t, n]) => h('button' + (t === this.tab ? '.on' : ''), { role: 'tab', 'aria-selected': t === this.tab, 'data-f': 'tab-' + t, onclick: () => this.go(t) }, n))), body,
      h('footer', this.where === 'home' ? h('button.next', { 'data-f': 'friends', onclick: () => this.onFriends() }, 'Sail with friends') : null, h('button.sail', { 'data-f': 'sail', onclick: () => this.onSail() }, this.harbour ? 'Back to sea' : this.where === 'room' ? 'Done' : 'Sail alone'))));
    if (focus) (this.root.querySelector(`[data-f="${focus}"]`) as HTMLElement | null)?.focus(); body.scrollTop = old;
  }
  private go(t: Tab) { this.tab = t; this.render(); this.root.querySelector('.body')!.scrollTop = 0; this.onTab(); }

  private captain() {
    const c = CAPTAINS[this.profile.captain], arm = cleanArm(this.profile.arm);
    return h('div', h('div.captains', ...(Object.keys(CAPTAINS) as CaptainId[]).map((k) => h('button.face' + (k === this.profile.captain ? '.on' : ''), { 'data-f': 'c-' + k, 'aria-pressed': k === this.profile.captain, onclick: () => { const { pattern, smoke, light } = this.profile.livery; this.change({ captain: k, livery: { ...DEFAULT_LIVERY[k], pattern, smoke, light } }); } }, this.thumbs[k] ? h('img', { src: this.thumbs[k], alt: '' }) : null, h('span', CAPTAINS[k].name)))),
      h('div.detail', h('h2', c.name), h('p.sub', c.title), h('p.perk', h('b', c.perkName + '. '), c.perk), this.where === 'room' && !this.skipper ? h('p.fine', 'A ship has her captain\'s perk. ' + this.chief + ' is captain of yours, so for you this is only a look.') : null, h('blockquote', c.quote)),
      h('fieldset', h('legend', 'Your gun'), h('div.modes.arms', ...(Object.keys(ARMS) as ArmId[]).map((k) => h('button.modecard' + (k === arm ? '.on' : ''), { 'data-f': 'arm-' + k, 'aria-pressed': k === arm, onclick: () => this.change({ arm: k }) }, this.thumbs['arm_' + k] ? h('img', { src: this.thumbs['arm_' + k], alt: '' }) : null, h('h3', ARMS[k].name), h('p', ARMS[k].text), h('small', 'Range ' + ARMS[k].range + ' m, reload ' + ARMS[k].reload + ' s'))))));
  }
  private ship() {
    const s = SHIPS[this.profile.ship], L = LAYOUT[this.profile.ship], bar = (n: string, v: number, t: string) => h('div.stat', h('label', n), h('div.track', h('i', { style: `transform:scaleX(${v.toFixed(2)})` })), h('span', t));
    return h('div', h('div.ships', ...(Object.keys(SHIPS) as ShipClassId[]).map((k) => h('button.hullcard' + (k === this.profile.ship ? '.on' : ''), { 'data-f': 's-' + k, 'aria-pressed': k === this.profile.ship, disabled: !this.afford(k), onclick: () => { if (k === this.profile.ship) return; if (this.where === 'room') this.change({ ship: k, fit: fitOut(k, this.profile.fit).upgrades }); else this.onShip(k); } }, this.thumbs[k] ? h('img', { src: this.thumbs[k], alt: '' }) : null, h('span', SHIPS[k].name), h('small', this.price(k))))),
      h('p.rule', this.where === 'room' ? 'Everyone starts with ' + RACE.startGold + ' gold. After this ship you have ' + (RACE.startGold - HULL_PRICE[this.profile.ship]) + ' left for upgrades: spend it under Upgrades. If another crew beats you, she leaves them ' + prizeOf({ role: 'player', cls: this.profile.ship }, true) + ' gold.' : !this.skipper ? 'Only the captain can change the ship. That is ' + this.chief + '.' : (this.progress?.gold ?? 0) + ' gold in the chest. Your old ship trades in for the price she cost' + (this.bill ? ', less ' + this.bill + ' for her repairs' : '') + ', and upgrades move across to the new one.'),
      h('div.detail', h('h2', s.name), h('p', s.blurb), bar('Speed', s.speed / 18, Math.round(s.speed * .82) + ' kn'), bar('Turning', s.turn / .8, Math.round(s.turn * 57) + '°/s'), bar('Hull', s.hull / 600, String(s.hull)), bar('Broadside', L.guns.length * s.shot / 56, L.guns.length / 2 + ' guns'), bar('Hit damage', s.shot / 2, String(Math.round(AMMO.round.hull * s.shot))), bar('Reload', 3.2 / s.reload, s.reload + ' s'), bar('Upwind', 36 / (s.closest * 57.3), Math.round(s.closest * 57.3) + '°')));
  }
  private livery() {
    const l = this.profile.livery, name = h<HTMLInputElement>('input', { type: 'text', maxlength: 22, value: l.name, 'aria-label': 'Ship name', 'data-f': 'name' });
    name.oninput = () => {
      // Set sail uses the name immediately. Only rebuilding the preview can wait.
      this.profile = { ...this.profile, livery: { ...this.profile.livery, name: name.value.trim() || DEFAULT_LIVERY[this.profile.captain].name } };
      clearTimeout(this.renameTimer);
      this.renameTimer = window.setTimeout(() => this.onChange(), 250);
    };
    const paint = (k: 'hull' | 'stripe' | 'sail', label: string) => h('fieldset', h('legend', label), h('div.swatches', ...PAINT[k].map((c) => h('button.swatch' + (l[k] === c ? '.on' : ''), { style: 'background:' + c, 'aria-label': label + ' ' + c, 'aria-pressed': l[k] === c, 'data-f': k + c, onclick: () => this.change({}, { [k]: c }) })), h('input.swatch', { type: 'color', value: l[k], 'aria-label': label + ', any colour', onchange: (e: Event) => this.change({}, { [k]: (e.target as HTMLInputElement).value }) })));
    const pick = (k: 'emblem' | 'flag' | 'figurehead', label: string, ids: readonly string[], draw?: (g: CanvasRenderingContext2D, id: string) => void) => h('fieldset', h('legend', label), h('div.picks', ...ids.map((id) => { let art: HTMLElement | null = null; if (draw) { const [c, g] = hidpi(60, 40); draw(g, id); art = c; } else if (this.thumbs['fig_' + id]) art = h('img', { src: this.thumbs['fig_' + id], alt: '' }); return h('button.pick' + (l[k] === id ? '.on' : ''), { 'aria-pressed': l[k] === id, title: LABEL[id], 'data-f': k + id, onclick: () => this.change({}, { [k]: id }) }, art, h('span', LABEL[id])); })));
    return h('div.livery', h('fieldset', h('legend', 'Ship name'), name), paint('hull', 'Hull'), paint('stripe', 'Gun stripe'), paint('sail', 'Sails'), pick('emblem', 'Sail emblem', EMBLEMS, (g, id) => { if (id !== 'none') { g.translate(30, 20); g.scale(.36, .36); drawEmblem(g, id, '#3a2718', '#ecdfc0'); } }), pick('flag', 'Flag', FLAGS, (g, id) => drawFlag(g, id, 60, 40)), pick('figurehead', 'Figurehead', FIGUREHEADS.filter((f) => { const u = UNLOCKS.find((x) => x.slot === 'figurehead' && x.id === f); return !u || owns(this.career, u) || l.figurehead === f; })));
  }
  private sailing() {
    const a = this.profile.assist;
    return h('div', h('div.modes', h('button.modecard' + (a ? '.on' : ''), { 'data-f': 'm1', 'aria-pressed': a, onclick: () => this.change({ assist: true }) }, h('h3', 'Assisted'), h('p', 'The crew trims the sails to the wind. You just steer. You can point anywhere, even upwind, though slowly.')), h('button.modecard' + (a ? '' : '.on'), { 'data-f': 'm2', 'aria-pressed': !a, onclick: () => this.change({ assist: false }) }, h('h3', 'Manual'), h('p', 'You haul the yards yourself. Match the gold marks on the dial. Trim well and you outrun any assisted ship; point into the wind and you stop dead.'))),
      h('p.rule', 'Press a post’s key again to step onto the deck. The wheel stays where you leave it.'),
      controls());
  }
  /** what we would pay, or get back, to change into this ship: the yard mends the old one first, at our cost */
  private diff(k: ShipClassId) { return HULL_PRICE[k] - HULL_PRICE[(this.harbour && this.hull) || this.profile.ship] + this.bill; }
  private afford(k: ShipClassId) { return this.where === 'room' || (k === ((this.harbour && this.hull) || this.profile.ship) || (this.diff(k) <= (this.progress?.gold ?? 0) && (this.skipper || !this.harbour) && !(this.bill && this.shaken))); }
  private price(k: ShipClassId) { if (this.where === 'room') return HULL_PRICE[k] ? HULL_PRICE[k] + ' gold' : 'Free'; if (k === ((this.harbour && this.hull) || this.profile.ship)) return 'Yours'; const c = this.diff(k); return c < 0 ? -c + ' gold back' : c + ' gold'; }

  // ------------------------------------------------------------ the stores: hats, dyes, parrots
  private worn(slot: Slot): string { const p = this.profile; return (slot === 'kit' || slot === 'fitting' ? p[slot] : slot === 'pattern' || slot === 'smoke' || slot === 'light' || slot === 'figurehead' ? p.livery[slot] : p.look?.[slot]) ?? ''; }
  wear(slot: Slot, id: string) {
    this.slot = slot; if (slot === 'kit' || slot === 'fitting') this.change({ [slot]: id }); else if (slot === 'pattern' || slot === 'smoke' || slot === 'light' || slot === 'figurehead') this.change({}, { [slot]: id || (slot === 'figurehead' ? DEFAULT_LIVERY[this.profile.captain].figurehead : '') }); else this.change({ look: { ...(this.profile.look ?? plainLook()), [slot]: id } }); this.onTry(slot);
  }
  private stores() {
    const c = this.career, r = rankOf(c.xp), gold = this.progress?.gold ?? 0, lo = xpFor(r), hi = xpFor(r + 1), top = r >= RANKS.length;
    const art = (u: Unlock) => { if (u.colour) return h('i.dye', { style: 'background:' + u.colour }); if (u.slot === 'pattern') { const [cv, g] = hidpi(78, 54); g.fillStyle = this.profile.livery.sail; g.fillRect(0, 0, 78, 54); drawPattern(g, u.id, this.profile.livery.sail, 78, 54); return cv; } const t = this.thumbs[(u.slot === 'figurehead' ? 'fig' : u.slot) + '_' + u.id]; return t ? h('img', { src: t, alt: '' }) : null; };
    const card = (u: Unlock) => {
      const on = this.worn(u.slot) === u.id, has = owns(c, u), locked = !has && r < u.rank, words = !!u.text;
      return h('div.ware' + (on ? '.on' : '') + (locked ? '.locked' : '') + (words ? '.words' : ''), h('button.try', { 'data-f': 'w-' + u.slot + u.id, 'aria-pressed': on, onclick: () => this.wear(u.slot, on ? '' : u.id) }, art(u), h('b', u.name), words ? h('small', u.text) : null),
        has ? h('span.state', on ? 'Wearing' : 'Yours') : locked ? h('span.state', 'Rank ' + u.rank + ': ' + rankName(u.rank)) : h('button.buy', { 'data-f': 'b-' + u.slot + u.id, disabled: gold < u.gold, onclick: () => this.onUnlock(u) }, u.gold + ' gold'));
    };
    return h('div.stores', h('div.rank', h('h2', rankName(r)), h('span', 'Rank ' + r + ' of ' + RANKS.length), h('div.track', h('i', { style: `transform:scaleX(${(top ? 1 : (c.xp - lo) / (hi - lo)).toFixed(3)})` })), h('small', top ? c.xp + ' experience' : (hi - c.xp) + ' experience to ' + rankName(r + 1)), h('b.gold', gold + ' gold')), this.where === 'room' ? h('p.fine', 'This is your own purse, kept between races. It has nothing to do with the ship\'s chest.') : null,
      h('p.fine', 'Try on anything. What you have not earned stays here when you sail.'), ...ORDER.map((s) => h('fieldset', h('legend', SLOTS[s]), h('div.wares' + (s === 'kit' || s === 'fitting' ? '.two' : ''), ...UNLOCKS.filter((u) => u.slot === s).map(card)))));
  }
  private repairs(gold: number) {
    const bill = this.bill, pay = Math.min(bill, Math.floor(gold)), to = Math.floor(100 * Math.min(1, (this.timbers.hull + pay / MEND.price) / this.timbers.hullMax));
    return h('div.upgrade', h('div', h('h3', 'Repairs'), h('p', !bill ? 'The hull is sound.' : 'Hull at ' + this.sound + '%. ' + (this.shaken ? 'Nobody will work on her until the guns have been quiet for ' + MEND.quiet + ' seconds.' : pay > 0 && pay < bill ? 'Your gold will bring her to ' + to + '%.' : 'Hull and rigging, at once.'))), h('div.buys', h('button', { 'data-f': 'repair', disabled: !bill || this.shaken || pay <= 0 || !this.skipper, onclick: () => this.onRepair() }, bill ? (pay || bill) + ' gold' : 'Sound')));
  }
  private refit() {
    const room = this.where === 'room', race = room || this.where === 'race', ship = this.profile.ship, plan = fitOut(ship, this.profile.fit), p = this.progress!, gold = room ? plan.gold : p.gold, have = room ? plan.upgrades : p.upgrades, set = (k: UpgradeId, n: number) => this.change({ fit: { ...plan.upgrades, [k]: n } });
    return h('div', h('p.purse-line', h('b', String(gold)), ...(room ? [' of ' + RACE.startGold + ' gold left in the ship\'s chest, after the ' + SHIPS[ship].name.toLowerCase() + ' and these upgrades.'] : [race ? ' gold in the ship\'s chest, ' : ' gold in the chest, ', h('b', String(p.sunk)), p.sunk === 1 ? ' ship sunk, ' : ' ships sunk, ', h('b', String(p.taken)), ' taken.'])),
      this.harbour ? this.repairs(gold) : null,
      ...(Object.keys(UPGRADES) as UpgradeId[]).map((k) => { const u = UPGRADES[k], lvl = have[k], cost = refitCost(k, lvl, race); return h('div.upgrade', h('div', h('h3', u.name), h('p', u.text), h('div.pips', { 'aria-label': 'level ' + lvl + ' of ' + u.cost.length }, ...u.cost.map((_, i) => h('i' + (i < lvl ? '.on' : ''))))), h('div.buys', room && lvl ? h('button.less', { 'data-f': 'd-' + k, 'aria-label': 'One level less of ' + u.name, onclick: () => set(k, lvl - 1) }, 'Undo') : null, h('button', { 'data-f': 'u-' + k, disabled: cost === undefined || gold < cost || (race && !this.skipper), onclick: () => (room ? set(k, lvl + 1) : this.onBuy(k)) }, cost === undefined ? 'Finished' : cost + ' gold'))); }),
      h('p.rule', room ? 'This is how you start every race. Nobody starts with everything: win the rest by beating other ships. You are the captain, so what you choose here goes for everyone aboard.' : race && !this.skipper ? 'Only the captain spends the ship\'s gold. That is ' + this.chief + ': say what you would like.' : race ? 'Upgrades last for this race. You can still be shot at.' : 'Every port marked with an anchor on the chart can do this work. Your gold, treasures and upgrades come with you.'), race ? null : h('button.plain', { onclick: () => { if (confirm('Start over? This clears your gold, treasures, upgrades, rank and everything from the Stores.')) this.onReset(); } }, 'Start a new career'));
  }
}

/** The dockyard and the pause menu share the same reference. */
export function controls() {
  const row = (keys: string[], action: string) => h('tr', h('td', ...keys.map(key)), h('td', action));
  return h('table.controls', h('tbody',
    row(['A', 'D'], 'Steer'),
    row(['W', 'S'], 'Make sail or slow down'),
    row(['B'], 'Drop or weigh anchor'),
    row(['M'], 'Open or stow the chart'),
    row(['H'], 'Visit the shipyard at a port'),
    row(['Mouse'], 'Look and aim. Drag if the cursor is free'),
    row(['Wheel'], 'Adjust camera distance or rifle zoom (4×–12×)'),
    row(['V'], 'Zoom at the helm or guns'),
    row(['F'], 'Take or leave the helm'),
    row(['G'], 'Take or leave the guns'),
    row(['P'], 'Take or leave the pump. Fight fires and mend up to ' + MEND.most * 100 + '% hull'),
    row(['L'], 'Leave any post for the deck'),
    row(['Click', 'Space'], 'Fire a broadside'),
    row(['Shift'], 'Hold at the guns to follow your shot to impact'),
    row(['1', '2', '3'], 'Round, chain or heated shot'),
    row(['Z', 'X', 'C'], 'Horn, powder keg or Kraken Bell'),
    row(['T'], 'Toggle assisted sailing'),
    row(['Q', 'E'], 'Haul the yards in manual sailing'),
    row(['Y'], 'Throw grapnels at a ship alongside'),
    row(['F'], 'Open a chest ashore'),
    row(['W', 'S'], 'Walk into the mainmast ladder to climb. Walk through the gap in the rail to descend'),
    row(['WASD'], 'Walk or swim'),
    row(['Shift'], 'Run or swim faster'),
    row(['Space'], 'Jump from the deck or crow’s nest. Jump onto a pier or swim ashore'),
    row(['Click', 'E'], 'Swing the cutlass'),
    row(['R'], 'Fire your sidearm. Right click also fires the pistol'),
    row(['V'], 'Toggle the rifle scope or hold right mouse to aim. Click or press R to fire'),
    row(['B'], 'Return from the pier, water or another deck. Swim close with treasure'),
    row(['Enter'], 'Chat with friends. Tab changes audience'),
    row(['N'], 'Use the microphone with friends'),
    row(['Esc'], 'Open or close this menu'),
  ));
}
