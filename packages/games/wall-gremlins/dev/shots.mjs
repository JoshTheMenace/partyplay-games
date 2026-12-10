// Stills of the look page for judging the art. Run the look page first (see vite.config.mjs), then:
//   node packages/games/wall-gremlins/dev/shots.mjs <out dir> [house] [port]
// Each line of SHOTS is [name, query] or [name, query, script run in the page before the still].
import { mkdirSync } from 'node:fs';
import { launch } from '../../../party-xr/tools/room.mjs';
const [out = 'output/xr-prototypes/wall-gremlins/look', only, port = '4410'] = process.argv.slice(2);
const SHOTS = {
  crookback: [['cutaway', 'view=cutaway'], ['foyer', 'at=f0&yaw=20'], ['gallery', 'at=g0&yaw=30'], ['library', 'at=l0&yaw=-70'], ['rotunda', 'at=rw&yaw=90'], ['boiler', 'at=b0&yaw=200'], ['gap', 'at=w0&yaw=90'], ['attic', 'at=a0&yaw=40']],
  playhouse: [['cutaway', 'view=cutaway'], ['box', 'at=b0&yaw=40'], ['green', 'at=g0&yaw=20'], ['backstage', 'at=k0&yaw=90'], ['backstage-far', 'at=k2&yaw=100'], ['stalls', 'at=s0&yaw=60'], ['stalls-arch', 'at=s1&yaw=95'], ['stage', 'at=tw&yaw=90'], ['stage-back', 'at=te&yaw=-90'], ['cellar', 'at=c0&yaw=110'], ['dock', 'at=d0&yaw=180'], ['dock-door', 'at=d2&yaw=180']],
};
mkdirSync(out, { recursive: true });
const browser = await launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', error => console.log('page error:', error.message)); page.on('console', message => { if (message.type() === 'error') console.log('console:', message.text()); });
for (const [house, shots] of Object.entries(SHOTS)) if (!only || only === house) for (const [name, query, script] of shots) {
  await page.goto(`http://127.0.0.1:${port}/?house=${house}&${query}`); await page.waitForFunction(() => window.__look, null, { timeout: 60000 });
  if (script) await page.evaluate(script); await page.waitForTimeout(1500);
  console.log(house, name, JSON.stringify(await page.evaluate(() => window.__look.info()))); await page.screenshot({ path: `${out}/${house}-${name}.png` });
}
await browser.close();
