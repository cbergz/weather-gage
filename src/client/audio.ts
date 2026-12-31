// All sound is synthesised: no samples to license or load.
export class Sound {
  private wash!: GainNode;
  private washFilter!: BiquadFilterNode;
  private rigging!: GainNode;
  private windAt = -1;
  private furled = false;
  private quiet = false;
  private c?: AudioContext; private out!: GainNode; private mus!: GainNode; private noise!: AudioBuffer; private wind!: GainNode; private windF!: BiquadFilterNode; private step = 0; private next = 0; private playing = false; muted = false; music = true; private lx = 0; private lz = 0; private yaw = 0;
  /** voices share the clock but not the volume: muting the guns should not mute your friends */
  get context() { return this.c; }
  start() {
    if (this.c) { void this.c.resume(); return; }
    const c = (this.c = new AudioContext()); this.out = c.createGain(); this.out.gain.value = .75; const lim = c.createDynamicsCompressor(); this.out.connect(lim).connect(c.destination); this.mus = c.createGain(); this.mus.gain.value = .16; this.mus.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (f: number, q: number, type: BiquadFilterType, g: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const a = c.createGain(); a.gain.value = g; s.connect(b).connect(a).connect(this.out); s.start(); return [a, b] as const; };
    const [sea] = loop(420, .3, 'lowpass', .075), lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .13; lg.gain.value = .035; lfo.connect(lg).connect(sea.gain); lfo.start(); [this.wind, this.windF] = loop(520, 1.6, 'bandpass', .02);
    [this.wash, this.washFilter] = loop(1800, .55, 'bandpass', 0);
    [this.rigging] = loop(260, 1.1, 'bandpass', 0);
  }
  listener(x: number, z: number, yaw: number) { this.lx = x; this.lz = z; this.yaw = yaw; }
  setWind(v: number, turn = 0, surge = 0, sail?: number, luff = 0) {
    if (!this.c) return;
    const t = this.c.currentTime, canvas = sail ?? 0;
    // A low flap when the first canvas catches. Hysteresis keeps a sail
    // hovering around the threshold from sounding on every adjustment.
    if (this.furled && canvas > .24) {
      this.furled = false;
      this.burst('bandpass', 540, 125, .46, .16);
      this.tone('sine', 96, 49, .21, .065);
    } else if (canvas < .06) this.furled = sail !== undefined;
    // Silence the wash immediately on pause. Returning to a ship already
    // under way shouldn't sound like another hoist.
    const quiet = !v && !canvas;
    if (quiet === this.quiet && (quiet || t - this.windAt < .032)) return;
    this.quiet = quiet;
    this.windAt = t;
    this.wind.gain.setTargetAtTime(.012 + v * .05 + canvas * .012, t, .42);
    this.windF.frequency.setTargetAtTime(380 + v * 420, t, .55);
    this.rigging.gain.setTargetAtTime(canvas * (.023 + .061 * luff), t, .17);
    this.washFilter.frequency.setTargetAtTime(1050 + v * 720 + surge * 860, t, .09);
    this.wash.gain.setTargetAtTime(v * (.025 * v + .078 * turn + .062 * surge), t, .1);
  }
  toggleMute() { this.muted = !this.muted; if (this.c) this.out.gain.setTargetAtTime(this.muted ? 0 : .75, this.c.currentTime, .05); }
  toggleMusic() { this.music = !this.music; if (this.c) this.mus.gain.setTargetAtTime(this.music ? .16 : 0, this.c.currentTime, .1); }
  private at(x?: number, z?: number) { const c = this.c!; if (x === undefined || z === undefined) return { t: c.currentTime, g: 1, pan: 0 }; const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, dz); return { t: c.currentTime + Math.min(1.1, d / 340), g: 1 / (1 + d / 55), pan: Math.max(-.85, Math.min(.85, d < 4 ? 0 : Math.sin(Math.atan2(dx, -dz) - this.yaw) * .8)) }; }
  private burst(type: BiquadFilterType, f0: number, f1: number, dur: number, vol: number, x?: number, z?: number, q = .8) { const c = this.c; if (!c) return; const p = this.at(x, z); if (p.g * vol < .012) return; const s = c.createBufferSource(); s.buffer = this.noise; const b = c.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, p.t); b.frequency.exponentialRampToValueAtTime(f1, p.t + dur); const g = c.createGain(); g.gain.setValueAtTime(0, p.t); g.gain.linearRampToValueAtTime(vol * p.g, p.t + .006); g.gain.exponentialRampToValueAtTime(.0008, p.t + dur); const pn = c.createStereoPanner(); pn.pan.value = p.pan; s.connect(b).connect(g).connect(pn).connect(this.out); s.start(p.t, Math.random() * 2); s.stop(p.t + dur + .05); }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, x?: number, z?: number, delay = 0, to?: AudioNode) { const c = this.c; if (!c) return; const p = this.at(x, z), t = p.t + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * p.g, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g).connect(to ?? this.out); o.start(t); o.stop(t + dur + .05); }
  cannon(x: number, z: number) { this.burst('lowpass', 1500 + Math.random() * 500, 60, 1.1, .85, x, z); this.tone('sine', 115, 32, .5, .8, x, z); this.burst('highpass', 1800, 900, .09, .25, x, z); }
  land(x: number, z: number) { this.burst('lowpass', 680, 120, .22, .4, x, z); this.tone('sine', 110, 48, .18, .24, x, z); }
  splash(x: number, z: number) { this.burst('bandpass', 1300, 420, .6, .28, x, z); }
  hit(x: number, z: number) { this.burst('bandpass', 900, 180, .28, .75, x, z, 1.4); this.tone('triangle', 210, 70, .16, .5, x, z); this.burst('highpass', 2600, 1500, .12, .2, x, z); }
  pistol(x: number, z: number) { this.burst('lowpass', 3200, 220, .32, .6, x, z); this.burst('highpass', 2400, 1200, .06, .3, x, z); this.tone('sine', 170, 55, .18, .4, x, z); }
  rifle(x: number, z: number) { this.burst('highpass', 3600, 900, .1, .55, x, z); this.burst('lowpass', 4200, 160, .7, .95, x, z); this.tone('sine', 150, 45, .24, .6, x, z); }
  swish(x: number, z: number) { this.burst('bandpass', 700, 2300, .17, .22, x, z, 1.6); }
  clang(x: number, z: number) { for (const [f, v] of [[2093, .12], [3170, .09], [4410, .05], [1180, .07]]) this.tone('triangle', f * (.97 + Math.random() * .06), f * .99, .42, v, x, z); this.burst('highpass', 5000, 3000, .07, .25, x, z); }
  cut(x: number, z: number) { this.burst('bandpass', 1500, 380, .13, .42, x, z, 1.1); this.tone('triangle', 190, 90, .11, .3, x, z); }
  boom(x: number, z: number) { this.burst('lowpass', 900, 40, 2.1, 1.1, x, z); this.tone('sine', 80, 22, 1.1, 1, x, z); }
  crunch(x: number, z: number) { this.burst('lowpass', 600, 120, .7, .9, x, z, 2); for (let i = 0; i < 4; i++) this.tone('sawtooth', 160 - i * 22, 60, .18, .12, x, z, i * .07); }
  coin() { [880, 1174, 1568].forEach((f, i) => this.tone('triangle', f, f, .22, .13, undefined, undefined, i * .06)); }
  fanfare() { [392, 523, 659, 784, 659, 1046].forEach((f, i) => { this.tone('triangle', f, f, .4, .16, undefined, undefined, i * .13); this.tone('sawtooth', f / 2, f / 2, .3, .035, undefined, undefined, i * .13); }); }
  horn() { for (const f of [98, 147, 196]) this.tone('sawtooth', f * .94, f, 2.2, .09); this.burst('bandpass', 300, 1500, 2.4, .3); }
  bell() { for (const [f, v] of [[220, .3], [553, .16], [861, .1], [1187, .06]]) this.tone('sine', f, f * .995, 3.2, v); this.tone('sine', 46, 30, 3, .5); }
  tick() { this.tone('square', 1100, 900, .03, .03); }
  creak() { this.tone('sawtooth', 90 + Math.random() * 60, 70 + Math.random() * 80, .35, .014); }
  /** "Drunken Sailor" (traditional) on a wheezy squeezebox */
  shanty(on: boolean) {
    this.playing = on; const c = this.c; if (!c) return; if (on && this.next < c.currentTime) { this.next = c.currentTime + .1; this.step = 0; } if (!on) return;
    const A = 440, n = (s: number) => A * 2 ** (s / 12), mel = [0, 0, 0, 0, 0, 0, 0, -7, -4, 0, -2, -2, -2, -2, -2, -2, -2, -9, -5, -2, 0, 0, 0, 0, 0, 0, 0, 2, 3, 5, 3, 0, -2, -5, -7, -7], len = [2, 1, 1, 2, 1, 1, 2, 2, 2, 2, 2, 1, 1, 2, 1, 1, 2, 2, 2, 2, 2, 1, 1, 2, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 4, 4], S = .145;
    while (this.next < c.currentTime + .4) { const i = this.step % mel.length, f = n(mel[i]), d = len[i] * S, dl = this.next - c.currentTime; for (const [k, v] of [[1, .5], [1.006, .4], [2, .12]]) this.tone('sawtooth', f * k, f * k, d * 1.05, v * .34, undefined, undefined, dl, this.mus); if (i % 2 === 0) { const root = i >= 10 && i < 20 || i >= 30 && i < 34 ? -14 : -12; this.tone('triangle', n(root - 12), n(root - 12), .22, .6, undefined, undefined, dl, this.mus); } this.next += d; this.step++; }
  }
  get isPlaying() { return this.playing; }
}
