import * as THREE from 'three';
import { waveHeight } from '../../shared/sea.ts';
import type { Shot, ShipState } from '../../shared/types.ts';
import { LAYOUT } from '../../shared/content.ts';
import { toLocal, toWorld } from '../../shared/math.ts';
import { WAVE_GLSL, seaUniforms } from './sea.ts';
import { matByName, prop } from './assets.ts';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s0: number; s1: number; r: number; g: number; b: number; a: number; drag: number; grav: number; rot: number; vr: number; glow: number; hard: number }
export type Puff = Partial<P> & { x: number; y: number; z: number };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Upload only the live prefix of a reusable instance buffer. */
function upload(attribute: THREE.InstancedBufferAttribute, count: number) {
  attribute.clearUpdateRanges();
  if (!count) return;
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

/** One draw call for all smoke, spray, fire and sparks. 'glow' slides a particle from alpha to additive blending. */
export class Particles {
  mesh: THREE.InstancedMesh; private ps: P[] = []; private a: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private e: THREE.InstancedBufferAttribute;
  constructor(private cap = 2600) {
    const g = new THREE.PlaneGeometry(1, 1); this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.e = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    for (const [n, b] of [['iA', this.a], ['iC', this.c], ['iE', this.e]] as const) { b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 iA, iC; attribute vec3 iE; varying vec2 vU; varying vec4 vC; varying vec3 vE; void main() { vU = uv - .5; vC = iC; vE = iE; float c = cos(iE.x), s = sin(iE.x); vec2 q = mat2(c, s, -s, c) * position.xy * iA.w; vec4 p = viewMatrix * vec4(iA.xyz, 1.); p.xy += q; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying vec3 vE; float h(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() { float d = length(vU) * 2.; float soft = smoothstep(1., .15, d + (n(vU * 5. + vE.x * 7.) - .5) * .75); float a = mix(soft, step(abs(vU.x), .5) * step(abs(vU.y), .13), vE.z) * vC.a; if (a < .004) discard; float lit = mix(.80 + .34 * (vU.y + .3) + .1 * n(vU * 7. + vE.x), 1., max(vE.y, vE.z)); gl_FragColor = vec4(vC.rgb * lit, 1.); 
#include <tonemapping_fragment>
#include <colorspace_fragment>
 gl_FragColor.rgb *= a; gl_FragColor.a = a * (1. - vE.y); }` });
    this.mesh = new THREE.InstancedMesh(g, m, cap); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.count = 0;
  }
  add(p: Puff) { if (this.ps.length < this.cap) this.ps.push({ vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 2, r: 1, g: 1, b: 1, a: 1, drag: 0, grav: 0, rot: Math.random() * 6.28, vr: rnd(-.6, .6), glow: 0, hard: 0, ...p }); }
  update(dt: number, wx: number, wz: number) {
    let n = 0; const A = this.a.array, C = this.c.array, E = this.e.array;
    for (let i = 0; i < this.ps.length; i++) {
      const p = this.ps[i]; p.t += dt; if (p.t >= p.life) { this.ps[i] = this.ps[this.ps.length - 1]; this.ps.pop(); i--; continue; }
      const k = Math.exp(-p.drag * dt), w = p.drag > 0 && !p.hard ? 1 - k : 0; p.vx = p.vx * k + wx * w; p.vy = p.vy * k - p.grav * dt; p.vz = p.vz * k + wz * w; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      const f = p.t / p.life, j = n * 4, e = n * 3; A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; A[j + 3] = p.s0 + (p.s1 - p.s0) * (1 - (1 - f) * (1 - f)); C[j] = p.r; C[j + 1] = p.g; C[j + 2] = p.b; C[j + 3] = p.a * (f < .08 ? f / .08 : 1 - (f - .08) / .92); E[e] = p.rot; E[e + 1] = p.glow; E[e + 2] = p.hard; n++;
    }
    this.mesh.count = n; upload(this.a, n); upload(this.c, n); upload(this.e, n);
  }
  // --- recipes -------------------------------------------------------------
  cannon(x: number, y: number, z: number, dx: number, dz: number, smoke = '') {
    const [sr, sg, sb] = smoke ? new THREE.Color(smoke).toArray().map((v) => v * 1.15 + .05) : [.93, .92, .88];
    this.add({ x: x + dx, y, z: z + dz, life: .12, s0: 3.6, s1: 5.4, r: 3, g: 1.7, b: .6, glow: 1 });
    for (let i = 0; i < 11; i++) { const v = rnd(3, 24), q = .2; this.add({ x, y, z, vx: dx * v + rnd(-q, q) * v, vy: rnd(-.4, 2), vz: dz * v + rnd(-q, q) * v, drag: 2.4, grav: -.25, life: rnd(1.6, 3.6), s0: rnd(.7, 1.4), s1: rnd(3.4, 6.4), r: sr, g: sg, b: sb, a: smoke ? .8 : .62 }); }
    for (let i = 0; i < 4; i++) this.add({ x, y, z, vx: dx * rnd(20, 40) + rnd(-3, 3), vy: rnd(-1, 4), vz: dz * rnd(20, 40) + rnd(-3, 3), life: rnd(.15, .4), s0: .28, s1: .06, r: 3, g: 1.6, b: .4, glow: 1, grav: 8 });
  }
  splash(x: number, z: number, k = 1) {
    for (let i = 0; i < 16 * k; i++) { const a = rnd(0, 6.28), v = rnd(.4, 3.2) * k; this.add({ x: x + Math.cos(a) * .4, y: .2, z: z + Math.sin(a) * .4, vx: Math.cos(a) * v, vy: rnd(5, 14) * Math.sqrt(k), vz: Math.sin(a) * v, grav: 15, life: rnd(.7, 1.5), s0: rnd(.4, 1) * k, s1: rnd(.9, 1.9) * k, r: .93, g: .98, b: 1, a: .8 }); }
    this.add({ x, y: .5, z, life: .9, s0: 1.5 * k, s1: 5.5 * k, r: .95, g: 1, b: 1, a: .6 });
  }
  wood(x: number, y: number, z: number, n = 12) {
    for (let i = 0; i < n; i++) { const c = rnd(.35, .8); this.add({ x, y, z, vx: rnd(-8, 8), vy: rnd(2, 12), vz: rnd(-8, 8), grav: 17, drag: .3, life: rnd(.7, 1.6), s0: rnd(.5, 1.5), s1: .4, vr: rnd(-14, 14), r: .72 * c, g: .47 * c, b: .26 * c, hard: 1 }); }
    for (let i = 0; i < 4; i++) this.add({ x, y, z, vx: rnd(-2, 2), vy: rnd(.5, 2.5), vz: rnd(-2, 2), drag: 1.5, life: rnd(.8, 1.8), s0: .8, s1: 3, r: .5, g: .45, b: .4, a: .5 });
    this.add({ x, y, z, life: .1, s0: 1.2, s1: 3, r: 3, g: 1.8, b: .7, glow: 1 });
  }
  pistol(x: number, y: number, z: number, dx: number, dy: number, dz: number, range: number, v0 = 95) {
    this.add({ x, y, z, life: .08, s0: .5, s1: 1, r: 3, g: 1.8, b: .7, glow: 1 }); this.add({ x, y, z, vx: dx * v0, vy: dy * v0, vz: dz * v0, life: Math.max(.05, range / v0), s0: .13, s1: .13, r: 3, g: 2, b: 1, glow: 1 });
    for (let i = 0; i < 8; i++) { const v = rnd(1, 7); this.add({ x, y, z, vx: dx * v + rnd(-.6, .6), vy: dy * v + rnd(0, .8), vz: dz * v + rnd(-.6, .6), drag: 2.6, grav: -.3, life: rnd(.7, 1.5), s0: .2, s1: rnd(.8, 1.5), r: .93, g: .92, b: .88, a: .55 }); }
  }
  sparks(x: number, y: number, z: number) { for (let i = 0; i < 12; i++) this.add({ x, y, z, vx: rnd(-4, 4), vy: rnd(0, 5), vz: rnd(-4, 4), grav: 12, life: rnd(.15, .4), s0: .09, s1: .02, r: 3, g: 2.2, b: 1, glow: 1 }); this.add({ x, y, z, life: .09, s0: .3, s1: .8, r: 2.4, g: 2, b: 1.4, glow: 1 }); }
  /** a hit on a captain: scraps of coat, nothing gory */
  nick(x: number, y: number, z: number) { for (let i = 0; i < 9; i++) this.add({ x, y, z, vx: rnd(-2.5, 2.5), vy: rnd(.5, 3.5), vz: rnd(-2.5, 2.5), grav: 9, life: rnd(.35, .7), s0: rnd(.1, .22), s1: .04, vr: rnd(-12, 12), r: i % 3 ? .75 : .95, g: i % 3 ? .1 : .9, b: i % 3 ? .08 : .8, hard: i % 3 ? 0 : 1 }); this.add({ x, y, z, life: .1, s0: .3, s1: .7, r: 1.6, g: .5, b: .35, a: .8 }); }
  dust(x: number, y: number, z: number) { for (let i = 0; i < 9; i++) this.add({ x, y, z, vx: rnd(-4, 4), vy: rnd(2, 8), vz: rnd(-4, 4), grav: 9, drag: .8, life: rnd(.7, 1.5), s0: .6, s1: 2.4, r: .8, g: .7, b: .52, a: .75 }); }
  boom(x: number, y: number, z: number, k = 1) {
    for (let i = 0; i < 22 * k; i++) { const a = rnd(0, 6.28), v = rnd(2, 13) * k; this.add({ x, y, z, vx: Math.cos(a) * v, vy: rnd(2, 15) * k, vz: Math.sin(a) * v, drag: 1.6, life: rnd(.35, .9), s0: rnd(1.2, 2.4) * k, s1: rnd(3, 6) * k, r: 2.6, g: rnd(.9, 1.5), b: .3, a: .9, glow: .85 }); }
    for (let i = 0; i < 20 * k; i++) { const a = rnd(0, 6.28), v = rnd(1, 8) * k; this.add({ x, y: y + 1, z, vx: Math.cos(a) * v, vy: rnd(3, 11) * k, vz: Math.sin(a) * v, drag: 1.1, grav: -.6, life: rnd(1.8, 4.4), s0: rnd(1.5, 3) * k, s1: rnd(6, 12) * k, r: .22, g: .2, b: .2, a: .75 }); }
    this.splash(x, z, 1.5 * k);
  }
  fire(x: number, y: number, z: number) {
    this.add({ x: x + rnd(-.6, .6), y, z: z + rnd(-.6, .6), vy: rnd(2.5, 5), drag: .4, life: rnd(.4, .8), s0: rnd(.9, 1.7), s1: .3, r: 2.6, g: rnd(.8, 1.3), b: .22, a: .85, glow: .9 });
    if (Math.random() < .4) this.add({ x, y: y + 1.4, z, vy: rnd(3, 5), drag: .5, life: rnd(1.6, 3), s0: 1, s1: rnd(4, 7), r: .17, g: .16, b: .17, a: .5 });
  }
  smoke(x: number, y: number, z: number, c = .3, k = 1) { this.add({ x: x + rnd(-1, 1) * k, y, z: z + rnd(-1, 1) * k, vy: rnd(2, 4) * Math.sqrt(k), drag: .35, life: rnd(2.5, 5) * Math.sqrt(k), s0: 1.2 * k, s1: rnd(5, 8) * k, r: c, g: c, b: c, a: .42 }); }
  sparkle(x: number, y: number, z: number, r = 2.4, g = 1.8, b = .7) { this.add({ x: x + rnd(-1, 1), y: y + rnd(0, 1.5), z: z + rnd(-1, 1), vy: rnd(.6, 2), life: rnd(.6, 1.3), s0: rnd(.12, .32), s1: .02, r, g, b, glow: 1 }); }
}

/** Foam ribbon that remembers where a ship has been */
export class Wake {
  mesh: THREE.Mesh; private pts: { x: number; z: number; nx: number; nz: number; t: number; v: number }[] = []; private pos: Float32Array; private al: Float32Array; private N = 64; private at = 0;
  private static mat?: THREE.ShaderMaterial;
  constructor(private beam: number) {
    const N = this.N, g = new THREE.BufferGeometry(); this.pos = new Float32Array(N * 9); this.al = new Float32Array(N * 9); const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('fade', new THREE.BufferAttribute(this.al, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    Wake.mat ??= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide, uniforms: seaUniforms,
      vertexShader: WAVE_GLSL + 'attribute vec3 fade; varying vec3 vF; varying vec2 vP; void main() { vec3 p = position; vec2 g; p.y = waveH(p.xz, g) + .07; vF = fade; vP = p.xz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: `varying vec3 vF; varying vec2 vP; float h(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() { float e = abs(vF.y); float m = n(vP * .9) * .6 + n(vP * 2.3) * .4; float arm = smoothstep(.55, .85, e) * smoothstep(1., .9, e); float core = smoothstep(.75, .0, e) * vF.z; float a = (arm * .75 + core) * vF.x * smoothstep(.62 - vF.x * .55, .95 - vF.x * .35, m + .12); gl_FragColor = vec4(vec3(.90, .96, .96), clamp(a, 0., .9)); 
#include <colorspace_fragment>
 }` });
    this.mesh = new THREE.Mesh(g, Wake.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  update(s: ShipState, time: number, visible: boolean) {
    this.mesh.visible = visible;
    if (!visible) { this.pts.length = 0; return; }
    const L = LAYOUT[s.cls].length, x = s.x - Math.sin(s.heading) * L * .34, z = s.z + Math.cos(s.heading) * L * .34;
    if (time - this.at > .16 || !this.pts.length) { this.at = time; this.pts.unshift({ x, z, nx: Math.cos(s.heading), nz: Math.sin(s.heading), t: time, v: Math.abs(s.sinking ? 0 : s.speed) }); if (this.pts.length > this.N) this.pts.pop(); }
    const n = this.pts.length; for (let i = 0; i < this.N; i++) { const p = this.pts[Math.min(i, n - 1)], age = time - p.t, w = this.beam * .42 + age * (.5 + p.v * .085), a = Math.max(0, 1 - age / 9) * Math.min(1, p.v / 8) * (i >= n - 1 ? 0 : 1), core = Math.max(0, 1 - age / 3.2) * .9; const px = i ? p.x : x, pz = i ? p.z : z;
      for (let k = 0; k < 3; k++) { const j = (i * 3 + k) * 3, e = k - 1; this.pos[j] = px + p.nx * w * e; this.pos[j + 2] = pz + p.nz * w * e; this.al[j] = a; this.al[j + 1] = e; this.al[j + 2] = core; } }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.fade.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

export class Balls {
  mesh: THREE.InstancedMesh; private m = new THREE.Matrix4();
  constructor() { this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.27, 2), new THREE.MeshStandardMaterial({ color: '#17181c', roughness: .5, metalness: .4 }), 260); this.mesh.frustumCulled = false; this.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); }
  update(shots: Shot[], fx: Particles) { let n = 0; for (const s of shots) { if (n >= 260) break; const k = s.ammo === 'chain' ? 1.25 : 1; this.mesh.setMatrixAt(n++, this.m.makeScale(k, k, k).setPosition(s.x, s.y, s.z)); if (s.ammo === 'heated') fx.add({ x: s.x, y: s.y, z: s.z, life: .35, s0: .9, s1: .1, r: 3, g: 1.1, b: .25, glow: 1 }); else if (Math.random() < .35) fx.add({ x: s.x, y: s.y, z: s.z, life: .5, s0: .3, s1: .8, r: .9, g: .9, b: .9, a: .22 }); if (s.ammo === 'chain' && n < 260) this.mesh.setMatrixAt(n++, this.m.makeScale(k, k, k).setPosition(s.x + Math.sin(s.age * 22) * .8, s.y, s.z + Math.cos(s.age * 22) * .8)); } this.mesh.count = n; upload(this.mesh.instanceMatrix, n); }
}

/** dotted arc and landing ring shown at the guns */
export class AimArc {
  root = new THREE.Group(); private dots: THREE.InstancedMesh; private ring: THREE.Mesh; private mat = new THREE.MeshBasicMaterial({ color: '#fff3cf', transparent: true, opacity: .9, depthTest: false, fog: false }); private m = new THREE.Matrix4();
  constructor() { this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), this.mat, 50); this.dots.frustumCulled = false; this.ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.9, 36).rotateX(-Math.PI / 2), this.mat); this.root.add(this.dots, this.ring); this.root.renderOrder = 6; this.dots.renderOrder = this.ring.renderOrder = 6; this.root.visible = false; }
  set(x: number, y: number, z: number, vx: number, vy: number, vz: number, g: number, color: string, cam: THREE.Vector3) {
    this.root.visible = true; this.mat.color.set(color); let t = 0, n = 0, px = x, py = y, pz = z; while (t < 7 && n < 50) { t += .115; px = x + vx * t; py = y + vy * t - .5 * g * t * t; pz = z + vz * t; if (py < .3) break; const s = .0036 * Math.hypot(cam.x - px, cam.y - py, cam.z - pz); this.dots.setMatrixAt(n++, this.m.makeScale(s, s, s).setPosition(px, py, pz)); }
    this.dots.count = n; upload(this.dots.instanceMatrix, n); this.ring.position.set(px, .9, pz); this.ring.scale.setScalar(Math.max(.8, cam.distanceTo(this.ring.position) / 70));
  }
}

/** Five tentacles that rise round a grabbed ship */
export class KrakenGrip {
  root = new THREE.Group(); private arms: { o: THREE.Object3D; seg: THREE.Object3D[]; a: number; p: number }[] = []; private up = 0; t = 0;
  constructor(cls: ShipState['cls']) { const L = LAYOUT[cls], sc = .55 + L.length * .017; for (let i = 0; i < 6; i++) { const o = prop('tentacle'), seg: THREE.Object3D[] = [], side = i % 2 ? 1 : -1, f = (Math.floor(i / 2) - 1) * L.length * .33; o.traverse((c) => { if (/^t\d+$/.test(c.name)) seg.push(c); }); o.scale.setScalar(sc); o.position.set(side * (L.beam * .5 + 1.6 * sc), 0, f); o.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; this.root.add(o); this.arms.push({ o, seg, a: side, p: i * 1.3 }); } }
  update(s: ShipState, y: number, dt: number): boolean {
    this.t += dt; const on = s.grabbed > .5 && !s.sinking; this.up += ((on ? 1 : 0) - this.up) * Math.min(1, dt * (on ? 2.4 : 1.6)); this.root.position.set(s.x, y - 1 - (1 - this.up) * 24, s.z); this.root.rotation.y = -s.heading;
    for (const m of this.arms) m.seg.forEach((g, i) => { g.rotation.x = i ? -(.05 + this.up * .235) - Math.sin(this.t * 2.6 + i * .5 + m.p) * .06 : .2; g.rotation.z = Math.sin(this.t * 1.9 + i * .6 + m.p) * .05; }); return on || this.up > .05;
  }
}
/** Three grapnel lines from our rail to theirs while a boarding party is across */
export class Grapple {
  root = new THREE.Group(); private lines: { rope: THREE.Mesh; hook: THREE.Object3D }[] = []; private t = 0; private geo = new THREE.CylinderGeometry(.045, .045, 1, 6).translate(0, .5, 0);
  constructor() { for (let i = 0; i < 3; i++) { const rope = new THREE.Mesh(this.geo, matByName({ name: 'rope' } as THREE.MeshStandardMaterial)), hook = prop('grapnel'); rope.castShadow = true; hook.scale.setScalar(1.1); this.root.add(rope, hook); this.lines.push({ rope, hook }); } }
  update(a: ShipState, ya: number, b: ShipState, yb: number, dt: number) {
    this.t += dt; const A = LAYOUT[a.cls], B = LAYOUT[b.cls], up = new THREE.Vector3(0, 1, 0), side = toLocal(a.heading, b.x - a.x, b.z - a.z)[0] < 0 ? -1 : 1;
    this.lines.forEach(({ rope, hook }, i) => {
      const [ax, az] = toWorld(a.heading, side * A.beam * .47, (i - 1) * A.length * .2), P = new THREE.Vector3(a.x + ax, ya + A.railY, a.z + az), [st, f] = toLocal(b.heading, P.x - b.x, P.z - b.z), [bx, bz] = toWorld(b.heading, Math.sign(st) * B.beam * .45, Math.max(-B.length * .34, Math.min(B.length * .34, f))), Q = new THREE.Vector3(b.x + bx, yb + B.railY, b.z + bz);
      const k = Math.min(1, Math.max(0, (this.t - i * .07) / .38)), E = P.clone().lerp(Q, k); E.y += Math.sin(k * Math.PI) * 2.4; const d = E.clone().sub(P), len = Math.max(.05, d.length()); d.normalize(); rope.position.copy(P); rope.scale.y = len; rope.quaternion.setFromUnitVectors(up, d); hook.position.copy(E); hook.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
    });
  }
  dispose() { this.root.removeFromParent(); this.geo.dispose(); }
}
export const barrelMat = () => matByName({ name: 'wood' } as THREE.MeshStandardMaterial);
export const bob = (o: THREE.Object3D, x: number, z: number, time: number, low = .3) => { const e = 1.1, h = waveHeight(x, z, time); o.position.set(x, h - low, z); o.rotation.x = (waveHeight(x, z + e, time) - h) / e; o.rotation.z = -(waveHeight(x + e, z, time) - h) / e; };
