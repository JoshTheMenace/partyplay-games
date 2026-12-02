// Dev-only sandbox (not part of the platform build). From the platform root:
//   npx vite --config packages/games/teapot-tiptoe/dev/vite.config.mjs --port 4425 --host 127.0.0.1
// then open http://127.0.0.1:4425/?view=headset (or tv, phone); see sandbox.tsx for the query. /demo.html is the recorder's stage.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)));
// A build (for the recorder: a static stage that no file edit can reload) copies no public files; the fonts are copied beside it.
export default defineConfig(({ command }) => ({ root, publicDir: command === 'build' ? false : resolve(process.cwd(), 'public'), server: { fs: { strict: false } }, build: { rollupOptions: { input: [resolve(root, 'index.html'), resolve(root, 'demo.html')] } } }));
