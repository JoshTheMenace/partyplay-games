// Dev-only sandbox (not part of the platform build): the real rules, computer throwers and every screen in one page, no room server.
// From the platform root:
//   npx vite --config packages/games/duck-duck-splat/dev/vite.config.mjs --host 127.0.0.1 --port 4439
// then open http://127.0.0.1:4439/?role=tv   (see sandbox.tsx for the parameters)
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { existsSync, realpathSync } from 'node:fs';
const here = realpathSync(fileURLToPath(new URL('.', import.meta.url))), path = relative => fileURLToPath(new URL(relative, import.meta.url));
// Inside the platform checkout its public folder carries the shell fonts. DDS_PUBLIC names a smaller folder for a static build.
const assets = process.env.DDS_PUBLIC ?? (existsSync(path('../../../../../public/fonts')) ? path('../../../../../public') : path('../../../../public'));
// For screenshots, build it (`vite build --outDir <dir>`) and serve the folder: a dev server reloads the page whenever
// somebody edits a shared package. The demo video and the QA runs use a real room instead (see tools/).
export default defineConfig({ root: here, publicDir: assets, server: { fs: { strict: false } } });
