import * as THREE from 'three';
import { LAYOUT, PUMP } from '../../shared/content.ts';
import { clamp, lerp, wrap } from '../../shared/math.ts';
import { waveHeight, windOff } from '../../shared/sea.ts';
import type { Livery, ShipClassId, ShipState, Side, Wind } from '../../shared/types.ts';
import { matByName, model, parts, prop } from './assets.ts';
import { deckAt } from '../../shared/world.ts';
import { unlock } from '../../shared/unlocks.ts';
import { flagTexture, nameTexture, plankTexture, sailTexture } from './textures.ts';

const lamps = new Map<string, THREE.MeshStandardMaterial>();
/** stern windows and lanterns, glazed in another colour */
function lamp(id: string, plain: THREE.MeshStandardMaterial) { const hex = unlock('light', id)?.colour; if (!hex) return plain; let m = lamps.get(id); if (!m) { m = plain.clone(); m.color.set(hex); m.emissive.set(hex); m.emissiveIntensity = 1.5; lamps.set(id, m); } return m; }
const GUN = { cutter: .78, brig: .9, frigate: .95, manowar: 1 };
interface Cloth { o: THREE.Object3D; tier: number }

/** One ship on screen: hull, rig, guns, flags. Purely visual, driven by ShipState. */
export class ShipView {
  root = new THREE.Group(); hull = new THREE.Group(); cls: ShipClassId; key = '';
  private braces: THREE.Object3D[] = []; private sails: Cloth[] = []; private jibs: THREE.Object3D[] = []; private spanker?: THREE.Object3D; private spankSail?: THREE.Object3D; private wheel?: THREE.Object3D;
  private guns: THREE.InstancedMesh[] = []; private gunParts: THREE.Matrix4[] = []; private recoil: number[]; private flags: THREE.Mesh[] = []; private own: { dispose(): void }[] = [];
  private sailMats: THREE.MeshStandardMaterial[] = []; private torn = { value: 0 }; private ghost: boolean;
  private roll = 0; private pitch = 0; private kick = 0; private kickV = 0; private belly = 0; private side = 1; private ram?: THREE.Object3D; private brake?: THREE.Object3D; private stroke = 0; /** how many hands are at the pump */ pumping = 0; private t = Math.random() * 9; y = 0;

  /** crew: in a race, the colour of the players' crew aboard. The computer's ships have none. */
  constructor(cls: ShipClassId, l: Livery, ghost = false, crew = '') {
    this.cls = cls; this.ghost = ghost; const L = LAYOUT[cls]; this.recoil = L.guns.map(() => 0); this.key = ShipView.keyOf(cls, l, crew);
    this.root.rotation.order = 'YXZ'; this.root.add(this.hull); const body = model('ship_' + cls).clone(true); this.hull.add(body);
    const paint = (hex: string, rough = .72) => { const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, vertexColors: true, side: THREE.DoubleSide, map: plankTexture() }); if (ghost) { m.emissive.set('#2f8f78'); m.emissiveIntensity = .35; } this.own.push(m); return m; };
    const hullM = paint(l.hull), stripeM = paint(l.stripe, .6), plain = this.cloth(l.sail, 'none', l.pattern), marked = l.emblem === 'none' ? plain : this.cloth(l.sail, l.emblem, l.pattern);
    const main = L.masts.length > 1 ? 1 : 0;
    body.traverse((o) => {
      const m = o as THREE.Mesh; if (m.isMesh) { const n = (m.material as THREE.Material).name; if (n === 'hull_paint') m.material = hullM; else if (n === 'stripe_paint') m.material = stripeM; else if (n === 'glass' && l.light) m.material = lamp(l.light, m.material as THREE.MeshStandardMaterial); else if (n === 'sail') m.material = o.name === `sail_${main}_0` || (cls !== 'cutter' && o.name === 'sail_0_0') ? marked : plain; }
      if (/^brace_\d/.test(o.name)) this.braces.push(o); if (/^sail_/.test(o.name)) this.sails.push({ o, tier: +o.name.split('_')[2] }); if (/^jib_/.test(o.name)) this.jibs.push(o);
      if (o.name === 'spanker') this.spanker = o; if (o.name === 'spanker_sail') this.spankSail = o; if (o.name === 'wheel') this.wheel = o;
    });
    for (const p of parts(prop('cannon'))) { const im = new THREE.InstancedMesh(p.geo, p.mat, L.guns.length); im.castShadow = true; this.guns.push(im); this.gunParts.push(p.m); this.hull.add(im); this.own.push(im); }
    this.placeGuns();
    for (const im of this.guns) {
      im.computeBoundingSphere();
      im.boundingSphere!.radius += 1; // allow for recoil without recalculating every frame
    }
    { const o = prop('pump'); o.position.set(0, deckAt(cls, PUMP[cls]).y, -PUMP[cls]); this.brake = o.getObjectByName('pump_brake'); this.hull.add(o); }
    // name board across the stern
    const nt = nameTexture(l.name), nm = new THREE.MeshStandardMaterial({ map: nt, transparent: true, roughness: .5, metalness: .2, emissive: '#6b4a12', emissiveIntensity: .35 }), np = new THREE.Mesh(new THREE.PlaneGeometry(L.nameplate.w, L.nameplate.w * .156), nm); np.position.set(0, L.nameplate.y, L.nameplate.z + .06); np.rotation.x = .08; this.hull.add(np); this.own.push(nt, nm, np.geometry);
    const ft = flagTexture(l.flag); this.own.push(ft); const size = .06 * L.length + 1.1;
    L.flags.forEach((f, i) => this.flag(ft, f, i === main ? size : size * .55)); const es = size * .62; this.pole(L.ensign, es * 1.7); this.flag(ft, [L.ensign[0], L.ensign[1] + es * 1.6, L.ensign[2]], es); if (crew) L.flags.forEach((f, i) => { const w = size * (i === main ? 1 : .7); this.pole(f, w * .9); this.streamer(crew, [f[0], f[1] + w * .8, f[2]], L.length * (i === main ? .5 : .32), w * .8); });
    if (l.figurehead !== 'none') { const fig = prop('fig_' + l.figurehead); fig.scale.setScalar(.52 + L.length * .0165); fig.position.set(L.figurehead[0], L.figurehead[1], L.figurehead[2]); this.hull.add(fig); }
  }
  static keyOf(cls: ShipClassId, l: Livery, crew = '') { return cls + JSON.stringify(l) + crew; }

  private cloth(color: string, emblem: string, pattern = '') {
    const map = sailTexture(color, emblem, pattern), m = new THREE.MeshStandardMaterial({ map, roughness: .92, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: this.ghost ? .7 : .2, vertexColors: true, transparent: true }), torn = this.torn;
    m.onBeforeCompile = (s) => { s.uniforms.uTorn = torn; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uTorn; float hh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n if (uTorn > .02 && vn(vMapUv * 7.) * .7 + vn(vMapUv * 19.) * .3 < uTorn * .62) discard;'); };
    this.sailMats.push(m); this.own.push(m, map); return m;
  }
  private pole(at: number[], h: number) { const g = new THREE.CylinderGeometry(.05, .08, h, 6), m = new THREE.Mesh(g, matByName({ name: 'wood_dark' } as THREE.MeshStandardMaterial)); m.position.set(at[0], at[1] + h / 2 - .1, at[2]); this.hull.add(m); this.own.push(g); }
  /** a long pennant in the crew's colour from every masthead: there is a person aboard */
  private streamer(hex: string, at: number[], len: number, w: number) {
    const g = new THREE.PlaneGeometry(len, w, 26, 1), p = g.attributes.position; g.translate(len / 2, 0, 0); for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - .82 * p.getX(i) / len)); const m = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide }), time = this.time;
    m.onBeforeCompile = (s) => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position; float fk = uv.x; transformed.z += sin(position.x * .9 - uT * 6.) * fk * ${(w * .7).toFixed(3)}; transformed.y += (sin(position.x * .6 - uT * 5.) * .35 - fk * .5) * fk * ${w.toFixed(3)};`); };
    const o = new THREE.Mesh(g, m); o.position.set(at[0], at[1], at[2]); this.hull.add(o); this.flags.push(o); this.own.push(g, m);
  }
  private flag(t: THREE.Texture, at: number[], w: number) {
    const g = new THREE.PlaneGeometry(w * 1.6, w, 14, 3); g.translate(w * .8, -w / 2, 0); const m = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: .9, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .12 }), time = this.time;
    m.onBeforeCompile = (s) => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position; float fk = uv.x; transformed.z += sin(position.x * ${(5 / w).toFixed(3)} - uT * 9.) * fk * ${(w * .17).toFixed(3)}; transformed.y -= fk * fk * ${(w * .22).toFixed(3)};`); };
    const o = new THREE.Mesh(g, m); o.position.set(at[0], at[1], at[2]); o.castShadow = true; this.hull.add(o); this.flags.push(o); this.own.push(g, m);
  }
  private time = { value: 0 };
  private placeGuns() {
    const L = LAYOUT[this.cls], s = GUN[this.cls], a = new THREE.Matrix4(), b = new THREE.Matrix4(), scale = new THREE.Vector3(s, s, s);
    L.guns.forEach((g, i) => { const r = this.recoil[i], x = g.x - g.side * (.42 * s + r * .85); a.makeRotationY(g.side > 0 ? 0 : Math.PI).scale(scale).setPosition(x, g.y, g.z); this.guns.forEach((im, k) => im.setMatrixAt(i, b.multiplyMatrices(a, this.gunParts[k]))); });
    for (const im of this.guns) im.instanceMatrix.needsUpdate = true;
  }
  fired(x: number, z: number, side: Side) { // nearest gun to the muzzle flash
    const p = this.root.worldToLocal(new THREE.Vector3(x, this.root.position.y + 2, z)); let best = 0, d = 1e9; LAYOUT[this.cls].guns.forEach((g, i) => { const e = Math.hypot(g.x - p.x, g.z - p.z) + this.recoil[i] * 3; if (e < d) { d = e; best = i; } }); this.recoil[best] = 1; this.kickV += (side === 'port' ? 1 : -1) * -.9 / LAYOUT[this.cls].length;
  }
  shove(v: number) { this.kickV += v; }
  /** fade our own canvas while aiming so it never blocks the shot */
  setSailFade(k: number) { for (const m of this.sailMats) { m.opacity = k; m.depthWrite = k > .9; } }

  update(s: ShipState, wind: Wind, time: number, dt: number) {
    this.t += dt; this.time.value = this.t; const L = LAYOUT[this.cls], h = s.heading, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h), a = L.length * .36, b = L.beam * .5, off = windOff(h, wind.from);
    const W = (f: number, r: number) => waveHeight(s.x + fx * f + rx * r, s.z + fz * f + rz * r, time), w0 = W(a, 0), w1 = W(-a, 0), w2 = W(0, b), w3 = W(0, -b), calm = 13 / (L.length + 6);
    const lift = (w0 + w1 + w2 + w3) / 4 * .85, pitch = Math.atan2(w0 - w1, 2 * a) * .9, heel = s.sinking ? 0 : (.15 * clamp(s.sail) * Math.sin(off) * clamp(s.drive, 0, 1.3) * wind.strength + s.turn * s.speed * .012) * calm * 1.5, roll = Math.atan2(w2 - w3, 2 * b) * .55 * calm + heel, k = 1 - Math.exp(-dt * 3.2);
    this.pitch += (pitch - this.pitch) * k; this.roll += (roll - this.roll) * k; this.y += (lift - this.y) * (1 - Math.exp(-dt * 6));
    this.kickV += (-this.kick * 14 - this.kickV * 2.2) * dt; this.kick += this.kickV * dt;
    let y = this.y, p = this.pitch, r = this.roll + this.kick;
    if (s.sinking) { const q = clamp(s.sinking / 9), e = q * q; y -= e * (L.topY * .8 + 3); p += e * .55; r += Math.min(1, q * 2) * .4; }
    if (s.grabbed > 0) { r += Math.sin(this.t * 5) * .12; y -= .5; }
    this.root.position.set(s.x, y, s.z); this.root.rotation.set(p, -h, r);
    // canvas: braced, furled, filled or luffing
    const q = clamp(s.trim, -.4, 1), fill = s.blessed > 0 ? 1.35 : q < 0 ? -.5 : lerp(.12, 1.1, q) * wind.strength; this.belly += (fill - this.belly) * Math.min(1, dt * 2.2); const luff = clamp(1 - q * 1.6) * s.sail;
    for (const o of this.braces) o.rotation.y = -s.brace;
    for (const { o, tier } of this.sails) { const set = clamp(s.sail * 1.7 - tier * .3); o.scale.y = lerp(.06, 1, set); o.scale.z = Math.max(-.6, this.belly * lerp(.45, 1, set) + luff * .35 * Math.sin(this.t * 11 + tier * 2)) || .01; }
    const lee = off > 0 ? -1 : 1; this.side += (lee - this.side) * Math.min(1, dt * 1.6); const js = this.side * (.35 + .65 * clamp(q)) + luff * .2 * Math.sin(this.t * 13);
    for (const j of this.jibs) { j.scale.x = js || .01; j.visible = s.sail > .3; }
    if (this.spanker) this.spanker.rotation.y = this.side * clamp(Math.PI / 2 - Math.abs(s.brace), .12, 1.1); if (this.spankSail) { this.spankSail.scale.x = js || .01; this.spankSail.visible = s.sail > .12; }
    if (this.wheel) this.wheel.rotation.z = -s.rudder * 2.6;
    const blow = wrap(wind.from + Math.PI - h); for (const f of this.flags) { f.rotation.y = -blow + Math.PI / 2; f.visible = !s.struck; } // plane runs along +x; fly downwind
    if (this.recoil.some((v) => v > 0)) { this.recoil = this.recoil.map((v) => Math.max(0, v - dt / 1.1)); this.placeGuns(); }
    this.torn.value += (clamp(1 - s.rig / 100) - this.torn.value) * Math.min(1, dt * 3);
    if (this.brake) { if (this.pumping) this.stroke += dt * 6.5; this.brake.rotation.z = Math.sin(this.stroke) * .3; }
    if (!s.ram && this.ram) { this.ram.removeFromParent(); this.ram = undefined; }
    if (s.ram && !this.ram) { this.ram = prop('narwhal'); this.ram.scale.setScalar(.6 + L.length * .022); this.ram.position.set(0, .9, L.bow + L.length * .06); this.hull.add(this.ram); }
  }
  dispose() { this.root.removeFromParent(); for (const o of this.own) o.dispose(); }
}
