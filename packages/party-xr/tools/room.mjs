/**
 * Browser helpers for XR rooms, shared by the QA flow, the emulated-WebXR check and the demo recorder.
 * Run from the platform root. Playwright is not a project dependency: point PLAYWRIGHT_CORE at a directory that contains
 * `playwright-core` (on the dev box: ~/.local/opt/pw/node_modules).
 */
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';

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
// CPU-only Linux hosts can opt into Mesa's Vulkan driver. Keep the same WebGL and 2D canvas settings.
export const launch = (options = {}) => playwright().chromium.launch({
  headless: true,
  args: process.env.XR_RENDERER === 'vulkan' ? [
    '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', ...GL_ARGS.filter(flag => !flag.includes('swiftshader')),
  ] : GL_ARGS,
  ...options,
});
const stills = new WeakMap();
/** Save the composited viewport without waiting for layout/font changes or paying for PNG compression on a timed turn.
 * The caller waits for the state it wants to see. Independent actions can continue while the viewport is copied. */
export async function captureStill(page, path) {
  if (!stills.has(page)) stills.set(page, page.context().newCDPSession(page));
  const cdp = await stills.get(page);
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
  await writeFile(path, Buffer.from(shot.data, 'base64'));
}
export const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click();
export const sleep = ms => new Promise(done => setTimeout(done, ms));

/** Freeze a room in the lobby. Set the server time first so pings fired by pauseAt see the same instant. */
export async function freezeRoom(pages, setTime) {
  await Promise.all(pages.map(page => page.evaluate(() => { window.__partyDemoFrozen = true; })));
  for (let lead = 500; ; lead *= 3) {
    const instant = Date.now() + lead;
    setTime(instant);
    try {
      await Promise.all(pages.map(page => page.clock.pauseAt(instant)));
      return;
    } catch (error) {
      if (lead > 5000 || !/past/i.test(error.message)) throw error;
    }
  }
}

/** A page in its own context. `errors` collects page errors and console errors. */
export async function openPage(browser, { viewport = { width: 1280, height: 720 }, mobile = false, https = false, init, quality = 'low' } = {}) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, ignoreHTTPSErrors: https });
  // Software WebGL is slow: scenes that honour the shell's graphics preference drop antialiasing here. Pass quality: 'balanced' to see the default.
  await context.addInitScript(`try { localStorage.setItem('party.sceneQuality', ${JSON.stringify(quality)}); } catch {}`);
  if (init) await context.addInitScript(init);
  const page = await context.newPage(); page.setDefaultTimeout(120000); page.errors = [];
  if (process.env.XR_OUT) {
    const { collectRoomStats } = await import('./room-stats.mjs');
    await collectRoomStats(page, process.env.XR_OUT, { viewport, mobile, quality });
  }
  page.drops = [];
  page.on('websocket', socket => socket.on('close', () => { if (!page.isClosed()) page.drops.push(new URL(socket.url()).pathname); }));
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
  const collapsed = page.locator('.pxr-more:not([open]) summary');
  if (await collapsed.count()) await collapsed.click();
  await click(page, standIn ? 'Stand-in headset (no XR)' : 'XR glasses');
}
/** Drive the stand-in headset on a page: `standIn(page, 'look', yaw, pitch)`, `'aim'`, `'tap'`, `'press'`, `'release'`, `'lean'`. */
export const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);

/** Find a touch target synchronously while a stepped page's animation frames are paused. */
export const rect = (page, target) => page.evaluate(wanted => {
  const found = typeof wanted === 'string' ? [...document.querySelectorAll('button, [role=button], summary, a')].find(node => node.textContent.trim().startsWith(wanted) && node.getClientRects().length) : document.querySelector(wanted.selector);
  if (!found) return null;
  let box = found.getBoundingClientRect();
  if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) {
    found.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    box = found.getBoundingClientRect();
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height, left: box.x, top: box.y };
}, target);
