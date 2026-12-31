// What Cloudflare needs to know: one Worker, the built game as static files, and one GameRoom per invite code.
import { bindings, defineConfig, exports } from 'cf/config';
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' };

/** Turn on to relay voice for players behind strict firewalls. Needs a Cloudflare TURN key: see README. */
const VOICE_RELAY = false;

export default defineConfig({
  worker: {
    name: 'weather-gage',
    compatibilityDate: '2026-12-01',
    entrypoint,
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
    exports: { GameRoom: exports.durableObject({ storage: 'sqlite' }) },
    env: VOICE_RELAY ? { TURN_KEY_ID: bindings.secret(), TURN_KEY_API_TOKEN: bindings.secret() } : {},
  },
});
