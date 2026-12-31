import * as THREE from 'three';
import './style.css';
import { AMMO, ARMS, CAPTAINS, CREW_COLOURS, DEFAULT_LIVERY, ELEVATION, GRAVITY, GUN_ARC, HULL_PRICE, ISLANDS, ITEMS, LAYOUT, MEND, PUMP, RACE, SHIPS, SHOULDER, UPGRADES, newProgress, refitCost, repairCost } from '../shared/content.ts';
import { elevationFor } from '../shared/bots.ts';
import { bearing, clamp, fwdX, fwdZ, lerp, toLocal, toWorld, wrap } from '../shared/math.ts';
import { waveHeight, windAt } from '../shared/sea.ts';
import { TERRAIN, groundHeight, islandById, walkHeight } from '../shared/terrain.ts';
import type { Action, GameEvent, IslandId, ItemId, PlayerInput, PlayerState, Profile, Progress, ShipClassId, ShipState, Snapshot, Station, UpgradeId } from '../shared/types.ts';
import type { RoomInfo } from '../shared/room.ts';
import { UNLOCKS, earned, keyOf, newCareer, owns, rankName, rankOf, unlock } from '../shared/unlocks.ts';
import type { Career, Unlock } from '../shared/unlocks.ts';
import { climbing } from '../shared/feet.ts';
import { CHEST_GUARD_RANGE, alongside, atDock, atPier, boardTarget, deckAt, gunSide, hullGap, portFor, runnerOf } from '../shared/world.ts';
import { Input } from './input.ts';
import { ClientWorld, LocalLink, Online } from './link.ts';
import type { Link } from './link.ts';
import { Voice } from './voice.ts';
import type { Spot } from './voice.ts';
import { Sound } from './audio.ts';
import { loadAssets, model, prop } from './render/assets.ts';
import { Grapple, KrakenGrip, Wake, bob } from './render/effects.ts';
import { PersonView, standing } from './render/personview.ts';
import { ShipView } from './render/shipview.ts';
import { Stage } from './render/stage.ts';
import { chartBase } from './ui/chart.ts';
import { ChatBox } from './ui/chat.ts';
import { controls, Dockyard } from './ui/dockyard.ts';
import { Lobby } from './ui/lobby.ts';
import { h } from './ui/dom.ts';
import { gunStatus } from './ui/instruments.ts';
import { Hud } from './ui/hud.ts';
import type { Party } from './ui/hud.ts';

const SAVE = 'weather-gage:v1', PANEL = 480;
/** gold, treasures and rank live in this browser. Races never touch the solo voyage: they only pay into it. */
/** profile.ship is the ship we own alone; race is the one we pick when sailing with friends. purse: has been given the starting gold */
interface Save { profile: Profile; progress: Progress; career: Career; race?: ShipClassId; purse?: boolean; lowResolution?: boolean; cameraShake?: boolean }
const load = (): Save => { try { const s = JSON.parse(localStorage.getItem(SAVE) ?? '') as Save; if (s.profile?.captain in CAPTAINS && s.profile.ship in SHIPS && s.profile.livery && s.progress?.upgrades) { const career = { ...newCareer(), ...s.career }; if (!s.purse) s.progress.gold += RACE.startGold - HULL_PRICE[s.profile.ship]; return { ...s, purse: true, career, profile: earned(career, s.profile) }; /* drops anything this version has never heard of */ } } catch { /* first visit */ } return { profile: { playerName: 'Captain', captain: 'aubrey', ship: 'brig', livery: { ...DEFAULT_LIVERY.aubrey }, assist: true }, progress: { ...newProgress(), gold: RACE.startGold - HULL_PRICE.brig }, career: newCareer(), purse: true }; };
interface Actor { ship: ShipView; wake: Wake; grip?: KrakenGrip; seen: number }
type Mode = 'loading' | 'dock' | 'lobby' | 'sea' | 'harbour' | 'paused';

class Game {
  mode: Mode = 'loading'; stage: Stage; input: Input; sound = new Sound(); hud = new Hud(); dock: Dockyard; save = load(); link?: Link; net?: Online; voice?: Voice; chat = new ChatBox(); lobby = new Lobby(); world?: ClientWorld; ui = document.getElementById('ui')!;
  private actors = new Map<number, Actor>(); private people = new Map<string, PersonView>(); private lines = new Map<number, Grapple>(); private aboard = 0; private crates = new Map<number, THREE.Object3D>(); private mines = new Map<number, THREE.Object3D>(); private quietUntil = 0; private lobbyAt = 0; private treasures = new Map<number, THREE.Object3D>(); private preview?: { ship: ShipView; person: PersonView; state: ShipState };
  private yaw = 0; private pitch = -.16; private rel = 0; private zoom = 0; private dist = 1; private shake = 0; private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3(); private blend = 1; private fromPos = new THREE.Vector3(); private fromLook = new THREE.Vector3(); private station: Station = 'helm'; private boots = new THREE.Vector3(1e6, 0, 0); private slip = new THREE.Vector3(); private hop = false; private reach = 4.8; private t = 0; private orbit = .7; private sentAt = 0; private aim = { yaw: 0, pitch: 0, ok: false }; private pauseBox = h('div.pause', { hidden: true }); private tips = new Set<string>(); private creak = 4; private dead = 0; snap?: Snapshot;

  constructor() {
    const c = document.getElementById('view') as HTMLCanvasElement;
    this.stage = new Stage(c, this.save.lowResolution);
    this.save.cameraShake ??= !matchMedia('(prefers-reduced-motion: reduce)').matches;
    addEventListener('resize', () => { if (this.mode === 'paused' && !this.net) this.stage.render(); });
    this.input = new Input(c); this.dock = new Dockyard(this.save.profile);
  }

  async start() {
    const bar = h('i', { style: 'transform:scaleX(0)' }), splash = h('div.loading', h('h1', 'The Weather Gage'), h('div.track', bar), h('p', 'Rigging the ships')); this.ui.append(splash);
    try { await Promise.all([loadAssets((f) => { bar.style.transform = `scaleX(${f})`; }), document.fonts.load('40px "IM Fell English SC"'), document.fonts.load('italic 20px "IM Fell English"')]); } catch (e) { console.error(e); splash.querySelector('p')!.textContent = 'Some of the fleet did not arrive. Check your connection and try again.';
      splash.append(h('button', { onclick: () => location.reload() }, 'Reload'));
      return; } await new Promise((r) => setTimeout(r, 30));
    this.stage.buildIslands(); chartBase(); this.dock.setThumbs(thumbnails()); this.ui.append(this.hud.root, this.dock.root, this.lobby.root, this.chat.root, this.pauseBox); this.wireFriends();
    this.dock.onChange = () => this.mode === 'harbour' ? this.refreshHarbour() : this.refreshPreview(); this.dock.onTab = () => { this.orbit = .7; }; this.dock.onSail = () => (this.dock.harbour ? this.leaveHarbour() : this.dock.where === 'room' ? this.openLobby() : this.setSail()); this.dock.onBuy = (id) => this.buyRefit(id); this.dock.onRepair = () => this.repair(); this.dock.onShip = (k) => this.buyShip(k);
    this.dock.onUnlock = (u) => this.buyUnlock(u); this.dock.onFriends = () => this.openLobby(); this.dock.onTry = (slot) => { const p = this.preview; if (slot === 'smoke' && p) { this.sound.start(); const L = LAYOUT[p.state.cls]; L.guns.filter((g) => g.side < 0).forEach((g, i) => setTimeout(() => { if (this.preview === p) { this.stage.fx.cannon(p.state.x + g.x, g.y, p.state.z + g.z, -1, 0, unlock('smoke', this.dock.profile.livery.smoke)?.colour); this.sound.cannon(this.camPos.x + 20, this.camPos.z); } }, i * 130)); } }; this.dock.onReset = () => { localStorage.removeItem(SAVE); location.reload(); };
    this.input.onKey = (k) => this.key(k);
    this.input.onUp = (k) => {
      if (k === 'KeyN' || k === 'blur') void this.voice?.key(false);
      if (k !== 'blur' || this.mode !== 'sea') return;
      if (this.net) this.send(true);
      else this.pause();
    };
    this.input.onUnlock = () => { if (this.mode === 'sea' && !this.chat.isOpen && performance.now() > this.quietUntil) this.pause(); }; this.hud.onMode = () => this.toggleAssist();
    addEventListener('pagehide', () => { if (this.world) this.store(); });
    addEventListener('pointerdown', () => this.sound.start(), { once: true }); addEventListener('mousemove', (e) => { if (this.mode === 'dock' && e.buttons === 1 && !(e.target as HTMLElement).closest?.('.bill')) this.orbit += e.movementX * .006; });
    this.openDock(); const code = new URLSearchParams(location.search).get('game')?.toUpperCase(); if (code) { this.lobby.code = code.slice(0, 6); this.openLobby(); if (Online.last === this.lobby.code) this.joinGame(this.lobby.code); } splash.classList.add('gone'); setTimeout(() => splash.remove(), 700); let last = performance.now(); const frame = (now: number) => { requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now; this.frame(dt); }; requestAnimationFrame(frame);
  }
  me(): PlayerState | undefined { return this.world?.last?.players.find((p) => p.id === this.world!.me); }
  act(act: Action) { this.world?.link.send({ t: 'act', act }); }
  /** a race has its own purse, so only a solo voyage may overwrite the saved one */
  private store() { const p = this.me(); if (p && !this.link?.online) this.save.progress = p.progress; const p0 = this.dock.profile; if (this.friends) { if (!this.held) this.save.race = p0.ship; this.save.profile = { ...p0, ship: this.solo }; } else this.save.profile = p0; try { localStorage.setItem(SAVE, JSON.stringify(this.save)); } catch { /* storage full or blocked: play on */ } }
  /** what we actually own of what we have on */
  private outfit() { return earned(this.save.career, this.dock.profile); }
  /** alone you own one ship; for races you pick one afresh, so the two are kept apart */
  private friends = false; private solo: ShipClassId = this.save.profile.ship;
  private side(friends: boolean) { if (friends === this.friends) return; const at = this.dock.profile.ship; if (friends) this.solo = at; else this.save.race = at; this.friends = friends; this.dock.profile = { ...this.dock.profile, ship: friends ? this.save.race ?? at : this.solo }; }
  /** the work is done at once, so the gold on show is always the gold you have */
  private buyRefit(id: UpgradeId) {
    if (this.dock.harbour) { this.act({ type: 'buy', id }); this.link!.pump(1 / 25); if (!this.net) { this.dock.progress = this.me()?.progress; this.dock.render(); } }
    else { const p = this.save.progress, cost = refitCost(id, p.upgrades[id], false); if (!cost || p.gold < cost) return; p.gold -= cost; p.upgrades[id]++; this.dock.render(); this.store(); }
    this.sound.coin();
  }
  private repair() { this.act({ type: 'repair' }); this.sound.coin(); if (this.net) return; this.link!.pump(1 / 25); this.moored(); this.store(); }
  private buyShip(k: ShipClassId) {
    if (this.dock.harbour) {
      this.act({ type: 'refit', profile: { ...this.outfit(), ship: k } }); this.sound.coin(); if (this.net) return; // online, the new ship arrives with the next news from the sea
      this.link!.pump(1 / 25); this.moored(); this.store();
    } else { const p = this.save.progress, cost = HULL_PRICE[k] - HULL_PRICE[this.dock.profile.ship]; if (p.gold < cost) return; p.gold -= cost; this.sound.coin(); this.dock.pick(k); this.store(); }
  }
  /** the ship at the pier is not the one we last drew: catch up */
  private moored() { const me = this.me(), s = this.ship(); if (!me || !s) return; this.dock.progress = me.progress; this.dock.hull = s.cls; this.dock.survey(s); this.dock.profile = { ...this.dock.profile, ship: s.cls }; this.before = JSON.stringify(this.outfit()); this.dock.render(); this.refreshHarbour(); }
  private buyUnlock(u: Unlock) {
    const purse = this.link && !this.net ? this.me()?.progress : this.save.progress; if (!purse || owns(this.save.career, u) || purse.gold < u.gold || rankOf(this.save.career.xp) < u.rank) return;
    if (this.link && !this.net) { this.act({ type: 'spend', gold: u.gold }); this.link.pump(1 / 25); this.dock.progress = this.me()!.progress; } else { purse.gold -= u.gold; this.dock.progress = purse; } this.save.career.owned.push(keyOf(u)); this.sound.coin(); this.dock.wear(u.slot, u.id); this.store();
  }
  private gain(xp: number) {
    const c = this.save.career, was = rankOf(c.xp); c.xp += xp; const now = rankOf(c.xp); if (now === was) return; const gifts = UNLOCKS.filter((u) => u.gold === 0 && u.rank > was && u.rank <= now), wares = UNLOCKS.filter((u) => u.gold > 0 && u.rank > was && u.rank <= now).length; this.sound.fanfare();
    this.hud.card('Promoted: ' + rankName(now), 'Rank ' + now, (gifts.length ? 'Yours to keep: ' + gifts.map((u) => u.name).join(', ') + '. ' : '') + (wares ? wares + (wares === 1 ? ' new thing' : ' new things') + ' for sale in the Stores.' : 'Fair winds.'), 'Visit the dockyard to dress up.', 5500); this.store();
  }

  // ------------------------------------------------------------ sailing with friends
  private wireFriends() {
    const L = this.lobby; L.name = this.save.profile.playerName; L.onName = (n) => { this.dock.profile = { ...this.dock.profile, playerName: n }; this.store(); }; L.onBack = () => { this.clearCode(); this.openDock(); }; L.onDock = (tab) => { this.net?.tell({ t: 'ready', on: false }); L.close(); this.mode = 'dock'; const boss = this.chief(); this.dock.skipper = !boss; this.dock.chief = boss?.name ?? ''; this.refreshPreview(); this.dock.open('room', this.save.progress, this.save.career, tab); }; L.onLeave = () => this.leaveGame(); L.onJoin = (c) => this.joinGame(c); L.tell = (m) => this.net?.tell(m);
    L.onHost = async () => { this.sound.start(); L.busy = 'Finding a berth...'; L.problem = ''; L.render(); try { const r = await fetch('/api/games', { method: 'POST' }); if (!r.ok) throw new Error(String(r.status)); L.busy = ''; this.joinGame(((await r.json()) as { code: string }).code); } catch { L.busy = ''; L.problem = 'Could not start a game. Check your connection and try again.'; L.render(); } };
    this.chat.onSay = (to, text) => this.net?.tell({ t: 'chat', to, text }); this.chat.onClose = () => { this.input.enabled = this.mode === 'sea'; this.quietUntil = performance.now() + 400; };
  }
  private clearCode() { if (location.search) history.replaceState(null, '', location.pathname); }
  private openLobby() { this.side(true); if (this.mode === 'dock') { this.dock.close(); this.dock.profile = this.outfit(); this.refreshPreview(); if (this.net) { this.store(); this.net.tell({ t: 'profile', ...this.card() }); } this.lobby.name = this.dock.profile.playerName; } this.mode = 'lobby'; this.hud.root.hidden = true; if (!this.preview) this.refreshPreview(); this.input.enabled = false; this.chat.root.hidden = !this.net; this.chat.place(true); this.lobby.open(); }
  private card() { return { profile: this.outfit(), rank: rankOf(this.save.career.xp) }; }
  private joinGame(code: string) {
    this.sound.start(); const L = this.lobby; L.busy = 'Coming alongside...'; L.problem = ''; L.code = code; L.render(); const net = (this.net = new Online(code, () => this.card())), voice = (this.voice = new Voice(net, () => this.sound.context)); this.chat.clear();
    net.onRoom = (r) => this.onRoom(r); net.onChat = (m) => { this.chat.add({ name: m.name, colour: CREW_COLOURS[m.crew] ?? '#f4ead2', to: m.to, text: m.text }); if (m.from && m.from !== net.id) this.sound.tick(); }; net.onRtc = (from, data) => voice.signal(from, data); net.onIce = (s) => voice.servers(s); voice.onNote = (t) => this.tell(t); voice.onChange = () => { if (L.isOpen) L.render(); };
    net.onEnd = (why) => { this.leaveGame(); L.problem = why; L.render(); };
  }
  /** a line of news wherever the player is looking */
  private tell(text: string) { if (this.mode === 'sea') this.hud.toast(text, 'bad'); else this.chat.add({ name: '', colour: '', to: 'room', text }); }
  /** our captain and their ship, if we sail in somebody else's */
  private chief() { const r = this.net?.room, c = r?.crews[this.net!.mine?.crew ?? -1]; return c && c.skipper !== this.net!.id ? { name: r!.members.find((m) => m.id === c.skipper)?.name ?? 'Your captain', ship: c.ship, livery: c.livery } : undefined; }
  private boat = '';
  private onRoom(r: RoomInfo) {
    const L = this.lobby, net = this.net!; L.busy = ''; L.room = r; L.me = net.id; L.voice = this.voice; this.voice!.sync(r.members); if (new URLSearchParams(location.search).get('game') !== r.code) history.replaceState(null, '', '?game=' + r.code); this.chat.root.hidden = false;
    const mine = r.members.find((m) => m.id === net.id); if (mine && mine.name !== this.dock.profile.playerName && this.dock.profile.playerName === 'Captain') L.name = mine.name;
    const boat = JSON.stringify(this.chief() ?? ''); if (boat !== this.boat) { this.boat = boat; if (this.mode === 'lobby') this.refreshPreview(); }
    if (r.phase === 'sea' && !this.world && (mine?.crew ?? -1) >= 0) { this.dock.close(); L.close(); this.enter(net, new ClientWorld(net, net.id)); this.chat.place(false); } else if (r.phase === 'lobby' && this.world) { this.strike(); this.openLobby(); } else if (L.isOpen) L.render();
  }
  private leaveGame() { Online.remember(''); this.net?.tell({ t: 'leave' }); this.voice?.close(); this.net?.close(); this.voice = undefined; this.net = undefined; this.lobby.room = undefined; this.lobby.voice = undefined; this.lobby.busy = ''; this.lobby.problem = ''; this.lobby.code = ''; this.chat.root.hidden = true; this.chat.close(); this.clearCode(); if (this.world) this.strike(); if (this.mode === 'dock') this.dock.close(); this.openLobby(); }
  /** put the sea away */
  private strike() {
    const me = this.me(), ship = this.ship(), last = this.world?.last;
    if (last && me && ship) {
      for (const e of this.world!.drain(last.time)) {
        if (e.type === 'xp' || e.type === 'over') this.event(e, last, me, ship);
      }
      this.store();
    }
    if (this.mode === 'harbour') {
      this.clearPreview();
      this.dock.close();
      if (this.held) this.dock.profile = { ...this.dock.profile, ship: this.held };
      this.held = undefined;
    }
    this.pauseBox.hidden = true;
    this.input.release();
    void this.voice?.key(false);
    this.clearSea();
    this.world = undefined;
    this.link = undefined;
    this.snap = undefined;
    this.mode = 'lobby';
    this.hud.root.hidden = true;
  }

  // ------------------------------------------------------------ dockyard
  private openDock() { this.mode = 'dock'; this.side(false); this.moor = 'meridian'; this.hud.root.hidden = true; this.lobby.close(); this.chat.root.hidden = true; this.refreshPreview(); this.dock.open('home', this.save.progress, this.save.career); this.input.enabled = false; }
  /** the port whose pier the dockyard shows */
  private moor: IslandId = 'meridian';
  /** a place beside that pier: metres to the right of its lamp, and towards the shore */
  private pier(right: number, shore: number) { const i = islandById(this.moor), heading = bearing(i.pier.bx - i.pier.ax, i.pier.bz - i.pier.az), [dx, dz] = toWorld(heading, right, -shore); return { x: i.dock[0] + dx, z: i.dock[1] + dz, heading, y: i.pier.y }; }
  private refreshPreview() {
    const theirs = this.world ? undefined : this.chief(), p = theirs ? { ...this.dock.profile, ship: theirs.ship, livery: theirs.livery } : this.dock.profile, L = LAYOUT[p.ship], spot = this.pier(islandById(this.moor).pier.w / 2 + L.beam / 2 + 2.5, -L.length * .28); const look = PersonView.keyOf(p.captain, p.look, p.arm); const previous = this.preview?.ship;
    const reuse = previous?.key === ShipView.keyOf(p.ship, p.livery);
    if (!reuse) previous?.dispose();
    if (this.preview?.person.key !== look) { this.preview?.person.root.removeFromParent(); }
    const ship = reuse ? previous : new ShipView(p.ship, p.livery); if (!reuse) this.stage.scene.add(ship.root); const person = this.preview?.person.key === look ? this.preview.person : new PersonView(p.captain, p.look, p.arm); this.stage.scene.add(person.root);
    const state = { cls: p.ship, x: spot.x, z: spot.z, heading: spot.heading, speed: 0, turn: 0, rudder: 0, sail: 1, brace: -.5, trim: .8, drive: .5, rig: 100, blessed: 0, grabbed: 0, sinking: 0, ram: this.save.progress.items.includes('ram') } as ShipState; this.preview = { ship, person, state };
  }
  private refreshHarbour() {
    this.refreshPreview();
    const a = this.actors.get(this.me()?.shipId ?? -1);
    if (a) a.ship.root.visible = false;
  }
  private clearPreview() { this.preview?.ship.dispose(); this.preview?.person.root.removeFromParent(); this.preview = undefined; for (const a of this.actors.values()) a.ship.root.visible = true; }
  setSail() {
    this.sound.start(); this.dock.close(); this.dock.profile = this.outfit(); const link = new LocalLink(), world = new ClientWorld(link); link.send({ t: 'join', profile: this.dock.profile, progress: structuredClone(this.save.progress) }); link.pump(1 / 25); link.pump(1 / 25); this.enter(link, world);
  }
  private enter(link: Link, world: ClientWorld) {
    this.sound.shanty(false); this.clearPreview(); this.link = link; this.world = world; this.mode = 'sea'; this.hud.reset(); this.truce = false; this.hud.root.hidden = false; this.stage.camera.clearViewOffset(); this.station = 'helm'; this.aboard = 0; this.rel = 0; this.pitch = -.16; this.blend = 0; this.fromPos.copy(this.stage.camera.position); this.fromLook.copy(this.camLook); this.input.enabled = true; this.input.lock(); this.store();
  }
  private openHarbour() { this.mode = 'harbour'; this.stopControls(); this.hud.root.hidden = true; this.hud.chartOpen = false; const me = this.me()!, s = this.snap!.ships.find((q) => q.id === me.shipId)!; this.tips.add('office'); this.moor = portFor(s)?.id ?? 'meridian'; this.dock.port = this.moor; this.dock.profile = { ...this.dock.profile, assist: s.assist }; this.before = JSON.stringify(this.outfit()); this.dock.hull = s.cls; this.dock.skipper = s.owner === me.id; this.dock.chief = this.snap!.players.find((q) => q.id === s.owner)?.name ?? ''; if (this.net) { this.held = this.dock.profile.ship; this.dock.profile = { ...this.dock.profile, ship: s.cls }; this.before = JSON.stringify(this.outfit()); } this.dock.survey(s); this.dock.open(this.net ? 'race' : 'harbour', me.progress, this.save.career); if (this.net) this.chat.place(true); this.refreshHarbour(); }
  /** the ship we prefer at home, while a race has us in another */
  private held?: Profile['ship'];
  private before = '';
  private leaveHarbour() { this.clearPreview(); this.dock.close(); const p = this.outfit(); if (JSON.stringify(p) !== this.before) this.act({ type: 'refit', profile: p }); this.dock.profile = this.held ? { ...p, ship: this.held } : p; this.held = undefined; this.mode = 'sea'; this.chat.place(false); this.hud.root.hidden = false; this.stage.camera.clearViewOffset(); this.input.enabled = true; this.input.lock(); this.store(); }
  /** alone, the world stops. With friends it sails on without you. */
  private pause() {
    if (this.mode !== 'sea') return; this.mode = 'paused'; this.stopControls(); this.store(); const b = (t: string, f: () => void, c = '') => h('button' + c, { onclick: f }, t), net = this.net, v = this.voice;
    const option = (label: string, checked: boolean, change: (on: boolean) => void) =>
      h('label.setting', h('input', { type: 'checkbox', checked, onchange: (e: Event) => {
        change((e.target as HTMLInputElement).checked);
        this.store();
      } }), label);
    const draw = () => this.pauseBox.replaceChildren(h('div',
      h('h2', net ? 'Below decks' : 'Hove to'),
      net ? h('p', 'The sea does not wait. Invite code ', h('b', net.code)) : null,
      b('Back to sea', () => this.resume(), '.go'),
      h('details', h('summary', 'Controls'), controls()),
      option('Camera shake', !!this.save.cameraShake, (on) => { this.save.cameraShake = on; }),
      option('Lower 3D resolution', !!this.save.lowResolution, (on) => {
        this.save.lowResolution = this.stage.lowResolution = on;
        this.stage.resize();
        this.stage.render();
      }),
      b('Sound: ' + (this.sound.muted ? 'off' : 'on'), () => { this.sound.toggleMute(); draw(); }),
      b('Dockyard music: ' + (this.sound.music ? 'on' : 'off'), () => { this.sound.toggleMusic(); draw(); }),
      ...(net && v ? [b('Microphone: ' + (v.on ? 'on' : 'off'), () => void v.want(!v.on).then(draw)), b('Talk: ' + (v.hold ? 'hold N' : 'N turns it on and off'), () => { v.hold = !v.hold; void v.key(false); draw(); }), h('label', 'Voice volume', h('input', { type: 'range', min: 0, max: 1.6, step: .1, value: v.volume, oninput: (e: Event) => { v.volume = +(e.target as HTMLInputElement).value; } })),
        ...(net.room?.members ?? []).filter((m) => m.id !== net.id).map((m) => h('div.hand', h('b', m.name), b(v.muted.has(m.id) ? 'Unmute' : 'Mute', () => { if (v.muted.has(m.id)) v.muted.delete(m.id); else v.muted.add(m.id); draw(); }, '.tiny'))), b('Copy invite link', () => { void navigator.clipboard?.writeText(this.lobby.invite()).then(() => this.hud.toast('Invite link copied', 'good')); })] : []), b(net ? 'Leave this game' : 'Return to dockyard', () => (net ? this.leaveGame() : this.quit())))); draw(); this.pauseBox.hidden = false; this.pauseBox.querySelector('button')?.focus();
  }
  private resume() { this.pauseBox.hidden = true; this.mode = 'sea'; this.input.enabled = true; this.input.lock(); }
  private clearSea() { for (const id of [...this.actors.keys()]) this.drop(id); for (const p of this.people.values()) p.root.removeFromParent(); this.people.clear(); for (const g of this.lines.values()) g.dispose(); this.lines.clear(); for (const m of [this.crates, this.mines, this.treasures]) { for (const o of m.values()) o.removeFromParent(); m.clear(); } this.stage.arc.root.visible = false; }
  private quit() { this.pauseBox.hidden = true; this.store(); this.clearSea(); this.world?.link.close(); this.world = undefined; this.link = undefined; this.snap = undefined; this.openDock(); }

  // ------------------------------------------------------------ controls
  /** Release held actions immediately, even when the next frame will be a menu. */
  private stopControls() {
    this.input.release();
    void this.voice?.key(false);
    this.send(true);
  }
  private toggleAssist() { const s = this.ship(); if (s) { this.act({ type: 'assist', on: !s.assist }); this.dock.profile = { ...this.dock.profile, assist: !s.assist }; } }
  private ship() { const p = this.me(); return p && this.world!.last!.ships.find((s) => s.id === p.shipId); }
  private key(k: string) {
    if (k === 'KeyN' && this.voice) return void this.voice.key(true); if (k === 'Enter' && this.net && this.mode === 'sea') { this.stopControls(); this.chat.open(); return; }
    if (k === 'Escape') {
      if (this.mode === 'paused') this.resume();
      else if (this.hud.chartOpen) this.hud.chartOpen = false;
      else if (this.mode === 'sea') this.pause();
      return;
    }
    if (this.mode !== 'sea') return; const me = this.me(), s = this.ship(); if (!me || !s) return;
    switch (k) {
      case 'KeyP': if (!this.away(me)) this.act({ type: 'station', to: me.station === 'pump' ? this.wheelOrDeck(me) : 'pump' }); break;
      case 'KeyG': if (me.station === 'guns') this.act({ type: 'station', to: this.wheelOrDeck(me) }); else if (!this.away(me)) this.manGuns(s); break;
      case 'KeyF': this.act({ type: 'use' }); break; case 'KeyB': this.act({ type: this.away(me) ? 'recall' : 'anchor' }); break; case 'KeyT': this.toggleAssist(); break; case 'KeyM': this.hud.chartOpen = !this.hud.chartOpen; if (this.hud.chartOpen) this.hud.root.querySelector('.found')?.remove(); break; case 'KeyH': if (portFor(s) && !this.away(me) && !me.down && !s.sinking && !s.grappled) this.openHarbour(); break;
      case 'Digit1': this.act({ type: 'ammo', ammo: 'round' }); this.sound.tick(); break; case 'Digit2': this.act({ type: 'ammo', ammo: 'chain' }); this.sound.tick(); break; case 'Digit3': this.act({ type: 'ammo', ammo: 'heated' }); this.sound.tick(); break;
      case 'KeyZ': this.act({ type: 'tool', tool: 'horn' }); break; case 'KeyX': this.act({ type: 'tool', tool: 'keg' }); break; case 'KeyC': this.act({ type: 'tool', tool: 'bell' }); break;
    }
  }
  /** with a shipmate at the other guns we are kept to one side: -1 port, 1 starboard, 0 when both are ours */
  private kept(me: PlayerState): number { const g = this.world?.last && gunSide(me, this.world.last.players); return g === 'port' ? -1 : g ? 1 : 0; }
  /** crates fished out close together make one line of news */ private windfall?: { el: HTMLElement; sum: number; until: number };
  private gunYaw?: number; private truce = false;
  /** off our own ship: on another deck, a beach, or in the sea */
  private away(me: PlayerState) { return me.aboard > 0 || me.station === 'ashore' || me.station === 'swim'; }
  /** back to the wheel, unless a shipmate has it */
  private wheelOrDeck(me: PlayerState): 'helm' | 'deck' { return this.wheelTaken(me) ? 'deck' : 'helm'; }
  private wheelTaken(me: PlayerState) { return this.world!.last!.players.some((q) => q.id !== me.id && q.shipId === me.shipId && q.station === 'helm' && !q.aboard); }
  private hostile(s: ShipState, q: ShipState) { return q.id !== s.id && !q.sinking && !q.struck && !q.sheltered; }
  /** treasures that are not on their islands: in a race, all but those in play */
  private found(s: Snapshot, me: PlayerState): ItemId[] { const m = s.match; return m ? (Object.keys(ITEMS) as ItemId[]).filter((k) => !m.treasures.some((t) => t.at === 'island' && t.item === k)) : me.progress.items; }
  /** treasure in our own hold */
  private hold(s: Snapshot, crew: string) { return (s.match?.treasures ?? []).filter((t) => t.at === 'hold' && t.crew === crew && !runnerOf(t, s.players)); }
  /** a golden beam stays over each treasure wherever it goes, on foot too. Once one is aboard our ship, blue beams show the ports that will take it. */
  private markPrize(s: Snapshot, ship: ShipState) {
    const at = (s.match?.treasures ?? []).map((t) => { const r = runnerOf(t, s.players); return r ? (r.id === this.world!.me ? undefined : { x: r.px, z: r.pz }) : t.at === 'hold' ? (t.crew === ship.crew ? undefined : s.ships.find((o) => o.crew === t.crew && !o.sinking)) : t.at === 'sea' ? s.crates.find((c) => c.item === t.item) : undefined; });
    this.stage.mark(at.filter((q) => !!q), [...new Set(this.hold(s, ship.crew).flatMap((t) => t.ports))]);
  }
  /** run to whichever side has the better target, and look along the guns */
  private manGuns(s: ShipState) {
    let side = Math.sin(this.yaw - s.heading) < 0 ? -1 : 1, d = 260, foe: ShipState | undefined; for (const q of this.world!.last!.ships) if (this.hostile(s, q)) { const e = Math.hypot(q.x - s.x, q.z - s.z); if (e < d) { d = e; foe = q; } }
    let yaw = s.heading + side * Math.PI / 2; if (foe) { const b = bearing(foe.x - s.x, foe.z - s.z); side = wrap(b - s.heading) < 0 ? -1 : 1; yaw = s.heading + side * Math.PI / 2; yaw += clamp(wrap(b - yaw), -GUN_ARC, GUN_ARC); }
    const me = this.me(), k = me ? this.kept(me) : 0; if (k && k !== side) yaw = s.heading + k * Math.PI / 2; // a shipmate has that side
    this.yaw = this.gunYaw = wrap(yaw); this.pitch = -.12; this.send(true); this.act({ type: 'station', to: 'guns' });
  }
  private lastKeys = ''; private lastYaw = 0; private lastPitch = 0;
  private send(now = false) {
    if (!this.world) return; const k = this.input, me = this.me(), guns = me?.station === 'guns', walk = me?.station === 'deck' || me?.station === 'ashore', rifle = walk && me?.arm === 'rifle', scope = !!me && this.scoping(me), slow = scope ? .35 : 1, held = (...codes: string[]) => codes.some((c) => k.keys.has(c) || k.taps.has(c));
    const i: PlayerInput = { x: k.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) * slow, y: k.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) * slow, trim: k.axis(['KeyQ'], ['KeyE']), aimYaw: guns && !now ? this.aim.yaw : rifle ? this.sight?.yaw ?? this.yaw : this.yaw, aimPitch: guns ? this.aim.pitch : rifle ? this.sight?.pitch ?? this.pitch : this.pitch, fire: guns ? k.fire || held('Fire', 'Space') : walk && (held('KeyE') || (!scope && (k.fire || held('Fire')))), shoot: walk && (held('KeyR') || (rifle ? scope && (k.fire || held('Fire')) : k.zoom || held('Aim'))), scope, run: k.keys.has('ShiftLeft') || k.keys.has('ShiftRight'), jump: walk && held('Space') };
    // online, a pressed key goes at once and looking around goes a dozen times a second
    const keys = [i.x, i.y, i.trim, i.fire, i.shoot, i.run, i.jump, i.scope].join(), age = this.t - this.sentAt, turned = Math.abs(wrap(i.aimYaw - this.lastYaw)) + Math.abs(i.aimPitch - this.lastPitch) > .002; if (!now && (this.net ? !(keys !== this.lastKeys || (turned && age > 1 / 13) || age > .5) : age < 1 / 40)) return;
    this.sentAt = this.t; this.lastKeys = keys; this.lastYaw = i.aimYaw; this.lastPitch = i.aimPitch; k.taps.clear(); this.world.input(i);
  }

  // ------------------------------------------------------------ frame
  frame(dt: number) {
    this.t += dt; const { stage } = this;
    if (this.mode === 'paused' && !this.net) return;
    if (this.lobby.isOpen && this.t > this.lobbyAt) { this.lobbyAt = this.t + .15; this.lobby.render(); }
    if (this.mode === 'dock' || this.mode === 'lobby' || this.mode === 'harbour' || !this.world) { if (this.net) this.whileInPort(dt); this.frameDock(dt); return; }
    if (this.input.enabled) this.send();
    this.link!.pump(dt);
    const s = this.world.view(dt); if (!s) return; this.snap = s; const me = s.players.find((p) => p.id === this.world!.me), ship = me && s.ships.find((q) => q.id === me.shipId); if (!me || !ship) return;
    const wx = -fwdX(s.wind.from) * 5 * s.wind.strength, wz = -fwdZ(s.wind.from) * 5 * s.wind.strength; const deck = s.ships.find((q) => q.id === me.aboard) ?? ship; if (this.mode === 'sea') this.look(me, ship, deck, dt); this.sync(s, me, dt); this.cameraFor(s, me, ship, deck, dt); this.aimFor(s, me, ship); for (const e of this.world.drain()) this.event(e, s, me, ship); const truce = !!s.match?.truce; if (this.truce && !truce && !s.match?.winner) { this.hud.toast('The guns are unlocked!', 'good'); this.sound.bell(); } this.truce = truce;
    const f = me.station === 'ashore' || me.station === 'swim' ? { x: me.px, z: me.pz } : deck; stage.shadowSize(me.station === 'ashore' || me.station === 'swim' || me.station === 'deck' ? 46 : 60 + LAYOUT[ship.cls].length); const found = this.found(s, me); this.markPrize(s, ship); stage.update(dt, s.time, f, wx, wz, found); if (this.voice) { const spots = new Map<string, Spot>(); for (const p of s.players) if (!p.bot && s.ships.some((q) => q.id === p.shipId)) spots.set(p.id, standing(s, p)); this.voice.update(dt, { ...(spots.get(me.id) ?? ship), yaw: this.yaw }, spots); } this.sound.listener(stage.camera.position.x, stage.camera.position.z, this.yaw); this.sound.setWind(clamp(Math.abs(ship.speed) / 14));
    if ((this.creak -= dt) < 0) { this.creak = 3 + Math.random() * 6; if (me.station !== 'ashore') this.sound.creak(); }
    stage.render(); const v = new THREE.Vector3(); this.hud.update(s, me, ship, this.yaw, this.prompts(me, ship), this.tipFor(me, ship, s), (x, y, z) => { v.set(x, y, z).project(stage.camera); return { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight, ok: v.z < 1 && Math.abs(v.x) < 1.05 }; }, this.aim.ok && !s.match?.truce, found, this.save.career.xp, this.party());
    if (Math.floor(this.t / 10) !== Math.floor((this.t - dt) / 10)) this.store();
  }
  private party(): Party | undefined { const n = this.net, v = this.voice; if (!n || !v) return undefined; return { lost: n.lost, mic: v.on, live: v.live, hold: v.hold, members: (n.room?.members ?? []).map((m) => ({ id: m.id, name: m.name, colour: CREW_COLOURS[m.crew], mic: m.mic, away: m.away, speaking: v.speaking.has(m.id), muted: v.muted.has(m.id) })) }; }
  /** the online world carries on while we are in the lobby or the harbour office */
  private whileInPort(dt: number) {
    this.net!.pump(dt); if (!this.world) { this.voice!.update(dt); return; } const s = this.world.view(dt); if (!s) return; this.snap = s; const me = s.players.find((p) => p.id === this.world!.me), ship = me && s.ships.find((q) => q.id === me.shipId); for (const e of this.world.drain()) if (me && ship && ['xp', 'over', 'note', 'banked', 'plunder', 'sighted'].includes(e.type)) this.event(e, s, me, ship);
    const spots = new Map<string, Spot>(); for (const p of s.players) if (!p.bot && s.ships.some((q) => q.id === p.shipId)) spots.set(p.id, standing(s, p)); if (ship) this.voice!.update(dt, { ...(spots.get(me!.id) ?? ship), yaw: ship.heading }, spots);
    if (this.mode === 'harbour' && me && this.world.last) { const p = this.me()!.progress; if (this.ship()) this.dock.survey(this.ship()!); if (this.ship() && this.ship()!.cls !== this.dock.hull) this.moored(); else if (JSON.stringify(p) !== JSON.stringify(this.dock.progress)) { this.dock.progress = p; this.dock.render(); } if (me.respawn > 0 || ship?.grappled || ship?.sinking) { this.dock.profile = JSON.parse(this.before) as Profile; this.leaveHarbour(); this.hud.toast('Called away from the yard!', 'bad'); } }
  }
  private frameDock(dt: number) {
    const p = this.preview, { stage } = this; if (!p) return; const time = this.t, w = windAt(0, 1), cam = stage.camera; this.sound.shanty(this.mode === 'dock' && !this.net); const slot = this.dock.slot, onCaptain = this.dock.tab === 'captain' || (this.dock.tab === 'stores' && ['hat', 'coat', 'blade', 'pet', 'kit'].includes(slot)), shop = this.dock.tab === 'stores' && this.mode !== 'lobby'; p.state.brace = -.55; p.ship.update({ ...p.state, sail: .97 }, w, time, dt); const tab = this.dock.tab, L = LAYOUT[p.state.cls], stand = this.pier(-.4, -.6), px = stand.x, pz = stand.z, py = stand.y, turn = stand.heading; p.person.root.position.set(px, py, pz); p.person.root.rotation.y = 2.45 - turn; p.person.update(dt, 0, shop && slot === 'blade' ? 'deck' : 'pose');
    const wide = innerWidth > 900; if (wide) cam.setViewOffset(innerWidth, innerHeight, -PANEL / 2, 0, innerWidth, innerHeight); else cam.clearViewOffset(); const pos = new THREE.Vector3(), look = new THREE.Vector3(), aim = (v: THREE.Vector3, right: number, y: number, aft: number, x = p.state.x, z = p.state.z) => { const [dx, dz] = toWorld(turn, right, -aft); v.set(x + dx, y, z + dz); };
    if (onCaptain && this.mode !== 'lobby') { look.set(px, py + 1.16, pz); aim(pos, -2.35, py + 1.55, 2.75, px, pz); } else { this.orbit += dt * (tab === 'livery' ? .05 : .09); const a = this.orbit, r = L.length * (tab === 'livery' ? 1.18 : 1.45) + 7; look.set(p.state.x, L.topY * .4, p.state.z); aim(pos, Math.sin(a) * r, L.topY * .42 + 4, Math.cos(a) * r); if (tab === 'sailing' || tab === 'refit') pos.y += 5; }
    const k = this.camPos.lengthSq() ? 1 - Math.exp(-dt * 3) : 1; if (shop && !onCaptain) { const back = slot === 'light' || slot === 'figurehead', r = L.length * (back ? .5 : 1.05) + 7; if (slot === 'light') { aim(look, 0, L.deckY + 1.5, L.length * .42); aim(pos, -r * .7, L.deckY + 4, L.length * .42 + r * .75); } else if (slot === 'figurehead') { const f = L.figurehead; aim(look, f[0], f[1] + .5, f[2]); aim(pos, -5, f[1] + 1.6, f[2] - 7); } else { look.set(p.state.x, L.topY * .42, p.state.z); aim(pos, -r * .85, L.topY * .45, r * .55); } }
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k); cam.position.copy(this.camPos); cam.fov = 42; cam.updateProjectionMatrix(); cam.lookAt(this.camLook); stage.shadowSize(onCaptain ? 30 : 30 + L.length); this.setShips([p.state]); stage.balls.update([], stage.fx); stage.arc.root.visible = false; stage.mark([], []); stage.update(dt, time, p.state, 2, -2, this.save.progress.items); stage.render();
  }
  private setShips(list: ShipState[]) { const { ships, dims, max } = this.stage.sea, c = this.stage.camera.position, near = [...list].sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)); for (let i = 0; i < max; i++) { const s = near[i]; if (s && !(s.sinking > 5)) { ships[i].set(s.x, s.z, s.heading, s.speed); dims[i].set(LAYOUT[s.cls].length * .98, LAYOUT[s.cls].beam); } else dims[i].set(0, 0); } }

  private drop(id: number) { const a = this.actors.get(id); if (!a) return; a.ship.dispose(); a.wake.dispose(); a.grip?.root.removeFromParent(); this.actors.delete(id); }
  /** make the scene match the snapshot */
  private sync(s: Snapshot, me: PlayerState, dt: number) {
    const { scene, fx } = this.stage; this.setShips(s.ships); const cam = this.stage.camera.position;
    for (const q of s.ships) {
      const crew = s.match?.crews.find((c) => c.id === q.crew)?.colour ?? ''; let a = this.actors.get(q.id); if (!a || (!q.sinking && a.ship.key !== ShipView.keyOf(q.cls, q.livery, crew))) { this.drop(q.id); a = { ship: new ShipView(q.cls, q.livery, q.role === 'boss', crew), wake: new Wake(LAYOUT[q.cls].beam), seen: 0 }; this.actors.set(q.id, a); scene.add(a.ship.root, a.wake.mesh); }
      const far = Math.hypot(q.x - cam.x, q.z - cam.z) > 1500; a.ship.root.visible = !far;
      a.wake.update(q, s.time, !far);
      if (far) {
        if (a.grip) { a.grip.root.removeFromParent(); a.grip = undefined; }
        continue;
      }
      a.ship.pumping = s.players.filter((p) => p.shipId === q.id && p.station === 'pump' && !p.aboard).length; a.ship.update(q, s.wind, s.time, dt); const L = LAYOUT[q.cls];
      const spot = (f: number, st: number, y: number) => { const [dx, dz] = toWorld(q.heading, st, f); return [q.x + dx, y + a!.ship.y, q.z + dz] as const; };
      if (dt > 0) {
        if (q.burning > 0 && Math.random() < dt * 26) { const f = (Math.random() - .5) * L.length * .6; fx.fire(...spot(f, (Math.random() - .5) * L.beam * .5, deckAt(q.cls, f).y + .3)); }
        if (q.hull < q.hullMax * .45 && Math.random() < dt * 9 * (1 - q.hull / q.hullMax)) fx.smoke(...spot((Math.random() - .5) * L.length * .4, 0, L.deckY + .5), .24);
        if (Math.abs(q.speed) > 6 && Math.random() < dt * q.speed * 1.4) { const sd = Math.random() < .5 ? -1 : 1, [x, y, z] = spot(L.length * .47, sd * .9, .3), [vx, vz] = toWorld(q.heading, sd * 3.4, q.speed * .55); fx.add({ x, y, z, vx, vy: 1.5 + Math.random() * 2.5 + q.speed * .08, vz, grav: 9, life: .75, s0: .4, s1: 1.5, r: .93, g: .98, b: 1, a: .6 }); }
        if (q.blessed > 0 && Math.random() < dt * 40) { const [x, y, z] = spot((Math.random() - .7) * L.length, (Math.random() - .5) * L.beam * 2.4, 2 + Math.random() * L.topY * .8), [vx, vz] = toWorld(q.heading, 0, 34); fx.add({ x, y, z, vx, vz, life: .5, s0: .25, s1: .7, r: .8, g: 1.3, b: 1.5, a: .5, glow: .8 }); }
        if (q.sinking > 0 && q.sinking < 9 && Math.random() < dt * 30) { const f = (Math.random() - .5) * L.length, [x, , z] = spot(f, (Math.random() - .5) * L.beam, 0); fx.add({ x, y: .3, z, vy: 2.5, life: .9, s0: .8, s1: 2.6, r: .92, g: .97, b: 1, a: .65 }); }
        if (q.role === 'boss' && Math.random() < dt * 22) { const [x, y, z] = spot((Math.random() - .5) * L.length, (Math.random() - .5) * L.beam, 3 + Math.random() * 14); fx.sparkle(x, y, z, .5, 2.2, 1.7); }
      }
      if (q.grabbed > 0 && !a.grip) { a.grip = new KrakenGrip(q.cls); scene.add(a.grip.root); } if (a.grip && !a.grip.update(q, a.ship.y, dt) && a.grip.t > 2) { a.grip.root.removeFromParent(); a.grip = undefined; }
    }
    for (const id of [...this.actors.keys()]) if (!s.ships.some((q) => q.id === id)) this.drop(id);
    // everybody, on whichever deck or beach they stand
    for (const p of s.players) {
      const own = s.ships.find((q) => q.id === p.shipId), on = this.actors.get(p.aboard || p.shipId); if (!own || !on) continue; const look = PersonView.keyOf(p.captain, p.look, p.arm); let v = this.people.get(p.id); if (v && v.key !== look) { v.root.removeFromParent(); v = undefined; } if (!v) { v = new PersonView(p.captain, p.look, p.arm); this.people.set(p.id, v); }
      const r = v.root, open = p.station === 'ashore' || p.station === 'swim', home = open ? scene : on.ship.hull, foot = open || p.station === 'deck'; const moved = r.parent && r.parent !== home; if (moved) r.getWorldPosition(v.last); if (r.parent !== home) home.add(r); r.position.set(p.px, p.py, open ? p.pz : -p.pz); r.rotation.y = -p.yaw; v.climbing = !open && climbing(p, on.ship.cls);
      if (moved) { home.updateWorldMatrix(true, false); v.slip.copy(v.last).sub(home.localToWorld(r.position.clone())); if (!foot || v.slip.length() > 6) v.slip.set(0, 0, 0); } if (v.slip.lengthSq() > 1e-5) { v.slip.multiplyScalar(Math.exp(-dt * 11)); r.position.copy(home.worldToLocal(home.localToWorld(r.position.clone()).add(v.slip))); } r.visible = own.sinking < 4 && (open ? Math.hypot(p.px - cam.x, p.pz - cam.z) < 500 : on.ship.root.visible) && !(p.id === me.id && this.lens < 10 && this.zoom > .3); if (r.visible && (open || on.ship.root.visible)) v.update(dt, p.moving, p.station, own.rudder, p.air, p);
    }
    for (const [id, v] of this.people) if (!s.players.some((p) => p.id === id)) { v.root.removeFromParent(); this.people.delete(id); }
    for (const q of s.ships) { const o = q.grappled > q.id ? s.ships.find((x) => x.id === q.grappled) : undefined; if (!o) continue; let g = this.lines.get(q.id); if (!g) { g = new Grapple(); this.lines.set(q.id, g); scene.add(g.root); } const mine = o.id === me.shipId ? [o, q] : [q, o]; g.update(mine[0], this.actors.get(mine[0].id)?.ship.y ?? 0, mine[1], this.actors.get(mine[1].id)?.ship.y ?? 0, dt); }
    for (const [id, g] of this.lines) if (!s.ships.some((q) => q.id === id && q.grappled > q.id)) { g.dispose(); this.lines.delete(id); }
    const pool = (m: Map<number, THREE.Object3D>, list: { id: number; x: number; z: number }[], name: string, low: number) => { for (const c of list) { let o = m.get(c.id); if (!o) { o = prop(name); o.scale.setScalar(name === 'crate' ? 2 : 1.35); scene.add(o); m.set(c.id, o); } bob(o, c.x, c.z, s.time, low); } for (const [id, o] of m) if (!list.some((c) => c.id === id)) { o.removeFromParent(); m.delete(id); } }; pool(this.crates, s.crates.filter((c) => !c.item), 'crate', .75); pool(this.treasures, s.crates.filter((c) => c.item), 'chest', .45); pool(this.mines, s.mines, 'keg', 1.05); if (dt > 0) for (const c of s.crates) if (Math.random() < dt * (c.item ? 30 : 14)) fx.sparkle(c.x, 1.4, c.z);
    if (dt > 0) this.stage.balls.update(s.shots, fx); void me;
  }

  private look(me: PlayerState, ship: ShipState, deck: ShipState, dt: number) {
    const { dx, dy, wheel } = this.input.take(), foot = me.station === 'deck' || me.station === 'ashore'; if (me.station !== this.station || me.swing > 0 || me.down > 0 || me.respawn > 0) this.input.glass = false; const scope = this.scoping(me), zoomed = scope || (this.input.zoom && !foot) || this.input.glass; if (scope) this.lens = 8; else if (this.zoom < .05) this.lens = 17; this.zoom += ((zoomed ? 1 : 0) - this.zoom) * Math.min(1, dt * 9); const sens = .0023 * lerp(1, this.lens / 57, this.zoom); if (this.dist) this.dist = clamp(this.dist * (1 + wheel * .08), .6, 1.9);
    const loose = (x: Station) => x === 'deck' || x === 'ashore' || x === 'swim', at = this.snap && standing(this.snap, me);
    // leaping from deck to deck, or into the sea, is one unbroken move: the view stays where the player pointed it
    if ((me.station !== this.station || me.aboard !== this.aboard) && loose(me.station) && loose(this.station) && at && Math.hypot(at.x - this.boots.x, at.z - this.boots.z) < 6) { this.station = me.station; this.aboard = me.aboard; this.hop = true; }
    if (me.station !== this.station || me.aboard !== this.aboard) { const was = this.aboard ? 'ashore' : this.station; this.station = me.station; this.aboard = me.aboard; this.blend = 0; this.fromPos.copy(this.stage.camera.position); this.fromLook.copy(this.camLook); if (me.station === 'helm') { this.rel = was === 'ashore' || was === 'swim' ? 0 : wrap(this.yaw - ship.heading); if (was === 'guns') this.rel *= .25; this.pitch = -.16; } if (me.station === 'guns' && !this.snap?.match?.winner) this.hud.dismiss(); if (me.station === 'guns' && this.gunYaw !== undefined) { this.yaw = this.gunYaw; this.gunYaw = undefined; } if (me.station === 'guns') { const k = this.kept(me); if (k && Math.sin(this.yaw - ship.heading) * k < 0) this.yaw = wrap(ship.heading + k * Math.PI / 2); } if (me.station === 'ashore' || me.station === 'swim') { this.yaw = me.yaw; this.pitch = -.14; } if (me.station === 'deck') { this.pitch = -.3; if (me.aboard) { this.pitch = -.14; const c = this.snap?.players.find((q) => q.shipId === me.aboard), a = c && this.snap && standing(this.snap, c), b = [deck.x, deck.z, ...toWorld(deck.heading, me.px, me.pz)]; this.yaw = a ? bearing(a.x - b[0] - b[2], a.z - b[1] - b[3]) : wrap(deck.heading + me.yaw); } } }
    this.pitch = clamp(this.pitch - dy * sens, me.station === 'guns' ? -.75 : -1.15, .55); if (me.station === 'helm') { this.rel = wrap(this.rel + dx * sens); this.yaw = wrap(ship.heading + this.rel); } else if (me.station === 'deck') this.yaw = wrap(this.yaw + dx * sens + deck.turn * dt); else this.yaw = wrap(this.yaw + dx * sens);
  }
  private cameraFor(s: Snapshot, me: PlayerState, ship: ShipState, deck: ShipState, dt: number) {
    const cam = this.stage.camera, L = LAYOUT[ship.cls], a = this.actors.get(ship.id)!, y = a.ship.y, cp = Math.cos(this.pitch), dir = new THREE.Vector3(fwdX(this.yaw) * cp, Math.sin(this.pitch), fwdZ(this.yaw) * cp), pos = new THREE.Vector3(), look = new THREE.Vector3();
    if (ship.sinking) { const r = L.length * 1.5 + 10; this.dead += dt * .15; look.set(ship.x, 2, ship.z); pos.set(ship.x + Math.sin(this.dead) * r, L.length * .5 + 6, ship.z + Math.cos(this.dead) * r); }
    else if (me.station === 'helm') { const base = new THREE.Vector3(ship.x, y * .5 + L.deckY + L.length * .17 + 2, ship.z), r = (L.length * 1.05 + 10) * this.dist * lerp(1, .12, this.zoom); pos.copy(base).addScaledVector(dir, -r); if (this.zoom > .02) pos.y += this.zoom * L.length * .12; look.copy(pos).addScaledVector(dir, 40); }
    else if (me.station === 'guns') { const side = this.kept(me) || (Math.sin(this.yaw - ship.heading) < 0 ? -1 : 1), [ox, oz] = toWorld(ship.heading, side * L.beam * .08, L.gunStation.f), base = new THREE.Vector3(ship.x + ox, y + L.gunStation.y + 3.4 + L.length * .045, ship.z + oz); pos.copy(base).addScaledVector(dir, -(3.2 + L.length * .11) * lerp(1, .1, this.zoom)); pos.y = Math.max(pos.y, y + L.gunStation.y + 2.4); look.copy(pos).addScaledVector(dir, 40); }
    else { const open = me.station === 'ashore' || me.station === 'swim'; this.reach += ((open ? 6.6 : 4.8) - this.reach) * Math.min(1, dt * 5); const r = this.reach * this.dist * lerp(1, this.lens < 10 ? 0 : .15, this.zoom), b = new THREE.Vector3(); if (open) b.set(me.px, me.py + 1.95, me.pz); else { const [ox, oz] = toWorld(deck.heading, me.px, me.pz); b.set(deck.x + ox, (this.actors.get(deck.id)?.ship.y ?? y) + me.py + 1.95, deck.z + oz); } if (this.hop) { this.hop = false; this.slip.copy(this.boots).sub(b); if (this.slip.length() > 6) this.slip.set(0, 0, 0); } this.boots.copy(b).add(this.slip.multiplyScalar(Math.exp(-dt * 11))); b.copy(this.boots); b.x += Math.cos(this.yaw) * SHOULDER; b.z += Math.sin(this.yaw) * SHOULDER; pos.copy(b).addScaledVector(dir, -r); if (open) { for (let k = 1; k <= 6; k++) { const q = b.clone().addScaledVector(dir, -r * k / 6); if (q.y < walkHeight(q.x, q.z) + .5 || s.ships.some((o) => { const [st, f] = toLocal(o.heading, q.x - o.x, q.z - o.z), O = LAYOUT[o.cls]; return Math.abs(st) < O.beam / 2 + .5 && Math.abs(f) < O.length / 2 + 1 && q.y < O.railY + 1.5; })) { pos.copy(b).addScaledVector(dir, -r * Math.max(.15, (k - 1) / 6)); break; } } } look.copy(pos).addScaledVector(dir, 40); }
    pos.y = Math.max(pos.y, waveHeight(pos.x, pos.z, s.time) + (me.station === 'swim' ? .8 : 1.1), me.station === 'deck' ? -9 : groundHeight(pos.x, pos.z) + .9);
    if (this.blend < 1) { this.blend = Math.min(1, this.blend + dt * 2.1); const k = this.blend * this.blend * (3 - 2 * this.blend); pos.lerpVectors(this.fromPos, pos, k); look.lerpVectors(this.fromLook, look, k); } this.camLook.copy(look); this.camPos.copy(pos); this.shake *= Math.exp(-dt * 5); cam.position.copy(pos).add(new THREE.Vector3(Math.sin(this.t * 47), Math.sin(this.t * 39 + 1), Math.sin(this.t * 43 + 2)).multiplyScalar(this.save.cameraShake ? this.shake : 0)); cam.fov = lerp(58, this.lens, this.zoom); cam.updateProjectionMatrix(); cam.lookAt(look); cam.updateMatrixWorld();
    // canvas never blocks a shot or a duel
    for (const [id, o] of this.actors) o.ship.setSailFade(this.lens < 10 && this.zoom > .3 ? .2 : (me.aboard && (id === me.aboard || id === ship.id)) || (me.station === 'deck' && ship.grappled && (id === ship.id || id === ship.grappled)) ? .14 : id !== ship.id ? 1 : me.station === 'guns' ? .1 : me.station === 'deck' ? .9 : this.zoom > .3 ? .25 : 1);
  }
  /** eye to a rifle's telescope */
  private scoping(me: PlayerState) { return me.arm === 'rifle' && (me.station === 'deck' || me.station === 'ashore') && me.down <= 0 && me.respawn <= 0 && me.swing <= 0 && (this.input.zoom || this.input.glass); }
  private lens = 17; private sight?: { yaw: number; pitch: number; d: number };
  /** Who is under the rifle's crosshair? On screen ships heel and pitch; the host keeps them level. So find the captain on screen, and aim at the same spot on them as the host has them. */
  private sightFor(s: Snapshot, me: PlayerState) {
    this.sight = undefined; if (me.arm !== 'rifle' || (me.station !== 'deck' && me.station !== 'ashore')) return;
    const cam = this.stage.camera, o = cam.position, d = cam.getWorldDirection(new THREE.Vector3()), feet = (p: PlayerState) => { const a = standing(s, p), q = p.station === 'ashore' ? undefined : s.ships.find((x) => x.id === (p.aboard || p.shipId)); return { x: a.x, y: a.y + (q ? waveHeight(q.x, q.z, s.time) * .6 : 0), z: a.z }; }; let best = 1e9;
    for (const q of s.players) {
      const v = this.people.get(q.id)?.root; if (!v?.visible || q.id === me.id || (q.crew && q.crew === me.crew) || q.down > 0 || q.respawn > 0 || q.station === 'swim') continue; v.updateWorldMatrix(true, false); const m = v.matrixWorld.clone().invert(), a = o.clone().applyMatrix4(m), b = d.clone().transformDirection(m), t = -(a.x * b.x + a.z * b.z) / (b.x * b.x + b.z * b.z), y = a.y + b.y * t;
      if (!(t > 1 && t < best && y > 0 && y < 2.05 && Math.hypot(a.x + b.x * t, a.z + b.z * t) < .5)) continue; const off = o.clone().addScaledVector(d, t).sub(v.localToWorld(new THREE.Vector3(0, y, 0))), rx = Math.cos(this.yaw), rz = Math.sin(this.yaw), side = off.x * rx + off.z * rz, A = feet(me), B = feet(q), dx = B.x + rx * side - A.x, dz = B.z + rz * side - A.z, D = Math.hypot(dx, dz); if (D < 2) continue;
      best = t; this.sight = { yaw: wrap(bearing(dx, dz) - Math.asin(SHOULDER / D)), pitch: Math.atan2(B.y + y - A.y - 1.95, Math.sqrt(D * D - SHOULDER * SHOULDER)), d: D };
    }
  }
  /** Turn the crosshair into a gun bearing and elevation, cancelling our own way through the water */
  private aimFor(s: Snapshot, me: PlayerState, ship: ShipState) {
    this.sightFor(s, me); this.hud.scope(this.lens < 10 && this.zoom > .5 && this.scoping(me), this.sight?.d);
    const arc = this.stage.arc; if (me.station !== 'guns' || ship.sinking || me.down > 0 || me.respawn > 0 || s.match?.winner) { arc.root.visible = false; this.hud.guns(); this.hud.lead(); this.aim = { yaw: this.yaw, pitch: 0, ok: false }; return; }
    const cam = this.stage.camera, d = new THREE.Vector3(); cam.getWorldDirection(d); const o = cam.position, L = LAYOUT[ship.cls], side = this.kept(me) || (Math.sin(this.yaw - ship.heading) < 0 ? -1 : 1), row = L.guns.filter((g) => g.side === side), gy = row.reduce((t, g) => t + g.y, 0) / row.length, gf = row.reduce((t, g) => t - g.z, 0) / row.length, [mx, mz] = toWorld(ship.heading, side * L.beam * .5, gf), x0 = ship.x + mx, z0 = ship.z + mz;
    let t = d.y < -.004 ? (o.y - 1.2) / -d.y : 900; for (const q of s.ships) if (this.hostile(ship, q)) { const hx = q.x - o.x, hz = q.z - o.z, along = (hx * d.x + hz * d.z) / (d.x * d.x + d.z * d.z), cx = o.x + d.x * along - q.x, cz = o.z + d.z * along - q.z, [st, f] = toLocal(q.heading, cx, cz), Q = LAYOUT[q.cls], hy = o.y + d.y * along; if (along > 0 && along < t && Math.abs(f) < Q.length * .55 && Math.abs(st) < Q.length * .55 && hy > -1 && hy < Q.topY) t = along; }
    const reach = SHIPS[ship.cls].reach, far = 330 * reach, v = AMMO[ship.ammo].speed * Math.sqrt(reach); let tx = o.x + d.x * t, tz = o.z + d.z * t, dist = Math.hypot(tx - x0, tz - z0); if (dist > far) { tx = x0 + (tx - x0) / dist * far; tz = z0 + (tz - z0) / dist * far; dist = far; }
    let yaw = 0, e = 0; for (let k = 0, fly = dist / v; k < 3; k++) { const ax = tx - fwdX(ship.heading) * ship.speed * fly - x0, az = tz - fwdZ(ship.heading) * ship.speed * fly - z0, r = Math.hypot(ax, az); yaw = bearing(ax, az); e = clamp(elevationFor(r, v, gy - 1.2), ELEVATION.min, ELEVATION.max); fly = r / (v * Math.cos(e)); }
    const beam = side * Math.PI / 2, off = wrap(yaw - ship.heading - beam), fy = ship.heading + beam + clamp(off, -GUN_ARC, GUN_ARC);
    const rail = side < 0 ? 'port' : 'starboard', status = gunStatus(rail, off, ship.reload[rail], me.busy, s.match?.truce ?? 0);
    this.aim = { yaw, pitch: e, ok: status.ready };
    this.hud.guns(status);
    const hv = Math.cos(e) * v, colour = Math.abs(off) > GUN_ARC ? '#e2553f' : status.ready ? '#ffe6a0' : '#9fb4bd';
    arc.set(x0, gy, z0, fwdX(fy) * hv + fwdX(ship.heading) * ship.speed, Math.sin(e) * v, fwdZ(fy) * hv + fwdZ(ship.heading) * ship.speed, GRAVITY, colour, cam.position);
    // lead pip on the nearest target these guns could reach
    let foe: ShipState | undefined, fd = 270 * reach; for (const q of s.ships) if (this.hostile(ship, q)) { const D = Math.hypot(q.x - ship.x, q.z - ship.z); if (D < fd && Math.abs(wrap(bearing(q.x - ship.x, q.z - ship.z) - ship.heading - beam)) < GUN_ARC + .25) { fd = D; foe = q; } }
    if (!foe) { this.hud.lead(); return; } const fly = fd / v * 1.03, p = new THREE.Vector3(foe.x + fwdX(foe.heading) * foe.speed * fly, 1.6, foe.z + fwdZ(foe.heading) * foe.speed * fly).project(cam); this.hud.lead({ x: (p.x * .5 + .5) * innerWidth, y: (-p.y * .5 + .5) * innerHeight, ok: p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 });
  }

  private prompts(me: PlayerState, s: ShipState): (string | [string, string])[] {
    if (s.sinking || me.down > 0 || me.respawn > 0 || this.snap?.match?.winner) return []; const out: (string | [string, string])[] = [];
    if (me.aboard) { const q = this.snap!.ships.find((o) => o.id === me.aboard), c = this.snap!.players.find((o) => o.shipId === me.aboard); return q?.struck ? [q.livery.name + ' is yours', ['B', 'Back to your ship']] : q?.wary && q.crew ? ['Her hold is empty', ['B', 'Back to your ship']] : q?.sheltered ? ['No fighting aboard her for now', ['B', 'Back to your ship']] : [q?.crew ? 'Beat everyone aboard to empty her hold' : 'Beat ' + (c?.name ?? 'her captain') + ' to take the ship', ['B', 'Back to your ship']]; }
    if (me.station === 'swim') return me.loot && !alongside(s, me) ? ['Swim to your ship with the treasure'] : [['B', 'Climb back aboard']]; if (me.air > 0) return [];
    if (s.banking > 0) return ['Stay alongside until unloading finishes']; const taken = this.wheelTaken(me), wheel = me.station === 'deck' && !taken && Math.hypot(me.px, me.pz - LAYOUT[s.cls].helm.f) < 2.4;    const near = wheel ? undefined : me.station === 'ashore' ? undefined : boardTarget(s, this.snap!.ships); const leap: [string, string][] = me.station === 'deck' ? this.snap!.ships.filter((q) => q.id !== s.id && !q.sinking && !q.struck && hullGap(s, q) < (q.id === s.grappled ? 12 : 5.5)).slice(0, 1).map((q) => ['Space', 'Jump to ' + q.livery.name]) : []; if (near) return [['F', 'Throw grapnels at ' + near.livery.name], ...leap]; if (leap.length && s.grappled) return leap;
    if (me.station === 'ashore') { const i = islandById(me.island!), item = ISLANDS[i.id].item; if (item && !this.found(this.snap!, me).includes(item) && Math.hypot(me.px - i.treasure[0], me.pz - i.treasure[1]) < 4) {
        const guard = this.guard(me, CHEST_GUARD_RANGE);
        out.push(guard ? 'Beat ' + guard.name + ' to reach the chest' : ['F', 'Open the chest']);
      } else if (Math.hypot(me.px - i.dock[0], me.pz - i.dock[1]) < 9) out.push(atPier(s, i) ? ['F', 'Back aboard'] : 'Your ship is not here. Wait for her, or swim out'); else if (me.loot) out.push('Run back to your ship with the treasure!'); else if (!item || this.found(this.snap!, me).includes(item)) out.push('Your way back aboard is the pier'); return out; }
    if (me.station === 'deck') { const L = LAYOUT[s.cls]; if (wheel) return [['F', 'Take the helm']]; if (deckAt(s.cls, me.pz).half - Math.abs(me.px) < 1.6 && Math.abs(me.pz - L.gunStation.f) < L.length * .3) { const n = this.snap!.players.filter((q) => q.id !== me.id && q.shipId === s.id && q.station === 'guns' && !q.aboard).length, k = this.kept(me); if (n < 2) return [['F', k ? 'Man the ' + (k < 0 ? 'port' : 'starboard') + ' guns' : 'Man the guns']]; } if (Math.hypot(me.px, me.pz - PUMP[s.cls]) < 1.9) return [['F', 'Man the pump']]; }
    const load = this.hold(this.snap!, me.crew);
    if (load.length && !s.grappled) {
      const port = TERRAIN.find((q) => load.some((t) => t.ports.includes(q.id)) && Math.hypot(s.x - q.dock[0], s.z - q.dock[1]) < 150);
      if (port) {
        if (atDock(s, port)) return s.anchored ? ['Waiting for the ship to stop'] : [['B', 'Anchor here to unload']];
        const metres = Math.round(Math.hypot(s.x - port.dock[0], s.z - port.dock[1]));
        return ['Approach the pier at ' + ISLANDS[port.id].name + ' · ' + metres + ' m'];
      }
    }
    const i = Math.abs(s.speed) < 3.2 ? TERRAIN.find((q) => atDock(s, q)) : undefined; if (i) out.push(['F', 'Go ashore at ' + ISLANDS[i.id].name]); const port = portFor(s); if (port && !s.grappled) out.push(['H', port.id === 'meridian' ? 'Harbour office' : 'Shipyard']);
    if (!i) { const n = TERRAIN.find((q) => Math.hypot(s.x - q.dock[0], s.z - q.dock[1]) < 95); if (n && Math.abs(s.speed) >= 3.2 && n.id !== 'meridian') out.push(['S', 'Slow down to land at ' + ISLANDS[n.id].name]); } return out;
  }
  /** the captain standing between us and this island's treasure */
  private guard(me: PlayerState, range = 60) { return me.station === 'ashore' ? this.snap!.players.find((q) => q.id !== me.id && !(q.crew && q.crew === me.crew) && q.station === 'ashore' && q.island === me.island && q.down <= 0 && q.respawn <= 0 && Math.hypot(q.px - me.px, q.pz - me.pz) < range) : undefined; }
  /** first-voyage coaching, one line at a time */
  private tipFor(me: PlayerState, s: ShipState, snap: Snapshot): string {
    if (snap.match?.winner) return '';
    if (s.sinking || me.respawn > 0) { this.hud.dismiss(); return ''; }
    const done = (k: string) => this.tips.add(k), T = this.tips; if (s.sail > .3) done('sail'); if (Math.abs(s.rudder) > .6) done('steer'); if (!s.assist && s.trim > .95 && s.sail > .3) done('trim'); if (me.station === 'guns') done('guns'); if (me.station === 'pump') done('pump'); if (Math.max(s.reload.port, s.reload.starboard) > 0) done('fire'); if (me.station === 'ashore' && ISLANDS[me.island!].item) done('land'); if (me.swing > 0) done('slash'); if (me.shot > 0) done('shoot'); if (me.aboard) done('board'); if (me.station === 'deck') done('deck'); if (me.down > 0) return '';
    if (me.station === 'swim') return me.loot ? 'Hold Shift to swim faster. With treasure, you must reach the ship to climb aboard.' : 'Overboard! Press B to climb back aboard your ship, or swim for a beach.';
    if ((me.station === 'deck' || me.station === 'ashore') && (me.aboard || this.guard(me))) { if (!T.has('slash')) return 'Click or press E to swing your cutlass.'; if (!T.has('shoot')) return me.arm === 'rifle' ? 'R fires your rifle. One shot, then a slow reload.' : 'R or right click fires your pistol. One shot, then a slow reload.'; return ''; }
    if (me.arm === 'rifle' && !T.has('shoot') && me.station === 'deck' && !me.aboard && !snap.match?.truce && snap.ships.some((q) => this.hostile(s, q) && q.crew !== (s.crew || '?') && Math.hypot(q.x - s.x, q.z - s.z) < ARMS.rifle.range)) return this.scoping(me) ? 'Click or R fires. A shot to the head does most. V lowers the telescope.' : 'Press V to look down your rifle\'s telescope at her captain.';
    if (!this.away(me) && snap.players.some((q) => q.aboard === s.id && !q.down && q.crew !== me.crew)) return me.station === 'deck' ? '' : 'Boarders! ' + (me.station === 'helm' ? 'F lets go of the wheel' : 'G leaves the guns, F the wheel') + ', then cutlass and ' + me.arm + '.';
    if (!this.away(me) && s.burning > 0) {
      if (me.station === 'pump') return 'Fighting the fire. Stay at the pump until it is out.';
      const pumping = snap.players.some((q) => q.shipId === s.id && q.station === 'pump' && !q.aboard);
      return pumping ? 'Fire on deck! A shipmate is working the pump.' : 'Fire on deck! Press P to man the pump.';
    }
    if (me.station === 'pump') {
      const work = s.hull < s.hullMax * MEND.most ? 'Mending the hull slowly.' : s.rig < 100 ? 'Splicing the rigging.' : 'The pump has done all it can.';
      return work + ' Press P to leave the pump.';
    }
    if (!T.has('board') && !this.away(me) && s.grappled) return 'Hooked! Hold Shift, run at the rail and press Space to jump across.';
    if (!T.has('board') && !this.away(me) && !portFor(s) && boardTarget(s, snap.ships)) return 'Close enough to board! F throws the grapnels, then jump across.';
    if (snap.match?.truce) return 'Guns are locked for ' + Math.ceil(snap.match.truce) + ' more seconds. ' + (me.station !== 'helm' ? '' : s.anchored ? 'Press W to make sail and get clear.' : 'Get clear while you can.');
    if (me.station === 'helm') { if (s.banking > 0) return ''; const spend = !T.has('office') && s.owner === me.id && portFor(s) && (Object.keys(UPGRADES) as UpgradeId[]).some((u) => (refitCost(u, me.progress.upgrades[u], !!snap.match) ?? 1e9) <= me.progress.gold); if (!T.has('sail')) return 'Press W to weigh anchor and make sail' + (spend ? ', or H to spend your ' + me.progress.gold + ' gold on her first.' : '.'); if (spend && this.moor !== portFor(s)!.id) return 'H opens the shipyard: repairs, upgrades and other ships.'; if (s.anchored) return 'Press W to weigh anchor and make sail.'; if (!T.has('steer')) return 'A and D turn the wheel.'; if (!s.assist && !T.has('trim')) return 'Haul the yards with Q and E until they lie under the gold marks.'; if (!T.has('guns') && snap.ships.some((q) => this.hostile(s, q) && Math.hypot(q.x - s.x, q.z - s.z) < 200)) return 'A sail! Put her on your beam, then press G to leave the wheel and man the guns.'; } if (me.station === 'guns' && this.kept(me) && Math.sin(this.yaw - s.heading) * this.kept(me) < 0) { const o = snap.players.find((q) => q.id !== me.id && q.shipId === s.id && q.station === 'guns' && !q.aboard); return (o?.name ?? 'Your shipmate') + ' has this side. Yours are the ' + (this.kept(me) < 0 ? 'port' : 'starboard') + ' guns, behind you.'; } if (me.station === 'guns' && !T.has('fire')) return 'Aim at the diamond ahead of a moving ship. Click or press Space to fire. G returns to the wheel.'; if (me.station === 'guns') { let foe: ShipState | undefined, d = 230; for (const q of snap.ships) if (this.hostile(s, q) && q.role !== 'merchant') { const e = Math.hypot(q.x - s.x, q.z - s.z); if (e < d) { d = e; foe = q; } } if (foe && Math.abs(Math.abs(wrap(bearing(foe.x - s.x, foe.z - s.z) - s.heading)) - Math.PI / 2) > GUN_ARC + .1) return 'The guns do not bear. Press G and bring her abeam.'; } if (me.station === 'helm' && T.has('fire') && !T.has('deck')) return 'F lets go of the wheel so you can walk the deck. Space jumps, even over the side.'; if ((me.station === 'helm' || me.station === 'deck') && !T.has('pump') && s.hull < s.hullMax * .5 && s.calm < 12) return 'She is taking on water. P mans the pump, which helps a little. Only a port mends her properly.'; if (me.station === 'helm' && s.hull < s.hullMax * .5 && s.calm >= 12 && !portFor(s)) return 'Any port will repair her for gold: look for the blue marks on the compass.'; if (me.station === 'helm' && s.owner === me.id && s.hull < s.hullMax * .7 && me.progress.gold > 0 && portFor(s) && !s.banking) return 'H opens the shipyard. Repairs would cost ' + repairCost(s) + ' gold.'; if (me.station === 'deck' && this.wheelTaken(me) && !T.has('guns')) return (snap.players.find((q) => q.shipId === s.id && q.station === 'helm')?.name ?? 'A shipmate') + ' has the wheel. G mans the guns, P the pump, F goes ashore at a pier.'; if (me.station === 'ashore' && ISLANDS[me.island!].item && !this.found(snap, me).includes(ISLANDS[me.island!].item!)) return 'WASD to walk, Shift to run. Follow the path to the golden light.'; return '';
  }

  private event(e: GameEvent, s: Snapshot, me: PlayerState, ship: ShipState) {
    const { fx } = this.stage, crew = (id: string) => (id === me.crew ? 'Your crew' : s.match?.crews.find((c) => c.id === id)?.name ?? 'Another crew'), ours = (id: string) => !!id && id === me.crew, name = (id: number) => s.ships.find((q) => q.id === id)?.livery.name ?? 'A ship', cam = this.stage.camera.position, near = (x: number, z: number, r: number) => clamp(1 - Math.hypot(x - cam.x, z - cam.z) / r), mine = me.id;
    switch (e.type) {
      case 'fire': { const a = this.actors.get(e.ship), q = s.ships.find((x) => x.id === e.ship); fx.cannon(e.x, e.y, e.z, e.dx, e.dz, unlock('smoke', q?.livery.smoke)?.colour); this.sound.cannon(e.x, e.z); if (a && q) { a.ship.fired(e.x, e.z, wrap(bearing(e.dx, e.dz) - q.heading) < 0 ? 'port' : 'starboard'); for (const p of s.players) if (p.shipId === e.ship && p.station === 'guns') this.people.get(p.id)?.signal(); } if (e.ship === ship.id) this.shake = Math.min(.35, this.shake + .09); break; }
      case 'splash': fx.splash(e.x, e.z); this.sound.splash(e.x, e.z); break; case 'thud': fx.dust(e.x, e.y, e.z); break;
      case 'hit': if (e.rig) { for (let i = 0; i < 4; i++) fx.add({ x: e.x, y: e.y, z: e.z, vx: (Math.random() - .5) * 5, vy: Math.random() * 3, vz: (Math.random() - .5) * 5, drag: 1, grav: 3, life: 1.1, s0: .5, s1: .2, r: .9, g: .86, b: .74, hard: 1 }); } else { fx.wood(e.x, e.y, e.z); this.sound.hit(e.x, e.z); } if (e.by === ship.id) this.hud.impact(s.time, e.rig); if (e.ship === ship.id && !e.rig) { this.shake = Math.min(.7, this.shake + .22); this.hud.ouch(); } break;
      case 'boom': fx.boom(e.x, .5, e.z, 1.2); this.sound.boom(e.x, e.z); this.shake = Math.max(this.shake, near(e.x, e.z, 120)); break;
      case 'ram': fx.wood(e.x, 2, e.z, 26); fx.splash(e.x, e.z, 1.3); this.sound.crunch(e.x, e.z); if (e.a === ship.id || e.b === ship.id) { this.shake = .8; this.hud.toast('Rammed ' + name(e.a === ship.id ? e.b : e.a) + '!'); } break;
      case 'aground': if (e.ship === ship.id) { this.hud.toast('Aground! Turn for deeper water.', 'bad'); this.shake = .6; this.sound.crunch(ship.x, ship.z); } break;
      case 'sunk': { const q = s.ships.find((x) => x.id === e.ship); if (q) { fx.boom(q.x, 3, q.z, 1.6); this.sound.boom(q.x, q.z); } if (e.ship === ship.id) this.dead = 0; else if (e.by === ship.id) { this.hud.toast(e.name + ' goes down! Sail over the crates for her gold.', 'good'); this.sound.fanfare(); } break; }
      case 'loot': if (e.player === mine) { const w = this.windfall, old = w && w.until > this.t && w.el.isConnected ? w : undefined, sum = (old?.sum ?? 0) + e.gold, words = '+' + sum + ' gold' + (s.match ? " for the ship's chest" : ''); if (old) { old.sum = sum; old.el.textContent = words; } else { const el = this.hud.toast(words, 'good'); if (el) this.windfall = { el, sum, until: this.t + 2.5 }; } this.sound.coin(); } break;
      case 'sighted': { this.sound.bell(); this.hud.card('Treasure at ' + ISLANDS[e.island].name, 'Sighted', ITEMS[e.item].name + '. ' + ITEMS[e.item].text, 'Get there first, or wait for whoever does.', 6000); break; }
      case 'treasure': if (!ours(e.crew)) { this.sound.bell(); this.hud.toast(crew(e.crew) + ' has the ' + ITEMS[e.item].name + '! Follow its golden beam.', 'bad'); } else { const it = ITEMS[e.item]; this.sound.fanfare(); this.hud.card(it.name, it.kind + ' found at ' + ISLANDS[e.island].name, it.text, '+120 gold. ' + (it.key.length > 1 ? 'Fitted to your bow already.' : 'Press ' + it.key + ' to use it.') + ' Now run: it is not yours until it is aboard your ship.', s.match ? 2500 : 5000); this.store(); } break;
      case 'stowed': if (ours(e.crew)) { this.sound.coin(); this.hud.dismiss(); this.hud.toast('Treasure aboard! Lie at a pier with a blue beam to unload it, and you keep its power.', 'good'); } break;
      case 'dropped': this.hud.toast((e.player === mine ? 'You were' : e.name + ' was') + ' cut down. The treasure is back in its chest at ' + ISLANDS[e.island].name); this.sound.bell(); break;
      case 'banked': this.hud.toast(crew(e.crew) + ' banked the ' + e.items.map((i) => ITEMS[i].name).join(' and ') + ': ' + e.score + ' of ' + (s.match?.goal ?? 3) + (ours(e.crew) ? '. Its power is yours until the race ends' : ''), ours(e.crew) ? 'good' : 'bad'); if (ours(e.crew)) this.sound.fanfare(); else this.sound.bell(); break;
      case 'plunder': this.hud.toast(ours(e.crew) ? 'Plundered ' + crew(e.from) + ': ' + (e.items.length ? e.items.map((i) => ITEMS[i].name).join(' and ') + ' and ' : '') + e.gold + ' gold' : ours(e.from) ? crew(e.crew) + ' emptied your hold!' : crew(e.crew) + ' plundered ' + crew(e.from), ours(e.crew) ? 'good' : ours(e.from) ? 'bad' : ''); if (ours(e.crew)) this.sound.fanfare(); break;
      case 'salvage': this.hud.toast(crew(e.crew) + ' fished out the ' + ITEMS[e.item].name, ours(e.crew) ? 'good' : 'bad'); if (ours(e.crew)) this.sound.fanfare(); break;
      case 'adrift': this.hud.toast((ours(e.crew) ? 'Your treasure is' : crew(e.crew) + ' went down. Treasure') + ' adrift: ' + e.items.map((i) => ITEMS[i].name).join(', ')); break;
      case 'dutchman': this.hud.toast(crew(e.crew) + ' beat the Flying Dutchman: worth one treasure', ours(e.crew) ? 'good' : 'bad'); this.sound.fanfare(); break;
      case 'xp': if (e.player === mine) { this.hud.toast('+' + e.amount + ' experience: ' + e.why); this.gain(e.amount); } break;
      case 'over': { const p = e.pay.find((x) => x.player === mine), won = e.winner === me.crew; if (p) { this.save.progress.gold += p.gold; this.gain(p.xp); this.store(); } this.sound.fanfare(); this.hud.card(won ? 'Victory!' : e.winner === 'draw' ? 'A drawn race' : crew(e.winner) + ' wins', 'The race is over', p ? 'Your share: ' + p.gold + ' gold and ' + p.xp + ' experience. The gold goes into your own purse, for the Stores.' : 'Well sailed.', 'Back to the crews in a moment.', 8500); break; }
      case 'tool': { const q = s.ships.find((x) => x.id === e.ship); if (e.tool === 'horn') this.sound.horn(); if (e.tool === 'bell') { this.sound.bell(); this.shake = .4; } if (e.tool === 'keg' && q) fx.splash(q.x - fwdX(q.heading) * 12, q.z - fwdZ(q.heading) * 12, .7); break; }
      case 'boss': {
        if (s.match) {
          this.hud.card('The Flying Dutchman', Math.round(s.match.left / 60) + ' minutes left', 'She has come up off Fort Sable. Sink her or board her, and she counts as a treasure, banked on the spot.', 'Bring friends.', 6000);
          this.sound.bell();
          break;
        }
        const voyage = this.world;
        setTimeout(() => {
          if (this.world === voyage && !this.me()?.progress.victory) this.hud.card('The Flying Dutchman', 'All six treasures are yours', 'Something followed the last one up from the deep. She is off Fort Sable, and she knows your name.', 'Sink her and the sea is yours.', 6500);
        }, 8200);
        break;
      }
      case 'victory': this.sound.fanfare(); this.hud.card('You hold the weather gage', 'The Flying Dutchman is beaten', 'Two thousand gold, and a story nobody will believe. The sea is yours, Captain.', 'Sail on as long as you like.', 12000); this.store(); break;
      case 'slash': { const q = s.players.find((x) => x.id === e.player), a = q && standing(s, q); if (a) this.sound.swish(a.x, a.z); break; }
      case 'clash': fx.sparks(e.x, e.y, e.z); this.sound.clang(e.x, e.z); break;
      case 'pistol': { const r = e.arm === 'rifle'; fx.pistol(e.x, e.y, e.z, e.dx, e.dy, e.dz, e.range, r ? 420 : undefined); if (r) this.sound.rifle(e.x, e.z); else this.sound.pistol(e.x, e.z); if (e.player === mine) { this.shake = Math.max(this.shake, .06); if (r) this.pitch += .008; } break; }
      case 'wound': fx.nick(e.x, e.y, e.z); this.sound.cut(e.x, e.z); if (e.by === mine) { this.hud.hitMark(); if (e.head) this.hud.toast('Shot to the head!', 'good'); } if (e.player === mine) { this.hud.ouch(); this.shake = Math.max(this.shake, .08); const by = s.players.find((x) => x.id === e.by), a = by && standing(s, by), b = standing(s, me); if (e.gun && a && by.arm === 'rifle' && Math.hypot(a.x - b.x, a.z - b.z) > 25) this.hud.toast(by.name + ' is shooting at you from ' + (by.station === 'ashore' ? 'the shore' : name(by.aboard || by.shipId)) + '. Take cover or get out of range!', 'bad'); } break;
      case 'overboard': { const by = s.players.find((x) => x.id === e.player); if (e.player === mine) this.hud.toast('Man overboard!', 'bad'); else if (by && ours(by.crew)) this.hud.toast(by.name + ' has gone overboard', 'bad'); break; }
      case 'grappled': { const q = s.ships.find((x) => x.id === e.ship); this.sound.swish(q?.x ?? ship.x, q?.z ?? ship.z); this.sound.creak(); if (e.by === ship.id) this.hud.toast('Grapnels away! Jump for it.', 'good'); else if (e.ship === ship.id) this.hud.toast(name(e.by) + ' has hooked us!', 'bad'); break; }
      case 'boarded': { const q = s.ships.find((x) => x.id === e.ship), a = q ?? ship; this.sound.crunch(a.x, a.z); const by = s.players.find((x) => x.id === e.player); if (e.player === mine) this.hud.toast('Boarders away!', 'good'); else if (by && ours(by.crew)) this.hud.toast(by.name + ' has boarded ' + name(e.ship), 'good'); else if (e.ship === ship.id) this.hud.toast('Boarders! Get off the wheel and fight.', 'bad'); break; }
      case 'taken': if (e.player === mine) { this.hud.toast(e.captain + ' is beaten. ' + e.name + ' strikes her colours. ' + e.gold + ' gold in the crates beside her!', 'good'); this.sound.fanfare(); this.store(); } break;
      case 'down': { const q = s.players.find((x) => x.id === e.player); if (q?.crew && q.id !== mine) this.hud.toast(q.name + ' is down', ours(q.crew) ? 'bad' : 'good'); break; }
      case 'challenge': if (e.player === mine) this.hud.toast(e.captain + ' has come ashore to guard the treasure', 'bad'); break;
      case 'note': if (e.player === mine) this.hud.toast(e.text); break; case 'respawn': if (e.player !== mine) break; this.rel = 0; this.pitch = -.16; this.station = me.station; this.aboard = 0; this.blend = 1; this.hud.toast('A new ' + SHIPS[ship.cls].name.toLowerCase() + ', at the far edge of the chart. Sail back in.'); break;
    }
  }
}

/** little portraits for the dockyard, rendered once from the same models */
function thumbnails(): Record<string, string> {
  const out: Record<string, string> = {}, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 300), sun = new THREE.DirectionalLight('#fff1dc', 3); r.toneMapping = THREE.ACESFilmicToneMapping; sun.position.set(-3, 5, -6); sc.add(sun, new THREE.HemisphereLight('#e4f3ff', '#a08a66', 2));
  const shot = (key: string, o: THREE.Object3D, w: number, hh: number, pos: [number, number, number], look: [number, number, number]) => { r.setSize(w, hh, false); cam.aspect = w / hh; cam.position.set(...pos); cam.lookAt(...look); cam.updateProjectionMatrix(); sc.add(o); r.render(sc, cam); out[key] = r.domElement.toDataURL('image/png'); sc.remove(o); };
  for (const k of Object.keys(DEFAULT_LIVERY)) shot(k, model('captain_' + k).clone(true), 260, 248, [-.75, 1.72, -1.95], [0, 1.52, 0]);
  for (const k of ['cutter', 'brig', 'frigate', 'manowar'] as const) { const z = (LAYOUT[k].length / 40) ** .8; shot(k, model('ship_' + k).clone(true), 390, 260, [-66 * z, 22 * z, -66 * z], [0, 17 * z, -3 * z]); }
  for (const k of ['lion', 'mermaid', 'dragon', 'skull', 'octopus', 'phoenix']) shot('fig_' + k, prop('fig_' + k), 120, 120, [-3.2, 1.2, -4.6], [0, .6, -.1]);
  for (const u of UNLOCKS) { const id = u.slot + '_' + u.id; if (u.slot === 'hat') shot(id, prop(id), 150, 112, [-.75, .95, -1.65], [0, .5, -.02]); if (u.slot === 'pet') shot(id, prop(id), 150, 112, [-.45, .42, -.95], [0, .15, 0]); if (u.slot === 'blade') { const o = prop(id); o.rotation.set(0, 0, 0); shot(id, o, 150, 112, [-1.9, .5, -.42], [0, -.02, -.42]); } } shot('arm_pistol', prop('pistol'), 320, 128, [-.72, .16, -.2], [0, .01, -.2]); shot('arm_rifle', prop('rifle'), 320, 128, [-1.3, .22, -.27], [0, .03, -.27]); r.dispose(); r.forceContextLoss(); return out;
}

async function boot() {
  const game = new Game();
  if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
  await game.start();
}
boot().catch((e) => {
  console.error(e);
  const message = /WebGL/i.test(String(e?.message))
    ? 'The sea needs WebGL 2. Check that graphics acceleration is enabled, then try again.'
    : 'The game could not start. Reload to try again.';
  document.getElementById('ui')!.replaceChildren(h('div.loading', h('h1', 'Run aground'), h('p', { role: 'alert' }, message),
    h('button', { onclick: () => location.reload() }, 'Reload')));
});
