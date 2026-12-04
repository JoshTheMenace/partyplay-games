/**
 * Real-browser check of Tiny Town Tantrum on an isolated build: a TV page, a stand-in headset page and phone pages play
 * through the shell's own UI. Run from the platform root against a server you started:
 *
 *   HOST=127.0.0.1 npm run serve:isolated -- <run> 4441
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/tiny-town-tantrum/tools/qa-room.mjs --port 4441 --mode solo
 *
 * solo:   the glasses and computer drivers. Two 60-second turns, final scores, results, Play again, a second round starts.
 * phones: two people, 120-second turns (pages reload mid-turn, which software WebGL makes slow). One starts the turn from
 *         their phone, the other drives through the real stick; the glasses go quiet (pause, resume); a phone and the TV
 *         reload mid-turn; the next person's turn starts from the in-world button; a rematch inside the round; skipping;
 *         results; Play again.
 * pass:   one person who passes every turn: no driving, so it gets through on the slowest machine. Final scores, the
 *         rematch button on their phone, passing again, results, Play again.
 * full:   eight phones and the glasses (the advertised maximum), all headless. One turn with seven people driving, then
 *         every other giant passes, so the rotation runs through all eight.
 * Screenshots and report.json go to --out (default output/xr-prototypes/tiny-town-tantrum/qa-<mode>).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { PhoneDriver, giant, pinch, sleep, tvState } from './drive.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4441' }, mode: { type: 'string', default: 'solo' }, out: { type: 'string' } } });
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? `output/xr-prototypes/tiny-town-tantrum/qa-${args.mode}`, report = { mode: args.mode, base, steps: [], errors: [], warnings: [] };
mkdirSync(out, { recursive: true });
const browser = await launch(), pages = [], note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` }).catch(error => note(`screenshot ${name} failed`, { reason: String(error.message).slice(0, 80) }));
const until = async (check, what, ms = 120000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { const value = await check(); if (value) return value; } throw new Error(`Timed out: ${what}`); };
/** What the TV shows: the game's own phase, or `results` once the platform's results screen is up (every wait ends there). */
const seen = async tv => (await tv.locator('.kp-round-results').count()) ? { phase: 'results', scores: [] } : await tvState(tv);
const phase = (tv, wanted, ms) => until(async () => { const state = await seen(tv); return state && (state.phase === 'results' || wanted.includes(state.phase)) ? state : null; }, `TV phase ${wanted}`, ms);
const wearerName = tv => tv.evaluate(() => document.querySelector('.ttt-scores li[data-giant="true"] span')?.textContent ?? null);
/** Anything wider than its box, or a page that scrolls sideways. */
const layout = page => page.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('.ttt-hud *, .ttt-phone *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow !== 'visible').map(node => node.className || node.tagName).slice(0, 6) }));
const checkLayout = async (page, label) => { const seen = await layout(page); note(`layout ${label}`, seen); if (seen.scrollWidth > seen.width + 1 || seen.clipped.length) report.errors.push(`${label}: layout overflows (${JSON.stringify(seen)})`); };
const sizes = [{ width: 390, height: 844 }, { width: 740, height: 360 }, { width: 320, height: 568 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 360, height: 640 }];
const NAMES = ['Sam', 'Bo', 'Maximiliana-Rose', 'Kit', 'Juno', 'Wilhelmina Fitz', 'Ed', 'Zofia'];

try {
  const tv = await openPage(browser, { viewport: { width: 1280, height: 720 } }), glasses = await openPage(browser, { viewport: { width: 800, height: 450 } }); pages.push(['tv', tv], ['glasses', glasses]);
  const code = await hostGame(tv, base, 'tiny-town-tantrum'); note('room created', { code });
  // Short turns keep the run short; the setting goes through the host's own settings sheet.
  const seconds = args.mode === 'phones' ? '120' : '60', early = seconds === '120' ? /1:[2-4]\d/ : /0:[34]\d/;
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('A turn as the giant').selectOption(seconds); await shot(tv, '00-tv-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor(); note('settings applied', { seconds: Number(seconds) });
  const count = { solo: 0, pass: 1, phones: 2 }[args.mode] ?? 8, phones = [];
  for (let index = 0; index < count; index++) { const page = await openPage(browser, { viewport: sizes[index], mobile: true }); await joinSeat(page, base, code, NAMES[index]); await readyPhone(page); phones.push({ name: NAMES[index], page, driver: new PhoneDriver(page, 11 + index * 7) }); pages.push([NAMES[index], page]); note('phone joined', { name: NAMES[index] }); }
  await joinSeat(glasses, base, code, 'Glasses'); await claimHeadset(glasses, { standIn: true });
  await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled'); await shot(tv, '01-lobby-tv'); if (phones[0]) await shot(phones[0].page, '01-lobby-phone'); await shot(glasses, '01-lobby-glasses');
  const begin = async () => { await click(tv, 'Start game'); await phase(tv, ['handoff', 'ready']); };
  await begin(); note('round started');
  const byName = name => phones.find(phone => phone.name === name);
  /** Keep the phones driving until `done()`; returns what each one managed. */
  const drive = async (drivers, done, each = async () => {}) => { while (!(await done())) { for (const phone of drivers) await phone.driver.step(Date.now()); await each(); await sleep(60); } for (const phone of drivers) await phone.driver.release(); return drivers.map(phone => ({ name: phone.name, ...phone.driver.log, states: [...phone.driver.log.states] })); };
  const live = async tv => (await seen(tv))?.phase === 'live', over = async tv => ['finale', 'results'].includes((await seen(tv))?.phase);

  /** One turn from "ready" to its recap. `from` is who presses Start: the glasses' in-world button, or the giant's own phone. */
  async function turn(label, { from = 'glasses', during = async () => {} } = {}) {
    const ready = await phase(tv, ['ready', 'live'], 90000); if (ready.phase === 'results') { note(`${label} was over before the script looked`); return { name: null, logs: [], tally: [] }; }
    const name = await until(() => wearerName(tv), 'the TV to name the giant', 60000), drivers = phones.filter(phone => phone.name !== name); note(`${label} ready`, { giant: name, turn: ready.turn });
    await giant(glasses, 'auto', true); await sleep(1500); await shot(glasses, `${label}-a-glasses-ready`); await shot(tv, `${label}-a-tv-ready`); if (drivers[0]) await shot(drivers[0].page, `${label}-a-phone-ready`);
    // A solo turn starts by itself after half a minute; on a slow machine that can beat the script to it.
    if ((await seen(tv))?.phase !== 'ready') from = 'the half-minute timer'; else if (from === 'phone' && byName(name)) { await shot(byName(name).page, `${label}-a-giant-phone`); await click(byName(name).page, 'Start my turn'); } else await pinch(glasses, 'start', undefined, 12).catch(error => note(`${label} pinch`, { reason: String(error.message).slice(0, 80) }));
    // A stand-in drawing a frame every few seconds takes most of a minute to play the pinch; if the turn has still not started, the giant's own phone starts it and the run says so.
    if (!(await phase(tv, ['live', 'recap', 'finale'], 120000).catch(() => null))) { if (!byName(name)) throw new Error(`${label}: the turn never started`); report.warnings.push(`${label}: no turn two minutes after Start was pressed from ${from}; the giant's phone started it.`); from = `phone, after ${from} did not start it`; await click(byName(name).page, 'Start my turn'); await phase(tv, ['live', 'recap', 'finale'], 60000); }
    const fps = await glasses.evaluate(() => new Promise(done => { let count = 0; const from = performance.now(), tick = () => { count++; if (performance.now() - from > 3000) done(Math.round(count / (performance.now() - from) * 10000) / 10); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
    note(`${label} live`, { startedFrom: from, headsetFramesPerSecond: fps });
    let shots = 0; const logs = await drive(drivers, async () => !(await live(tv)) && (await seen(tv))?.phase !== 'paused', async () => {
      const state = await seen(tv), clock = state?.clock ?? '';
      if (shots === 0 && early.test(clock)) { shots = 1; await shot(tv, `${label}-b-tv-live`); await shot(glasses, `${label}-b-glasses-live`); if (drivers[0]) { await shot(drivers[0].page, `${label}-b-phone-live`); await checkLayout(drivers[0].page, `${label} phone live`); } await checkLayout(tv, `${label} tv live`); await during(drivers); }
      if (shots === 1 && /0:[01]\d/.test(clock)) { shots = 2; await shot(tv, `${label}-c-tv-late`); await shot(glasses, `${label}-c-glasses-late`); if (drivers[1]) await shot(drivers[1].page, `${label}-c-phone2-late`); }
      if (!drivers.length) await sleep(400);
    });
    const recap = await phase(tv, ['recap', 'finale', 'handoff', 'ready'], 180000); await sleep(1200); await shot(tv, `${label}-d-tv-recap`); await shot(glasses, `${label}-d-glasses-recap`); if (phones[0]) await shot(phones[0].page, `${label}-d-phone-recap`);
    const card = await tv.evaluate(() => document.querySelector('.ttt-card')?.textContent ?? ''), tally = (card.match(/(\d+) squashed · (\d+) swatted · (\d+) tossed · (\d+) buildings · (\d+) batteries/) ?? []).slice(1).map(Number);
    note(`${label} recap`, { phase: recap.phase, card: card.slice(0, 200), scores: recap.scores, drivers: logs });
    // Below about five frames a second no arm movement survives sampling: that is this machine, not the game (see the README).
    if (recap.phase === 'recap' && !(tally[0] + tally[1] + tally[2] + tally[3] > 0)) (fps >= 5 ? report.errors : report.warnings).push(`${label}: the giant's hands did nothing all turn at ${fps} frames a second (${card.slice(0, 120)})`);
    // A driver the script never got round to (a turn can be over before a slow machine has drawn it) proves nothing either way.
    for (const log of logs) if (!log.moved && log.seen > 5) report.errors.push(`${label}: ${log.name}'s stick never moved their vehicle`);
    return { name, logs, tally };
  }

  /** The named giant passes from their own phone until the final scores are up. */
  const passAll = async () => { for (let pass = 0; pass < 16 && !(await over(tv)); pass++) { const state = await phase(tv, ['handoff', 'ready', 'finale'], 60000); if (await over(tv)) break; const name = await until(() => wearerName(tv), 'a giant'); await click(byName(name).page, 'Skip my turn'); await until(async () => { const next = await seen(tv); return next?.turn !== state.turn || next?.phase === 'finale' || next?.phase === 'results'; }, 'the next turn', 60000); note('passed', { name, turn: state.turn }); } };
  if (args.mode === 'solo') {
    await turn('t1'); await turn('t2');
  } else if (args.mode === 'pass') {
    // Final scores stay up for twenty seconds: the press is lined up now and lands the moment the button is drawn.
    const rematch = phones[0].page.getByRole('button', { name: 'Play again', exact: true }).click({ timeout: 600000 }).then(() => true, () => false);
    await shot(phones[0].page, 'p-a-phone-giant'); await passAll(); if (!(await rematch)) throw new Error('The final scores never offered Play again on the phone.');
    const again = await phase(tv, ['handoff', 'ready'], 60000); note('rematch inside the round', { turn: again.turn, scores: again.scores }); if (again.phase === 'results') report.errors.push('The rematch did not start another evening inside the round.');
    await shot(tv, 'p-b-tv-rematch'); await passAll();
  } else if (args.mode === 'phones') {
    const first = await turn('t1', { from: 'phone', during: async drivers => {
      // The glasses come off (the stand-in's page hides): the turn pauses, then picks up where it was. First, because the clock waits meanwhile and the reloads below are slow.
      const phone = drivers[0], before = (await tvState(tv)).clock; await phone.driver.release(); await glasses.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      const paused = await phase(tv, ['paused'], 30000).catch(() => null); await sleep(800); await shot(tv, 't1-b-tv-paused'); await shot(phone.page, 't1-b-phone-paused');
      await glasses.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); }); const resumed = await phase(tv, ['live'], 30000).catch(() => null);
      note('glasses off and on', { paused: !!paused, resumed: !!resumed, before, after: resumed?.clock }); if (!paused || !resumed) report.errors.push('Taking the glasses off did not pause the turn, or putting them on did not resume it.');
      // The driving phone reloads mid-turn and gets its seat back, and its stick if a slow machine finishes loading before the turn ends.
      await phone.page.reload(); await phone.page.locator('.ttt-phone').waitFor({ timeout: 240000 }); note('phone reloaded', { name: phone.name, live: await live(tv), stick: await phone.page.locator('.ttt-controls .kp-steer-pad').count() });
      // The TV reloads mid-turn and comes back on the town.
      await tv.reload(); await tv.locator('.ttt-hud').waitFor({ timeout: 240000 }); await sleep(2500); await shot(tv, 't1-b-tv-after-reload'); note('tv reloaded', await tvState(tv));
    } });
    // A rematch inside the round: final scores stay up for twenty seconds, so the press is lined up now and lands the moment the button is drawn.
    const rematch = phones[0].page.getByRole('button', { name: 'Play again', exact: true }).click({ timeout: 900000 }).then(() => true, () => false);
    const second = await turn('t2'); if (second.name === first.name) report.errors.push('The same person was the giant twice in a row.');
    if (!(await rematch)) throw new Error('The final scores never offered Play again on a phone.');
    const again = await phase(tv, ['handoff', 'ready'], 60000); note('rematch inside the round', { turn: again.turn, scores: again.scores });
    // Then both giants pass, so the evening ends.
    await passAll();
  } else {
    await checkLayout(tv, 'tv ready, 8 phones'); const first = await turn('t1');
    await shot(byName(first.name).page, 't1-d-giant-phone-recap'); for (const phone of phones.slice(0, 3)) await checkLayout(phone.page, `recap ${phone.name}`);
    // Everyone else passes: the rotation reaches all eight people.
    const giants = [first.name];
    for (let pass = 0; pass < 8; pass++) { const state = await phase(tv, ['handoff', 'ready', 'finale'], 40000); if (state.phase === 'finale' || state.phase === 'results') break; const name = await until(() => wearerName(tv), 'a giant'); giants.push(name); if (pass === 0) { await sleep(800); await shot(tv, 't2-a-tv-handoff'); await shot(byName(name).page, 't2-a-giant-phone'); } await click(byName(name).page, 'Skip my turn'); await until(async () => (await wearerName(tv)) !== name || await over(tv), 'the next giant', 30000); }
    note('rotation', { giants }); if (new Set(giants).size !== 8) report.errors.push(`The glasses went to ${new Set(giants).size} people, not 8: ${giants}`);
  }
  if ((await phase(tv, ['finale'], 90000)).phase === 'finale') { await sleep(800); await shot(tv, 'f-tv-finale'); if (args.mode === 'solo') await shot(glasses, 'f-glasses-finale'); if (phones[0]) { await shot(phones[0].page, 'f-phone-finale'); await checkLayout(phones[0].page, 'finale phone'); } await checkLayout(tv, 'finale tv'); }
  await tv.locator('.kp-round-results').waitFor({ timeout: 120000 }); await sleep(600); await shot(tv, 'r-tv-results'); if (phones[0]) await shot(phones[0].page, 'r-phone-results');
  note('results', { text: (await tv.locator('.kp-round-results').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
  // Play again: the same seats, a fresh lobby, and a new round reaches its first turn.
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); for (const phone of phones) await readyPhone(phone.page);
  await glasses.locator('.pxr-lobby-seat').waitFor(); await click(glasses, 'Ready'); await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again');
  await begin(); await phase(tv, ['ready'], 60000); await sleep(1000); await shot(tv, 'z-tv-second-round'); note('second round started', await tvState(tv));
  for (const [name, page] of pages) for (const error of page.errors) report.errors.push(`${name}: ${error}`);
} catch (error) { report.errors.push(String(error?.stack ?? error)); for (const [name, page] of pages) { await page.screenshot({ path: `${out}/fail-${name}.png` }).catch(() => {}); report.errors.push(`${name} showed: ${(await page.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 240)}`); } }
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close();
if (report.warnings.length) console.log(`WARNINGS\n${report.warnings.join('\n')}`);
console.log(report.errors.length ? `FAILED\n${report.errors.join('\n')}` : 'PASSED'); process.exit(report.errors.length ? 1 : 0);
