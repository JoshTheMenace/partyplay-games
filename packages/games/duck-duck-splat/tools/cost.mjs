/**
 * What the game costs to draw, counted at the WebGL calls themselves: draw calls and triangles a frame for the glasses' view
 * (one eye, as the stand-in draws it; real glasses draw the same list once per eye) and for the TV, in every kitchen, with a
 * small room and a full house, twice in the frenzy and with the big one in the air. Frame rate here means nothing (this machine
 * renders in software); calls and triangles are what carries over to a headset.
 *
 * Needs the sandbox built and served (see README "Develop"), then from the platform root:
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/duck-duck-splat/tools/cost.mjs [--base http://127.0.0.1:4439]
 */
import { launch, openPage } from '../../../party-xr/tools/room.mjs';

const at = process.argv.indexOf('--base'), base = at < 0 ? 'http://127.0.0.1:4439' : process.argv[at + 1];
const INIT = `window.__cost = { calls: 0, triangles: 0, frames: 0 }; (() => { const cost = window.__cost;
  for (const GL of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) for (const name of GL ? ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] : []) { const draw = GL.prototype[name], arrays = name.startsWith('drawArrays'); GL.prototype[name] = function (mode, a, b, c, d) { cost.calls++; if (mode === 4) cost.triangles += (arrays ? b : a) / 3 * (name.endsWith('Instanced') ? arrays ? c : d : 1); return draw.apply(this, arguments); }; }
  const tick = () => { cost.frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); })();`;
const browser = await launch(), rows = [];
try {
  // Three moments of a turn: early and late in the frenzy (a wearer who stands still, so the view is as creamed as it gets), and the big one in the air.
  for (const role of ['headset', 'tv']) for (const kitchen of ['bakery', 'noodle', 'parlour']) for (const people of [2, 32]) for (const [stage, t] of [['frenzy', 7], ['frenzy', 16], ['cake', 1.5]]) {
    if (role === 'tv' && (stage === 'cake' || kitchen !== 'bakery' && people === 2)) continue;
    const page = await openPage(browser, { viewport: role === 'tv' ? { width: 1280, height: 720 } : { width: 960, height: 540 }, init: INIT, quality: 'balanced' });
    await page.goto(`${base}/?role=${role}&people=${people}&kitchen=${kitchen}&length=full&wearers=4&head=still&phase=live&stage=${stage}&t=${t}&hold=1&quiet=1`, { waitUntil: 'load' });
    await page.waitForSelector('main[data-ready]', { timeout: 120000 }); await page.waitForTimeout(2500);
    // Twenty frames of a held moment: the scene is the same in each, so the mean is the frame.
    const from = await page.evaluate(() => ({ ...window.__cost })); await page.waitForFunction(start => window.__cost.frames >= start + 20, from.frames, { timeout: 120000 });
    const to = await page.evaluate(() => ({ ...window.__cost, state: window.__dds?.view ? `${window.__dds.view.shots.length} in the air, ${window.__dds.view.cream.length / 7} blobs, ${window.__dds.view.base.line.length} at the counter` : '' })), frames = to.frames - from.frames;
    rows.push({ role, kitchen, people, stage, calls: Math.round((to.calls - from.calls) / frames), triangles: Math.round((to.triangles - from.triangles) / frames), state: to.state, errors: page.errors.length });
    console.log(`${role.padEnd(8)} ${kitchen.padEnd(8)} ${String(people).padStart(2)} people  ${stage.padEnd(7)} ${String(rows.at(-1).calls).padStart(4)} draw calls  ${String(rows.at(-1).triangles).padStart(7)} triangles   (${to.state})${page.errors.length ? `  ERRORS: ${page.errors[0]}` : ''}`);
    if (page.errors.length || !to.state || !rows.at(-1).triangles) throw new Error(page.errors[0] || `${role} ${kitchen} ${people} ${stage} did not render`);
    await page.close();
  }
  const eye = rows.filter(row => row.role === 'headset'), worst = (key) => Math.max(...eye.map(row => row[key]));
  console.log(`\nOne eye at worst: ${worst('calls')} draw calls, ${worst('triangles')} triangles. Two eyes: ${worst('calls') * 2} draw calls, ${worst('triangles') * 2} triangles a frame.`);
} finally { await browser.close(); }
