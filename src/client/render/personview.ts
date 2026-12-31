import * as THREE from 'three';
import { CUTLASS, cleanArm } from '../../shared/content.ts';
import { clamp, lerp, toWorld } from '../../shared/math.ts';
import { plainLook, unlock } from '../../shared/unlocks.ts';
import type { ArmId, CaptainId, Look, PlayerState, Snapshot, Station } from '../../shared/types.ts';
import { model, prop } from './assets.ts';

/** where someone's boots are in the world, whichever deck or beach they stand on */
export function standing(s: Snapshot, p: PlayerState): { x: number; y: number; z: number } {
  const q = p.station === 'ashore' || p.station === 'swim' ? undefined : s.ships.find((o) => o.id === (p.aboard || p.shipId)); if (!q) return { x: p.px, y: p.py, z: p.pz };
  const [dx, dz] = toWorld(q.heading, p.px, p.pz); return { x: q.x + dx, y: p.py, z: q.z + dz };
}
type Fight = Pick<PlayerState, 'swing' | 'shot' | 'aiming' | 'down'> & Partial<Pick<PlayerState, 'py' | 'aloft' | 'aimPitch'>>;
const CALM: Fight = { swing: 0, shot: 0, aiming: false, down: 0 };
const dyed = new Map<string, THREE.MeshStandardMaterial>();
function dye(id: string, cloth: THREE.MeshStandardMaterial) { let m = dyed.get(id); if (!m) { m = cloth.clone(); m.color.set(unlock('coat', id)?.colour ?? '#ffffff'); if (id === 'gilded') { m.metalness = .55; m.roughness = .34; } if (id === 'spectral') { m.emissive.set('#2fd8b4'); m.emissiveIntensity = .75; m.transparent = true; m.opacity = .72; } dyed.set(id, m); } return m; }

/** A captain. Limbs are separate nodes pivoted at the joints in Blender, so motion is just rotations. */
export class PersonView {
  root = new THREE.Group(); captain: CaptainId; private n: Record<string, THREE.Object3D> = {}; private t = Math.random() * 6; private phase = 0; private amp = 0; private raise = 0; private wave = 0; private fall = 0; private level = 0; private leap = 0; private prone = 0; climbing = false;
  private airborne = false;
  private landing = 0;
  private highJump = false;
  /** left over from stepping across to another deck: fades to nothing in a few frames */
  slip = new THREE.Vector3(); last = new THREE.Vector3();
  key: string; private pet?: THREE.Object3D; private body: THREE.Object3D; private blade: THREE.Object3D; private gun: THREE.Object3D; /** a rifle lives on the back until it is levelled */ private slung?: THREE.Object3D; private oneArm: boolean;
  static keyOf(c: CaptainId, l: Look = plainLook(), arm?: ArmId) { return [c, l.hat, l.coat, l.blade, l.pet, cleanArm(arm)].join(); }
  constructor(c: CaptainId, look: Look = plainLook(), arm?: ArmId) {
    this.captain = c; this.key = PersonView.keyOf(c, look, arm); this.gun = prop(cleanArm(arm)); this.blade = prop(look.blade ? 'blade_' + look.blade : 'cutlass'); this.oneArm = c === 'nelson'; const b = this.body = model('captain_' + c).clone(true); this.root.add(b); b.traverse((o) => { this.n[o.name] = o; const m = o as THREE.Mesh; if (look.coat && m.isMesh && (m.material as THREE.Material).name === 'coat_' + c) m.material = dye(look.coat, m.material as THREE.MeshStandardMaterial); });
    if (look.hat) { if (this.n.hat) this.n.hat.visible = false; this.n.head.add(prop('hat_' + look.hat)); }
    if (look.pet) { const o = this.pet = prop('pet_' + look.pet); o.scale.setScalar(1.25); o.position.set(-.29, 1.36, .02); this.n.torso.add(o); }
    // Nelson lost his right arm at Tenerife: he fights left-handed and swaps cutlass for pistol
    const hold = (o: THREE.Object3D, arm: THREE.Object3D, side: number) => { o.position.set(side * .058, -.6, -.075); o.scale.setScalar(1.18); o.rotation.x = -Math.PI / 2; o.visible = false; arm.add(o); };
    hold(this.blade, this.oneArm ? this.n.armL : this.n.armR, this.oneArm ? -1 : 1); if (cleanArm(arm) === 'pistol') hold(this.gun, this.n.armL, -1);
    else { hold(this.gun, this.oneArm ? this.n.armL : this.n.armR, this.oneArm ? -1 : 1); const o = this.slung = prop('rifle'); o.scale.setScalar(1.1); o.position.set(.12, .82, .27); o.rotation.set(Math.PI / 2, 0, .42, 'ZXY'); this.n.torso.add(o); }
  }
  /** arm up: "Fire!" */
  signal() { this.wave = 1; }
  update(dt: number, moving: number, station: Station | 'pose', rudder = 0, air = 0, f: Fight = CALM) {
    this.t += dt; const { n } = this, on = moving > 0 ? 1 : 0; this.amp += (on * (moving > 1 ? 1.15 : .7) - this.amp) * Math.min(1, dt * 10); this.phase += dt * (moving > 1 ? 13 : 8.5); this.wave = Math.max(0, this.wave - dt * 1.4);
    const s = Math.sin(this.phase) * this.amp, br = Math.sin(this.t * 1.7) * .02; n.legL.rotation.x = s; n.legR.rotation.x = -s; n.torso.position.y = Math.abs(Math.cos(this.phase)) * .05 * this.amp; n.head.position.y = 1.4 + n.torso.position.y + br * .3; n.head.rotation.y = Math.sin(this.t * .6) * .12; n.head.rotation.x = 0;
    let L = -s * .8, R = s * .8, lz = -.06 - br, rz = .06 + br, twist = 0;
    if (station === 'helm') { L = 1.15 + rudder * .3; R = 1.15 - rudder * .3; lz = .18; rz = -.18; n.head.rotation.y = -rudder * .3; }
    if (station === 'guns') { this.raise += ((this.wave > 0 ? 2.7 : 1.35) - this.raise) * Math.min(1, dt * 12); L = this.oneArm ? this.raise : L; R = this.oneArm ? 0 : this.raise; } else this.raise = 0;
    if (station === 'pump') { const k = Math.sin(this.t * 6.5); L = R = .95 + k * .38; lz = .1; rz = -.1; n.torso.rotation.x = 0; n.torso.position.y -= .03 + k * .03; n.head.rotation.x = -.12 - k * .08; }
    if (this.airborne && air <= 0 && !this.climbing && (station === 'deck' || station === 'ashore')) this.landing = 1;
    this.airborne = air > 0;
    if (this.airborne) this.highJump = f.aloft === 'jump';
    this.landing = Math.max(0, this.landing - dt / (this.highJump ? .34 : .21));
    if (this.landing > 0 && !this.airborne && !f.down) {
      // Take the weight through the legs. Keep the boots and the camera on the deck.
      const bend = Math.sin(this.landing * Math.PI) * (this.highJump ? 1.7 : 1);
      n.legL.rotation.x += bend * .32;
      n.legR.rotation.x -= bend * .32;
      n.torso.position.y -= bend * .07;
      n.head.position.y -= bend * .07;
    }
    this.leap += ((air > 0 ? 1 : 0) - this.leap) * (1 - Math.exp(-dt * 14));
    if (this.leap > .01) {
      // Tuck to clear the rail, then bring the boots underneath for the drop.
      const k = this.leap, extend = this.airborne ? clamp((air - .45) / .65) : 1;
      const tuck = this.highJump ? 1 - .76 * extend : 1;
      L = lerp(L, 1.9, k); R = lerp(R, 1.9, k); lz -= .35 * k; rz += .35 * k;
      n.legL.rotation.x = lerp(n.legL.rotation.x, .95 * tuck, k);
      n.legR.rotation.x = lerp(n.legR.rotation.x, -.7 * tuck, k);
    }
    if (this.climbing) { const k = Math.sin(f.aloft ? (f.py ?? 0) * Math.PI / .84 : this.t * 13); L = 2.5 + k * .4; R = 2.5 - k * .4; n.legL.rotation.x = .5 - k * .4; n.legR.rotation.x = .5 + k * .4; }
    // in the water: an overarm stroke when there is somewhere to go, sculling upright when there is not
    const swim = station === 'swim'; this.prone += ((swim ? .22 + on * .95 : 0) - this.prone) * Math.min(1, dt * 6);
    if (swim) { const k = this.phase * .62; if (on) { L = 1.5 + Math.sin(k) * 1.5; R = 1.5 - Math.sin(k) * 1.5; lz = -.15; rz = .15; n.legL.rotation.x = Math.sin(this.phase * 1.6) * .35; n.legR.rotation.x = -n.legL.rotation.x; n.head.rotation.x = .7; } else { const w = Math.sin(this.t * 3.2); L = R = .7 + w * .25; lz = -.75 + w * .3; rz = -lz; n.legL.rotation.x = w * .3; n.legR.rotation.x = -w * .3; } }
    if (this.pet) { this.pet.rotation.y = Math.sin(this.t * .9) * .25 + (Math.sin(this.t * .31) > .8 ? .5 : 0); this.pet.position.y = 1.36 + Math.max(0, Math.sin(this.t * 4.4)) * .02 * (1 + on * 2); }
    // on foot the weapons come out; at a post they are put away
    const foot = (station === 'deck' || station === 'ashore') && !this.climbing, pointing = foot && (f.aiming || f.shot > 0); this.level += ((pointing ? 1 : 0) - this.level) * Math.min(1, dt * 14);
    const swap = this.oneArm || !!this.slung; this.blade.visible = foot && !(swap && this.level > .3); this.gun.visible = foot && (!swap || this.level > .3); if (this.slung) this.slung.visible = !this.gun.visible; if (n.hilt) n.hilt.visible = !foot; if (n.spyglass) n.spyglass.visible = !foot;
    if (foot) {
      let arm = .62 + s * .22, z = .1, wrist = 1.05; // on guard, point up
      if (f.swing > 0) { // wind up over the shoulder, cut down across the body, recover
        const k = 1 - f.swing / CUTLASS.time, up = clamp(k / .22), cut = clamp((k - .22) / .2), back = clamp((k - .55) / .45); arm = lerp(lerp(lerp(.62, 2.75, up), .45, cut), .62, back); z = lerp(lerp(lerp(.1, .5, up), -.75, cut), .1, back); wrist = lerp(lerp(lerp(1.05, 1.5, up), .15, cut), 1.05, back); twist = lerp(lerp(lerp(0, -.4, up), .55, cut), 0, back);
      }
      const kick = f.shot > 0 ? clamp((f.shot - .35) / .2) * .5 : 0, point = 1.52 + kick + clamp(f.aimPitch ?? 0, -1.3, 1.3), side = this.oneArm ? -1 : 1; this.blade.rotation.x = -Math.PI / 2 + wrist; this.gun.rotation.x = -Math.PI / 2 + (this.level < .5 ? .5 : 0);
      if (this.oneArm) { L = lerp(arm, point, this.level); lz = lerp(z * side, .05, this.level); } else { R = arm; rz = z; L = lerp(.3 - s * .4, point, this.level); lz = lerp(-.1, .12, this.level); if (this.slung) { R = lerp(arm, point, this.level); rz = lerp(z, -.1, this.level); lz = lerp(-.1, .5, this.level); } }
      twist *= side; if (f.aiming) n.head.rotation.y = 0; if (this.leap > .01 && f.swing <= 0 && !pointing) { if (this.oneArm) lz -= .5 * this.leap; else { rz += .5 * this.leap; L = lerp(L, 1.9, this.leap); lz -= .4 * this.leap; } }
    }
    n.armL.rotation.set(L, 0, lz); n.armR.rotation.set(this.oneArm ? 0 : R, 0, rz); n.torso.rotation.y = twist * .5;
    this.fall += ((f.down > 0 ? 1 : 0) - this.fall) * Math.min(1, dt * 7); this.body.rotation.x = this.fall * 1.5 - this.prone; this.body.position.y = this.fall * .22 + (1 - Math.cos(this.prone)) * 1.45; this.body.position.z = Math.sin(this.prone) * .9;
  }
}
