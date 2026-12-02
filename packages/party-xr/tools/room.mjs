/**
 * Browser helpers for XR rooms, shared by the QA flow, the emulated-WebXR check and the demo recorder.
 * Run from the platform root. Playwright is not a project dependency: point PLAYWRIGHT_CORE at a directory that contains
 * `playwright-core` (on the dev box: ~/.local/opt/pw/node_modules).
 */
import { createRequire } from 'node:module';

/**
 * Headless Chromium with software WebGL. The last two flags matter on a box with no GPU: without them Chrome also draws
 * 2D canvases and page content through the software GPU, compiling a shader for every new kind of shape on the CPU. A page
 * that shows a 2D map or a busy HUD for the first time then freezes for up to a minute and the room server drops it.
 */
export const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-gpu-rasterization', '--disable-accelerated-2d-canvas'];
export function playwright() {
  if (!process.env.PLAYWRIGHT_CORE) throw new Error('Set PLAYWRIGHT_CORE to the directory that contains playwright-core.');
  return createRequire(`${process.env.PLAYWRIGHT_CORE}/`)('playwright-core');
}
export const launch = (options = {}) => playwright().chromium.launch({ headless: true, args: GL_ARGS, ...options });
export const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click();
export const sleep = ms => new Promise(done => setTimeout(done, ms));

/** A page in its own context. `errors` collects page errors and console errors. */
export async function openPage(browser, { viewport = { width: 1280, height: 720 }, mobile = false, https = false, init, quality = 'low' } = {}) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, ignoreHTTPSErrors: https });
  // Software WebGL is slow: scenes that honour the shell's graphics preference drop antialiasing here. Pass quality: 'balanced' to see the default.
  await context.addInitScript(`try { localStorage.setItem('party.sceneQuality', ${JSON.stringify(quality)}); } catch {}`);
  if (init) await context.addInitScript(init);
  const page = await context.newPage(); page.setDefaultTimeout(120000); page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') page.errors.push(message.text()); });
  return page;
}
/**
 * The TV: create a room and pick the game. A catalogued game opens from its page; a QA fixture (`viaPicker: 'XR Lab'`)
 * is reached through the room picker of another game. Returns the six-character room code.
 */
export async function hostGame(page, base, gameId, { viaPicker } = {}) {
  await page.goto(`${base}/?game=${viaPicker ? 'ichi' : gameId}`); await click(page, 'Add to library'); await click(page, 'Play on this screen');
  const code = (await page.locator('.kp-code').textContent()).trim();
  if (viaPicker) { await click(page, 'Back to picker'); await click(page, 'Confirm'); await page.getByText('What are we playing?').waitFor(); await click(page, `Play ${viaPicker}`); }
  await page.locator('.pxr-lobby').waitFor();
  return code;
}
/** Join a seat by room code and name; resolves once the XR lobby is on screen. */
export async function joinSeat(page, base, code, name) {
  await page.goto(`${base}/?join=${code}`); await page.getByLabel('Your name').fill(name); await click(page, 'Join the room');
  await page.locator('.pxr-lobby-seat').waitFor();
}
export const readyPhone = page => click(page, 'I’m on a phone · Ready');
/** Claim the headset seat as a stand-in (no XR) or as real glasses (the device must report immersive support). */
export async function claimHeadset(page, { standIn = true } = {}) {
  const suggested = page.getByRole('button', { name: 'These are the glasses', exact: true });
  if (!standIn && await suggested.count()) { await suggested.click(); return; }
  await page.locator('.pxr-more summary').click(); await click(page, standIn ? 'Stand-in headset (no XR)' : 'XR glasses');
}
/** Drive the stand-in headset on a page: `standIn(page, 'look', yaw, pitch)`, `'aim'`, `'tap'`, `'press'`, `'release'`, `'lean'`. */
export const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
