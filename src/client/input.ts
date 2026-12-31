/** Keyboard and mouse. Pointer lock when the browser allows it, click-drag when it does not. */
export class Input {
  keys = new Set<string>(); /** pressed since the controls were last sent: a quick click can come and go between two frames */ taps = new Set<string>(); dx = 0; dy = 0; fire = false; /** right mouse held */ zoom = false; /** V: up until it is pressed again, so a laptop needs no second button */ glass = false; wheel = 0; locked = false; enabled = false; idle = 0; onKey: (code: string) => void = () => {}; onUp: (code: string) => void = () => {}; onUnlock: () => void = () => {}; private drag = false;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => { if (!this.enabled || /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return; if (['Space', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.taps.add(e.code); if (e.code === 'KeyV') this.glass = !this.glass; this.onKey(e.code); } });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.onUp(e.code); }); addEventListener('blur', () => { this.keys.clear(); this.fire = this.zoom = false; this.onUp('blur'); });
    el.addEventListener('mousedown', (e) => { if (!this.enabled) return; if (e.button === 2) { this.zoom = true; this.taps.add('Aim'); } if (e.button === 0) { if (!this.locked) { this.drag = true; this.lock(); } else { this.fire = true; this.taps.add('Fire'); } } });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.zoom = false; if (e.button === 0) this.fire = this.drag = false; });
    addEventListener('mousemove', (e) => { if (this.enabled && (this.locked || this.drag)) { this.dx += Math.max(-160, Math.min(160, e.movementX)); this.dy += Math.max(-160, Math.min(160, e.movementY)); } });
    el.addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true }); el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked) this.onUnlock(); });
  }
  lock() { try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* drag still works */ } }
  release() { this.keys.clear(); this.taps.clear(); this.fire = this.zoom = this.glass = false; if (document.pointerLockElement) document.exitPointerLock(); }
  axis(neg: string[], pos: string[]) { return (pos.some((k) => this.keys.has(k)) ? 1 : 0) - (neg.some((k) => this.keys.has(k)) ? 1 : 0); }
  take() { const r = { dx: this.dx, dy: this.dy, wheel: this.wheel }; this.dx = this.dy = this.wheel = 0; return r; }
}
