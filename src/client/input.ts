/** Keyboard and mouse. Pointer lock when the browser allows it, click-drag when it does not. */
export class Input {
  keys = new Set<string>();
  /** A quick click can come and go between two frames. */
  taps = new Set<string>();
  dx = 0; dy = 0; wheel = 0;
  fire = false; zoom = false; glass = false; locked = false; enabled = false;
  aimedClick = false;
  onKey: (code: string) => void = () => {};
  onUp: (code: string) => void = () => {};
  onUnlock: () => void = () => {};
  private el: HTMLElement;
  private drag = false;
  private travel = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    addEventListener('keydown', (e) => {
      // Escape also resumes the game while all gameplay inputs are disabled.
      if (e.code === 'Escape' && !e.repeat) { this.onKey(e.code); return; }
      if (!this.enabled || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
      if (['Space', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.taps.add(e.code);
      if (e.code === 'KeyV') this.glass = !this.glass;
      this.onKey(e.code);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.onUp(e.code); });
    addEventListener('blur', () => { this.clear(); this.onUp('blur'); });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 2) { this.zoom = true; this.taps.add('Aim'); }
      if (e.button !== 0) return;
      // Releasing aim before the next frame mustn't turn a shot into a swing.
      this.aimedClick = this.zoom || this.glass;
      if (this.locked) { this.fire = true; this.tapFire(); }
      else { this.drag = true; this.travel = 0; this.lock(); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this.zoom = false;
      if (e.button !== 0) return;
      // With pointer lock denied, a short click fires and a drag only aims.
      if (this.enabled && this.drag && !this.locked && this.travel < 5) this.tapFire();
      this.fire = this.drag = this.aimedClick = false;
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled || !(this.locked || this.drag)) return;
      if (this.drag) this.travel += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.dx += Math.max(-160, Math.min(160, e.movementX));
      this.dy += Math.max(-160, Math.min(160, e.movementY));
    });
    el.addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (this.locked && !this.enabled) document.exitPointerLock();
      if (was && !this.locked) this.onUnlock();
    });
  }
  lock() { try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* drag still works */ } }
  private tapFire() {
    this.taps.add('Fire');
    if (this.aimedClick) this.taps.add('AimedFire');
  }
  private clear() {
    this.keys.clear();
    this.taps.clear();
    this.drag = this.fire = this.zoom = this.glass = this.aimedClick = false;
    this.dx = this.dy = this.wheel = 0;
  }
  release() {
    this.enabled = false;
    this.clear();
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }
  axis(neg: string[], pos: string[]) { return (pos.some((k) => this.keys.has(k)) ? 1 : 0) - (neg.some((k) => this.keys.has(k)) ? 1 : 0); }
  take() { const r = { dx: this.dx, dy: this.dy, wheel: this.wheel }; this.dx = this.dy = this.wheel = 0; return r; }
}
