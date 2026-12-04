// Dev-only look page (not part of the platform build): the house on its own, with a free camera, for judging the art.
// Run from the platform root:
//   npx vite --config packages/games/wall-gremlins/dev/vite.config.mjs --host 127.0.0.1 --port 4410
// then open http://127.0.0.1:4410/?at=f0&yaw=0 (see look.ts for the query options).
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
const here = realpathSync(fileURLToPath(new URL('.', import.meta.url)));
export default defineConfig({ root: here, publicDir: resolve(process.cwd(), 'public'), cacheDir: resolve(process.cwd(), 'node_modules/.vite-wall-gremlins'), server: { fs: { strict: false } } });
