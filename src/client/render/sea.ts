import * as THREE from 'three';
import { WAVES } from '../../shared/sea.ts';
import { seaHeights } from './seabed.ts';
import { rippleTexture } from './textures.ts';

export const SUN = new THREE.Vector3(-.52, .56, .64).normalize();
export const HAZE = new THREE.Color('#c8dfe3');
const f = (n: number) => n.toFixed(5);

/** GLSL twin of shared/sea.ts waveHeight, generated from the same table so ships sit on the water you see */
export const WAVE_GLSL = `
uniform float uTime; uniform sampler2D uBed;
float waveH(vec2 p, out vec2 grad) { float h = 0.; grad = vec2(0.); float a; ${WAVES.map(([a, x, z, l, s]) => { const k = Math.PI * 2 / l; return `a = dot(p, vec2(${f(x * k)}, ${f(z * k)})) + uTime * ${f(s * k)}; h += ${f(a)} * sin(a); grad += ${f(a * k)} * cos(a) * vec2(${f(x)}, ${f(z)});`; }).join(' ')} return h; }
float bed(vec2 p) { return texture2D(uBed, p / 2700. + .5).r; }`;

export const seaUniforms = { uSun: { value: SUN }, uRipple: { value: null as THREE.Texture | null }, uTime: { value: 0 }, uBed: { value: null as THREE.Texture | null } };
const MAX = 12;

export function makeSea() {
  const N = 512, data = seaHeights(N, 2700, THREE.DataUtils.toHalfFloat);
  const bed = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.HalfFloatType); bed.magFilter = bed.minFilter = THREE.LinearFilter; bed.needsUpdate = true; seaUniforms.uBed.value = bed;

  const S = 230, pos = new Float32Array((S + 1) ** 2 * 3), idx: number[] = [], c = (u: number) => Math.sign(u) * (Math.abs(u) * 95 + Math.abs(u) ** 4 * 3400);
  for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) { const k = (j * (S + 1) + i) * 3; pos[k] = c(i / S * 2 - 1); pos[k + 2] = c(j / S * 2 - 1); if (i < S && j < S) { const a = j * (S + 1) + i; idx.push(a, a + S + 1, a + 1, a + 1, a + S + 1, a + S + 2); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(idx);
  seaUniforms.uRipple.value ??= rippleTexture();
  const u = { ...seaUniforms, uShips: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0)) }, uDims: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .16, metalness: 0, transparent: true, envMapIntensity: .85 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WAVE_GLSL + '\nvarying vec3 vW; varying float vH;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vec3 w0 = (modelMatrix * vec4(position, 1.)).xyz; vec2 gg; float sh = mix(.3, 1., smoothstep(0., 6., -bed(w0.xz))); vH = waveH(w0.xz, gg) * sh; transformed.y += vH; vW = w0 + vec3(0., vH, 0.);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + WAVE_GLSL + `
varying vec3 vW; varying float vH; uniform sampler2D uRipple; uniform vec4 uShips[${MAX}]; uniform vec4 uDims[${MAX}]; uniform vec3 uSun;
float gFoam; vec3 gWater; float gDepth;`)
      .replace('#include <color_fragment>', `
  gDepth = max(0., -bed(vW.xz)); float thick = gDepth + vH; float dist = length(vW - cameraPosition);
  vec4 r1 = texture2D(uRipple, vW.xz / 47. + uTime * vec2(.011, .006)), r2 = texture2D(uRipple, vW.zx / 19. - uTime * vec2(.017, .009)), web = texture2D(uRipple, vW.xz / 31. + r1.rg * .06 + uTime * .004);
  // Long, slow patches of light give the eye something to track at speed.
  float sun = texture2D(uRipple, vW.xz / 510. + uTime * vec2(-.0016, .0005)).b;
  float lit = smoothstep(.24, .74, sun);
  float shelf = 1. - smoothstep(.6, 8., gDepth);
  gWater = mix(vec3(.003, .077, .176), vec3(.006, .222, .298), lit);
  gWater = mix(gWater, vec3(.014, .40, .44), 1. - smoothstep(4., 14., gDepth));
  gWater = mix(gWater, vec3(.17, .72, .55), shelf);
  // Moving caustic lines over the sand fade out as the bottom drops away.
  gWater += vec3(.15, .22, .14) * shelf * smoothstep(.51, .88, .6 * web.a + .4 * r2.a);
  gWater += vec3(.008, .098, .079) * smoothstep(.03, .78, vH) + (r1.b - .5) * vec3(.0, .035, .04);
  vec4 r3 = texture2D(uRipple, vW.xz / 6.7 + uTime * vec2(-.03, .021));
  float nearK = 1. - smoothstep(6., 70., dist);
  float crest = smoothstep(.51, .96, vH + (r1.b - .5) * .7)
    * smoothstep(.43, .78, r2.b * .45 + web.a * .35 + r3.b * .2) * .66;
  float shore = (1. - smoothstep(.0, 1.5, thick)) * smoothstep(.25, .75, web.a * .6 + r2.b * .6)
    + 1. - smoothstep(.06, .42, thick);
  float band = smoothstep(.72, 1., sin(gDepth * 2.1 + uTime * .9 + r1.b * 5.))
    * (1. - smoothstep(.6, 3.6, gDepth)) * smoothstep(.4, .7, web.a);
  float hull = 0., wash = 0., contact = 0., bowWave = 0.;
  for (int i = 0; i < ${MAX}; i++) {
    vec4 ship = uShips[i], dims = uDims[i];
    if (dims.x == 0.) break;
    vec2 q = vW.xz - ship.xy;
    if (dot(q, q) > dims.x * dims.x) continue;
    // Project onto the starboard and forward axes supplied by the ship.
    float side = dot(q, ship.zw), f = dot(q, vec2(ship.w, -ship.z)) / (.5 * dims.x);
    float along = abs(f);
    float speed = dims.z, outer = max(0., -sign(side) * dims.w);
    // Two diverging crests break away from each shoulder. Shorten the
    // fan at low speed or in a sharp turn, where the stern trail takes over.
    float aft = .78 - f;
    if (speed > .1 && aft > 0. && aft < 2.25) {
      float run = aft * dims.x * .5;
      float fan = abs(side) - .41 * dims.y - run * (.235 + .075 * speed + .09 * outer);
      float chop = (r2.b - .5) * .93 + (r3.b - .5) * .41;
      float spread = .32 + .035 * run;
      float lead = 1. - smoothstep(.0, spread, abs(fan + chop));
      float second = 1. - smoothstep(.0, .8 * spread, abs(fan + chop + 2.6 * spread));
      float fade = 1. - smoothstep(.24, 1.1 + 1.14 * speed - .68 * abs(dims.w), aft);
      bowWave = max(bowWave, (lead + .48 * second) * fade * smoothstep(.1, .78, speed));
    }
    if (along > 1.12) continue;
    float width = .5 * dims.y * pow(max(0., 1. - pow(along, 3.2)), .6);
    float edge = abs(side) - width, endFade = 1. - smoothstep(.92, 1.12, along);
    contact = max(contact, endFade * (1. - smoothstep(-.35, 1.6, edge)));
    // The bow wave peels off the shoulders. Give the loaded side more width.
    float bow = smoothstep(-.66, .68, f) * (1. - smoothstep(.89, 1.09, f));
    float spread = (.22 + speed * (1. + outer) * (1.1 + dims.y * .17)) * (1. - .7 * f);
    float u = (edge + (web.b - .5) * .55) / spread;
    float lip = 1. - smoothstep(.04, .44, abs(u - .87));
    float churn = (1. - smoothstep(.05, 1., u)) * (.25 + .75 * speed);
    hull = max(hull, (churn + lip * bow * speed) * endFade);
    wash = max(wash, (1. - smoothstep(.55, 1.9, u)) * speed * endFade);
  }
  gWater *= 1. - contact * .34;
  gWater = mix(gWater, vec3(.135, .65, .65), wash * (.36 + .34 * r3.b));
  float froth = hull * (.26 + web.a * .6 + r3.b * .72)
    + bowWave * (.19 + .72 * r3.a + .52 * web.a);
  gFoam = clamp(crest * (1. - smoothstep(60., 420., dist)) + shore + band * .68 + froth, 0., 1.);
  diffuseColor.rgb = mix(gWater, vec3(.93, .97, .96), gFoam); diffuseColor.a = max(gFoam, mix(.5, 1., smoothstep(.1, 5.5, thick)));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + .18 * smoothstep(48., 580., dist), .9, gFoam);')
      .replace('#include <normal_fragment_maps>', `
  { vec2 g; waveH(vW.xz, g); float k = mix(1., .22, smoothstep(30., 700., dist)); g = g * mix(1., .5, smoothstep(100., 900., dist)) + ((r1.rg - .5) * .62 + (r2.gr - .5) * .5) * k + (r3.rg - .5) * .34 * nearK; normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1., -g.y)), 0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `
  vec3 surface = transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 eye = normalize(cameraPosition - vW);
  float facing = max(0., dot(surface, normalize(uSun + eye)));
  float sparkle = smoothstep(.991, .9999, facing) * (1. - smoothstep(30., 240., dist));
  vec3 scatter = vec3(.015, .122, .132) * smoothstep(.08, .82, vH) * (.4 + .6 * lit);
  totalEmissiveRadiance += (gWater * .28 + scatter + vec3(1., .86, .58) * sparkle * .46) * (1. - gFoam);`);
  };
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1;
  return { mesh, ships: u.uShips.value, dims: u.uDims.value, max: MAX };
}

export function makeSky() {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...seaUniforms, uHaze: { value: HAZE } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uTime; uniform vec3 uSun, uHaze;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
void main() { vec3 d = normalize(vD); float y = max(d.y, 0.); float sd = max(dot(d, uSun), 0.);
  vec3 c = mix(uHaze, vec3(.29, .609, .868), smoothstep(0., .22, y));
  c = mix(c, vec3(.045, .228, .555), smoothstep(.12, .84, y));
  vec3 glow = vec3(1., .704, .385);
  c += glow * (pow(sd, 6.) * .24 + pow(sd, 110.) * .55);
  c += vec3(1., .93, .78) * smoothstep(.99955, .99982, sd) * 9.;
  if (d.y > .01) {
    vec2 p = d.xz / (d.y + .14) * 1.37 + uTime * vec2(.0035, .0018);
    float n = fb(p), light = fb(p + uSun.xz * .18);
    float cloud = smoothstep(.455, .655, n) * smoothstep(.01, .135, d.y);
    float rim = smoothstep(.43, .51, n) * (1. - smoothstep(.51, .645, n));
    vec3 cc = mix(vec3(.414, .54, .674), vec3(1.18, 1.115, .998), smoothstep(-.11, .14, n - light + .03));
    cc += glow * rim * (.12 + .69 * pow(sd, 5.));
    c = mix(c, cc, cloud * .94);
  }
  gl_FragColor = vec4(c, 1.); 
#include <tonemapping_fragment>
#include <colorspace_fragment>
 }` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat); m.frustumCulled = false; m.renderOrder = -1; return m;
}
