import { clamp } from '../../shared/math.ts';

/** Exact damped response to a constant load during this frame. Keep the
 * angular velocity through a tack, so the hull rights itself under its own
 * weight. A slow frame cannot add energy to a cannon recoil. */
class Oscillator {
  value = 0;
  velocity = 0;

  step(target: number, decay: number, frequency: number, dt: number) {
    const d = this.value - target, v = this.velocity;
    const fade = Math.exp(-decay * dt);
    const c = Math.cos(frequency * dt) * fade, s = Math.sin(frequency * dt) * fade / frequency;
    this.value = target + d * c + (v + decay * d) * s;
    this.velocity = v * c - (decay * v + (frequency * frequency + decay * decay) * d) * s;
  }
}

export class HullMotion {
  private heel = new Oscillator();
  private fore = new Oscillator();
  private wash = new Oscillator();
  private impact = new Oscillator();
  private speed?: number;

  get roll() { return this.heel.value + this.impact.value; }
  get pitch() { return this.fore.value; }
  get lift() { return this.wash.value; }

  shove(impulse: number) {
    this.impact.velocity = clamp(this.impact.velocity + impulse, -.55, .55);
  }

  update(dt: number, tau: number, speed: number, lift: number, pitch: number, roll: number) {
    if (dt <= 0) return;
    const rate = Math.sqrt(4.6 / tau);
    // The bow lifts under acceleration and settles as the sails are eased.
    // Filter speed to avoid amplifying small network corrections.
    this.speed ??= speed;
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt * 3));
    const trim = clamp((speed - this.speed) * .018 * rate, -.021, .025);
    this.fore.step(pitch + trim, 6 * rate, 6.5 * rate, dt);
    this.wash.step(lift, 8 * rate, 7 * rate, dt);
    this.heel.step(roll, 3.8 * rate, 5.6 * rate, dt);
    this.impact.step(0, 1.65 * rate, 4.1 * rate, dt);
  }
}
