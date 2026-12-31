import { CAPTAINS, CREW_COLOURS, ITEMS, RACE, SHIPS } from '../../shared/content.ts';
import type { MemberInfo, RoomIn, RoomInfo } from '../../shared/room.ts';
import { rankName } from '../../shared/unlocks.ts';
import type { Voice } from '../voice.ts';
import type { Tab } from './dockyard.ts';
import { h, key } from './dom.ts';

/** Start or join a game with friends, pick crews, cast off, and see who won. */
export class Lobby {
  root = h('div.dock.lobby', { hidden: true }); room?: RoomInfo; me = ''; voice?: Voice; busy = ''; problem = ''; name = 'Captain'; code = '';
  onName: (n: string) => void = () => {}; onHost: () => void = () => {}; onJoin: (code: string) => void = () => {}; onLeave: () => void = () => {}; /** open the dockyard at one of its pages */ onDock: (tab: Tab) => void = () => {}; onBack: () => void = () => {}; tell: (m: RoomIn) => void = () => {}; private copied = 0; private key = '';
  get isOpen() { return !this.root.hidden; }
  open() { this.root.hidden = false; this.key = ''; this.render(); }
  close() { this.root.hidden = true; }
  invite() { return location.origin + '/?game=' + (this.room?.code ?? this.code); }

  render() {
    const k = JSON.stringify([this.room, this.me, this.voice?.on, this.voice?.hold, [...(this.voice?.speaking ?? [])], [...(this.voice?.muted ?? [])], this.busy, this.problem, this.copied > performance.now()]); if (k === this.key && this.isOpen) return; this.key = k;
    const at = document.activeElement as HTMLInputElement | null, f = at?.dataset?.f, sel = at?.selectionStart ?? null, old = this.root.querySelector('.body')?.scrollTop ?? 0;
    this.root.replaceChildren(this.room ? this.inside(this.room) : this.door());
    if (f) { const e = this.root.querySelector(`[data-f="${f}"]`) as HTMLInputElement | null; e?.focus(); if (sel !== null && e?.setSelectionRange) try { e.setSelectionRange(sel, sel); } catch { /* not a text box */ } } const b = this.root.querySelector('.body'); if (b) b.scrollTop = old;
  }
  /** before you are in a game */
  private door() {
    const name = h<HTMLInputElement>('input', { type: 'text', maxlength: 24, value: this.name, 'data-f': 'name', 'aria-label': 'Your name' }), code = h<HTMLInputElement>('input.code', { type: 'text', maxlength: 6, value: this.code, placeholder: 'ABC234', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', 'data-f': 'code', 'aria-label': 'Invite code' });
    name.oninput = () => { this.name = name.value; this.onName(name.value.trim() || 'Captain'); }; code.oninput = () => { code.value = this.code = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    const join = () => { if (this.code.length === 6) this.onJoin(this.code); else { this.problem = 'An invite code has six letters and numbers.'; this.render(); } };
    return h('section.bill', h('header', h('span.kicker', 'Two to eight players, up to six crews'), h('h1', 'Sail with friends')), h('div.body',
      h('fieldset', h('legend', 'Your name'), name), h('p.rule', 'One treasure at a time, on an island nobody can guess, and you learn which two ports will take it once somebody has it aboard. Fetch it and lie at one of those piers to unload, or take it from whoever did. With it aboard, a ship is a knot or two slower. First crew to bank ' + RACE.goal + ' wins.'),
      this.problem ? h('p.problem', { role: 'alert' }, this.problem) : null,
      h('form.join', { onsubmit: (e: Event) => { e.preventDefault(); join(); } }, h('fieldset', h('legend', 'Join with an invite code'), h('div.row', code, h('button.dark', { type: 'submit', disabled: !!this.busy }, 'Join')))),
      h('fieldset', h('legend', 'Or start your own'), h('button.dark.wide', { 'data-f': 'host', disabled: !!this.busy, onclick: () => this.onHost() }, this.busy || 'Start a new game'))),
      h('footer', h('button.next', { onclick: () => this.onBack() }, 'Back to the dockyard')));
  }
  private inside(r: RoomInfo) {
    const link = this.invite(), copy = async () => { try { await navigator.clipboard.writeText(link); this.copied = performance.now() + 2500; this.render(); setTimeout(() => this.render(), 2600); } catch { prompt('Copy this link', link); } }, mine = r.members.find((m) => m.id === this.me);
    const head = h('header', h('span.kicker', 'Invite code'), h('div.bigcode', { 'aria-label': 'Invite code ' + r.code.split('').join(' ') }, r.code), h('button.tiny.copy', { 'data-f': 'copy', onclick: copy }, this.copied > performance.now() ? 'Link copied' : 'Copy invite link'));
    return h('section.bill', head, ...(mine && mine.crew >= 0 ? this.ready(r, mine) : this.choose(r)));
  }
  /** first question for anyone who arrives: whose ship? */
  private choose(r: RoomInfo) {
    const sea = r.phase === 'sea', free = r.crews.findIndex((c) => !c), take = (k: number) => this.tell({ t: 'crew', crew: k });
    return [h('div.body', h('h2.ask', 'Which ship will you sail in?'), h('p.fine', sea ? 'The race is under way. Choose, and you go straight aboard.' : 'You can change your mind until the race starts.'),
      ...r.crews.map((c, k) => { if (!c) return null; const who = r.members.filter((m) => m.crew === k), cap = who.find((m) => m.id === c.skipper), full = who.length >= RACE.crewMax, rest = who.filter((m) => m !== cap).map((m) => m.name); return h('div.crew.pickme', { style: '--crew:' + CREW_COLOURS[k] }, h('div', h('h3', c.name), h('p', SHIPS[c.ship].name + ', ' + who.length + ' of ' + RACE.crewMax + ' aboard'), h('p', 'Captain: ', h('b', cap?.name ?? ''), rest.length ? '. With ' + rest.join(', ') : '')), h('button.dark', { 'data-f': 'crew' + k, disabled: full, onclick: () => take(k) }, full ? 'Full' : 'Join crew')); }),
      free < 0 ? h('p.fine', 'All six ships have a captain, so join one of them.') : h('div.crew.pickme.own', { style: '--crew:' + CREW_COLOURS[free] }, h('div', h('h3', 'A ship of your own'), h('p', 'You are the captain: you pick the ship, her upgrades and paint, and spend her gold. Friends can join you.')), h('button.dark', { 'data-f': 'own', onclick: () => take(free) }, 'Be captain')),
      h('div.setup.one', this.change('look', 'Your character, ship and paint', 'Set them up before you choose', 'captain')), this.talk()),
      h('footer', h('button.next', { 'data-f': 'leave', onclick: () => this.onLeave() }, 'Leave'))];
  }
  /** one thing that can be changed, and what it is now */
  private change(id: string, what: string, now: string, tab: Tab) { return h('button.edit', { 'data-f': 'edit-' + id, onclick: () => this.onDock(tab) }, h('span', what), h('b', now), h('em', 'Change')); }
  private talk() { const v = this.voice; return v ? h('div.opts', h('button.tiny' + (v.on ? '.live' : ''), { 'data-f': 'mic', onclick: () => void v.want(!v.on).then(() => this.render()) }, v.on ? 'Microphone on' : 'Turn on microphone'), h('label', h('input', { type: 'checkbox', checked: v.hold, 'data-f': 'hold', onchange: (e: Event) => { v.hold = (e.target as HTMLInputElement).checked; void v.key(false); this.render(); } }), 'Only while I hold ', key('N'))) : null; }
  /** in a crew: set up the ship, then say you are ready */
  private ready(r: RoomInfo, mine: MemberInfo) {
    const host = r.host === this.me, v = this.voice, own = r.crews[mine.crew]!, captain = own.skipper === this.me, chief = r.members.find((m) => m.id === own.skipper)?.name ?? '', fitted = Object.values(own.upgrades).reduce((a, b) => a + b, 0);
    const person = (m: MemberInfo) => h('li' + (m.away ? '.away' : '') + (v?.speaking.has(m.id) ? '.speaking' : ''), h('span.mic' + (m.mic ? '.on' : ''), { title: m.mic ? 'Microphone on' : 'Microphone off' }), h('b', m.name), h('small', m.away ? 'reconnecting' : [m.crew >= 0 && r.crews[m.crew]?.skipper === m.id ? 'captain' : '', m.id === r.host ? 'host' : '', rankName(m.rank)].filter(Boolean).join(', ')),
      m.crew < 0 ? h('span.ready', 'Choosing') : h('span.ready' + (m.ready ? '.yes' : ''), m.ready ? 'Ready' : 'Not ready'), m.id !== this.me ? h('button.tiny', { 'data-f': 'mute' + m.id, onclick: () => { if (v?.muted.has(m.id)) v.muted.delete(m.id); else v?.muted.add(m.id); this.render(); } }, v?.muted.has(m.id) ? 'Unmute' : 'Mute') : null, host && m.id !== this.me ? h('button.tiny', { 'data-f': 'kick' + m.id, onclick: () => { if (confirm('Put ' + m.name + ' ashore? They will not be able to come back to this game.')) this.tell({ t: 'kick', id: m.id }); } }, 'Remove') : null);
    const card = (k: number) => { const c = r.crews[k]!, who = r.members.filter((m) => m.crew === k), us = k === mine.crew; return h('div.crew' + (us ? '.mine' : ''), { style: '--crew:' + CREW_COLOURS[k] }, h('header', h('h3', c.name), h('small', SHIPS[c.ship].name + ', ' + who.length + ' of ' + RACE.crewMax), us ? h('button.tiny', { 'data-f': 'swap', onclick: () => this.tell({ t: 'crew', crew: -1 }) }, 'Change crew') : null), h('ul', ...who.map(person)),
      us ? h('div.setup', ...(captain ? [this.change('ship', 'Ship', SHIPS[own.ship].name, 'ship'), this.change('refit', 'Upgrades', (fitted ? fitted + ' fitted, ' : '') + own.gold + ' gold left', 'refit'), this.change('paint', 'Name and paint', own.name, 'livery')] : []), this.change('look', 'Your character', CAPTAINS[mine.captain].name, 'captain')) : null, us && !captain ? h('p.fine', chief + ' is the captain, and chooses the ship, her upgrades and her paint.') : null); };
    const lost = r.members.filter((m) => m.crew < 0), pick = ['None', 'Few', 'Some', 'Many'];
    return [h('div.body', r.results ? this.results(r) : null, card(mine.crew), ...r.crews.map((c, k) => (c && k !== mine.crew ? card(k) : null)), lost.length ? h('div.crew.lost-hands', h('header', h('h3', 'Still choosing a ship')), h('ul', ...lost.map(person))) : null,
      h('p.fine.gold-rule', h('b', 'Gold. '), 'Each ship starts with ' + RACE.startGold + ' in one chest that the whole crew fills. Every ship you beat leaves gold in crates, and other players leave the most. Only the captain spends it, here or at any port. When the race ends, everyone is paid a share into their own purse for the Stores.'),
      h('div.opts', host ? h('label', 'Computer ships', h('select', { 'data-f': 'traffic', onchange: (e: Event) => this.tell({ t: 'options', traffic: +(e.target as HTMLSelectElement).value, kits: r.kits }) }, ...pick.map((t, n) => h('option', { value: n, selected: r.traffic === n }, t)))) : h('span', 'Computer ships: ' + pick[r.traffic].toLowerCase()), host ? h('label', h('input', { type: 'checkbox', checked: r.kits, 'data-f': 'kits', onchange: (e: Event) => this.tell({ t: 'options', traffic: r.traffic, kits: (e.target as HTMLInputElement).checked }) }), 'Allow kit and ship fittings') : h('span', 'Kit and fittings: ' + (r.kits ? 'allowed' : 'off'))),
      this.talk(), h('p.fine', 'Computer ships leave the treasure alone. Some run, some mind their own business, and a few come after you. At sea you hear your own crew anywhere and other players when they are near. Voice connects players directly, so it shares your internet address with them.')),
      h('p.waiting' + (r.count ? '.go' : ''), { role: 'status' }, this.waiting(r)), h('footer', h('button.next', { 'data-f': 'leave', onclick: () => this.onLeave() }, 'Leave'), h('button.sail' + (mine.ready ? '.on' : ''), { 'data-f': 'ready', 'aria-pressed': mine.ready, onclick: () => this.tell({ t: 'ready', on: !mine.ready }) }, mine.ready ? 'Not yet' : 'Ready'))];
  }
  /** who are we waiting for? */
  private waiting(r: RoomInfo) {
    if (r.count) return 'Everyone is ready. Casting off in ' + r.count + '.'; if (r.members.length < 2) return 'Nobody else is here yet. Friends can also join after you cast off.';
    const slow = r.members.filter((m) => !m.ready || m.away).sort((a, b) => +(b.id === this.me) - +(a.id === this.me)), names = slow.map((m) => (m.id === this.me ? 'you' : m.name)); if (slow.length === 1 && slow[0].crew < 0) return 'Waiting for ' + names[0] + ' to choose a ship.'; return 'Waiting for ' + (names.length > 3 ? names.length + ' players' : names.length > 2 ? names[0] + ', ' + names[1] + ' and ' + names[2] : names.join(' and ')) + '.';
  }
  private results(r: RoomInfo) {
    const { winner, crews } = r.results!, w = crews.find((c) => c.id === winner), mine = crews.find((c) => c.id === 'crew' + ((r.members.find((m) => m.id === this.me)?.crew ?? -1) + 1));
    return h('div.results', h('h2', !w ? 'A draw' : w === mine ? 'Your crew wins!' : w.name + ' wins'), h('table', h('tbody', ...[...crews].sort((a, b) => +(b.id === winner) - +(a.id === winner) || b.score - a.score || b.gold - a.gold).map((c) => h('tr', h('td', h('i.dot', { style: 'background:' + c.colour }), c.name), h('td', c.score + ' banked'), h('td', Math.max(0, c.gold) + ' gold won'), h('td', c.bank.map((i) => ITEMS[i].name).join(', ')))))));
  }
}
