import { ISLANDS, WORLD_RADIUS } from '../../shared/content.ts';
import { groundHeight, islandById, TERRAIN } from '../../shared/terrain.ts';
import type { IslandId, ItemId, Mine, ShipState } from '../../shared/types.ts';

const R = 1250, N = 1000; let base: HTMLCanvasElement | undefined;
/** hand-inked chart of the real sea bed, drawn once */
export function chartBase() {
  if (base) return base; const c = (base = document.createElement('canvas')); c.width = c.height = N; const g = c.getContext('2d')!, d = g.createImageData(N, N), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = groundHeight((x / N - .5) * 2 * R, (y / N - .5) * 2 * R);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = H[i], hx = H[i + (x < N - 1 ? 1 : 0)], hy = H[i + (y < N - 1 ? N : 0)], n = (Math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1; let r = 226, q = 214, b = 180;
    if (h > 0) { const s = Math.max(-26, Math.min(26, (h - hx + h - hy) * 7)); r = 205 + s - h * .5; q = 184 + s - h * .55; b = 134 + s - h * .6; } else if (h > -3) { r = 196; q = 206; b = 184; } else if (h > -9) { r = 212; q = 211; b = 183; }
    if ((h > 0) !== (hx > 0) || (h > 0) !== (hy > 0)) { r = 60; q = 42; b = 28; } const k = i * 4; d.data[k] = r + n * 5; d.data[k + 1] = q + n * 5; d.data[k + 2] = b + n * 5; d.data[k + 3] = 255;
  }
  g.putImageData(d, 0, 0); g.strokeStyle = 'rgba(90,60,30,.16)'; g.lineWidth = 1; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; g.beginPath(); g.moveTo(N / 2, N / 2); g.lineTo(N / 2 + Math.cos(a) * N, N / 2 + Math.sin(a) * N); g.stroke(); }
  return c;
}
export interface ChartState { me: ShipState; captain?: { x: number; z: number; yaw: number }; ships: ShipState[]; mines: Mine[]; found: ItemId[]; wind: number; /** in a race: each crew's colour, and whether they carry treasure */ crew?: (q: ShipState) => { colour: string; loaded: boolean; who: string } | undefined; race?: boolean; /** ports that will take a treasure somebody has */ drops?: IslandId[]; adrift?: { x: number; z: number }[]; gold?: { x: number; z: number }[] }

export function drawChart(g: CanvasRenderingContext2D, size: number, s: ChartState, range: number, cx: number, cz: number, full: boolean) {
  const k = size / (range * 2), X = (x: number) => size / 2 + (x - cx) * k, Y = (z: number) => size / 2 + (z - cz) * k; g.save(); g.clearRect(0, 0, size, size);
  if (!full) { g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, 7); g.clip(); } g.fillStyle = '#e2d6b4'; g.fillRect(0, 0, size, size); g.drawImage(chartBase(), X(-R), Y(-R), 2 * R * k, 2 * R * k);
  g.strokeStyle = 'rgba(163,42,34,.5)'; g.setLineDash([6, 6]); g.lineWidth = 1.5; g.beginPath(); g.arc(X(0), Y(0), WORLD_RADIUS * k, 0, 7); g.stroke(); g.setLineDash([]);
  g.textAlign = 'center';
  for (const id of s.drops ?? []) { const d = islandById(id).dock; g.fillStyle = 'rgba(36,132,190,.2)'; g.strokeStyle = '#1d78b0'; g.lineWidth = full ? 3 : 2.5; g.beginPath(); g.arc(X(d[0]), Y(d[1]), 60 * k, 0, 7); g.fill(); g.stroke(); }
  for (const i of TERRAIN) {
    const d = ISLANDS[i.id], got = !d.item || s.found.includes(d.item), tx = X(i.treasure[0]), ty = Y(i.treasure[1]);
    if (!got) { const r = full ? 8 : 5; g.strokeStyle = '#a32a22'; g.lineWidth = full ? 4 : 3; g.beginPath(); g.moveTo(tx - r, ty - r); g.lineTo(tx + r, ty + r); g.moveTo(tx + r, ty - r); g.lineTo(tx - r, ty + r); g.stroke(); }
    // The interaction point is out at the pier, often over 100 m from the island centre.
    const px = X(i.dock[0]), py = Y(i.dock[1]), r = full ? 4 : 3;
    g.fillStyle = '#1f5f86'; g.strokeStyle = '#fff4de'; g.lineWidth = 1.5;
    g.fillRect(px - r, py - r, 2 * r, 2 * r);
    g.strokeRect(px - r, py - r, 2 * r, 2 * r);
    if (d.port) { const r = full ? 9 : 7, x = X(i.x), y = Y(i.z); g.strokeStyle = '#f6ecd0'; for (const w of [full ? 6 : 5, full ? 2.6 : 2.2]) { g.lineWidth = w; g.beginPath(); g.arc(x, y - r * .8, r * .25, 0, 7); g.moveTo(x, y - r * .55); g.lineTo(x, y + r); g.moveTo(x - r * .55, y - r * .2); g.lineTo(x + r * .55, y - r * .2); g.moveTo(x - r * .9, y + r * .25); g.quadraticCurveTo(x - r * .6, y + r, x, y + r); g.quadraticCurveTo(x + r * .6, y + r, x + r * .9, y + r * .25); g.stroke(); g.strokeStyle = i.id === 'meridian' ? '#a32a22' : '#1f5f86'; } }
    if (full) { g.fillStyle = '#3a2718'; g.font = '19px "IM Fell English SC", serif'; g.fillText(d.name, X(i.x), Y(i.z + i.size * .5) + 6); g.font = 'italic 13px "IM Fell English", serif'; g.fillText(!d.item ? (i.id === 'meridian' ? 'home harbour' : 'refitting port') : got ? (s.race ? '' : 'plundered') : 'treasure', X(i.x), Y(i.z + i.size * .5) + 22); }
  }
  const boat = (x: number, z: number, a: number, c: string, r: number) => { g.save(); g.translate(X(x), Y(z)); g.rotate(a); g.fillStyle = c; g.strokeStyle = 'rgba(250,240,215,.9)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -r * 1.5); g.quadraticCurveTo(r * .9, -r * .2, r * .55, r); g.lineTo(-r * .55, r); g.quadraticCurveTo(-r * .9, -r * .2, 0, -r * 1.5); g.fill(); g.stroke(); g.restore(); };
  for (const q of s.ships) if (q.id !== s.me.id && !q.sinking) { const c = s.crew?.(q); if (c?.loaded) { g.strokeStyle = '#d9992b'; g.lineWidth = 3; g.beginPath(); g.arc(X(q.x), Y(q.z), full ? 14 : 11, 0, 7); g.stroke(); } boat(q.x, q.z, q.heading, c?.colour ?? (q.role === 'boss' ? '#1c8f78' : s.race ? '#6a604e' : q.role === 'merchant' ? '#2c6b52' : '#a32a22'), c ? (full ? 10 : 7.5) : s.race && q.role !== 'boss' ? 4.6 : full ? 6 : 5); if (c && full) { g.font = '700 15px "Alegreya Sans", sans-serif'; g.lineWidth = 4; g.strokeStyle = '#f0e6c8'; g.strokeText(c.who, X(q.x), Y(q.z) + 30); g.fillStyle = '#2c1d12'; g.fillText(c.who, X(q.x), Y(q.z) + 30); } }
  for (const c of s.gold ?? []) { g.fillStyle = '#f2b632'; g.strokeStyle = '#5a3d12'; g.lineWidth = 1.2; g.beginPath(); g.arc(X(c.x), Y(c.z), full ? 3 : 3.6, 0, 7); g.fill(); g.stroke(); }
  for (const c of s.adrift ?? []) { g.fillStyle = '#d9992b'; g.strokeStyle = '#3a2718'; g.lineWidth = 1.5; g.beginPath(); g.rect(X(c.x) - 5, Y(c.z) - 5, 10, 10); g.fill(); g.stroke(); }
  g.fillStyle = '#222'; for (const m of s.mines) { g.beginPath(); g.arc(X(m.x), Y(m.z), 2.5, 0, 7); g.fill(); }
  boat(s.me.x, s.me.z, s.me.heading, '#17324a', full ? 10 : 8);
  if (s.captain) {
    g.save();
    g.translate(X(s.captain.x), Y(s.captain.z));
    g.rotate(s.captain.yaw);
    g.fillStyle = '#08776f'; g.strokeStyle = '#fffae9'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 4); g.lineTo(-7, 7); g.closePath();
    g.fill(); g.stroke(); g.restore();
  }
  if (full) {
    // Wind.from is the bearing it comes *from*. The arrow flies downwind.
    g.save(); g.translate(59, 55); g.fillStyle = '#1c5866'; g.strokeStyle = '#1c5866'; g.lineWidth = 1.5;
    g.font = '18px "IM Fell English SC", serif'; g.fillText('Wind', 0, 50);
    g.beginPath(); g.arc(0, 0, 28, 0, 2 * Math.PI); g.stroke();
    g.rotate(s.wind + Math.PI);
    g.beginPath(); g.moveTo(0, -24); g.lineTo(9, 17); g.lineTo(0, 10); g.lineTo(-9, 17); g.closePath(); g.fill();
    g.restore();
  }
  g.restore();
}
