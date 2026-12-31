// Every 2D surface is drawn in code: planks, sailcloth, emblems, flags, name boards, water normals.
import * as THREE from 'three';
import { Rng } from '../../shared/math.ts';

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const tex = (c: HTMLCanvasElement, srgb = true) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

let _plank: THREE.Texture | undefined;
/** 4 m x 2 m of planking, near-white so it multiplies over any paint. UVs from Blender are in metres. */
export function plankTexture() {
  if (_plank) return _plank;
  const [c, g] = canvas(1024, 512), r = new Rng(5), H = 64;
  for (let i = 0; i < 8; i++) {
    const v = 214 + r.range(0, 36); g.fillStyle = `rgb(${v},${v - 3},${v - 7})`; g.fillRect(0, i * H, 1024, H);
    for (let k = 0; k < 26; k++) { g.strokeStyle = `rgba(70,45,25,${r.range(.03, .11)})`; g.lineWidth = r.range(.6, 2); const y = i * H + r.range(4, H - 4), a = r.range(-3, 3); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(300, y + a, 700, y - a, 1024, y); g.stroke(); }
    g.fillStyle = 'rgba(35,20,10,.62)'; g.fillRect(0, i * H, 1024, 3); g.fillStyle = 'rgba(255,250,235,.25)'; g.fillRect(0, i * H + 3, 1024, 2);
    const x = ((i * 377) % 1024); g.fillStyle = 'rgba(35,20,10,.6)'; g.fillRect(x, i * H, 3, H); for (const d of [-12, 14]) for (const y of [16, 48]) { g.beginPath(); g.arc(x + d, i * H + y, 2.6, 0, 7); g.fill(); }
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 4, 1 / 2); return (_plank = t);
}

const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (.3 * (n >> 16) + .59 * ((n >> 8) & 255) + .11 * (n & 255)) / 255; };
export const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

/** draws in a box from -50 to 50, y down */
export function drawEmblem(g: CanvasRenderingContext2D, id: string, ink: string, paper: string) {
  g.fillStyle = g.strokeStyle = ink; g.lineCap = g.lineJoin = 'round';
  const disc = (x: number, y: number, r: number, f = ink) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = ink; };
  const line = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  if (id === 'skull') {
    for (const s of [-1, 1]) { line(8, s * -40, 6, s * 40, 44); disc(s * 41, 40, 6); disc(s * 37, 48, 6); disc(s * 41, 10, 6); disc(s * 37, 2, 6); }
    g.beginPath(); g.ellipse(0, -14, 29, 27, 0, 0, 7); g.fill(); g.beginPath(); g.roundRect(-16, 4, 32, 20, 6); g.fill();
    disc(-11, -12, 8, paper); disc(11, -12, 8, paper); g.fillStyle = paper; g.beginPath(); g.moveTo(0, -3); g.lineTo(-4, 5); g.lineTo(4, 5); g.fill(); for (const x of [-8, 0, 8]) g.fillRect(x - 1.2, 13, 2.4, 11);
  } else if (id === 'crown') {
    g.beginPath(); g.moveTo(-38, 26); g.lineTo(-44, -18); g.lineTo(-20, 4); g.lineTo(0, -32); g.lineTo(20, 4); g.lineTo(44, -18); g.lineTo(38, 26); g.closePath(); g.fill(); g.fillRect(-38, 30, 76, 9); disc(-44, -22, 6); disc(0, -37, 7); disc(44, -22, 6); disc(0, 14, 6, paper); disc(-20, 16, 4, paper); disc(20, 16, 4, paper);
  } else if (id === 'anchor') {
    g.lineWidth = 7; g.beginPath(); g.arc(0, -34, 9, 0, 7); g.stroke(); line(9, 0, -24, 0, 40); line(8, -20, -12, 20, -12); g.lineWidth = 9; g.beginPath(); g.arc(0, 6, 35, .25, Math.PI - .25); g.stroke(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 44, 0); g.lineTo(s * 24, 10); g.lineTo(s * 40, 26); g.fill(); }
  } else if (id === 'kraken') {
    g.beginPath(); g.ellipse(0, -18, 21, 27, 0, 0, 7); g.fill(); disc(-8, -8, 4.5, paper); disc(8, -8, 4.5, paper);
    for (const s of [-1, 1]) for (const [k, w] of [[0, 8], [1, 7], [2, 6]]) { g.lineWidth = w; g.beginPath(); g.moveTo(s * (5 + k * 5), 4); g.bezierCurveTo(s * (8 + k * 14), 30, s * (4 + k * 18), 44 - k * 6, s * (18 + k * 13), 40 - k * 14); g.stroke(); disc(s * (18 + k * 13), 40 - k * 14, w * .7); }
  } else if (id === 'cross') {
    g.beginPath(); for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); g.moveTo(0, 0); g.lineTo(-18, -44); g.quadraticCurveTo(0, -36, 18, -44); g.lineTo(0, 0); g.restore(); } g.fill(); disc(0, 0, 9);
  } else if (id === 'sun') {
    disc(0, 0, 21); for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * Math.PI / 6); g.beginPath(); g.moveTo(-6, -25); g.lineTo(0, i % 2 ? -38 : -48); g.lineTo(6, -25); g.fill(); g.restore(); }
  } else if (id === 'rose') {
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 - 1.57; disc(Math.cos(a) * 21, Math.sin(a) * 21, 18); } for (let i = 0; i < 5; i++) { const a = i * 1.2566 - .94; g.strokeStyle = paper; line(3, Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a) * 34, Math.sin(a) * 34); } disc(0, 0, 13, paper); disc(0, 0, 8);
  }
}

/** fills a w x h cloth. Colours follow the sail so any paint works. */
export function drawPattern(g: CanvasRenderingContext2D, id: string, color: string, w: number, h: number) {
  const dark = lum(color) < .4, ink = shade(color, dark ? .55 : -.52), r = new Rng(11); g.save(); g.scale(w / 512, h / 512); g.fillStyle = ink;
  if (id === 'stripes') for (let i = 1; i < 9; i += 2) g.fillRect(i * 57, 0, 57, 512);
  else if (id === 'halves') g.fillRect(256, 0, 256, 512);
  else if (id === 'chequer') for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { if ((x + y) % 2) g.fillRect(x * 85.4, y * 85.4, 85.4, 85.4); }
  else if (id === 'patched') for (let i = 0; i < 11; i++) { const x = r.range(10, 420), y = r.range(20, 420), a = r.range(50, 110), b = r.range(46, 100); g.save(); g.translate(x + a / 2, y + b / 2); g.rotate(r.range(-.25, .25)); g.fillStyle = ['#a8563c', '#5f7f8c', '#b99a5a', '#7d8a5c', '#8c6a86'][i % 5]; g.fillRect(-a / 2, -b / 2, a, b); g.strokeStyle = 'rgba(40,26,16,.75)'; g.lineWidth = 3; g.setLineDash([8, 6]); g.strokeRect(-a / 2 + 5, -b / 2 + 5, a - 10, b - 10); g.restore(); }
  else if (id === 'stars') { const s = g.createLinearGradient(0, 0, 0, 512); s.addColorStop(0, '#141b3d'); s.addColorStop(1, '#3a2f6b'); g.fillStyle = s; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 90; i++) { const R = i % 9 ? r.range(1.5, 3.5) : r.range(8, 15); g.save(); g.translate(r.range(10, 502), r.range(10, 502)); g.fillStyle = i % 4 ? '#f3ecd2' : '#ffd977'; g.beginPath(); for (let k = 0; k < 8; k++) { const q = k % 2 ? R * .36 : R; g.lineTo(Math.cos(k * Math.PI / 4) * q, Math.sin(k * Math.PI / 4) * q); } g.fill(); g.restore(); } }
  g.restore();
}

export function sailTexture(color: string, emblem = 'none', pattern = '') {
  const [c, g] = canvas(512, 512), dark = pattern === 'stars' || lum(color) < .4;
  g.fillStyle = color; g.fillRect(0, 0, 512, 512); if (pattern) drawPattern(g, pattern, color, 512, 512);
  for (let i = 0; i < 9; i++) { if (!pattern) { g.fillStyle = shade(color, i % 2 ? .05 : -.035); g.fillRect(i * 57, 0, 57, 512); } g.fillStyle = shade(color, dark ? .16 : -.2); g.globalAlpha = .5; g.fillRect(i * 57, 0, 2, 512); g.globalAlpha = 1; }
  for (const y of [70, 140]) { g.fillStyle = shade(color, dark ? .1 : -.1); g.fillRect(0, y, 512, 8); g.strokeStyle = shade(color, dark ? .3 : -.35); g.lineWidth = 2; for (let x = 28; x < 512; x += 57) { g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x + 3, y + 30); g.stroke(); } }
  g.strokeStyle = shade(color, dark ? .2 : -.25); g.lineWidth = 8; g.strokeRect(3, 3, 506, 506);
  if (emblem !== 'none') { g.save(); g.translate(256, 286); g.scale(3.5, 3.5); g.globalAlpha = .9; if (pattern) { g.globalAlpha = 1; g.fillStyle = dark ? '#1b1a24' : '#efe6d2'; g.beginPath(); g.arc(0, 0, 58, 0, 7); g.fill(); } drawEmblem(g, emblem, dark ? '#efe6d2' : '#2a2430', pattern ? (dark ? '#1b1a24' : '#efe6d2') : color); g.restore(); }
  // Slight rounding between stitched panels, across the emblem as well.
  for (let i = 0; i < 9; i++) {
    const x = i * 57, panel = g.createLinearGradient(x, 0, x + 57, 0);
    panel.addColorStop(0, 'rgba(47, 24, 10, .14)');
    panel.addColorStop(.15, 'rgba(84, 46, 16, .04)');
    panel.addColorStop(.62, 'rgba(255, 242, 202, .06)');
    panel.addColorStop(.97, 'rgba(255, 242, 202, .01)');
    panel.addColorStop(1, 'rgba(45, 26, 10, .14)');
    g.fillStyle = panel;
    g.fillRect(x, 0, 57, 512);
  }
  const t = tex(c); t.flipY = false; return t; // the sails come out of Blender, and glTF counts from the top of a picture
}

export function drawFlag(g: CanvasRenderingContext2D, id: string, w: number, h: number) {
  const R = (c: string, x: number, y: number, a: number, b: number) => { g.fillStyle = c; g.fillRect(x * w, y * h, a * w, b * h); };
  const L = (c: string, k: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = k * h; g.beginPath(); g.moveTo(p[0] * w, p[1] * h); g.lineTo(p[2] * w, p[3] * h); g.stroke(); };
  if (id === 'jolly') { R('#17161a', 0, 0, 1, 1); g.save(); g.translate(w / 2, h / 2); g.scale(h / 118, h / 118); drawEmblem(g, 'skull', '#efe8d8', '#17161a'); g.restore(); }
  else if (id === 'redflag') { R('#c0271f', 0, 0, 1, 1); g.save(); g.translate(w * .5, h / 2); g.scale(h / 130, h / 130); drawEmblem(g, 'sun', '#f0bf45', '#c0271f'); g.restore(); }
  else if (id === 'tricolour') { R('#24418e', 0, 0, .34, 1); R('#f4efe4', .333, 0, .334, 1); R('#bf2a30', .667, 0, .334, 1); }
  else if (id === 'merchant') { for (let i = 0; i < 7; i++) R(i % 2 ? '#f4efe4' : '#bf4a2c', 0, i / 7, 1, 1 / 7 + .01); R('#25506e', 0, 0, .4, 4 / 7); g.save(); g.translate(w * .2, h * 2 / 7); g.scale(h / 230, h / 230); drawEmblem(g, 'anchor', '#f4efe4', '#25506e'); g.restore(); }
  else if (id === 'gael') { R('#1f7050', 0, 0, 1, 1); g.strokeStyle = '#f0c452'; g.lineWidth = h * .06; for (let i = 0; i < 3; i++) { const a = i * 2.094 - 1.57; g.beginPath(); g.arc(w / 2 + Math.cos(a) * h * .14, h / 2 + Math.sin(a) * h * .14, h * .18, 0, 7); g.stroke(); } }
  else { R('#f6f2e8', 0, 0, 1, 1); R('#bf2a30', .43, 0, .14, 1); R('#bf2a30', 0, .4, 1, .2); g.save(); g.beginPath(); g.rect(0, 0, w * .43, h * .4); g.clip(); R('#22357a', 0, 0, .43, .4); L('#f6f2e8', .09, 0, 0, .43, .4); L('#f6f2e8', .09, .43, 0, 0, .4); L('#bf2a30', .035, 0, 0, .43, .4); L('#bf2a30', .035, .43, 0, 0, .4); L('#f6f2e8', .13, .215, 0, .215, .4); L('#f6f2e8', .13, 0, .2, .43, .2); L('#bf2a30', .075, .215, 0, .215, .4); L('#bf2a30', .075, 0, .2, .43, .2); g.restore(); }
}
export function flagTexture(id: string) { const [c, g] = canvas(384, 240); drawFlag(g, id, 384, 240); return tex(c); }

export function nameTexture(name: string) {
  const [c, g] = canvas(1024, 160); g.clearRect(0, 0, 1024, 160); let s = 118; g.textAlign = 'center'; g.textBaseline = 'middle';
  do { g.font = `${s}px "IM Fell English SC", serif`; s -= 4; } while (g.measureText(name).width > 960 && s > 30);
  g.fillStyle = '#5b3a10'; g.fillText(name, 515, 87); g.fillStyle = '#f0c66a'; g.fillText(name, 512, 82); return tex(c);
}

/** Tileable: RG = ripple gradient, B = soft noise, A = cell pattern for foam webs */
export function rippleTexture(n = 256) {
  const r = new Rng(9), waves = Array.from({ length: 46 }, () => { const k = r.range(2, 15), a = r.range(0, 6.283), x = Math.round(Math.cos(a) * k), y = Math.round(Math.sin(a) * k); return [x, y, r.range(0, 6.283), 1 / (1 + Math.hypot(x, y) * .62)]; });
  const pts = Array.from({ length: 60 }, () => [r.next() * n, r.next() * n]), d = new Uint8Array(n * n * 4), T = Math.PI * 2 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let gx = 0, gy = 0, h = 0; for (const [a, b, p, w] of waves) { const t = (a * x + b * y) * T + p, c = Math.cos(t) * w; gx += a * c; gy += b * c; h += Math.sin(t) * w; }
    let d1 = 1e9, d2 = 1e9; for (const [px, py] of pts) { let dx = Math.abs(px - x), dy = Math.abs(py - y); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy); const q = dx * dx + dy * dy; if (q < d1) { d2 = d1; d1 = q; } else if (q < d2) d2 = q; }
    const i = (y * n + x) * 4; d[i] = 128 + gx * 9; d[i + 1] = 128 + gy * 9; d[i + 2] = Math.max(0, Math.min(255, 128 + h * 26)); d[i + 3] = 255 * Math.max(0, 1 - (Math.sqrt(d2) - Math.sqrt(d1)) / 9);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
