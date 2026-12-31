import { AMMO, ARMS, CAPTAINS, ISLANDS, ITEMS, LAYOUT, RACE, REFRESH, SHIPS, prizeOf, reloadSeconds } from '../../shared/content.ts';
import { onLadder } from '../../shared/feet.ts';
import { speedThroughWater } from '../../shared/handling.ts';
import { bearing, clamp, wrap } from '../../shared/math.ts';
import { idealBrace, sailName, windOff } from '../../shared/sea.ts';
import { TERRAIN, islandById } from '../../shared/terrain.ts';
import { gunSide, powers, railOf, runnerOf } from '../../shared/world.ts';
import { rankName, rankOf, xpFor } from '../../shared/unlocks.ts';
import type { AmmoId, ItemId, PlayerState, ShipState, Snapshot, ToolId, TreasureState } from '../../shared/types.ts';
import { rigHeight } from '../render/rig.ts';
import { standing } from '../render/personview.ts';
import { boardingRoute, Impacts, rudderTip, shoreBearing } from './instruments.ts';
import { postLabel, prompts } from './actions.ts';
import { drawChart } from './chart.ts';
import { h, hidpi, key, show, text } from './dom.ts';

/** who is in the game with us, and who is talking. Absent when sailing alone. */
export interface Party { lost: boolean; mic: boolean; live: boolean; hold: boolean; members: { id: string; name: string; colour: string; mic: boolean; away: boolean; speaking: boolean; muted: boolean }[] }

type Project = (x: number, y: number, z: number, captain?: PlayerState) => { x: number; y: number; ok: boolean };

const PORT = '#8fd3e8', PAPER = '#f4ead2', BRASS = '#e0aa4b', RED = '#e2553f', DROP = '#4fc4ff', DEG = Math.PI / 180;
const ROMAN = ['chain', 'heated', 'horn', 'keg', 'bell', 'ram'] as ItemId[];

export class Hud {
  root: HTMLElement; chartOpen = false; private toastBox = h('div.toasts', { 'aria-live': 'polite' }); private labels = h('div.labels'); private pool = new Map<number, { el: HTMLElement; name: HTMLElement; bar: HTMLElement; dist: HTMLElement }>();
  private gold = h('b', '0'); private chest = h('small'); private relics = h('div.relics'); private goal = h('p.goal'); private prompt = h('div.prompt'); private post = h('div.post.seat.on'); private cross = h('div.cross', h('i')); private hurt = h('div.hurt'); private pip = h('div.pip', { hidden: true });
  private bankLabel = h('span');
  private xpText = h('span'); private xpBar = h('i'); private xpKey = ''; private race = h('div.race', { hidden: true }); private raceKey = ''; private clock = h('b.clock'); private party = h('div.party', { hidden: true }); private partyKey = ''; private bankBar = h('i'); private banking = h('div.banking', { hidden: true }, this.bankLabel, h('div.track', this.bankBar)); private lost = h('div.lost', { hidden: true }, 'Connection lost. Rowing back...');
  private hpBar = h('i'); private pistolBar = h('i'); private pistolText = h('span'); private range = h('small');
  private scopeHit = h('b.scope-hit');
  private glass = h('div.scope', { hidden: true }, h('i'), h('span.reticle'), this.scopeHit, this.range);
  private far = 45; private duel = h('div.duel', { hidden: true }, h('div.vital', h('label', 'Health'), h('div.track', this.hpBar)), h('div.pistol', this.pistolText, h('div.track', this.pistolBar))); private people = new Map<string, { el: HTMLElement; name: HTMLElement; bar: HTMLElement }>();
  private strip = hidpi(560, 64); private mini = hidpi(184, 184); private dial = hidpi(212, 212); private big = hidpi(760, 760);
  private sailText = h('span'); private knots = h('b'); private shipName = h('span.ship-name'); private shipClass = h('small'); private hullBar = h('i'); private rigBar = h('i'); private hullNum = h('span'); private rigNum = h('span'); private sailBar = h('i'); private portBar = h('i'); private starBar = h('i'); private ammo = h('div.chips'); private tools = h('div.chips'); private modeText = h('button.mode', { tabindex: -1 }); private overlay = h('div.overlay', { hidden: true }); private chart = h('div.chart', { hidden: true }); private relicKey?: string; private chipKey = '';
  private broadside = h('div.broadside', { hidden: true });
  private impacts = new Impacts();
  private strikes = h('div.strikes', { hidden: true });
  private nextChart = 0;
  private legend = h('span'); onMode: () => void = () => {};
  constructor() {
    const meter = (label: string, bar: HTMLElement, num: HTMLElement | null, cls: string) => h('div.meter.' + cls, h('label', label), h('div.track', bar), num);
    this.chart.append(h('h2', 'Chart of the Zephyr Sea'), this.big[0], h('p', this.legend, key('M'), ' to stow the chart.')); this.modeText.onclick = () => this.onMode();
    this.root = h('div.hud', { hidden: true }, this.glass, this.hurt, this.labels,
      h('div.tl', h('div.purse', h('span.coin'), this.gold, ' gold', this.chest), h('div.xp', this.xpText, h('div.track', this.xpBar)), this.race, this.relics, this.goal), h('div.top', this.strip[0]), h('div.tr', this.mini[0], this.party),
      h('div.bl', this.dial[0], h('div.dial-text', this.sailText, h('div', this.knots, ' knots'), this.modeText)),
      h('div.br', h('div.ship-line', this.shipName, this.shipClass), meter('Hull', this.hullBar, this.hullNum, 'hull'), meter('Rigging', this.rigBar, this.rigNum, 'rig'), meter('Sail set', this.sailBar, null, 'sail'), h('div.guns', h('div', h('label', 'Port guns'), h('div.track', this.portBar)), h('div', h('label', 'Starboard guns'), h('div.track', this.starBar))), this.ammo, this.tools),
      h('div.mid', this.banking, this.prompt, this.duel, this.post), this.cross, this.pip, this.broadside, this.strikes, this.toastBox, this.chart, this.overlay, this.lost);
  }
  reset() {
    this.chartOpen = false;
    this.nextChart = 0;
    this.impacts = new Impacts();
    this.toastBox.replaceChildren();
    this.dismiss();
  }
  guns(status?: { ready: boolean; text: string }) {
    show(this.broadside, !!status);
    if (!status) return;
    text(this.broadside, status.text);
    this.broadside.classList.toggle('ready', status.ready);
  }
  impact(time: number, rig: boolean) {
    this.impacts.record(time, rig);
    if (this.glass.hidden) this.hitMark();
  }
  toast(msg: string, kind = '') { if (!msg) return; const t = h('div.toast' + (kind ? '.' + kind : ''), msg); this.toastBox.prepend(t); while (this.toastBox.children.length > 5) this.toastBox.lastChild!.remove(); setTimeout(() => t.classList.add('gone'), 3600); setTimeout(() => t.remove(), 4200); return t; }
  card(title: string, kicker: string, body: string, foot: string, ms = 7500) { const c = h('div.found', h('span.kicker', kicker), h('h2', title), h('p', body), foot ? h('p.foot', foot) : null); this.root.querySelector('.found')?.remove(); this.root.append(c); setTimeout(() => c.classList.add('gone'), ms); setTimeout(() => c.remove(), ms + 600); }
  dismiss() { this.root.querySelector('.found')?.remove(); }
  /** where to aim to hit a moving target */
  lead(p?: { x: number; y: number; ok: boolean }) { show(this.pip, !!p?.ok); if (p?.ok) this.pip.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) rotate(45deg)`; }
  /** looking down a rifle's telescope, and how far off whoever is under the crosshair stands */
  scope(on: boolean, power = 8, distance?: number, ready = true) {
    if (!on && !this.glass.hidden) this.scopeHit.classList.remove('hit');
    show(this.glass, on);
    this.far = on ? ARMS.rifle.range + 40 : 45;
    if (!on) return;
    const beyond = distance !== undefined && distance >= ARMS.rifle.range;
    this.glass.classList.toggle('on', ready && distance !== undefined && !beyond);
    const metres = distance === undefined ? '' : ' · ' + Math.round(distance) + ' m';
    text(this.range, power + '×' + metres + (beyond ? ' · Out of range' : ''));
  }
  hitMark(head = false) {
    const mark = this.glass.hidden ? this.cross : this.scopeHit;
    mark.classList.toggle('head', head);
    mark.classList.remove('hit');
    void mark.offsetWidth;
    mark.classList.add('hit');
  }
  ouch() { this.hurt.classList.remove('on'); void this.hurt.offsetWidth; this.hurt.classList.add('on'); }

  update(s: Snapshot, me: PlayerState, ship: ShipState, camYaw: number, project: Project, bearsOn: boolean, found: ItemId[], xp: number, party?: Party) {
    const m = s.match, T = m?.treasures ?? [], runners = T.map((t) => runnerOf(t, s.players)).filter((p) => !!p), hold = (crew: string) => T.filter((t) => t.at === 'hold' && t.crew === crew && !runnerOf(t, s.players)), ours = hold(me.crew), drops = [...new Set((ours.length ? ours : T.filter((t) => t.at === 'hold' && !runnerOf(t, s.players))).flatMap((t) => t.ports))]; text(this.gold, String(me.progress.gold)); { const c = s.players.find((q) => q.id === ship.owner); text(this.chest, !m ? '' : ship.owner === me.id ? "in your ship's chest" : "in the ship's chest. " + (c?.name ?? 'The captain') + ' spends it'); } this.drawXp(xp); this.drawRace(s, me); this.drawParty(s, me, party); show(this.lost, !!party?.lost); show(this.banking, !m?.winner && ship.banking > 0); if (ship.banking > 0) this.bankBar.style.transform = `scaleX(${clamp(ship.banking / RACE.bankTime).toFixed(3)})`;
    if (ship.banking > 0) text(this.bankLabel, 'Unloading · ' + Math.ceil(RACE.bankTime - ship.banking) + ' s');
    const hits = this.impacts.label(s.time);
    show(this.strikes, !m?.winner && !!hits && me.station === 'guns');
    text(this.strikes, hits);
    const rk = m ? 'race' : me.progress.items.join();
    if (rk !== this.relicKey) {
      this.relicKey = rk;
      this.relics.classList.toggle('race', !!m);
      show(this.relics, !m && me.progress.items.length > 0);
      if (!m) this.relics.replaceChildren(...ROMAN.filter(i => me.progress.items.includes(i))
        .map(i => h('span.got', { title: ITEMS[i].text }, ITEMS[i].name)));
    }
    if (m) {
      const boss = m.boss && s.ships.some(q => q.role === 'boss' && !q.sinking);
      const line = (t: TreasureState) => {
        const item = ITEMS[t.item].name, runner = runnerOf(t, s.players);
        if (t.at === 'island') return item + ' · ' + ISLANDS[t.island].name;
        if (t.at === 'sea') return item + ' · Adrift';
        if (runner) return item + ' · ' + (runner.id === me.id ? 'Carrying' : runner.name);
        const crew = t.crew === me.crew ? 'Your hold' : m.crews.find(c => c.id === t.crew)?.name ?? 'Another crew';
        return item + ' · ' + crew + ' → ' + t.ports.map(k => ISLANDS[k].name).join(' or ');
      };
      this.goal.classList.toggle('hot', !!T.length); const words = m.winner ? [] : T.length ? T.map(line) : boss ? ['Flying Dutchman · 1 treasure'] : [], k = words.join('|'); if (this.goal.dataset.k !== k) { this.goal.dataset.k = k; this.goal.replaceChildren(...words.map((x) => h('span', x))); }
    }
    else {
      // A previous race may have used the same goal text, but solo overwrites its nodes.
      if (this.goal.dataset.k !== undefined) delete this.goal.dataset.k;
      this.goal.classList.remove('hot');
      text(this.goal, me.progress.victory ? 'The sea is yours. Ships sunk: ' + me.progress.sunk + ', taken: ' + me.progress.taken : me.progress.items.length < 6 ? `Treasures ${me.progress.items.length} / 6` : 'The Flying Dutchman is loose');
    }
    const target = ship.grappled && me.station === 'deck' && !me.aloft && !me.aboard && !me.down && !me.respawn && !m?.winner
      ? s.ships.find((q) => q.id === ship.grappled && !q.sinking && !q.struck) : undefined;
    const guide = target ? boardingRoute(me, ship, target, camYaw) : shoreBearing(me, ship, found, camYaw);
    // compass strip
    { const g = this.strip[1], W = 560, px = 3.1; g.clearRect(0, 0, W, 64); g.textAlign = 'center'; const deg = camYaw / DEG; g.font = '600 14px "Alegreya Sans", sans-serif';
      for (let d = -90; d <= 90; d++) { const a = Math.round(deg) + d, x = W / 2 + (a - deg) * px, m = ((a % 360) + 360) % 360; if (m % 5) continue; const fade = 1 - Math.abs(x - W / 2) / (W / 2); g.globalAlpha = clamp(fade * 1.8); g.fillStyle = PAPER; g.fillRect(x - .75, 0, 1.5, m % 45 === 0 ? 13 : m % 15 === 0 ? 9 : 5); if (m % 45 === 0) { g.font = '17px "IM Fell English SC", serif'; g.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][m / 45], x, 30); } }
      const loose = me.station === 'ashore' || me.station === 'swim', ox = loose ? me.px : ship.x, oz = loose ? me.pz : ship.z; g.font = '700 13px "Alegreya Sans", sans-serif'; let near: { a: number; x: number; t: string; c: string } | undefined;
      if (!guide) for (const i of TERRAIN) { const it = ISLANDS[i.id].item, drop = ours.some((t) => t.ports.includes(i.id)), want = it && !found.includes(it), tx = i.dock[0], tz = i.dock[1]; if (!want && it) continue; const dist = Math.hypot(tx - ox, tz - oz), a = wrap(bearing(tx - ox, tz - oz) - camYaw) / DEG, x = W / 2 + a * px; if (Math.abs(a) > 86) continue; g.globalAlpha = clamp((1 - Math.abs(x - W / 2) / (W / 2)) * 2.2); const tint = want ? BRASS : drop ? DROP : i.id === 'meridian' ? PAPER : PORT; g.fillStyle = tint; g.save(); g.translate(x, 40); g.rotate(Math.PI / 4); { const r = drop ? 6 : 3.5; g.fillRect(-r, -r, r * 2, r * 2); } g.restore(); if (Math.abs(a) < 13 && (!near || Math.abs(a) < Math.abs(near.a))) near = { a, x, t: (drop ? 'Unload at ' : '') + ISLANDS[i.id].name + ', ' + Math.round(dist) + ' m', c: tint }; }
      const spot = (x0: number, z0: number, c: string, label: string) => { const a = wrap(bearing(x0 - ox, z0 - oz) - camYaw) / DEG, x = W / 2 + a * px; if (Math.abs(a) > 86) return; g.globalAlpha = clamp((1 - Math.abs(x - W / 2) / (W / 2)) * 2.2); g.fillStyle = c; g.beginPath(); g.arc(x, 40, 5, 0, 7); g.fill(); g.strokeStyle = BRASS; g.lineWidth = 2; g.stroke(); if (Math.abs(a) < 13 && (!near || Math.abs(a) < Math.abs(near.a))) near = { a, x, t: label + ', ' + Math.round(Math.hypot(x0 - ox, z0 - oz)) + ' m', c: PAPER }; };
      if (loose && guide?.label !== 'Your ship') spot(ship.x, ship.z, m?.crews.find((c) => c.id === me.crew)?.colour ?? PAPER, 'Your ship');
      for (const r of runners) if (r.id !== me.id) spot(r.px, r.pz, BRASS, r.name + ' has treasure');
      if (m) { for (const c of m.crews) { const q = s.ships.find((o) => o.id === c.ship); if (q && q.id !== ship.id && !q.sinking && hold(c.id).length) spot(q.x, q.z, c.colour, c.name + ' has treasure'); } } if (m) { for (const c of s.crates) if (c.item) spot(c.x, c.z, BRASS, ITEMS[c.item].name + ' adrift'); }
      if (guide) {
        const a = guide.angle / DEG, x = W / 2 + clamp(a, -81, 81) * px;
        const left = a < -12 && guide.distance > 3, right = a > 12 && guide.distance > 3;
        g.globalAlpha = 1;
        g.fillStyle = guide.label === 'Chest' ? BRASS : PORT;
        g.beginPath();
        g.moveTo(x, 33); g.lineTo(x + 6, 40); g.lineTo(x, 47); g.lineTo(x - 6, 40); g.fill();
        g.fillText((left ? '◀  ' : '') + guide.label + ' · ' + guide.distance + ' m' + (right ? '  ▶' : ''), W / 2, 61);
      } else if (near) { g.globalAlpha = 1; g.fillStyle = near.c; g.fillText(near.t, near.x, 58); }
      g.globalAlpha = 1; g.fillStyle = RED; g.beginPath(); g.moveTo(W / 2 - 5, 0); g.lineTo(W / 2 + 5, 0); g.lineTo(W / 2, 8); g.fill(); }
    // Paint the charts at 20 Hz. Keep the compass and sights at display rate.
    if (s.time >= this.nextChart || this.chartOpen === this.chart.hidden) {
      this.nextChart = s.time + .05;
      const captain = (guide && !target) || me.aboard ? { ...standing(s, me), yaw: camYaw } : undefined;
      const cs = {
        me: ship, captain, ships: s.ships, mines: s.mines, found, wind: s.wind.from,
        crew: (q: ShipState) => {
          const c = q.crew ? m?.crews.find((o) => o.id === q.crew) : undefined;
          return c && { colour: c.colour, loaded: hold(c.id).length > 0, who: this.aboard(s, q) };
        },
        race: !!m, drops, adrift: [...runners.map((r) => ({ x: r.px, z: r.pz })), ...s.crates.filter((c) => c.item)],
        gold: s.crates.filter((c) => !c.item),
      };
      drawChart(this.mini[1], 184, cs, captain ? 180 : 330, captain?.x ?? ship.x, captain?.z ?? ship.z, false);
      show(this.chart, this.chartOpen);
      if (this.chartOpen) {
        text(this.legend, (captain ? 'Teal arrow marks you. ' : '') + 'Blue squares mark piers. Red crosses mark treasure. ' + (m ? 'Gold rings mark carriers and blue rings mark unloading ports. ' : ''));
        drawChart(this.big[1], 760, cs, 1180, 0, 0, true);
      }
    }
    const off = windOff(ship.heading, s.wind.from), cl = SHIPS[ship.cls].closest + (CAPTAINS[(s.players.find((p) => p.id === ship.owner) ?? me).captain].mods.closest ?? 0);
    if (this.glass.hidden && !this.chartOpen) this.drawDial(ship, s.wind.from, cl);
    text(this.sailText, ship.anchored ? 'At anchor' : ship.blessed > 0 ? 'Gale at your back' : ship.trim < 0 && ship.sail > .1 ? 'Sails aback!' : sailName(off, cl)); text(this.knots, (speedThroughWater(ship) * .82).toFixed(1)); text(this.modeText, ship.assist ? 'Assisted sailing (T)' : 'Manual sailing (T)');
    text(this.shipName, ship.livery.name); text(this.shipClass, SHIPS[ship.cls].name); const w = (e: HTMLElement, v: number) => { e.style.transform = `scaleX(${clamp(v).toFixed(3)})`; }; w(this.hullBar, ship.hull / ship.hullMax); w(this.rigBar, ship.rig / 100); w(this.sailBar, ship.sail); text(this.hullNum, String(Math.ceil(ship.hull))); text(this.rigNum, String(Math.ceil(ship.rig)));
    for (const [b, r] of [[this.portBar, ship.reload.port], [this.starBar, ship.reload.starboard]] as const) { w(b, 1 - r / ship.reloadTime); b.classList.toggle('ready', r <= 0); }
    const live = !m?.winner && !ship.sinking && !me.down && !me.respawn;
    const aboard = live && !me.aloft && !me.aboard && me.station !== 'ashore' && me.station !== 'swim';
    show(this.modeText, aboard && me.station === 'helm');
    this.drawEquipment(s, me, ship, aboard);
    const prompt = this.chartOpen || !this.glass.hidden ? [] : prompts(s, me, ship, camYaw, found);
    const id = prompt.map(q => typeof q === 'string' ? q : q.join('|')).join('#');
    if (this.prompt.dataset.k !== id) {
      this.prompt.dataset.k = id;
      this.prompt.replaceChildren(...prompt.map(q => typeof q === 'string' ? h('span', q) : h('span', key(q[0]), q[1])));
    }
    show(this.prompt, prompt.length > 0);
    const foot = (me.station === 'deck' || me.station === 'ashore') && live && !onLadder(me);
    show(this.duel, foot);
    if (foot) {
      w(this.hpBar, me.hp / me.hpMax);
      w(this.pistolBar, 1 - me.pistol / reloadSeconds(me.arm, me.kit));
      this.pistolBar.classList.toggle('ready', me.pistol <= 0 && !m?.truce);
      text(this.pistolText, m?.truce ? 'Truce · ' + Math.ceil(m.truce) + ' s' : me.pistol > 0 ? (Math.ceil(me.pistol * 10) / 10).toFixed(1) + ' s' : me.arm === 'rifle' ? 'Rifle' : 'Pistol');
    }
    const label = live && !this.chartOpen && this.glass.hidden ? postLabel(me, ship, s.players, s.ships) : '';
    text(this.post, label);
    show(this.post, !!label);
    this.post.classList.toggle('busy', me.busy > 0);
    show(this.cross, !m?.winner && me.down <= 0 && me.respawn <= 0 && (me.station === 'guns' || foot) && this.glass.hidden === true); this.cross.classList.toggle('bears', foot ? me.pistol <= 0 : bearsOn);
    this.drawLabels(s, ship, project, me.aboard); this.drawPeople(s, me, foot, project, party);
    if (m?.winner) {
      show(this.overlay, false);
      this.overlay.dataset.state = '';
      return;
    }
    const countdown = Math.ceil(me.respawn > 0 ? me.respawn : me.down);
    const overlay = (me.respawn > 0 ? ship.id + ship.livery.name : 'down') + '/' + countdown;
    if (this.overlay.dataset.state === overlay) return;
    this.overlay.dataset.state = overlay;
    if (me.respawn > 0) { this.overlay.replaceChildren(h('h2', ship.livery.name + ' is lost'), h('p', '' + (m && s.crates.some((c) => c.item) ? 'Treasure is adrift. ' : '') + 'The survivors are picked up far out. You have a new ship at the edge of the chart in ' + Math.ceil(me.respawn) + '.')); show(this.overlay, true); } else if (me.down > 0) { this.overlay.replaceChildren(h('h2', 'Struck down'), h('p', 'Your shipmates still hold the ship. Back on your feet in ' + Math.ceil(me.down) + '.')); show(this.overlay, true); } else show(this.overlay, false);
  }
  private drawEquipment(s: Snapshot, me: PlayerState, ship: ShipState, aboard: boolean) {
    const guns = aboard && me.station === 'guns', it = powers(me, s.match);
    const tools = aboard && me.station !== 'deck';
    const bell = tools && it.includes('bell') && s.ships.some(q => q.id !== ship.id && !q.sinking &&
      !q.struck && !q.sheltered && Math.hypot(q.x - ship.x, q.z - ship.z) < 210);
    const ck = [guns, tools, bell, ship.ammo, ...it].join();
    if (ck !== this.chipKey) {
      this.chipKey = ck;
      const chip = (k: string, t: ItemId | undefined, name: string, active = false) =>
        h('span.chip' + (active ? '.on' : ''), { 'data-t': t ?? '' }, k && !active ? key(k) : null, name, t ? h('em') : null);
      this.ammo.replaceChildren(...(guns ? (['round', 'chain', 'heated'] as AmmoId[]).flatMap((a, i) =>
        a === 'round' || it.includes(a) ? [chip(String(i + 1), a === 'round' ? undefined : a, AMMO[a].name, ship.ammo === a)] : []) : []));
      this.tools.replaceChildren(...(tools ? (['horn', 'keg', 'bell'] as ToolId[]).flatMap((a, i) =>
        it.includes(a) && (a !== 'bell' || bell) ? [chip('ZXC'[i], a, ITEMS[a].name.replace(' of Zephyrs', ''))] : []) : []));
      if (tools && it.includes('ram')) this.tools.append(chip('', 'ram', ITEMS.ram.name));
      show(this.ammo, this.ammo.children.length > 0);
      show(this.tools, this.tools.children.length > 0);
    }
    for (const group of [this.ammo, this.tools]) for (const c of group.children) {
      const t = (c as HTMLElement).dataset.t as ItemId;
      if (!t) continue;
      const k = c.querySelector('kbd');
      if (k) show(k, !ship.cooldowns[t]);
      c.querySelector('em')!.style.transform = `scaleX(${(ship.cooldowns[t] / REFRESH[t]).toFixed(3)})`;
    }
  }
  /** names and health over other captains when we are on foot near them */
  private drawPeople(s: Snapshot, me: PlayerState, foot: boolean, project: Project, party?: Party) {
    const seen = new Set<string>(), a = standing(s, me); for (const q of s.players) { const mate = !!q.crew && q.crew === me.crew; if (!foot && !mate) continue;
      if (q.id === me.id || q.down > 0 || q.respawn > 0) continue; const b = standing(s, q); if (Math.hypot(b.x - a.x, b.z - a.z) > (mate ? 45 : this.far)) continue; const p = project(b.x, b.y + (q.look?.hat ? 2.75 : 2.45), b.z, q); if (!p.ok) continue; seen.add(q.id);
      let l = this.people.get(q.id); if (!l) { const name = h('span'), bar = h('i'); l = { el: h('div.label.captain', name, h('div.track', bar)), name, bar }; this.people.set(q.id, l); this.labels.append(l.el); }
      text(l.name, q.name + (s.match && q.bot ? ' (computer)' : '')); const crew = s.match?.crews.find((c) => c.id === q.crew); l.el.classList.toggle('human', !!crew); if (crew) l.el.style.setProperty('--crew', crew.colour); l.el.classList.toggle('mate', mate); l.el.classList.toggle('speaking', !!party?.members.find((x) => x.id === q.id)?.speaking); l.bar.style.transform = `scaleX(${clamp(q.hp / q.hpMax).toFixed(3)})`; l.el.classList.toggle('aiming', q.aiming); l.el.style.transform = `translate(${p.x.toFixed(1)}px, ${(this.glass.hidden ? Math.max(120, p.y) : p.y).toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [id, l] of this.people) if (!seen.has(id)) { l.el.remove(); this.people.delete(id); }
  }
  /** the players who sail in her */
  private aboard(s: Snapshot, q: ShipState) { const n = s.players.filter((p) => p.shipId === q.id && !p.bot).map((p) => p.name); return n.length > 2 ? n.slice(0, -1).join(', ') + ' and ' + n.at(-1) : n.join(' and '); }
  private drawLabels(s: Snapshot, mine: ShipState, project: Project, aboard = 0) {
    const seen = new Set<number>(); for (const q of s.ships) { if (q.id === mine.id || q.id === aboard || q.sinking || q.struck) continue; const d = Math.hypot(q.x - mine.x, q.z - mine.z); if (d > (q.crew ? 900 : 460)) continue; const p = project(q.x, rigHeight(q.cls, !!q.crew) + 2, q.z); if (!p.ok || (p.y < 262 && p.x > innerWidth - 300) || (p.y < 168 && p.x < 390)) continue; seen.add(q.id); let l = this.pool.get(q.id); if (!l) { const name = h('span'), bar = h('i'), dist = h('small'); l = { el: h('div.label.' + q.role + (!s.match || q.role === 'boss' ? '' : q.crew ? '.human' : '.npc'), name, h('div.track', bar), dist), name, bar, dist }; this.pool.set(q.id, l); this.labels.append(l.el); } const c = q.crew ? s.match?.crews.find((o) => o.id === q.crew) : undefined, n = c ? s.match!.treasures.filter((t) => t.at === 'hold' && t.crew === c.id && !runnerOf(t, s.players)).length : 0; l.el.classList.toggle('laden', n > 0); if (c) l.el.style.setProperty('--crew', c.colour); text(l.name, c ? this.aboard(s, q) || q.livery.name : q.livery.name); text(l.dist, (c ? q.livery.name + ', ' : s.match && q.role !== 'boss' ? 'Computer, ' : '') + (n ? (n > 1 ? 'has ' + n + ' treasures, ' : 'has a treasure, ') : (c || s.match ? SHIPS[q.cls].name.toLowerCase() : SHIPS[q.cls].name) + ', ') + (s.match && !n && q.role !== 'boss' ? prizeOf(q, true) + ' gold, ' : '') + Math.round(d) + ' m'); l.bar.style.transform = `scaleX(${clamp(q.hull / q.hullMax).toFixed(3)})`; l.el.style.transform = `translate(${p.x.toFixed(1)}px, ${Math.max(138, p.y).toFixed(1)}px) translate(-50%, -100%)`; l.el.style.opacity = String(c ? 1 : clamp(1.9 - d / 300, .35, 1)); }
    // gold afloat: one label over each huddle of crates, under a number of its own so it never clashes with a ship
    const heaps: { id: number; x: number; z: number; n: number; gold: number }[] = []; for (const c of s.crates) { if (c.item || c.age < .6) continue; const p = heaps.find((o) => Math.hypot(o.x / o.n - c.x, o.z / o.n - c.z) < 45); if (p) { p.x += c.x; p.z += c.z; p.n++; p.gold += c.gold; } else heaps.push({ id: -c.id, x: c.x, z: c.z, n: 1, gold: c.gold }); }
    for (const o of heaps) { const x = o.x / o.n, z = o.z / o.n, d = Math.hypot(x - mine.x, z - mine.z); if (d > 420) continue; const p = project(x, 5, z); if (!p.ok) continue; seen.add(o.id); let l = this.pool.get(o.id); if (!l) { const name = h('span'), dist = h('small'); l = { el: h('div.label.heap', name, dist), name, bar: h('i'), dist }; this.pool.set(o.id, l); this.labels.append(l.el); } text(l.name, o.gold + ' gold'); text(l.dist, Math.round(d) + ' m'); l.el.style.transform = `translate(${p.x.toFixed(1)}px, ${Math.max(150, p.y).toFixed(1)}px) translate(-50%, -100%)`; }
    for (const [id, l] of this.pool) if (!seen.has(id)) { l.el.remove(); this.pool.delete(id); }
  }
  private drawXp(xp: number) { const k = String(xp); if (k === this.xpKey) return; this.xpKey = k; const r = rankOf(xp), lo = xpFor(r), hi = xpFor(r + 1); text(this.xpText, rankName(r)); this.xpBar.style.transform = `scaleX(${(r >= 15 ? 1 : (xp - lo) / (hi - lo)).toFixed(3)})`; }
  /** the clock and what every crew has banked */
  private drawRace(s: Snapshot, me: PlayerState) {
    const m = s.match; show(this.race, !!m); if (!m) { this.raceKey = ''; return; } const t = Math.max(0, Math.ceil(m.left)); text(this.clock, Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')); this.clock.classList.toggle('late', t <= RACE.bossAt);
    const held = (id: string) => m.treasures.filter((t) => t.at === 'hold' && t.crew === id).length, k = JSON.stringify(m.crews.map((c) => [c.name, c.score, c.gone, held(c.id)])) + me.crew; if (k === this.raceKey) return; this.raceKey = k;
    this.race.replaceChildren(this.clock, ...m.crews.map((c) => h('div.crewline' + (c.id === me.crew ? '.mine' : '') + (c.gone ? '.gone-crew' : ''), { style: '--crew:' + c.colour }, h('i.dot'), h('span', c.name), held(c.id) ? h('em', held(c.id) > 1 ? held(c.id) + ' treasures' : 'treasure') : null, h('div.pips', { 'aria-label': c.score + ' banked' }, ...Array.from({ length: m.goal }, (_, i) => h('i' + (i < c.score ? '.on' : '')))))));
  }
  /** friends: what they are doing and whether they are talking */
  private drawParty(s: Snapshot, me: PlayerState, p?: Party) {
    show(this.party, !!p); if (!p) { this.partyKey = ''; return; } const at = (id: string) => { const q = s.players.find((x) => x.id === id); return !q ? '' : q.respawn > 0 ? 'cast away' : q.down > 0 ? 'down' : q.aboard ? 'boarding' : { helm: 'at the helm', guns: gunSide(q, s.players) ? 'at the ' + railOf(q) + ' guns' : 'at the guns', pump: 'at the pump', deck: 'on deck', ashore: 'ashore', swim: 'overboard' }[q.station]; };
    const k = JSON.stringify([p.mic, p.live, p.hold, p.members, p.members.map((m) => at(m.id)), me.crew]); if (k === this.partyKey) return; this.partyKey = k;
    this.party.replaceChildren(h('div.micline' + (p.live ? '.live' : ''), key('N'), p.hold ? (p.live ? 'Talking' : 'Hold to talk') : p.mic ? 'Microphone on' : 'Microphone off'), ...p.members.map((m) => h('div.hand' + (m.speaking ? '.speaking' : '') + (m.away ? '.away' : ''), { style: '--crew:' + m.colour }, h('i.dot'), h('b', m.name), h('small', m.away ? 'reconnecting' : m.muted ? 'muted' : s.players.find((x) => x.id === m.id)?.crew === me.crew ? at(m.id) : ''))));
  }
  /** heading-up dial: ship, wind, yards, and in manual sailing the angle they should be at */
  private drawDial(s: ShipState, windFrom: number, cl: number) {
    const g = this.dial[1], R = 88, off = windOff(s.heading, windFrom); g.save(); g.clearRect(0, 0, 212, 212); g.translate(106, 106); const pol = (a: number, r: number): [number, number] => [Math.sin(a) * r, -Math.cos(a) * r], C = (a: number) => a - Math.PI / 2;
    // Brass bezel and a fixed bow index. Only the compass card rotates.
    const face = g.createRadialGradient(-15, -32, 10, 0, 0, 103);
    face.addColorStop(0, 'rgba(29, 61, 74, .8)');
    face.addColorStop(1, 'rgba(6, 20, 30, .94)');
    const rim = g.createLinearGradient(-70, -82, 64, 95);
    rim.addColorStop(0, '#ffe3a1');
    rim.addColorStop(.36, '#a66b30');
    rim.addColorStop(.69, '#e5b666');
    rim.addColorStop(1, '#775028');
    g.beginPath(); g.arc(0, 0, 102, 0, 2 * Math.PI);
    g.fillStyle = face; g.fill();
    g.strokeStyle = rim; g.lineWidth = 3; g.stroke();
    g.beginPath(); g.arc(0, 0, 79, 0, 2 * Math.PI);
    g.strokeStyle = 'rgba(231,194,126,.53)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(226,85,63,.29)';
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 78, C(off - cl), C(off + cl)); g.fill();
    g.beginPath(); g.arc(0, 0, 77, C(off - cl), C(off + cl));
    g.strokeStyle = RED; g.lineWidth = 2; g.stroke();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(244,234,210,.62)';
    g.beginPath();
    for (let i = 0; i < 48; i++) {
      if (i % 12 === 0) continue;
      const a = i * Math.PI / 24 - s.heading;
      g.moveTo(...pol(a, 98));
      g.lineTo(...pol(a, i % 6 === 0 ? 89 : i % 2 === 0 ? 93 : 96));
    }
    g.stroke();
    g.font = 'bold 15px "IM Fell English SC", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i ? PAPER : '#ffcc75';
      g.fillText('NESW'[i], ...pol(i * Math.PI / 2 - s.heading, R + 1));
    }
    g.beginPath(); g.moveTo(-5, -79); g.lineTo(0, -70); g.lineTo(5, -79);
    g.fillStyle = BRASS; g.fill();
    // hull
    g.fillStyle = 'rgba(180,128,74,.92)'; g.strokeStyle = PAPER; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -50); g.bezierCurveTo(19, -26, 17, 16, 11, 42); g.lineTo(-11, 42); g.bezierCurveTo(-17, 16, -19, -26, 0, -50); g.fill(); g.stroke();
    const tip = rudderTip(s.rudder);
    g.beginPath(); g.arc(0, 42, 19, Math.PI / 2 - .75, Math.PI / 2 + .75);
    g.strokeStyle = 'rgba(244,234,210,.4)'; g.stroke();
    g.strokeStyle = PAPER; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 42); g.lineTo(tip.x, tip.y); g.stroke();
    g.beginPath(); g.arc(tip.x, tip.y, 3.5, 0, Math.PI * 2); g.fillStyle = BRASS; g.fill();
    const ideal = idealBrace(off), good = clamp(s.trim);
    if (!s.assist && !s.anchored) {
      g.strokeStyle = BRASS; g.lineWidth = 10; g.lineCap = 'round';
      for (const q of [Math.PI / 2, -Math.PI / 2]) {
        g.beginPath(); g.arc(0, 0, 58, C(ideal + q - .16), C(ideal + q + .16)); g.stroke();
      }
    }
    const cloth = s.assist ? PAPER : good > .93 ? '#9be08a' : good > .55 ? BRASS : RED;
    const masts = LAYOUT[s.cls].masts.length;
    g.lineCap = 'round';
    for (let i = 0; i < masts; i++) {
      const span = s.assist ? 28 : 34;
      g.save(); g.translate(0, masts === 1 ? 0 : -24 + i * (48 / (masts - 1))); g.rotate(s.brace);
      g.strokeStyle = '#392a21'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-span, 0); g.lineTo(span, 0); g.stroke();
      // The yard remains visible when furled. Canvas bows out under load.
      const depth = s.sail * (s.trim < 0 ? 9 : -5 - 10 * good);
      g.fillStyle = cloth;
      g.beginPath(); g.moveTo(-span, 0); g.quadraticCurveTo(0, depth, span, 0); g.fill();
      g.strokeStyle = s.sail < .05 ? '#c1a37b' : cloth; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-span, 0); g.lineTo(span, 0); g.stroke();
      g.restore();
    }
    if (!s.assist) {
      const [x, y] = pol(s.brace + Math.PI / 2, 60);
      g.strokeStyle = cloth; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(-x, -y); g.lineTo(x, y); g.stroke();
    }
    // wind arrow blows in from the rim
    const [wx, wy] = pol(off, R - 12); g.save(); g.translate(wx, wy); g.rotate(off + Math.PI); g.fillStyle = '#94e4ff';
    g.beginPath(); g.moveTo(0, -10); g.lineTo(9, 3); g.lineTo(0, 0); g.lineTo(-9, 3); g.closePath();
    g.strokeStyle = '#132f3c'; g.lineWidth = 2; g.stroke(); g.fill(); g.restore(); g.restore();
  }
}
