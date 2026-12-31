import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYOUT } from '../../shared/content.ts';
import { deckAt, lookout } from '../../shared/feet.ts';
import type { ShipClassId } from '../../shared/types.ts';

const models = new Map<ShipClassId, THREE.BufferGeometry>();
const timber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
const yAxis = new THREE.Vector3(0, 1, 0);
const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One shared mesh per class, including the rungs, rail and brasswork. */
export function lookoutMesh(cls: ShipClassId) {
  let geometry = models.get(cls);
  if (!geometry) {
    geometry = build(cls);
    models.set(cls, geometry);
  }
  const mesh = new THREE.Mesh(geometry, timber);
  mesh.name = 'mainmast_ladder';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function build(cls: ShipClassId) {
  const L = lookout(cls), z = -L.centre, r = L.radius, y = L.top;
  const dark = '#4e3020', oak = '#9d6238', light = '#c98d51', brass = '#eeb857', rope = '#d3b98b';
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, colour: string) => {
    const n = g.attributes.position.count, rgb = new Float32Array(n * 3), c = new THREE.Color(colour);
    for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(g);
  };
  const bar = (a: THREE.Vector3, b: THREE.Vector3, radius: number, colour: string) => {
    const g = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(yAxis, b.clone().sub(a).normalize()));
    add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour);
  };
  // The after sail on the two smaller hulls shares this mast. Its spars
  // pivot on a bracket aft of the climber instead of sweeping through them.
  if (L.main === LAYOUT[cls].masts.length - 1) {
    // The spar heights are measured from the stern and mast foot in ships.py.
    const layout = LAYOUT[cls], foot = deckAt(cls, L.centre).y;
    for (const h of [layout.ensign[1] + .3, foot + (layout.topY - foot) * .43]) {
      const a = point(0, h, z), b = point(.76, a.y, z + r);
      bar(a, b, .075, dark);
      bar(b, point(0, a.y, z + r + 1.14), .075, dark);
    }
  }

  const count = Math.round((y - L.base) / .42);
  for (const x of [-.47, .47]) {
    bar(point(x, L.base - .15, z + r), point(x, y + .96, z + r), .068, dark);
    for (const h of [L.base + .1, L.base + 1, y + .86]) {
      bar(point(x, h, z + r), point(x, h + .1, z + r), .081, brass);
    }
  }
  for (let i = 1; i <= count; i++) {
    const h = L.base + i / count * (y - L.base);
    bar(point(-.51, h, z + r), point(.51, h, z + r), .051, i % 5 ? light : brass);
  }
  // Circular planked floor and a tapered rim with knees beneath it.
  add(new THREE.CylinderGeometry(r, r - .16, .28, 24).translate(0, y - .19, z), dark);
  add(new THREE.CylinderGeometry(r, r, .055, 24).translate(0, y - .1, z), brass);
  for (let i = -6; i <= 6; i++) {
    const dz = i * r / 6.5, half = Math.sqrt(r * r - dz * dz);
    add(new THREE.BoxGeometry(2 * half, .066, r / 6.5 - .008).translate(0, y - .033, z + dz), i % 2 ? light : oak);
  }
  const edge = (a: number, h: number) => point(Math.sin(a) * r, y + h, z + Math.cos(a) * r);
  for (let i = 1; i < 16; i++) {
    const angle = i * Math.PI / 8;
    if (i % 2 === 0) bar(point(0, y - 1.12, z), edge(angle, -.18), .072, dark);
    bar(edge(angle, -.1), edge(angle, .98), .055, oak);
    bar(edge(angle, .95), edge(angle, 1.03), .069, brass);
    if (i === 1) continue; // opening onto the ladder
    const prev = (i - 1) * Math.PI / 8;
    bar(edge(prev, .91), edge(angle, .91), .052, dark);
    bar(edge(prev, .46), edge(angle, .46), .026, rope);
  }
  return mergeGeometries(parts);
}
