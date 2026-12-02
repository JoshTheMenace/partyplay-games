/**
 * Browser helpers for driving a real Duck Duck Splat room: one TV page, one stand-in headset page and phone pages, all in
 * headless Chromium. Shared by the QA flow (qa-flow.mjs) and the demo recorder (record-demo.mjs). Dev only.
 *
 * Playwright is not a project dependency: PLAYWRIGHT_CORE names a directory that contains `playwright-core`
 * (on the dev box: ~/.local/opt/pw/node_modules).
 */
import { createRequire } from 'node:module';

export const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
export function playwright() {
  if (!process.env.PLAYWRIGHT_CORE) throw new Error('Set PLAYWRIGHT_CORE to the directory that contains playwright-core.');
  return createRequire(`${process.env.PLAYWRIGHT_CORE}/`)('playwright-core');
}
export const sleep = ms => new Promise(done => setTimeout(done, ms));
export const click = (page, name) => page.getByRole('button', { name, exact: true }).first().click();
export async function openPage(browser, { viewport = { width: 1280, height: 720 }, mobile = false, init } = {}) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  if (init) await context.addInitScript(init);
  const page = await context.newPage(); page.setDefaultTimeout(60000); page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') page.errors.push(message.text()); });
  return page;
}
/** The TV: make a room with this game selected and return its code. */
export async function host(page, base) {
  await page.goto(`${base}/?game=duck-duck-splat`); await click(page, 'Add to library'); await click(page, 'Play on this screen');
  await page.locator('.pxr-lobby').waitFor();
  return (await page.locator('.kp-code').first().textContent()).trim();
}
export async function join(page, base, code, name) {
  await page.goto(`${base}/?join=${code}`); await page.getByLabel('Your name').fill(name); await click(page, 'Join the room');
  await page.locator('.pxr-lobby-seat').waitFor();
}
export const readyPhone = page => click(page, 'I’m on a phone · Ready');
export async function claimStandIn(page) { await page.locator('.pxr-more summary').click(); await click(page, 'Stand-in headset (no XR)'); }
/** The public view a page last received, read from what it shows. Phones and the TV expose the phase on their root. */
export const phaseOf = page => page.evaluate(() => document.querySelector('[data-phase]')?.getAttribute('data-phase') ?? null);
export async function waitPhase(page, phase, timeout = 120000) { await page.waitForFunction(wanted => document.querySelector('[data-phase]')?.getAttribute('data-phase') === wanted, phase, { timeout }); }

/** Drive the stand-in headset: `standIn(page, 'lean', x, y, z)`, `'look'`, `'aim'`, `'tap'`. */
export const standIn = (page, method, ...args) => page.evaluate(([name, values]) => window.__partyXrStandIn?.[name](...values), [method, args]);
/**
 * Give the stand-in a scripted head: a list of `[atMs, x, y, z]` keys (metres, relative to the moment this is called),
 * eased between keys inside the page at display rate, so the head really moves between Playwright calls.
 */
export const headPath = (page, keys) => page.evaluate(path => {
  cancelAnimationFrame(window.__ddsHead); const began = performance.now(), ease = t => t * t * (3 - 2 * t);
  const step = () => {
    const api = window.__partyXrStandIn, t = performance.now() - began; if (!api) return;
    let i = path.findIndex(key => key[0] > t); if (i < 0) { const last = path.at(-1); api.lean(last[1], last[2], last[3]); return; }
    const b = path[i], a = path[i - 1] ?? [0, ...api.position], k = ease(Math.max(0, Math.min(1, (t - a[0]) / Math.max(1, b[0] - a[0]))));
    api.lean(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k); window.__ddsHead = requestAnimationFrame(step);
  };
  step();
}, keys);

/** Where the wearer's head is now (stage frame, metres), as the TV last drew it; null before the glasses are on. */
export const headOnTv = tv => tv.evaluate(() => window.__partyXrMirror?.pose?.head.p ?? null);
/** A world point as `(u, v)` on this phone's aim window: where to aim to hit it. */
export async function aimAt(phone, point) {
  const angle = Number(await phone.locator('.dds-sling canvas').getAttribute('data-angle')) * Math.PI / 180;
  return [-Math.cos(angle) * point[0] - Math.sin(angle) * point[2], point[1]];
}
/**
 * Pull a phone's slingshot back by touch: press, drag back and sideways, and hold. `u` (metres, the thrower's right) and `v`
 * (height) are where it should land; the drag is worked out from the canvas the same way the phone does. Returns `release`.
 */
export async function pull(page, u, v, { steps = 8, stepMs = 25 } = {}) {
  const canvas = page.locator('.dds-sling canvas'), box = await canvas.boundingBox(), reach = Number(await canvas.getAttribute('data-reach'));
  if (!box || !reach) throw new Error('No slingshot on this page.');
  const side = Math.max(-1, Math.min(1, -u / .7)), back = Math.max(.12, Math.min(1, (v - .8) / 1.3)), landscape = box.width > box.height * 1.15;
  // Start high enough in the sling zone that a full pull stays on the screen.
  const x0 = landscape ? box.x + box.width * .8 : box.x + box.width / 2, y0 = Math.min(box.y + box.height - reach - 6, landscape ? box.y + box.height * .2 : box.y + box.height * .66);
  const client = await page.context().newCDPSession(page), touch = (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', x0, y0);
  for (let i = 1; i <= steps; i++) { await touch('touchMove', x0 + side * reach * i / steps, y0 + back * reach * i / steps); await sleep(stepMs); }
  return { async release() { await touch('touchEnd'); await client.detach(); } };
}
/** A whole throw by touch. */
export async function sling(page, u, v, { holdMs = 300 } = {}) { const held = await pull(page, u, v); await sleep(holdMs); await held.release(); }
