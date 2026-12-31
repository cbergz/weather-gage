import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ISLANDS, SHIPS, CAPTAINS } from '../../shared/content.ts';
import { mapJib } from './rig.ts';
import { plankTexture } from './textures.ts';

const models = new Map<string, THREE.Object3D>(), mats = new Map<string, THREE.MeshStandardMaterial>();
const PLANKED = new Set(['hull_paint', 'stripe_paint', 'deck', 'wood', 'wood_dark', 'wood_light', 'boot']);

/** one shared material per name; vertex colours carry the ambient occlusion baked in Blender */
export function matByName(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const name = src.name.replace(/\.\d+$/, ''); let m = mats.get(name);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ name, color: src.color.clone(), roughness: src.roughness, metalness: src.metalness, emissive: src.emissive.clone(), emissiveIntensity: src.emissiveIntensity, vertexColors: true, side: THREE.DoubleSide });
    if (PLANKED.has(name)) m.map = plankTexture();
    // a shroud across the lens blots out the whole fight, so ropes vanish within two metres of the eye
    if (name === 'rope') m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (gl_FragCoord.w > .5) discard;'); };
    if (name === 'glass') m.emissiveIntensity = .75; if (name === 'lava') m.emissiveIntensity = 1.5; if (name === 'ember' || name === 'glow') m.emissiveIntensity = 1.8;
    mats.set(name, m);
  }
  return m;
}
/** the build ships models gzipped, the dev server ships them plain, and a host may unpack them on the way: go by the first bytes */
async function fetchModel(n: string): Promise<ArrayBuffer> {
  const r = await fetch(import.meta.env.BASE_URL + 'models/' + n + (import.meta.env.PROD ? '.glb.gz' : '.glb')); if (!r.ok) throw new Error(n + ': ' + r.status); const b = await r.arrayBuffer(), head = new Uint8Array(b, 0, 2);
  return head[0] === 0x1f && head[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
}
export async function loadAssets(progress: (f: number) => void) {
  const names = [...Object.keys(SHIPS).map((k) => 'ship_' + k), ...Object.keys(CAPTAINS).map((k) => 'captain_' + k), 'props', ...Object.keys(ISLANDS).map((k) => 'island_' + k)], loader = new GLTFLoader(); let done = 0;
  await Promise.all(names.map(async (n) => {
    const g = await loader.parseAsync(await fetchModel(n), '');
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.name.startsWith('jib_')) mapJib(m.geometry);
      m.material = matByName(m.material as THREE.MeshStandardMaterial);
      m.castShadow = m.receiveShadow = true;
    });
    models.set(n, g.scene); progress(++done / names.length);
  }));
}
export const model = (n: string) => { const m = models.get(n); if (!m) throw new Error('model not loaded: ' + n); return m; };
export const prop = (n: string) => { const o = model('props').getObjectByName(n); if (!o) throw new Error('no prop ' + n); const c = o.clone(true); c.position.set(0, 0, 0); return c; };
/** all meshes under a node, with transforms relative to it */
export function parts(root: THREE.Object3D) { const out: { geo: THREE.BufferGeometry; mat: THREE.Material; m: THREE.Matrix4 }[] = []; root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(); root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push({ geo: m.geometry, mat: m.material as THREE.Material, m: inv.clone().multiply(m.matrixWorld) }); }); return out; }
