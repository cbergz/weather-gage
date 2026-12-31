import * as THREE from 'three';
import { waveHeight } from '../../shared/sea.ts';
import type { ShipState } from '../../shared/types.ts';
import { LAYOUT } from '../../shared/content.ts';
import { clamp, lerp, toWorld, wrap } from '../../shared/math.ts';
import { turnLoad, velocity } from '../../shared/handling.ts';
import { hullHalf } from '../../shared/feet.ts';
import { WAVE_GLSL, seaUniforms } from './sea.ts';
import type { Particles } from './effects.ts';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** The leading row follows the transom every frame. The others are samples
 * on the simulation clock, even when a slow frame crosses a sample boundary. */
const INTERVAL = .14, LIFE = 9, ROWS = Math.ceil(LIFE / INTERVAL) + 2, COLS = 11;
type Trail = { x: number; z: number; heading: number; t: number; v: number; load: number };
const sample = (): Trail => ({ x: 0, z: 0, heading: 0, t: 0, v: 0, load: 0 });

export class Wake {
  private sprayPairs = 0;
  /** Pressure of the water rising into the bow, also heard at the helm. */
  surge = 0;
  mesh: THREE.Mesh;
  private pts = Array.from({ length: ROWS }, sample);
  private head = sample();
  private n = 0;
  private pos = new Float32Array(ROWS * COLS * 3);
  private al = new Float32Array(ROWS * COLS * 3);
  private static mat?: THREE.ShaderMaterial;
  private beam: number;
  constructor(beam: number) {
    this.beam = beam;
    const g = new THREE.BufferGeometry(), idx: number[] = [];
    for (let i = 0; i < ROWS - 1; i++) for (let k = 0; k < COLS - 1; k++) {
      const a = i * COLS + k;
      idx.push(a, a + 1, a + COLS, a + 1, a + COLS + 1, a + COLS);
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('fade', new THREE.BufferAttribute(this.al, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    Wake.mat ??= new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      side: THREE.DoubleSide, uniforms: seaUniforms,
      vertexShader: WAVE_GLSL + `
        attribute vec3 fade;
        varying vec3 vF;
        varying vec2 vP;
        void main() {
          vec3 p = position;
          vec2 g;
          float ridge = 1. - smoothstep(.0, .23, abs(abs(fade.y) - .8));
          p.y = waveH(p.xz, g) * mix(.3, 1., smoothstep(0., 6., -bed(p.xz))) + .055 + ridge * fade.x * .16;
          vF = fade;
          vP = p.xz;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D uRipple;
        uniform float uTime;
        varying vec3 vF;
        varying vec2 vP;
        void main() {
          vec4 r = texture2D(uRipple, vP / 18. + uTime * vec2(.012, .006));
          vec4 fine = texture2D(uRipple, vP / 6.2 + r.rg * .14 - uTime * .012);
          float e = abs(vF.y), across = e + (r.b - .5) * .13;
          float edge = 1. - smoothstep(.885, 1., e);
          float lip = 1. - smoothstep(.024, .19, abs(across - .786));
          float core = (1. - smoothstep(.04, .63, e)) * vF.z;
          float web = .4 * r.a + .36 * fine.a + .24 * fine.b;
          float bubbles = smoothstep(.23, .74, web + .28 * lip + .24 * core);
          float white = clamp(bubbles + .33 * core + .16 * lip, 0., 1.);
          vec3 foam = mix(vec3(.044, .56, .58), vec3(.93, .99, 1.), white);
          float alpha = edge * vF.x * (.085 + .48 * bubbles + .31 * lip + .43 * core);
          gl_FragColor = vec4(foam, min(.94, alpha));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, Wake.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  /** Pairs per second so bow spray has the same density at different frame rates. */
  spray(s: ShipState, time: number, dt: number, distance: number, fx: Particles) {
    if (s.speed <= 1.5 || s.sinking) { this.surge = 0; return; }
    const speed = clamp((s.speed - 1.5) / 13), load = turnLoad(s);
    const f = LAYOUT[s.cls].length * .43, [bx, bz] = toWorld(s.heading, 0, f);
    // Sample along the bow's path, including the sweep of the bow in a turn.
    // A rising face throws a sheet of spray. A falling face lets it die down.
    const [vx, vz] = velocity(s);
    const here = waveHeight(s.x + bx, s.z + bz, time);
    const next = waveHeight(s.x + bx + (vx - bz * s.turn) * .12, s.z + bz + (vz + bx * s.turn) * .12, time + .12);
    this.surge = clamp(.22 + .21 * here + 4.2 * (next - here));
    const rate = speed * (13 + 35 * this.surge + 20 * Math.abs(load));
    this.sprayPairs += rate * Math.min(dt, .1) * clamp((240 - distance) / 160);
    for (; this.sprayPairs >= 1; this.sprayPairs--) {
      const bow = f * rnd(.9, 1.08), width = hullHalf(s.cls, bow);
      for (const side of [-1, 1]) {
        const surge = speed * (.54 + .94 * this.surge) + .75 * Math.max(0, -side * load);
        const [x, z] = toWorld(s.heading, side * width, bow);
        const [vx, vz] = toWorld(s.heading, side * (2 + rnd(2, 5) * surge) + (s.sway ?? 0), s.speed * rnd(.25, .68));
        fx.add({
          x: s.x + x, z: s.z + z, y: waveHeight(s.x + x, s.z + z, time) + .14,
          vx, vz, vy: 1.6 + rnd(2, 4.5) * surge, grav: 12, life: rnd(.45, .85),
          s0: rnd(.18, .47), s1: .65 + .7 * surge, r: .91, g: .98, b: 1, a: .68,
        });
      }
    }
  }

  update(s: ShipState, time: number, visible: boolean) {
    const g = this.mesh.geometry;
    this.mesh.visible = false;
    const L = LAYOUT[s.cls].length, prev = this.head;
    const x = s.x - Math.sin(s.heading) * L * .36, z = s.z + Math.cos(s.heading) * L * .36;
    if (!visible || time < prev.t || time - prev.t > .5 || Math.hypot(prev.x - x, prev.z - z) > L * .6) {
      this.n = this.sprayPairs = this.surge = 0;
      g.setDrawRange(0, 0);
    }
    const v = s.sinking ? 0 : Math.abs(s.speed), load = turnLoad(s);
    if (!visible || (!this.n && v < .35)) return;
    if (!this.n) {
      Object.assign(this.pts[0], { x, z, heading: s.heading, t: time, v, load });
      this.n++;
    }
    while (time >= this.pts[0].t + INTERVAL) {
      const t = this.pts[0].t + INTERVAL, k = clamp((t - prev.t) / (time - prev.t));
      const p = this.pts.pop()!;
      p.x = lerp(prev.x, x, k);
      p.z = lerp(prev.z, z, k);
      p.heading = prev.heading + wrap(s.heading - prev.heading) * k;
      p.t = t;
      p.v = lerp(prev.v, v, k);
      p.load = lerp(prev.load, load, k);
      this.pts.unshift(p);
      this.n = Math.min(ROWS - 1, this.n + 1);
    }
    prev.x = x; prev.z = z; prev.heading = s.heading; prev.t = time; prev.v = v; prev.load = load;
    // Let the last wash drift apart when a ship stops, then retire the ribbon.
    while (this.n && (time - this.pts[this.n - 1].t > LIFE || this.pts[this.n - 1].v < .35)) this.n--;
    g.setDrawRange(0, 6 * (COLS - 1) * this.n);
    if (!this.n) return;
    this.mesh.visible = true;
    for (let i = 0; i <= this.n; i++) {
      const p = i ? this.pts[i - 1] : prev, age = time - p.t;
      const nx = Math.cos(p.heading), nz = Math.sin(p.heading);
      const w = this.beam * .51 + age * (.46 + p.v * .135);
      const a = i === this.n ? 0 : (1 - age / LIFE) * Math.min(1, p.v / 7);
      const core = Math.max(0, 1 - age / 3.8);
      for (let k = 0; k < COLS; k++) {
        const j = (i * COLS + k) * 3, e = k * 2 / (COLS - 1) - 1;
        const outside = Math.max(0, -e * p.load), width = w * (1 + .42 * outside);
        this.pos[j] = p.x + nx * width * e;
        this.pos[j + 2] = p.z + nz * width * e;
        this.al[j] = a * (1 + .35 * outside);
        this.al[j + 1] = e;
        this.al[j + 2] = core;
      }
    }
    for (const attribute of [g.getAttribute('position'), g.getAttribute('fade')] as THREE.BufferAttribute[]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, (this.n + 1) * COLS * 3);
      attribute.needsUpdate = true;
    }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}
