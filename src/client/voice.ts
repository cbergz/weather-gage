// Voice between players: browsers connect to each other directly, introduced through the game room.
// Shipmates always hear each other. Everyone else fades with distance, so you hear a rival when they sail close.
import { clamp, wrap, bearing } from '../shared/math.ts';
import type { Online } from './link.ts';
import type { MemberInfo } from '../shared/room.ts';

const NEAR = 12, FAR = 140, SEND = 155;
type Signal = { hi?: string; again?: 1; d?: RTCSessionDescriptionInit; c?: RTCIceCandidateInit };
interface Peer { id: string; nonce: string; pc?: RTCPeerConnection; sender?: RTCRtpSender; sending: boolean; cands: RTCIceCandidateInit[]; stream?: MediaStream; el?: HTMLAudioElement; src?: MediaStreamAudioSourceNode; ear?: AnalyserNode; gain?: GainNode; pan?: StereoPannerNode; loud: number }
export interface Spot { x: number; z: number }
/** how loud somebody d metres away is */
export const loudness = (d: number) => clamp(1 - (d - NEAR) / (FAR - NEAR)) ** 1.6;

export class Voice {
  /** microphone wanted, and whether it only counts while N is held */
  on = false; hold = false; volume = 1; speaking = new Set<string>(); muted = new Set<string>(); onNote: (text: string) => void = () => {}; onChange: () => void = () => {};
  private held = false; private peers = new Map<string, Peer>(); private me = crypto.randomUUID(); private ice: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]; private queue?: (() => void)[] = []; private mic?: MediaStream; private micEar?: AnalyserNode; private bus?: GainNode; private asking = false; private acc = 0; private buf = new Float32Array(512); private net: Online; private audio: () => AudioContext | undefined; private dead = false;
  constructor(net: Online, audio: () => AudioContext | undefined) { this.net = net; this.audio = audio; setTimeout(() => this.go(), 1500); }
  static get possible() { return typeof RTCPeerConnection !== 'undefined'; }
  /** the room has told us which servers to use */
  servers(list: RTCIceServer[]) { this.ice = list; this.go(); }
  private go() { const q = this.queue; this.queue = undefined; q?.forEach((f) => f()); }
  private later(f: () => void) { if (this.queue) this.queue.push(f); else f(); }

  // ------------------------------------------------------------ connecting
  sync(members: MemberInfo[]) { if (Voice.possible) this.later(() => {
    for (const m of members) if (m.id !== this.net.id && !m.away && !this.peers.has(m.id)) { this.peer(m.id); this.tell(m.id, { hi: this.me }); }
    for (const [id, p] of this.peers) if (!members.some((m) => m.id === id)) { this.shut(p); this.peers.delete(id); }
  }); }
  signal(from: string, data: unknown) { if (Voice.possible) this.later(() => void this.hear(from, data as Signal).catch((e) => console.warn('voice', e))); }
  private tell(to: string, data: Signal) { this.net.tell({ t: 'rtc', to, data }); }
  private peer(id: string) { let p = this.peers.get(id); if (!p) { p = { id, nonce: '', sending: false, cands: [], loud: 0 }; this.peers.set(id, p); } return p; }
  /** one side makes every offer, so the two can never talk over each other */
  private leads(p: Peer) { return this.net.id < p.id; }
  private async hear(from: string, m: Signal) {
    if (this.dead || !m || typeof m !== 'object') return; const p = this.peer(from);
    if (m.hi) { if (p.nonce === m.hi) return; p.nonce = m.hi; this.open(p); this.tell(from, { hi: this.me }); if (this.leads(p)) await this.offer(p); return; }
    const pc = p.pc; if (!pc) return; if (m.again && this.leads(p)) return this.offer(p, true);
    if (m.c) { if (pc.remoteDescription) await pc.addIceCandidate(m.c).catch(() => {}); else p.cands.push(m.c); }
    if (m.d) {
      await pc.setRemoteDescription(m.d); for (const c of p.cands.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (m.d.type === 'offer') { const t = pc.getTransceivers()[0]; if (t) { t.direction = 'sendrecv'; p.sender = t.sender; p.sending = false; } await pc.setLocalDescription(await pc.createAnswer()); this.tell(from, { d: pc.localDescription!.toJSON() }); }
    }
  }
  private async offer(p: Peer, iceRestart = false) { const pc = p.pc!; await pc.setLocalDescription(await pc.createOffer({ iceRestart })); this.tell(p.id, { d: pc.localDescription!.toJSON() }); }
  private open(p: Peer) {
    this.shut(p); const pc = (p.pc = new RTCPeerConnection({ iceServers: this.ice })); p.cands = []; p.sending = false; if (this.leads(p)) p.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    pc.onicecandidate = (e) => { if (e.candidate) this.tell(p.id, { c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => { p.stream = new MediaStream([e.track]); };
    pc.onconnectionstatechange = () => { if (pc !== p.pc || pc.connectionState !== 'failed') return; if (this.leads(p)) void this.offer(p, true).catch(() => {}); else this.tell(p.id, { again: 1 }); };
  }
  private shut(p: Peer) { p.pc?.close(); p.src?.disconnect(); p.gain?.disconnect(); p.pan?.disconnect(); if (p.el) p.el.srcObject = null; p.pc = p.sender = p.stream = p.el = p.src = p.ear = p.gain = p.pan = undefined; this.speaking.delete(p.id); }
  /** for the pause menu and for tests */
  state() { return [...this.peers.values()].map((p) => ({ id: p.id, link: p.pc?.connectionState ?? 'none', sending: p.sending, loud: p.loud, gain: p.gain?.gain.value ?? 0 })); }

  // ------------------------------------------------------------ our microphone
  async key(down: boolean) {
    // Key-up or blur can happen while the permission prompt is open.
    this.held = this.hold && down;
    if (this.hold && down && !this.on) await this.want(true);
    else if (!this.hold && down) await this.want(!this.on);
    else this.apply();
  }
  async want(on: boolean) {
    if (this.asking || this.dead) return; if (on && !this.mic) {
      if (!Voice.possible || !navigator.mediaDevices?.getUserMedia) { this.onNote('This browser cannot use a microphone here'); return; } this.asking = true;
      try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); if (this.dead) { this.mic.getTracks().forEach((t) => t.stop()); return; } const c = this.audio(); if (c) { this.micEar = c.createAnalyser(); this.micEar.fftSize = 512; c.createMediaStreamSource(this.mic).connect(this.micEar); } }
      catch (e) { this.onNote((e as Error).name === 'NotAllowedError' ? 'Your browser is blocking the microphone. Allow it for this page to talk.' : 'No microphone was found'); return; } finally { this.asking = false; }
    }
    if (!on && this.mic) { this.mic.getTracks().forEach((t) => t.stop()); this.mic = undefined; this.micEar = undefined; for (const p of this.peers.values()) { p.sending = false; void p.sender?.replaceTrack(null); } }
    this.on = on; this.apply(); this.net.tell({ t: 'mic', on }); this.onChange();
  }
  /** is our voice actually going out? */
  get live() { return this.on && (!this.hold || this.held); }
  private apply() { const t = this.mic?.getAudioTracks()[0]; if (t) t.enabled = this.live; }

  // ------------------------------------------------------------ every frame
  /** spots: where each player's mouth is, or undefined while everyone is in the lobby */
  update(dt: number, ear?: Spot & { yaw: number }, spots?: Map<string, Spot>) {
    if ((this.acc += dt) < .08) return; this.acc = 0; const c = this.audio(), mine = this.net.mine, members = this.net.room?.members ?? [], track = this.mic?.getAudioTracks()[0]; if (c && !this.bus) { this.bus = c.createGain(); this.bus.connect(c.destination); } if (this.bus && c) this.bus.gain.setTargetAtTime(this.volume, c.currentTime, .05);
    const level = (a?: AnalyserNode) => { if (!a) return 0; a.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; return Math.sqrt(s / this.buf.length); };
    const mark = (id: string, loud: number) => { const p = this.peers.get(id); const was = p ? (p.loud = Math.max(loud, p.loud * .8)) : loud; if (was > .012) this.speaking.add(id); else this.speaking.delete(id); };
    if (this.live) mark(this.net.id, level(this.micEar)); else this.speaking.delete(this.net.id);
    for (const p of this.peers.values()) {
      const who = members.find((m) => m.id === p.id), crew = !spots || (!!who && who.crew === mine?.crew), at = spots?.get(p.id), d = at && ear ? Math.hypot(at.x - ear.x, at.z - ear.z) : crew ? 0 : 1e9;
      // our side: only send to people who could hear it
      const send = !!track && (crew || d < (p.sending ? SEND + 15 : SEND)); if (send !== p.sending && p.sender) { p.sending = send; void p.sender.replaceTrack(send ? track! : null).catch(() => {}); }
      if (p.stream && c && !p.gain) { // Chrome only delivers sound from a remote stream that is also attached to an element
        p.el = new Audio(); p.el.muted = true; p.el.srcObject = p.stream; void p.el.play().catch(() => {}); p.src = c.createMediaStreamSource(p.stream); p.ear = c.createAnalyser(); p.ear.fftSize = 512; p.gain = c.createGain(); p.gain.gain.value = 0; p.pan = c.createStereoPanner(); p.src.connect(p.ear); p.src.connect(p.gain).connect(p.pan).connect(this.bus!);
      }
      if (!p.gain || !c) continue; const g = this.muted.has(p.id) ? 0 : crew ? 1 : loudness(d), side = at && ear && d > 3 ? Math.sin(wrap(bearing(at.x - ear.x, at.z - ear.z) - ear.yaw)) * (crew ? .35 : .75) : 0;
      p.gain.gain.setTargetAtTime(g, c.currentTime, .12); p.pan!.pan.setTargetAtTime(side, c.currentTime, .12); mark(p.id, g > .02 ? level(p.ear) : 0);
    }
  }
  close() { this.dead = true; for (const p of this.peers.values()) this.shut(p); this.peers.clear(); this.mic?.getTracks().forEach((t) => t.stop()); this.mic = undefined; this.bus?.disconnect(); }
}
