/** Run against an owned isolated server. At most two browser phones, the glasses and a TV. The phones join and ready
 * before the glasses do; whoever joined as the glasses is the giant for every turn. full adds 30 socket players on Route.
 * --mode solo / phones / skip / full, Optional --port, --out, --extra-charge and --rejoin (two page reloads mid-turn: allow a
 * minute each under software WebGL, so only with a long turn). */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { PhoneDriver, giant, pinch, sleep, tvState } from './drive.mjs';
import { unpackPose } from '../../../party-xr/src/pose.ts';
import { aimSpot, zapNeed } from '../src/model.ts';
import { joinDriver, longName } from './seat.ts';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4441' }, mode: { type: 'string', default: 'solo' }, out: { type: 'string' }, build: { type: 'string' }, 'extra-charge': { type: 'boolean', default: false }, rejoin: { type: 'boolean', default: false } } });
const mode = args.mode, count = { solo: 0, skip: 1, phones: 2, full: 32 }[mode];
assert(Number.isInteger(count), 'Choose solo, phones, full or skip');
// At the full roster the giant has a 16-glyph name too.
const giantName = mode === 'full' ? longName(32) : 'Glasses', turns = mode === 'phones' ? 3 : 1;
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? `${process.env.XR_OUT || 'output/astra-xr/tiny-town-tantrum'}/qa-${mode}`;
const report = { mode, base, build: args.build ?? null, count, giant: giantName, turns, extraCharge: args['extra-charge'], steps: [], errors: [], warnings: [] };
const startedAt = Date.now();
const note = (step, detail = {}) => { const data = { elapsedMs: Date.now() - startedAt, ...detail }; report.steps.push({ step, ...data }); console.log(step, JSON.stringify(data)); };
mkdirSync(out, { recursive: true });
const browser = await launch(), pages = [], phones = [], sockets = [];
const view = async page => {
  const state = await page.evaluate(() => window.__tttView);
  assert(!state || state.wearer === (state.phase === 'finale' || state.phase === 'done' ? null : state.headsetId), `Someone on a phone is the giant in ${state?.phase}`);
  return state;
};
const shot = (page, label) => captureStill(page, `${out}/${label}.png`);
const until = async (check, label, ms = 100000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(130)) { const value = await check(); if (value) return value; }
  throw Error(`Timed out waiting for ${label}`);
};
async function inspect(page, label, expected) {
  const size = await page.evaluate(() => {
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
    const all = [...document.querySelectorAll('.ttt-hud *, .ttt-phone *, .ttt-results *')].filter(visible);
    const clipped = all.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 2).map(n => ({
      parent: n.parentElement.className, tag: n.tagName, name: n.className, width: n.clientWidth,
      contentWidth: n.scrollWidth, text: n.textContent.slice(0, 40), font: getComputedStyle(n).fontSize,
    }));
    const controls = all.filter(n => n.matches('button')).map(button => {
      const box = button.getBoundingClientRect();
      return { label: button.getAttribute('aria-label') || button.textContent, w: box.width, h: box.height, x: box.x, y: box.y,
        visible: box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1 };
    });
    const outside = all.filter(n => n.matches('.ttt-card, .ttt-scores, .ttt-finale .ttt-gains li, .ttt-news, .ttt-status, .ttt-controls, .ttt-top')).filter(n => {
      const parent = n.closest('.ttt-hud,.ttt-phone').getBoundingClientRect(), rect = n.getBoundingClientRect();
      return rect.left < parent.left - 2 || rect.top < parent.top - 2 || rect.right > parent.right + 2 || rect.bottom > parent.bottom + 2;
    }).map(n => n.className);
    const board = document.querySelector('.ttt-results .ttt-gains')?.getBoundingClientRect();
    const buttons = document.querySelector('.kp-result-actions')?.getBoundingClientRect();
    if (board && buttons && (board.bottom > buttons.top + 1 || buttons.bottom > innerHeight + 1)) outside.push('results and replay overlap');
    const stage = document.querySelector('.ttt-controls')?.closest('.ttt-phone').getBoundingClientRect(), camera = stage && window.__tttPhone.camera;
    if (stage && camera) {
      const x = stage.x + stage.width * camera.x, y = stage.y + stage.height * camera.y, margin = Math.min(stage.width * .1, stage.height * .075);
      if (Math.abs(stage.width / stage.height - camera.aspect) > .02) outside.push('camera has stale aspect');
      if (Math.abs(camera.x - .5) > .08 || camera.y < .36 || camera.y > .63) outside.push('vehicle off center');
      if (controls.some(c => x > c.x - margin && x < c.x + c.w + margin && y > c.y - margin && y < c.y + c.h + margin)) outside.push('vehicle under control');
    }
    // Nobody on a phone is handed the glasses, and no screen says so.
    const told = document.body.innerText.match(/start my turn|skip my turn|skip this giant|next giant|hand the glasses|pass the glasses|your turn to wear/i)?.[0] ?? null;
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clipped, outside, controls, told,
      camera, stage: stage?.toJSON(), metrics: window.__tttMetrics, phase: window.__tttView?.phase, remainingMs: window.__tttView?.remainingMs };
  });
  note(label, size);
  if (expected && size.phase !== expected) report.errors.push(`${label} expected ${expected}, saw ${size.phase}`);
  if (size.told || phones.some(phone => phone.page === page) && await page.getByText(/You’re the giant/).count()) report.errors.push(`A phone is offered the glasses · ${label} · ${size.told}`);
  if (expected === 'live' && phones.some(phone => phone.page === page) && (!size.stage || !size.camera || size.controls.length < 4)) report.errors.push(`Missing driver controls or camera · ${label}`);
  if (size.scrollWidth > size.width + 1 || size.clipped.length || size.outside.length || size.controls.some(c => !c.visible || c.w < 43.9 || c.h < 43.9)) report.errors.push(`Layout failed · ${label}`);
  await shot(page, label);
}
const portrait = [{ width: 320, height: 568 }, { width: 390, height: 844 }], landscape = [{ width: 667, height: 375 }, { width: 844, height: 390 }];
const displays = [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }];
// Confirm each action from the driver's own public snapshots before synchronous resizes can consume the turn.
async function proveDriver({ page, name, driver }) {
  const where = () => page.evaluate(() => { const hook = window.__tttPhone; return hook.view.cars[hook.view.drivers.indexOf(hook.id)]; });
  const proof = { name };
  try {
    const pad = page.locator('.ttt-controls .kp-steer-pad'), shield = page.locator('.ttt-shield:not(:disabled)');
    await shield.waitFor();
    const before = await where(), keyboard = page === phones[1]?.page;
    const cdp = keyboard ? null : await page.context().newCDPSession(page);
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    try {
      if (keyboard) {
        await pad.focus(); await page.keyboard.down('ArrowUp'); await page.keyboard.press('q');
      } else {
        const stick = await pad.boundingBox(), button = await shield.boundingBox();
        const up = { id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height * .2 };
        await touch('touchStart', [up]);
        await touch('touchStart', [up, { id: 2, x: button.x + button.width / 2, y: button.y + button.height / 2 }]);
      }
      // Require a public cooldown and actual movement before either thumb (or the arrow key) is released.
      proof.shield = await until(async () => {
        const car = await where(), mm = Math.round(Math.hypot(car[0] - before[0], car[1] - before[1]));
        return car[7] && mm > 3 && { input: keyboard ? 'ArrowUp + Q' : 'two touches', cooldown: car[7], mm };
      }, `${name} shielding while steering`, 9000);
      assert(await pad.evaluate(node => {
        const pad = node.getBoundingClientRect(), knob = node.querySelector('.kp-steer-knob').getBoundingClientRect();
        return knob.y + knob.height / 2 < pad.y + pad.height / 2 - 2;
      }), 'Shield interrupted steering');
    } finally {
      if (keyboard) await page.keyboard.up('ArrowUp');
      else { await touch('touchEnd', []); await cdp.detach(); }
    }
    await page.locator('.ttt-boost').click();
    proof.boostWait = await until(async () => (await where())?.[6], `${name} boost cooldown`, 6000);
    const route = page.getByRole('button', { name: 'Hold Route to drive' }), box = await route.boundingBox(), start = await where();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    try {
      await until(async () => (await route.getAttribute('aria-pressed')) === 'true', `${name} Route held`, 6000);
      proof.routeMm = await until(async () => {
        const now = await where(), distance = Math.hypot(now[0] - start[0], now[1] - start[1]);
        return distance > 36 && Math.round(distance);
      }, `${name} Route moved car`, 6500);
    } finally { await page.mouse.up(); }
    const prior = driver.log.stickMm;
    await until(async () => {
      await driver.step(Date.now());
      return driver.log.stickMm - prior > 36 && driver.log.moved > 0;
    }, `${name} steering moved car`, 12000);
    note('driver actions accepted', { ...proof, ...driver.stats() });
  } catch (error) {
    note('driver action failed', { ...proof, ...driver.stats(), car: await where().catch(() => null) });
    throw error;
  } finally { await driver.release(); }
}
try {
  const tv = await openPage(browser, { viewport: displays[0] }), glasses = await openPage(browser, { viewport: { width: 960, height: 540 } });
  pages.push(['tv', tv], ['glasses', glasses]);
  const code = await hostGame(tv, base, 'tiny-town-tantrum'); note('room created', { code });
  await click(tv, 'Settings'); await click(tv, 'Game rules');
  await tv.getByLabel('Time per turn').selectOption(mode === 'phones' ? '90' : mode === 'full' ? '120' : '45');
  await tv.getByLabel('Turns for the giant').selectOption(String(turns));
  const expert = tv.getByRole('switch', { name: 'Expert drivers' });
  assert.equal(await expert.getAttribute('aria-checked'), 'false');
  if (report.extraCharge) await expert.click();
  await shot(tv, '00-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
  if (report.extraCharge) await tv.locator('.pxr-lobby').getByText(/Expert drivers/).first().waitFor();
  // The owner's report: people are in the room on their phones, and Ready, before the glasses join.
  for (let i = 0; i < Math.min(count, 2); i++) {
    const name = mode === 'full' ? longName(i) : ['Sam', 'Bo'][i], page = await openPage(browser, { viewport: i ? landscape[0] : portrait[0], mobile: true });
    await joinSeat(page, base, code, name); await readyPhone(page);
    phones.push({ page, name, driver: new PhoneDriver(page, 11 + i * 7) }); pages.push([name, page]);
  }
  if (phones.length) await shot(tv, '01-lobby-tv-phones-first');
  await joinSeat(glasses, base, code, giantName); await claimHeadset(glasses, { standIn: true });
  for (let i = 2; i < count; i++) sockets.push(await joinDriver(base, code, longName(i), message => report.errors.push(message)));
  const enabled = () => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled();
  const phase = (...names) => until(async () => { const state = await view(tv); return state && names.includes(state.phase) ? state : null; }, names.join('/'));
  const ready = async () => { await until(enabled, 'Start enabled'); await click(tv, 'Start game'); return phase('ready'); };
  await until(enabled, 'Start enabled'); await Promise.all([shot(tv, '01-lobby-tv'), phones.length && shot(phones[0].page, '01-lobby-phone')]);
  const opening = await ready();
  assert.equal(opening.roster.filter(row => !row.bot).length, count + 1);
  assert.equal(opening.roster[0].name, giantName); assert.equal(opening.roster[0].id, opening.headsetId); assert.equal(opening.turns, turns);
  assert.equal(opening.drivers.length, Math.max(4, count)); assert(!opening.drivers.includes(opening.headsetId));
  assert.equal(opening.need, zapNeed(opening.drivers.length, opening.turnMs / 1000, report.extraCharge));
  note('charge per zap', { need: opening.need, expert: report.extraCharge, turnMs: opening.turnMs });
  if (mode === 'full') assert(opening.roster.every(row => row.name.length === 16));
  /** Take the stand-in glasses off (its page reports hidden) or put them back on. */
  const wear = on => glasses.evaluate(worn => { if (worn) delete document.visibilityState; else Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  /** Glasses left off before a turn: after a minute, and no sooner, a phone may skip it. The same giant has the next turn, or the scores follow. */
  async function skipTurn(label) {
    const before = await phase('ready'), { page } = phones[0], button = page.getByRole('button', { name: 'Skip this turn', exact: true });
    assert.equal(await button.count(), 0, 'A phone can skip while the glasses are on a head');
    await wear(false); await phase('handoff'); const from = Date.now();
    await sleep(20000); assert.equal(await button.count(), 0, 'A phone can skip after only 20 seconds');
    await Promise.all([inspect(page, `${label}-a-phone-glasses-off`, 'handoff'), inspect(tv, `${label}-a-tv-glasses-off`, 'handoff')]);
    await button.waitFor({ timeout: 80000 }); const waitedMs = Date.now() - from; assert(waitedMs > 50000, `Skip offered after ${waitedMs} ms`);
    await inspect(page, `${label}-b-phone-skip`, 'handoff'); await button.click();
    const after = await until(async () => { const now = await view(tv); return now.turn !== before.turn || now.phase === 'finale' ? now : null; }, 'accepted skip', 15000);
    assert(after.phase === 'finale' || after.index === before.index + 1); await wear(true);
    note('skipped a turn the glasses left waiting', { turn: before.turn, waitedMs, phase: after.phase, index: after.index });
  }
  const size = async (page, viewport, label, expected) => {
    if (viewport) await page.setViewportSize(viewport);
    await page.evaluate(async () => {
      await document.fonts.ready;
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      await frame(); await frame();
      const stage = document.querySelector('.ttt-controls')?.closest('.ttt-phone');
      if (stage) for (let i = 0; i < 6 && Math.abs(stage.clientWidth / stage.clientHeight - window.__tttPhone.camera.aspect) > .02; i++) await frame();
    });
    await inspect(page, label, expected);
  };
  /** One turn played to its recap. Everyone on a phone drives; only the glasses start it. `thorough` adds a pause and a resume, and with --rejoin two rejoins. */
  async function turn(label, thorough = false) {
    const before = await phase('ready'), drivers = phones;
    note('ready', { label, giantName, district: before.district, turn: before.turn, index: before.index });
    await Promise.all([inspect(tv, `${label}-a-tv-ready`), shot(glasses, `${label}-a-glasses-ready`),
      ...phones.map((phone, i) => inspect(phone.page, `${label}-a-phone${i + 1}-ready`))]);
    await giant(glasses, 'auto', false);
    await pinch(glasses, 'start');
    await phase('live');
    // No tracking data. Activate a remote pat using the head ray and a single select.
    // The TV can be live while the glasses are still holding Start. Get a fresh, open-hand
    // sample on the board before pinching. No fixed delay or repeated taps to mask a missed press.
    const from = await glasses.evaluate(() => {
      const api = window.__partyXrStandIn; api.aim(null); api.look(0, -.77);
      return window.__partyXrHeadset.frames;
    });
    await glasses.waitForFunction(frame => {
      const h = window.__partyXrHeadset;
      return window.__tttView?.phase === 'live' && h.frames >= frame + 2 && h.pose?.worn && !h.pose.select
        && h.input.rayFrom === 'gaze' && h.pose.ray.d[1] < -.5;
    }, from, { timeout: 15000 });
    const baseline = await until(async () => {
      const state = await view(tv), pose = state.pose && unpackPose(state.pose);
      if (state.phase === 'live' && !state.limp && pose?.worn && !pose.select && !pose.hands && aimSpot(pose.ray)) return pose;
    }, 'open hand and gaze over town', 15000);
    await glasses.evaluate(() => window.__partyXrStandIn.tap());
    const warning = await until(async () => {
      const state = await view(tv), pose = state.pose && unpackPose(state.pose);
      if (pose?.selects === ((baseline.selects + 1) & 255)) return state.events.find(event => event.k === 'warning');
    }, 'accepted remote pat', 15000);
    note('remote pat accepted', { warning });
    if (drivers.length) {
      await drivers[0].page.locator('.ttt-controls').waitFor();
      await size(drivers[0].page, null, `${label}-b-phone-spawn`, 'live');
      await Promise.all(drivers.map(proveDriver));
    }
    await giant(glasses, 'auto', true);
    // Each page gets one serial capture stream. The TV can resize while the phone rotates.
    const liveTV = async () => {
      await inspect(tv, `${label}-b-tv-live`, 'live');
      if (mode === 'full') { await size(tv, displays[1], 't1-b-tv-hd', 'live'); await tv.setViewportSize(displays[0]); }
    };
    const livePhone = async ({ page }, i) => {
      if (mode !== 'full' || i > 0) return inspect(page, `${label}-b-phone${i + 1}-live`, 'live');
      await inspect(page, `${label}-b-phone-live-320`, 'live');
      for (const viewport of [portrait[1], ...landscape]) await size(page, viewport, `${label}-b-phone-live-${viewport.width}`, 'live');
    };
    await Promise.all([liveTV(), shot(glasses, `${label}-b-glasses-live`), ...drivers.map(livePhone)]);
    const after = await view(tv);
    note('live captures complete', { label, phase: after.phase, remainingMs: after.remainingMs });
    if (thorough) {
      const phone = drivers[0], id = await phone.page.evaluate(() => window.__tttPhone.id);
      await wear(false);
      const paused = await phase('paused'); await Promise.all([shot(tv, 't1-b-tv-pause'), inspect(phone.page, 't1-b-phone-pause')]);
      await wear(true);
      const resumed = await phase('live'); assert(paused.remainingMs - resumed.remainingMs < 3500); note('glasses resumed');
      if (args.rejoin) {
        await phone.page.reload(); await phone.page.locator('.ttt-controls').waitFor(); assert.equal(await (await phone.page.waitForFunction(() => window.__tttPhone?.id)).jsonValue(), id);
        await tv.reload(); await tv.locator('.ttt-hud').waitFor(); assert.equal((await view(tv)).turn, before.turn); note('rejoined driver and TV', await tvState(tv));
      }
    }
    const recap = await until(async () => {
      const now = await view(tv);
      if (now.phase === 'recap') return now;
      assert(['live', 'paused'].includes(now.phase), `Unexpected ${now.phase} before recap`);
      await Promise.all(drivers.map(phone => phone.driver.step(Date.now())));
      return null;
    }, 'turn recap', 145000);
    await Promise.all(drivers.map(phone => phone.driver.release()));
    // Between turns: the same giant goes again. Nobody is named as next. Read it before the slow captures use up the recap.
    const next = before.index + 1 < turns ? `Turn ${before.index + 2} of ${turns} coming up` : 'Final scores coming up';
    const lines = await Promise.all([tv, ...drivers.slice(0, 1).map(phone => phone.page)].map(page => page.locator('.ttt-next').textContent({ timeout: 6000 })));
    assert.deepEqual(lines, lines.map(() => next));
    await sleep(400); await Promise.all([inspect(tv, `${label}-d-tv-recap`), shot(glasses, `${label}-d-glasses-recap`),
      drivers.length && inspect(drivers[0].page, `${label}-d-phone-recap`)]);
    const logs = drivers.map(phone => ({ name: phone.name, ...phone.driver.stats() }));
    note('recap', { won: recap.won, tally: recap.tally, scores: recap.scores, drivers: logs, glasses: await glasses.evaluate(() => window.__tttMetrics) });
    assert(recap.gains.some(gain => gain > 0));
    for (const log of logs) assert(log.seen >= 2 && log.moved > 0 && log.stickSamples > 0 && log.stickMm > 36, `No verified steering for ${log.name}`);
    return before;
  }
  if (mode === 'skip') {
    // The only turn is skipped, the phone asks for another game inside the round, and the same giant plays it.
    await skipTurn('s1'); await phase('finale'); await click(phones[0].page, 'Play again');
    const replay = await turn('t2'); assert.equal(replay.index, 0); assert(replay.turn > opening.turn); note('in-room replay', { turn: replay.turn });
  } else {
    await turn('t1', mode === 'phones');
    if (mode === 'phones') { assert.equal((await turn('t2')).index, 1); await skipTurn('t3'); }
  }
  const finale = await phase('finale');
  await Promise.all([[tv, '.ttt-finale'], ...phones.map(({ page }) => [page, '.ttt-phone[data-phase="finale"]'])].map(async ([page, selector]) => {
    const standings = page.locator(selector), cue = standings.getByText('Final standings', { exact: true });
    await cue.waitFor({ state: 'visible', timeout: 10000 });
    assert(await cue.isVisible(), 'Final standings must be visible before inspection');
    assert.equal(await standings.locator('li').count(), count + 1);
  }));
  // The standings use DOM layout. Capture both widths while the other screens finish copying their frames.
  async function checkFinaleTv() {
    await inspect(tv, 'f-tv-finale', 'finale');
    if (mode !== 'full') return;
    await tv.setViewportSize(displays[1]);
    assert.equal(await tv.evaluate(() => innerWidth), displays[1].width);
    await inspect(tv, 'f-tv-hd', 'finale');
    await tv.setViewportSize(displays[0]);
  }
  await Promise.all([checkFinaleTv(), shot(glasses, 'f-glasses-finale'),
    phones.length && inspect(phones[0].page, 'f-phone-finale', 'finale')]);
  note('finale', { scores: finale.scores });
  await tv.locator('.kp-round-results').waitFor(); await sleep(440);
  await Promise.all([inspect(tv, 'r-tv-results'), phones.length && inspect(phones[0].page, 'r-phone-results')]);
  if (mode === 'full') { await size(tv, displays[1], 'r-tv-hd'); await tv.setViewportSize(displays[0]); }
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor();
  for (const phone of phones) await readyPhone(phone.page);
  await click(glasses, 'Ready'); const second = await ready();
  assert(second.scores.every(n => n === 0)); assert.equal(second.turn, 1); assert.equal(second.roster[0].name, giantName); assert.equal(second.wearer, second.headsetId);
  note('platform replay', { giant: second.roster[0].name, ...await tvState(tv) }); await Promise.all([shot(tv, 'z-replay-tv'), phones.length && shot(phones[0].page, 'z-replay-phone')]);
} catch (error) {
  report.errors.push(String(error.stack ?? error));
  await Promise.all(pages.map(([name, page]) => shot(page, `fail-${name}`).catch(() => {})));
} finally {
  for (const [name, page] of pages) for (const error of page.errors) report.errors.push(`${name} · ${error}`);
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  for (const seat of sockets) seat.close();
  await browser.close();
}
console.log(report.errors.length ? report.errors.join('\n') : 'PASSED'); process.exitCode = Number(!!report.errors.length);
