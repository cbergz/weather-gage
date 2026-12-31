import * as THREE from 'three';
import { WAVES } from '../../shared/sea.ts';
import { groundHeight } from '../../shared/terrain.ts';
import { rippleTexture } from './textures.ts';

export const SUN = new THREE.Vector3(-.52, .56, .64).normalize();
export const HAZE = new THREE.Color('#c4e0e6');
const f = (n: number) => n.toFixed(5);

/** GLSL twin of shared/sea.ts waveHeight, generated from the same table so ships sit on the water you see */
export const WAVE_GLSL = `
uniform float uTime; uniform sampler2D uBed;
float waveH(vec2 p, out vec2 grad) { float h = 0.; grad = vec2(0.); float a; ${WAVES.map(([a, x, z, l, s]) => { const k = Math.PI * 2 / l; return `a = dot(p, vec2(${f(x * k)}, ${f(z * k)})) + uTime * ${f(s * k)}; h += ${f(a)} * sin(a); grad += ${f(a * k)} * cos(a) * vec2(${f(x)}, ${f(z)});`; }).join(' ')} return h; }
float bed(vec2 p) { return texture2D(uBed, p / 2700. + .5).r; }`;

export const seaUniforms = { uTime: { value: 0 }, uBed: { value: null as THREE.Texture | null } };
const MAX = 12;

export function makeSea() {
  const N = 512, data = new Uint16Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let h = -20; for (const [a, b] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) h = Math.max(h, groundHeight(((i + a) / N - .5) * 2700, ((j + b) / N - .5) * 2700)); data[j * N + i] = THREE.DataUtils.toHalfFloat(h); }
  const bed = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.HalfFloatType); bed.magFilter = bed.minFilter = THREE.LinearFilter; bed.needsUpdate = true; seaUniforms.uBed.value = bed;

  const S = 230, pos = new Float32Array((S + 1) ** 2 * 3), idx: number[] = [], c = (u: number) => Math.sign(u) * (Math.abs(u) * 95 + Math.abs(u) ** 4 * 3400);
  for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) { const k = (j * (S + 1) + i) * 3; pos[k] = c(i / S * 2 - 1); pos[k + 2] = c(j / S * 2 - 1); if (i < S && j < S) { const a = j * (S + 1) + i; idx.push(a, a + S + 1, a + 1, a + 1, a + S + 1, a + S + 2); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(idx);
  const u = { ...seaUniforms, uRipple: { value: rippleTexture() }, uShips: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0)) }, uDims: { value: Array.from({ length: MAX }, () => new THREE.Vector2(0, 0)) } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .16, metalness: 0, transparent: true, envMapIntensity: .85 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WAVE_GLSL + '\nvarying vec3 vW; varying float vH;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vec3 w0 = (modelMatrix * vec4(position, 1.)).xyz; vec2 gg; float sh = mix(.3, 1., smoothstep(0., 6., -bed(w0.xz))); vH = waveH(w0.xz, gg) * sh; transformed.y += vH; vW = w0 + vec3(0., vH, 0.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + WAVE_GLSL + `
varying vec3 vW; varying float vH; uniform sampler2D uRipple; uniform vec4 uShips[${MAX}]; uniform vec2 uDims[${MAX}];
float gFoam; vec3 gWater; float gDepth;`)
      .replace('#include <color_fragment>', `
  gDepth = max(0., -bed(vW.xz)); float thick = gDepth + vH; float dist = length(vW - cameraPosition);
  vec4 r1 = texture2D(uRipple, vW.xz / 47. + uTime * vec2(.011, .006)), r2 = texture2D(uRipple, vW.zx / 19. - uTime * vec2(.017, .009)), web = texture2D(uRipple, vW.xz / 31. + r1.rg * .06 + uTime * .004);
  gWater = mix(vec3(.16, .66, .60), vec3(.018, .32, .42), smoothstep(.2, 6.5, gDepth)); gWater = mix(gWater, vec3(.006, .125, .245), smoothstep(4., 13.5, gDepth));
  gWater += vec3(.01, .085, .085) * smoothstep(.1, .85, vH) + (r1.b - .5) * vec3(.0, .03, .035);
  vec4 r3 = texture2D(uRipple, vW.xz / 6.7 + uTime * vec2(-.03, .021)); float nearK = smoothstep(70., 6., dist);
  float crest = smoothstep(.55, 1.05, vH + (r1.b - .5) * .7) * smoothstep(.42, .95, r2.b * .5 + web.b * .3 + r3.b * .2) * .55;
  float shore = smoothstep(1.5, .0, thick) * smoothstep(.25, .75, web.a * .6 + r2.b * .6) + smoothstep(.42, .06, thick);
  float band = smoothstep(.72, 1., sin(gDepth * 2.1 + uTime * .9 + r1.b * 5.)) * smoothstep(3.6, .6, gDepth) * smoothstep(.4, .7, web.a);
  float hull = 0.;
  for (int i = 0; i < ${MAX}; i++) { vec4 s = uShips[i]; vec2 d = uDims[i]; if (d.x < 1.) continue; vec2 q = vW.xz - s.xy; if (dot(q, q) > d.x * d.x) continue; float cs = cos(s.z), sn = sin(s.z); vec2 l = vec2(cs * q.x + sn * q.y, sn * q.x - cs * q.y); float fr = l.y / (d.x * .5); float wdt = d.y * .5 * pow(max(0., 1. - pow(abs(fr), 3.2)), .6); float e = abs(l.x) - wdt; float sp = clamp(abs(s.w) / 11., 0., 1.); if (abs(fr) < 1.12) hull = max(hull, smoothstep(.5 + sp * 2.4 * (.35 + max(0., fr)), 0., e) * (.35 + sp * .75) * smoothstep(1.12, .9, abs(fr))); }
  gFoam = clamp(crest * smoothstep(420., 60., dist) + shore + band * .6 + hull * (.45 + web.a * .8), 0., 1.);
  diffuseColor.rgb = mix(gWater, vec3(.93, .97, .96), gFoam); diffuseColor.a = max(gFoam, mix(.5, 1., smoothstep(.1, 5.5, thick)));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + .1 * smoothstep(80., 900., dist), .9, gFoam);')
      .replace('#include <normal_fragment_maps>', `
  { vec2 g; waveH(vW.xz, g); float k = mix(1., .22, smoothstep(30., 700., dist)); g = g * mix(1., .5, smoothstep(100., 900., dist)) + ((r1.rg - .5) * .62 + (r2.gr - .5) * .5) * k + (r3.rg - .5) * .34 * nearK; normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1., -g.y)), 0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gWater * .34 * (1. - gFoam);');
  };
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1;
  return { mesh, ships: u.uShips.value, dims: u.uDims.value, max: MAX };
}

export function makeSky() {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...seaUniforms, uSun: { value: SUN }, uHaze: { value: HAZE } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uTime; uniform vec3 uSun, uHaze;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
void main() { vec3 d = normalize(vD); float y = max(d.y, 0.); float sd = max(dot(d, uSun), 0.);
  vec3 c = mix(uHaze, vec3(.36, .66, .86), smoothstep(0., .2, y)); c = mix(c, vec3(.09, .33, .66), smoothstep(.12, .8, y));
  c += vec3(1., .78, .5) * (pow(sd, 9.) * .16 + pow(sd, 90.) * .3); c += vec3(1., .93, .78) * smoothstep(.9992, .9997, sd) * 9.;
  if (d.y > .015) { vec2 p = d.xz / (d.y + .16) * 1.25 + uTime * vec2(.0035, .0018); float n = fb(p), n2 = fb(p + uSun.xz * .16); float cl = smoothstep(.5, .72, n) * smoothstep(.015, .13, d.y); vec3 cc = mix(vec3(.70, .78, .86), vec3(1.05, 1.02, .97), clamp(.62 + (n - n2) * 4.5, 0., 1.)); c = mix(c, cc, cl * .92); }
  gl_FragColor = vec4(c, 1.); 
#include <tonemapping_fragment>
#include <colorspace_fragment>
 }` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat); m.frustumCulled = false; m.renderOrder = -1; return m;
}
