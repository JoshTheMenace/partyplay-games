/**
 * Renders the catalogue cover from tools/cover.html (an SVG page drawn by code: the demo's parachute in the game's own ink
 * colours, the plate the TV puts under a drawing, the guess feed). No third-party art; the title face is the platform's.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/thin-air/tools/cover.mjs     # from the platform root
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = createRequire(resolve(process.env.PLAYWRIGHT_CORE ?? 'node_modules') + '/')('playwright-core');
const work = mkdtempSync(resolve(tmpdir(), 'thin-air-cover-')), out = resolve('public/games/thin-air/cover.webp');
writeFileSync(`${work}/cover.html`, readFileSync(fileURLToPath(new URL('./cover.html', import.meta.url)), 'utf8').replace('__FONT__', pathToFileURL(resolve('public/fonts/LilitaOne-Regular.ttf')).href));
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(pathToFileURL(`${work}/cover.html`).href); await page.waitForFunction(() => document.title === 'ready'); await page.waitForTimeout(300);
await page.screenshot({ path: `${work}/cover.png` }); await browser.close();
if (spawnSync('convert', [`${work}/cover.png`, '-quality', '90', out], { stdio: 'inherit' }).status !== 0) throw new Error('ImageMagick could not write the cover.');
rmSync(work, { recursive: true, force: true }); console.log('wrote', out);
