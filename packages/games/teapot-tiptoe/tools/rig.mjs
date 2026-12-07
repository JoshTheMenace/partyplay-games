/**
 * What the acceptance flow and the demo recorder stand on. The method is the shared recorder's
 * (packages/party-xr/tools/record-demo.mjs): the real party server runs in this process on a clock the script owns, and every
 * page has Playwright's clock and a queue for its animation frames. Until `freeze()` all of it runs in real time; after it,
 * `step(ms)` moves every clock on together and lets the chosen pages draw. Game time is then exact however busy the machine
 * is: software WebGL draws one to eight frames a second here, and a real-time run of a 30 Hz game starves.
 * After the freeze nothing may wait on an animation frame, which rules out Playwright's own clicks and waits: use `tap`
 * (driver.mjs), `shot` and loops that `step`.
 * The room server paces its snapshots and its heartbeat by `performance.now()`, not by the clock it is handed: left alone it
 * sends thirty snapshots a real second of a game that is standing still, and pages that draw a frame or two a second here fall
 * behind until it drops them as too slow (seen as "Connection lost" on a phone in the middle of a take). So from the freeze
 * on, this process's `performance.now()` follows the stepped clock too: one snapshot a 1/30 s step, a heartbeat every five
 * game seconds. Playwright measures its own timeouts with it, so those run in game time as well.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, openPage, sleep } from '../../../party-xr/tools/room.mjs';

// Pages log their sound effects (for the demo's soundtrack) and every socket that closes under them (a run must say if a seat
// dropped and rejoined), and their animation frames belong to the rig: one batch a step. A page can be taken off the network
// (`offline(page, true)`): its sockets close under it and new ones go nowhere until it is put back.
// Every WebGL draw call is counted with its triangles, and the script time of each frame is measured on the real clock (taken
// before the stepped one is installed): `cost(page)` reads the averages a frame since it was last asked.
const INIT = `window.__partyXrSfxLog = []; window.__partyDrops = []; window.__partySockets = []; window.__partyCost = { frames: 0, calls: 0, triangles: 0, ms: 0 }; (() => { let next = 1, queue = new Map();
  const real = performance.now.bind(performance), cost = window.__partyCost;
  for (const GL of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) for (const name of GL ? ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] : []) { const draw = GL.prototype[name], arrays = name.startsWith('drawArrays'); if (draw) GL.prototype[name] = function (mode, a, b, c, d) { cost.calls++; if (mode === 4) cost.triangles += (arrays ? b : a) / 3 * (name.endsWith('Instanced') ? arrays ? c : d : 1); return draw.apply(this, arguments); }; }
  const Socket = window.WebSocket; window.WebSocket = class extends Socket { constructor(url, ...rest) { super(window.__partyOffline ? 'ws://127.0.0.1:9' : url, ...rest); window.__partySockets.push(this); this.addEventListener('close', event => window.__partyDrops.push({ code: event.code, reason: event.reason, at: Date.now() })); } };
  const raf = callback => { const id = next++; queue.set(id, callback); return id; }, cancel = id => { queue.delete(id); };
  window.__partyDemoFrame = () => { const batch = queue; queue = new Map(); const now = performance.now(), began = real(); for (const callback of batch.values()) { try { callback(now); } catch (error) { console.error(error); } } if (batch.size) { cost.frames++; cost.ms += real() - began; } return batch.size; };
  Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, get: () => raf, set() {} }); Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, get: () => cancel, set() {} });
  const idle = setInterval(() => { if (window.__partyDemoFrozen) clearInterval(idle); else window.__partyDemoFrame(); }, 33); })();`;

/** `build` is an isolated run under output/builds (run from the platform root, or a copy of it). */
export async function openRig({ build: run, port, saveRoot, publicOrigin }) {
  const buildRoot = resolve('output/builds', run), build = JSON.parse(readFileSync(resolve(buildRoot, 'build.json'), 'utf8'));
  process.env.PARTY_QA = build.qa ? '1' : '0';
  const { createPartyApp } = await import(pathToFileURL(resolve('apps/party-server/src/app.ts')).href);
  let frozen = false, now = 0, since = 0, origin = 0; const real = performance.now.bind(performance);
  performance.now = () => frozen ? since + now - origin : real();
  const app = createPartyApp({ port: Number(port), assetRoot: resolve(buildRoot, 'client'), saveRoot, publicOrigin, qa: !!build.qa, now: () => frozen ? now : Date.now() });
  await new Promise((done, fail) => { app.server.once('error', fail); app.server.listen(Number(port), '127.0.0.1', done); });
  const browser = await launch(), pages = [], sessions = new Map();
  const rig = {
    base: `http://127.0.0.1:${port}`, browser, pages,
    get frozen() { return frozen; },
    /** A page opened after the freeze (somebody arriving late) starts on the stepped clock, at its time: its own clock is started a little behind and brought up to it, since a clock cannot be paused in its past. */
    async open(width, height, mobile = false) { const page = await openPage(browser, { viewport: { width, height }, mobile, init: INIT, quality: 'balanced' }); await page.clock.install(frozen ? { time: now - 60000 } : undefined); if (frozen) await page.clock.pauseAt(now); pages.push(page); return page; },
    async cdp(page) { if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page)); return sessions.get(page); },
    /** Every clock stops at the same instant, a moment from now (a longer moment if a busy machine let a page run past it: a clock cannot be paused in its past). */
    async freeze() { await Promise.all(pages.map(page => page.evaluate(() => { window.__partyDemoFrozen = true; }))); for (let lead = 400; ; lead *= 3) { const instant = Date.now() + lead; try { await Promise.all(pages.map(page => page.clock.pauseAt(instant))); since = real(); now = origin = instant; frozen = true; return; } catch (error) { if (lead > 30000) throw error; } } },
    /** Move every clock on by `ms`: the server ticks, every page runs its timers, and the pages in `draw` run their animation frames. Resolves to when each page drew (0 for one that did not). */
    async step(ms, draw = pages) { now += ms; await sleep(28); const drew = new Map(); await Promise.all(pages.filter(page => !page.isClosed()).map(async page => { await page.clock.runFor(ms); drew.set(page, draw.includes(page) && await page.evaluate(() => window.__partyDemoFrame()) ? Date.now() : 0); })); return drew; },
    /** A still of a page as it stands now (drawn afresh when the clocks are frozen), with no waiting on the page. */
    async shot(page, file) { if (frozen) await page.evaluate(() => window.__partyDemoFrame()); const { data } = await (await rig.cdp(page)).send('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(data, 'base64')); },
    /** Take a page off the network, or put it back: what a phone that sleeps, or walks out of Wi-Fi, does to its seat. */
    offline: (page, off) => page.evaluate(off => { window.__partyOffline = off; if (off) for (const socket of window.__partySockets) if (socket.readyState < 2) socket.close(); }, off),
    /** Tell a page it is hidden (a locked phone, glasses taken off) or visible again. */
    hidden: (page, hidden) => page.evaluate(hidden => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); }, hidden),
    /** What a page's frames have cost since this was last asked: draw calls and triangles a frame, and milliseconds of script a frame on this machine. Null if it drew nothing. */
    cost: page => page.evaluate(() => { const cost = window.__partyCost, frames = cost.frames, found = frames ? { frames, calls: Math.round(cost.calls / frames), triangles: Math.round(cost.triangles / frames), scriptMs: Math.round(cost.ms / frames * 10) / 10 } : null; Object.assign(cost, { frames: 0, calls: 0, triangles: 0, ms: 0 }); return found; }).catch(() => null),
    /** Every socket a page has had closed under it since it loaded: `[page index, code, reason]`. Empty is a run with no dropped seat. */
    async drops() { const found = []; for (const [index, page] of pages.entries()) for (const drop of await page.evaluate(() => window.__partyDrops ?? []).catch(() => [])) found.push([index, drop.code, drop.reason]); return found; },
    /** After a failure: what each page shows and what it logged, with a still of each in `folder`. Never throws. */
    async diagnose(folder) {
      const found = [];
      for (const [index, page] of pages.entries()) {
        const text = await Promise.race([page.evaluate(() => ({ url: location.pathname + location.search, drops: window.__partyDrops, peeks: ['__teapotTiptoe', '__partyXrStandIn', '__teapotTiptoePhone'].filter(name => name in window), text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 400) })), sleep(8000).then(() => ({ text: 'no answer in 8 s' }))]).catch(error => ({ text: String(error).split('\n')[0] }));
        found.push({ page: index, ...text, errors: page.errors });
        await Promise.race([rig.shot(page, `${folder}/fail-page${index}.png`), sleep(20000)]).catch(() => {});
      }
      return found;
    },
    async close() { await browser.close(); await app.close(); },
  };
  return rig;
}
