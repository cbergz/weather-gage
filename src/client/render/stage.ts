import * as THREE from 'three';
import { ISLANDS } from '../../shared/content.ts';
import { TERRAIN, groundHeight, islandById } from '../../shared/terrain.ts';
import type { IslandId, ItemId } from '../../shared/types.ts';
import { model, prop } from './assets.ts';
import { AimArc, Balls, Particles } from './effects.ts';
import { HAZE, SUN, makeSea, makeSky, seaUniforms } from './sea.ts';

// Axes of the directional light's orthographic shadow camera.
const shadowX = new THREE.Vector3(0, 1, 0).cross(SUN).normalize();
const shadowY = SUN.clone().cross(shadowX);

interface Chest { root: THREE.Object3D; lid: THREE.Object3D; beam: THREE.Mesh; open: number; item: ItemId; x: number; y: number; z: number }

/** Renderer, light, sea, sky, islands, gulls: everything that is there whether or not a ship is */
export class Stage {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(58, 1, .25, 5200); sun = new THREE.DirectionalLight('#fff0d6', 3.5);
  sea; sky; fx = new Particles(); balls = new Balls(); arc = new AimArc(); chests: Chest[] = []; private spins: THREE.Object3D[] = []; private vents: THREE.Vector3[] = []; private gulls: { o: THREE.Object3D; l: THREE.Object3D; r: THREE.Object3D; cx: number; cz: number; rad: number; h: number; p: number; v: number }[] = []; private t = 0; private acc = 0;

  lowResolution: boolean;
  constructor(canvas: HTMLCanvasElement, lowResolution = false) {
    this.lowResolution = lowResolution;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); const r = this.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = .96;
    const { scene, sun } = this; scene.fog = new THREE.Fog(HAZE, 260, 2300); this.sky = makeSky(); this.sea = makeSea();
    const env = new THREE.Scene(); env.add(this.sky); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(env, 0, .1, 100).texture; scene.environmentIntensity = .62; pm.dispose(); scene.add(this.sky);
    scene.add(this.sea.mesh, new THREE.HemisphereLight('#cfe9ff', '#8a7a58', .75), sun, sun.target, this.fx.mesh, this.balls.mesh, this.arc.root);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.near = 10; sun.shadow.camera.far = 420; sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; this.shadowSize(60);
    this.resize(); addEventListener('resize', () => this.resize());
  }
  /** cooking fires and foundry chimneys at the ports */
  private chimneys: THREE.Vector3[] = [];
  private span = 0;
  shadowSize(s: number) { if (Math.abs(s - this.span) < 2) return; this.span = s; const c = this.sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix(); }
  resize() {
    const w = Math.max(innerWidth, 1), h = Math.max(innerHeight, 1);
    // Limit only the WebGL surface. Keep the chart, labels and sights sharp.
    const ratio = this.lowResolution ? Math.min(devicePixelRatio * .8, 1, Math.sqrt(1_440_000 / (w * h))) : Math.min(devicePixelRatio, 1.75);
    this.renderer.setDrawingBufferSize(w, h, ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  buildIslands() {
    for (const i of TERRAIN) {
      const o = model('island_' + i.id); o.position.set(i.x, 0, i.z); this.scene.add(o);
      o.traverse((c) => { if (c.name.startsWith('spin_')) this.spins.push(c); if (c.name === 'smoke') this.vents.push(c.getWorldPosition(new THREE.Vector3())); if (c.name.startsWith('smoke_thin')) this.chimneys.push(c.getWorldPosition(new THREE.Vector3())); c.matrixAutoUpdate = c.name.startsWith('spin_'); c.updateMatrix(); }); o.updateMatrixWorld(true);
      const item = ISLANDS[i.id].item;
      if (item) {
        const root = prop('chest'), y = i.treasure[2] || groundHeight(i.treasure[0], i.treasure[1]); root.scale.setScalar(1.25); root.position.set(i.treasure[0], y, i.treasure[1]); root.rotation.y = Math.atan2(i.pier.ax - i.treasure[0], i.pier.az - i.treasure[1]) + Math.PI; this.scene.add(root);
        const beam = this.beam('1., .66, .12'); beam.position.copy(root.position);
        this.chests.push({ root, lid: root.getObjectByName('chest_lid')!, beam, open: 0, item, x: i.treasure[0], y, z: i.treasure[1] });
      }
      for (let k = 0; k < 3; k++) this.gull(i.x, i.z, 40 + k * 28, 26 + k * 9);
    }
  }
  private beam(rgb: string) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 130, 18, 1, true).translate(0, 65, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 u; varying float f; void main() { u = uv; vec4 p = modelViewMatrix * vec4(position, 1.); f = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 u; varying float f; void main() { gl_FragColor = vec4(' + rgb + ', pow(1. - u.y, 1.2) * f * f * .62); }' })); b.renderOrder = 4; this.scene.add(b); return b;
  }
  /** in a race: gold over every treasure that has left its chest, on somebody's ship or adrift, and blue over the ports that will take ours */
  private prizes: THREE.Mesh[] = []; private drops: THREE.Mesh[] = [];
  mark(prizes: { x: number; z: number }[], drops: IslandId[]) {
    while (this.prizes.length < prizes.length) this.prizes.push(this.beam('1., .66, .12')); this.prizes.forEach((b, k) => { b.visible = k < prizes.length; if (b.visible) b.position.set(prizes[k].x, 0, prizes[k].z); });
    while (this.drops.length < drops.length) this.drops.push(this.beam('.25, .78, 1.')); this.drops.forEach((b, k) => { b.visible = k < drops.length; if (b.visible) { const d = islandById(drops[k]).dock; b.position.set(d[0], 0, d[1]); } });
  }
  private gull(cx: number, cz: number, rad: number, h: number) { const o = prop('gull'); o.scale.setScalar(1.5); this.scene.add(o); this.gulls.push({ o, l: o.getObjectByName('wingL')!, r: o.getObjectByName('wingR')!, cx, cz, rad, h, p: Math.random() * 6.28, v: .12 + Math.random() * .1 }); }

  /** focus: what the player is looking at, for shadows and the gulls that follow the ship */
  update(dt: number, time: number, focus: { x: number; z: number }, wx: number, wz: number, found: ItemId[]) {
    this.t += dt; seaUniforms.uTime.value = time; const c = this.camera.position; this.sea.mesh.position.set(c.x, 0, c.z); const s = this.sun;
    // Keep shadow samples fixed in world space as we sail past thin rigging.
    const texel = 2 * this.span / s.shadow.mapSize.x;
    const centre = s.target.position.set(focus.x, 0, focus.z);
    const x = centre.dot(shadowX), y = centre.dot(shadowY);
    centre.addScaledVector(shadowX, Math.round(x / texel) * texel - x);
    centre.addScaledVector(shadowY, Math.round(y / texel) * texel - y);
    s.position.copy(centre).addScaledVector(SUN, 200);
    for (const w of this.spins) w.rotation.z += dt * .7;
    for (const h of this.chests) { const got = found.includes(h.item); h.open += ((got ? 1 : 0) - h.open) * Math.min(1, dt * 3); h.lid.rotation.x = h.open * 1.9; h.beam.visible = !got; if (!got && Math.hypot(h.x - c.x, h.z - c.z) < 90 && Math.random() < dt * 14) this.fx.sparkle(h.x, h.y + .8, h.z); }
    this.acc += dt; if (this.acc > .13) { this.acc = 0; for (const v of this.vents) if (v.distanceTo(c) < 1500) { this.fx.smoke(v.x, v.y, v.z, .27, 5); if (Math.random() < .3) this.fx.fire(v.x + (Math.random() - .5) * 10, v.y - 1, v.z + (Math.random() - .5) * 10); } for (const v of this.chimneys) if (v.distanceTo(c) < 900 && Math.random() < .55) this.fx.smoke(v.x, v.y, v.z, .5, .8); }
    for (const g of this.gulls) { const a = g.p + this.t * g.v, b = Math.sin(this.t * .5 + g.p) * 5; g.o.visible = Math.hypot(g.cx - c.x, g.cz - c.z) < 700; if (!g.o.visible) continue; g.o.position.set(g.cx + Math.cos(a) * g.rad, g.h + b, g.cz + Math.sin(a) * g.rad); g.o.rotation.set(0, -a + Math.PI, .25, 'YXZ'); const f = Math.sin(this.t * 7 + g.p) * Math.max(0, Math.sin(this.t * .8 + g.p * 3)) * .6 + .1; g.l.rotation.z = -f; g.r.rotation.z = f; }
    this.fx.update(dt, wx, wz);
  }
  render() { this.renderer.render(this.scene, this.camera); }
}
