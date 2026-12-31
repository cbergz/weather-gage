import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** Cloudflare does not compress .glb files on the way out, so the build does: 24 MB of models becomes about 7. */
const packModels = (): Plugin => ({
  name: 'pack-models', apply: 'build', applyToEnvironment: (env) => env.name === 'client',
  async writeBundle(out) { const dir = join(out.dir!, 'models'); for (const f of await readdir(dir)) if (f.endsWith('.glb')) { await writeFile(join(dir, f + '.gz'), gzipSync(await readFile(join(dir, f)), { level: 9 })); await rm(join(dir, f)); } },
});

// the Cloudflare plugin runs worker/index.ts beside the game, in dev and preview alike
export default defineConfig({ plugins: [cloudflare(), packModels()], server: { port: 5180 }, build: { target: 'es2023', chunkSizeWarningLimit: 1500 } });
