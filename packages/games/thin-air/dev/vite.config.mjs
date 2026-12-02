// Dev-only sandbox (not part of the platform build). Run from the platform root, which supplies the shell's fonts:
//   npx vite --config packages/games/thin-air/dev/vite.config.mjs --host 127.0.0.1 --port 4440
// then open http://127.0.0.1:4440/?people=2 (see sandbox.tsx for the query options).
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
const here = realpathSync(fileURLToPath(new URL('.', import.meta.url)));
export default defineConfig({ root: here, publicDir: resolve(process.cwd(), 'public'), cacheDir: resolve(process.cwd(), 'node_modules/.vite-thin-air'), server: { fs: { strict: false } } });
