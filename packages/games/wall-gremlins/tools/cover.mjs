/**
 * The catalogue cover, photographed from the game itself: a real room is opened on the stepped stage, the glasses are left
 * on the sofa so the TV shows the whole house cut open with its gremlins at their vents, everything but the picture is
 * hidden, and the frame is set under the title (tools/cover.html, in the platform's own display face). No third-party art.
 *
 *   npm run build:isolated -- wall-gremlins
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/wall-gremlins/tools/cover.mjs [--build wall-gremlins] [--port 4415] [--compose]
 *
 * The photograph is kept in output/xr-prototypes/wall-gremlins/cover-house.png; --compose lays it out again without a room.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { launch } from '../../../party-xr/tools/room.mjs';
import { readView } from './driver.mjs';
import { openStage } from './stage.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string', default: 'wall-gremlins' }, port: { type: 'string', default: '4415' }, compose: { type: 'boolean', default: false } } });
const work = mkdtempSync(resolve(tmpdir(), 'wall-gremlins-cover-')), out = resolve('public/games/wall-gremlins/cover.webp'), photo = resolve('output/xr-prototypes/wall-gremlins/cover-house.png');
if (!args.compose) {
const ctx = await openStage({ build: args.build, port: args.port, people: [], quality: 'balanced', async lobby({ tv }) { await tv.setViewportSize({ width: 1920, height: 1200 }); } });
try {
  const { tv, headset } = ctx; await ctx.tap(tv, 'Start game');
  // The glasses must be on to load; the moment the evening exists they come off, and the TV is left with the house.
  for (let i = 0; i < 900 && !(await readView(tv))?.turn; i++) await ctx.skip(.1, { every: 1 });
  await ctx.hidden(headset, true);
  // The cutaway eases out to the whole house; then only the picture is left on the page.
  await ctx.skip(6, { every: 2 });
  for (let i = 0; i < 300 && !await tv.evaluate(() => !!document.querySelector('canvas')); i++) await ctx.skip(.2, { every: 1 });
  const box = await tv.evaluate(() => { const canvas = document.querySelector('.kp-scene-surface canvas') ?? document.querySelector('canvas'); for (const item of document.querySelectorAll('body *')) if (item !== canvas && !item.contains(canvas)) item.style.visibility = 'hidden'; const at = canvas.getBoundingClientRect(); return { x: at.x, y: at.y, width: at.width, height: at.height }; });
  await ctx.skip(.3, { every: 1 }); await tv.screenshot({ path: photo, clip: box });
} finally { await ctx.close(); }
}
writeFileSync(`${work}/cover.html`, readFileSync(fileURLToPath(new URL('./cover.html', import.meta.url)), 'utf8').replace('__FONT__', pathToFileURL(resolve('public/fonts/LilitaOne-Regular.ttf')).href).replaceAll('__HOUSE__', pathToFileURL(photo).href));
const browser = await launch(), page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(pathToFileURL(`${work}/cover.html`).href); await page.waitForFunction(() => document.title === 'ready'); await page.waitForTimeout(300); await page.screenshot({ path: `${work}/cover.png` }); await browser.close();
if (spawnSync('convert', [`${work}/cover.png`, '-quality', '88', out], { stdio: 'inherit' }).status !== 0) throw new Error('ImageMagick could not write the cover.');
rmSync(work, { recursive: true, force: true }); console.log('wrote', out); process.exit(0);
