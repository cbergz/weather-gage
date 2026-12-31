import { groundHeight, OPEN_SEA_HEIGHT, TERRAIN } from '../../shared/terrain.ts';

/** The chart and water textures cover mostly open sea. Visit only pixels
 * overlapping an island's height map, sampling the same ground as the game. */
function coast(n: number, span: number, put: (index: number, x: number, y: number) => void) {
  const pixel = (v: number) => (v / span + .5) * n;
  for (const i of TERRAIN) {
    const left = Math.max(0, Math.floor(pixel(i.x - i.size / 2)));
    const right = Math.min(n, Math.ceil(pixel(i.x + i.size / 2)));
    const top = Math.max(0, Math.floor(pixel(i.z - i.size / 2)));
    const bottom = Math.min(n, Math.ceil(pixel(i.z + i.size / 2)));
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) put(y * n + x, x, y);
    }
  }
}

export function chartHeights(n: number, span: number) {
  const heights = new Float32Array(n * n).fill(OPEN_SEA_HEIGHT);
  coast(n, span, (k, x, y) => {
    heights[k] = groundHeight((x / n - .5) * span, (y / n - .5) * span);
  });
  return heights;
}

/** Keep the highest of four samples so the foam follows even narrow beaches. */
export function seaHeights(n: number, span: number, encode: (height: number) => number) {
  const heights = new Uint16Array(n * n).fill(encode(OPEN_SEA_HEIGHT));
  coast(n, span, (k, x, y) => {
    const a = ((x + .25) / n - .5) * span, b = ((x + .75) / n - .5) * span;
    const c = ((y + .25) / n - .5) * span, d = ((y + .75) / n - .5) * span;
    heights[k] = encode(Math.max(groundHeight(a, c), groundHeight(a, d), groundHeight(b, c), groundHeight(b, d)));
  });
  return heights;
}
