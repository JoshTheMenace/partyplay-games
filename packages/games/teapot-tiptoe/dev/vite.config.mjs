// Dev-only sandbox (not part of the platform build). From the platform root:
//   npx vite --config packages/games/teapot-tiptoe/dev/vite.config.mjs --port 4425 --host 127.0.0.1
// then open http://127.0.0.1:4425/?view=headset (or tv, phone); see sandbox.tsx for the query.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)));
export default defineConfig({ root, publicDir: resolve(process.cwd(), 'public'), server: { fs: { strict: false } } });
