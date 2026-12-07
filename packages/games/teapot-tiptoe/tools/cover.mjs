/**
 * Takes the catalogue cover from the dev sandbox's cover page (dev/cover.tsx: the game draws its own cover). From the platform root,
 * with the sandbox running (see dev/vite.config.mjs):
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/teapot-tiptoe/tools/cover.mjs [port] [query]
 * Drawn at twice the size and scaled down (ImageMagick) for clean edges; written to public/games/teapot-tiptoe/cover.png.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { launch } from '../../../party-xr/tools/room.mjs';

const [port = '4425', query = ''] = process.argv.slice(2), out = 'public/games/teapot-tiptoe';
const browser = await launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage(); page.on('pageerror', error => console.error(error.message));
  await page.goto(`http://127.0.0.1:${port}/cover.html?${query}`); await page.waitForFunction(() => window.__coverReady, null, { timeout: 180000 });
  mkdirSync(out, { recursive: true }); await page.screenshot({ path: `${out}/cover@2x.png` });
  const made = spawnSync('convert', [`${out}/cover@2x.png`, '-resize', '1280x800', '-strip', `${out}/cover.png`], { stdio: 'inherit' }); spawnSync('rm', [`${out}/cover@2x.png`]);
  console.log(made.status ? 'convert failed' : `wrote ${out}/cover.png`);
} finally { await browser.close(); }
