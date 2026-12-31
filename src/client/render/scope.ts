import { clamp } from '../../shared/math.ts';

const normal = Math.tan(29 * Math.PI / 180);

/** Keep the same mouse travel per screen width throughout the zoom. */
export const scopeFov = (power: number) => 2 * Math.atan(normal / power) * 180 / Math.PI;
export const scopeSensitivity = (fov: number) => Math.tan(fov * Math.PI / 360) / normal;

export class RifleScope {
  power = 8;
  private current = this.power;
  private kick = 0;
  active = false;

  update(aiming: boolean, wheel: number, zoom: number, dt: number) {
    if (aiming) {
      this.active = true;
      this.power = clamp(this.power - 2 * Math.sign(wheel), 4, 12);
    } else if (zoom < .05) this.active = false;
    this.current += (this.power - this.current) * (1 - Math.exp(-dt * 18));
    this.kick *= Math.exp(-dt * 15);
    return this.active ? scopeFov(this.current) : 17;
  }

  fire() { this.kick = 1; }
  get recoil() { return this.kick * .024 / this.current; }
}
