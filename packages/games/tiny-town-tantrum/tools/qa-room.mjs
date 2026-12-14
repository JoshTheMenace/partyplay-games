/** Run against an owned isolated server. At most two browser phones, the glasses and a TV.
 * full adds 30 socket players on Route. --mode solo / phones / pass / full, Optional --port, --out and --extra-charge. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { PhoneDriver, giant, pinch, sleep, tvState } from './drive.mjs';
import { unpackPose } from '../../../party-xr/src/pose.ts';
import { aimSpot, zapNeed } from '../src/model.ts';
import { joinDriver, longName } from './seat.ts';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4441' }, mode: { type: 'string', default: 'solo' }, out: { type: 'string' }, build: { type: 'string' }, 'extra-charge': { type: 'boolean', default: false } } });
const mode = args.mode, count = { solo: 0, pass: 1, phones: 2, full: 32 }[mode];
assert(Number.isInteger(count), 'Choose solo, phones, full or pass');
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? `${process.env.XR_OUT || 'output/astra-xr/tiny-town-tantrum'}/qa-${mode}`;
const report = { mode, base, build: args.build ?? null, count, extraCharge: args['extra-charge'], steps: [], errors: [], warnings: [] };
const startedAt = Date.now();
const note = (step, detail = {}) => { const data = { elapsedMs: Date.now() - startedAt, ...detail }; report.steps.push({ step, ...data }); console.log(step, JSON.stringify(data)); };
mkdirSync(out, { recursive: true });
const browser = await launch(), pages = [], phones = [], sockets = [];
const view = page => page.evaluate(() => window.__tttView);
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
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clipped, outside, controls,
      camera, stage: stage?.toJSON(), metrics: window.__tttMetrics, phase: window.__tttView?.phase, remainingMs: window.__tttView?.remainingMs };
  });
  note(label, size);
  if (expected && size.phase !== expected) report.errors.push(`${label} expected ${expected}, saw ${size.phase}`);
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
  await tv.getByLabel('Pass the glasses').selectOption(mode === 'solo' ? 'sprint' : 'tour');
  const expert = tv.getByRole('switch', { name: 'Expert drivers' });
  assert.equal(await expert.getAttribute('aria-checked'), 'false');
  if (report.extraCharge) await expert.click();
  await shot(tv, '00-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
  if (report.extraCharge) await tv.locator('.pxr-lobby').getByText(/Expert drivers/).first().waitFor();
  await joinSeat(glasses, base, code, 'Glasses'); await claimHeadset(glasses, { standIn: true });
  for (let i = 0; i < Math.min(count, 2); i++) {
    const name = mode === 'full' ? longName(i) : ['Sam', 'Bo'][i], page = await openPage(browser, { viewport: i ? landscape[0] : portrait[0], mobile: true });
    await joinSeat(page, base, code, name); await readyPhone(page);
    phones.push({ page, name, driver: new PhoneDriver(page, 11 + i * 7) }); pages.push([name, page]);
  }
  for (let i = 2; i < count; i++) sockets.push(await joinDriver(base, code, longName(i), message => report.errors.push(message)));
  const enabled = () => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled();
  const phase = (...names) => until(async () => { const state = await view(tv); return state && names.includes(state.phase) ? state : null; }, names.join('/'));
  const ready = async () => { await until(enabled, 'Start enabled'); await click(tv, 'Start game'); return phase('ready'); };
  const person = state => state.roster.find(row => row.id === state.wearer)?.name;
  const byName = name => phones.find(phone => phone.name === name);
  await until(enabled, 'Start enabled'); await Promise.all([shot(tv, '01-lobby-tv'), phones.length && shot(phones[0].page, '01-lobby-phone')]);
  const opening = await ready();
  assert.equal(opening.roster.filter(row => !row.bot).length, count || 1);
  assert.equal(opening.need, zapNeed(opening.drivers.length, opening.turnMs / 1000, report.extraCharge));
  note('charge per zap', { need: opening.need, expert: report.extraCharge, turnMs: opening.turnMs });
  if (mode === 'full') { assert.equal(opening.drivers.length, 31); assert(opening.roster.every(row => row.name.length === 16)); }
  const pass = async state => {
    const name = person(state), real = byName(name);
    if (real) await click(real.page, 'Skip my turn');
    else sockets.find(seat => seat.id === state.wearer).skip(state.turn);
    await until(async () => { const after = await view(tv); return after.turn !== state.turn || after.phase === 'finale'; }, 'accepted skip', 15000);
    note('skip accepted', { name, turn: state.turn });
  };
  const passAll = async () => {
    for (let i = 0; i <= opening.turns; i++) {
      const state = await phase('ready', 'handoff', 'finale');
      if (state.phase === 'finale') return state;
      await pass(state);
    }
    throw Error('Tour never reached finale');
  };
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
  async function turn(label, startOnPhone = false) {
    // The shuffled tour may put one or both browser players first. Reserve this test's live turn for two drivers.
    let before = await phase('ready');
    while (mode === 'full' && byName(person(before))) {
      assert(before.index < opening.turns - 1, 'No socket wearer in the tour');
      await pass(before); before = await phase('ready');
    }
    const giantName = person(before), drivers = phones.filter(phone => phone.name !== giantName);
    assert.equal(drivers.length, mode === 'full' ? 2 : mode === 'phones' ? 1 : 0);
    note('ready', { label, giantName, district: before.district, turn: before.turn });
    await Promise.all([inspect(tv, `${label}-a-tv-ready`), shot(glasses, `${label}-a-glasses-ready`),
      ...phones.map((phone, i) => inspect(phone.page, `${label}-a-phone${i + 1}-ready`))]);
    await giant(glasses, 'auto', false);
    if (startOnPhone) await click(byName(giantName).page, 'Start my turn');
    else await pinch(glasses, 'start');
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
    if (startOnPhone) {
      const phone = drivers[0], id = await phone.page.evaluate(() => window.__tttPhone.id);
      await glasses.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      const paused = await phase('paused'); await Promise.all([shot(tv, 't1-b-tv-pause'), inspect(phone.page, 't1-b-phone-pause')]);
      await glasses.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
      const resumed = await phase('live'); assert(paused.remainingMs - resumed.remainingMs < 3500); note('glasses resumed');
      await phone.page.reload(); await phone.page.locator('.ttt-controls').waitFor(); assert.equal(await phone.page.evaluate(() => window.__tttPhone.id), id);
      await tv.reload(); await tv.locator('.ttt-hud').waitFor(); assert.equal((await view(tv)).turn, before.turn); note('rejoined driver and TV', await tvState(tv));
    }
    const recap = await until(async () => {
      const now = await view(tv);
      if (now.phase === 'recap') return now;
      assert(['live', 'paused'].includes(now.phase), `Unexpected ${now.phase} before recap`);
      await Promise.all(drivers.map(phone => phone.driver.step(Date.now())));
      return null;
    }, 'turn recap', 145000);
    await Promise.all(drivers.map(phone => phone.driver.release()));
    await sleep(400); await Promise.all([inspect(tv, `${label}-d-tv-recap`), shot(glasses, `${label}-d-glasses-recap`),
      drivers.length && inspect(drivers[0].page, `${label}-d-phone-recap`)]);
    const logs = drivers.map(phone => ({ name: phone.name, ...phone.driver.stats() }));
    note('recap', { won: recap.won, tally: recap.tally, scores: recap.scores, drivers: logs, glasses: await glasses.evaluate(() => window.__tttMetrics) });
    assert(recap.gains.some(gain => gain > 0));
    for (const log of logs) assert(log.seen >= 2 && log.moved > 0 && log.stickSamples > 0 && log.stickMm > 36, `No verified steering for ${log.name}`);
    return giantName;
  }
  if (mode === 'pass') {
    await inspect(phones[0].page, 'pass-ready'); await passAll();
    await click(phones[0].page, 'Play again'); const replay = await phase('ready');
    assert(replay.turn > opening.turns); note('in-room replay', { turn: replay.turn }); await passAll();
  } else {
    const first = await turn('t1', mode === 'phones');
    if (mode === 'phones') assert.notEqual(await turn('t2'), first);
    else if (mode === 'full') await passAll();
  }
  const finale = await phase('finale');
  await Promise.all([[tv, '.ttt-finale'], ...phones.map(({ page }) => [page, '.ttt-phone[data-phase="finale"]'])].map(async ([page, selector]) => {
    const standings = page.locator(selector), cue = standings.getByText('Final standings', { exact: true });
    await cue.waitFor({ state: 'visible', timeout: 10000 });
    assert(await cue.isVisible(), 'Final standings must be visible before inspection');
    assert.equal(await standings.locator('li').count(), count || 1);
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
  assert(second.scores.every(n => n === 0)); assert.equal(second.turn, 1); note('platform replay', await tvState(tv)); await shot(tv, 'z-replay-tv');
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
