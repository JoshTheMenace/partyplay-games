/**
 * Real-browser check of Something's Off on an isolated build: a TV page, a stand-in headset page and phone pages play
 * through the shell's own UI, in real time. Run from the platform root against a server you started:
 *
 *   HOST=127.0.0.1 npm run serve:isolated -- <run> 4450
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/somethings-off/tools/qa-room.mjs --port 4450 --mode phones
 *
 * phones: two people. One starts the turn from their phone; the other chooses a thing and a change through the real 3D
 *         view; the stand-in points and pinches at that change and at a thing the phone rattled as bait; the glasses go
 *         quiet (pause, resume); the reveal; the second turn starts from the in-world button; final scores; results; Play again.
 * solo:   the glasses and computer meddlers: two turns, final scores, results, Play again, a second round starts.
 * pass:   one person who passes every turn: final scores, the rematch button on their phone, passing again, results, Play again.
 * full:   eight phones and the glasses (the advertised maximum), all headless: one turn with seven meddlers, then every
 *         other wearer passes. Ten software-rendered 3D pages may not load in time on a busy machine; the real-socket test
 *         (tests/room.test.ts) covers the same roster without a browser.
 * On every look, the script also checks who was sent the secret: never the glasses, never the wearer's own phone, and the
 * TV only when the room says so. Screenshots and report.json go to --out (default output/xr-prototypes/somethings-off/qa-<mode>).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { KIND, KINDS, SLOTS, whyNot } from '../src/model.ts';
import { Wearer, press, sent, sleep, tapSlot } from './drive.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4450' }, mode: { type: 'string', default: 'phones' }, out: { type: 'string' } } });
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? `output/xr-prototypes/somethings-off/qa-${args.mode}`, report = { mode: args.mode, base, steps: [], errors: [], warnings: [] };
mkdirSync(out, { recursive: true });
const browser = await launch(), pages = [], note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` }).catch(error => note(`screenshot ${name} failed`, { reason: String(error.message).slice(0, 80) }));
const until = async (check, what, ms = 120000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { const value = await check(); if (value) return value; } throw new Error(`Timed out: ${what}`); };
/** The public view the TV was sent, or `{ phase: 'results' }` once the platform's results screen is up (every wait ends there). */
const seen = async tv => (await tv.locator('.kp-round-results').count()) ? { phase: 'results', scores: [] } : (await sent(tv))?.view ?? null;
const phase = (tv, wanted, ms) => until(async () => { const view = await seen(tv); return view && (view.phase === 'results' || wanted.includes(view.phase)) ? view : null; }, `TV phase ${wanted}`, ms);
const stage = (tv, wanted, ms) => until(async () => { const view = await seen(tv); return view && (view.phase !== 'live' && view.phase !== 'paused' || wanted.includes(view.stage)) ? view : null; }, `stage ${wanted}`, ms);
/** Anything wider than its box, or a page that scrolls sideways. */
const layout = page => page.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('.so-hud *, .so-phone *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow !== 'visible' && !node.closest('.so-scores')).map(node => node.className || node.tagName).slice(0, 6) }));
const checkLayout = async (page, label) => { const found = await layout(page); note(`layout ${label}`, found); if (found.scrollWidth > found.width + 1 || found.clipped.length) report.errors.push(`${label}: layout overflows (${JSON.stringify(found)})`); };
const sizes = [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 }, { width: 568, height: 320 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 360, height: 640 }];
const NAMES = ['Sam', 'Bo', 'Maximiliana-Rose', 'Kit', 'Juno', 'Wilhelmina Fitzy', 'Ed', 'Zofia'];

try {
  const tv = await openPage(browser, { viewport: { width: 1280, height: 720 } }), glasses = await openPage(browser, { viewport: { width: 800, height: 450 } }); pages.push(['tv', tv], ['glasses', glasses]);
  const code = await hostGame(tv, base, 'somethings-off'); note('room created', { code });
  // The shortest hunt keeps the run short; the setting goes through the host's own settings sheet.
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('The hunt lasts').selectOption('30'); await shot(tv, '00-tv-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor(); note('settings applied', { hunt: 30 });
  const count = { solo: 0, pass: 1, phones: 2 }[args.mode] ?? 8, phones = [];
  for (let index = 0; index < count; index++) { const page = await openPage(browser, { viewport: sizes[index], mobile: true }); await joinSeat(page, base, code, NAMES[index]); await readyPhone(page); phones.push({ name: NAMES[index], page }); pages.push([NAMES[index], page]); note('phone joined', { name: NAMES[index] }); }
  await joinSeat(glasses, base, code, 'Glasses'); await claimHeadset(glasses, { standIn: true });
  await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled'); await shot(tv, '01-lobby-tv'); if (phones[0]) await shot(phones[0].page, '01-lobby-phone'); await shot(glasses, '01-lobby-glasses');
  const begin = async () => { await click(tv, 'Start game'); await phase(tv, ['handoff', 'ready'], 240000); };
  await begin(); note('round started');
  const wearer = new Wearer(glasses, () => sleep(120)), byName = name => phones.find(phone => phone.name === name), over = async () => ['finale', 'results'].includes((await seen(tv))?.phase);
  const nameOf = view => view.roster.find(seat => seat.id === view.wearer)?.name ?? null;
  /** Who was sent the secret, on every screen the script can see. */
  const secrets = async label => {
    const view = (await sent(tv))?.view; if (!view) return;
    const told = { glasses: !!(await sent(glasses))?.secret, tv: !!(await sent(tv))?.secret, phones: Object.fromEntries(await Promise.all(phones.map(async phone => [phone.name, !!(await sent(phone.page))?.secret]))) };
    note(`secrets ${label}`, { ...told, spoilers: view.spoilers, wearer: nameOf(view) });
    if (told.glasses) report.errors.push(`${label}: the glasses were sent the secret`);
    if (told.tv && !view.spoilers) report.errors.push(`${label}: the TV was sent the secret in a room where the wearer can see it`);
    if (told.phones[nameOf(view)]) report.errors.push(`${label}: the wearer's own phone was sent the secret`);
  };

  /** One turn from "ready" to the next handoff. `from` is who presses Start: the glasses' in-world button, or the wearer's own phone. */
  async function turn(label, { from = 'glasses', quiet = false } = {}) {
    const ready = await phase(tv, ['ready', 'live'], 120000); if (ready.phase === 'results') { note(`${label} was over before the script looked`); return null; }
    const name = nameOf(ready), meddlers = phones.filter(phone => phone.name !== name); note(`${label} ready`, { wearer: name, turn: ready.turn, saboteurs: ready.saboteurs });
    // A turn starts by itself half a minute after the glasses go on, and software-rendered screenshots are slow: look at all the screens at once.
    await Promise.all([shot(glasses, `${label}-a-glasses-ready`), shot(tv, `${label}-a-tv-ready`), meddlers[0] && shot(meddlers[0].page, `${label}-a-phone-ready`), byName(name) && shot(byName(name).page, `${label}-a-wearer-phone`), secrets(`${label} ready`)]);
    if ((await seen(tv))?.phase !== 'ready') from = 'the half-minute timer'; else if (from === 'phone' && byName(name)) { if (!(await press(byName(name).page, 'Start my turn'))) from = 'the half-minute timer'; } else if (!(await wearer.start())) note(`${label}: no Start button in the glasses`);
    if (!(await phase(tv, ['live', 'recap', 'finale'], 60000).catch(() => null))) { if (!byName(name)) throw new Error(`${label}: the turn never started`); report.warnings.push(`${label}: no turn a minute after Start was pressed from ${from}; the wearer's phone started it.`); from = `phone, after ${from} did not start it`; await click(byName(name).page, 'Start my turn'); await phase(tv, ['live', 'recap', 'finale'], 60000); }
    const fps = await glasses.evaluate(() => new Promise(done => { let frames = 0; const began = performance.now(), tick = () => { frames++; if (performance.now() - began > 2000) done(Math.round(frames / (performance.now() - began) * 10000) / 10); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
    note(`${label} live`, { startedFrom: from, headsetFramesPerSecond: fps });

    // The study: the first meddler chooses through the real 3D view (tap a thing, tap what to do); the wearer looks along the shelves.
    let chosen = null; const first = meddlers[0];
    if (first) {
      const told = await until(async () => (await sent(first.page))?.secret, 'the meddler to be told', 20000).catch(() => null);
      if (told) {
        const kind = KINDS.indexOf('flip'), slot = told.now.findIndex(look => !whyNot('flip', look) && !told.changes.some(change => change.a === told.now.indexOf(look)));
        await tapSlot(first.page, slot); await sleep(1500); await shot(first.page, `${label}-b-phone-zoomed`); await checkLayout(first.page, `${label} phone choosing`);
        const pressed = await press(first.page, KIND.flip.label); await sleep(900); await shot(first.page, `${label}-b-phone-chosen`);
        const mine = (await sent(first.page))?.secret?.changes.find(change => change.a === slot && change.kind === kind); chosen = mine ? slot : null;
        note(`${label} phone chose`, { name: first.name, slot, pressed, accepted: !!mine }); if (!mine) report.warnings.push(`${label}: ${first.name}'s tap and Flip did not become a choice before the lights went out (a slow page can miss the 20 seconds).`);
      } else report.errors.push(`${label}: ${first.name}'s phone was never sent the cabinet`);
    }
    await wearer.look(.7, .05, 12); await shot(tv, `${label}-b-tv-study`); await shot(glasses, `${label}-b-glasses-study`); await checkLayout(tv, `${label} tv study`); await wearer.look(-.7, -.2, 12); await wearer.look(0, 0, 8); await secrets(`${label} study`);
    // The dark.
    const dark = await stage(tv, ['dark', 'hunt'], 60000); if (dark.stage === 'dark') { await sleep(2500); await shot(tv, `${label}-c-tv-dark`); await shot(glasses, `${label}-c-glasses-dark`); if (first) await shot(first.page, `${label}-c-phone-dark`); await secrets(`${label} dark`); }
    const hunt = await stage(tv, ['hunt'], 60000); note(`${label} hunt`, { heard: hunt.heard?.map(kind => KINDS[kind]), saboteurs: hunt.saboteurs });
    if (hunt.phase === 'live') {
      await sleep(600); await shot(tv, `${label}-d-tv-hunt`); await shot(glasses, `${label}-d-glasses-hunt`); if (first) { await shot(first.page, `${label}-d-phone-hunt`); await checkLayout(first.page, `${label} phone hunt`); } await checkLayout(tv, `${label} tv hunt`); await secrets(`${label} hunt`);
      // The wearer points at a change and pinches. Which one: the script may know (a phone's secret); the glasses' page is never asked.
      const secret = first ? (await sent(first.page))?.secret : null, target = chosen ?? secret?.changes.find(change => !change.found)?.a ?? null;
      if (target !== null) {
        const aimed = await wearer.pointAt(target, 10); await wearer.pinch(6); await sleep(700); const after = (await sent(tv))?.view;
        note(`${label} accused a change`, { slot: target, aimed, found: after?.tally.found, events: after?.events.slice(-2).map(event => event.k) });
        if (!after?.found.some(found => found.a === target || found.b === target)) (fps >= 4 ? report.errors : report.warnings).push(`${label}: pointing and pinching at slot ${target} did not find it (aimed: ${aimed}, ${fps} frames a second)`);
        await Promise.all([shot(tv, `${label}-e-tv-found`), shot(glasses, `${label}-e-glasses-found`)]);
      }
      // Bait: a phone rattles an innocent thing; the wearer falls for it.
      if (first && secret) try {
        const busy = new Set(secret.changes.flatMap(change => [change.a, change.b])), innocent = Array.from({ length: SLOTS }, (_, slot) => slot).find(slot => !busy.has(slot) && slot % 9 === 4) ?? 4;
        await tapSlot(first.page, innocent); await sleep(1200); const rattled = await press(first.page, 'Bait'); await sleep(700); await shot(first.page, `${label}-f-phone-rattled`); await shot(tv, `${label}-f-tv-rattle`);
        const before = (await sent(tv))?.view; await wearer.pointAt(innocent, 10); await wearer.pinch(6); await sleep(700); const after = (await sent(tv))?.view;
        note(`${label} bait`, { slot: innocent, rattled, rattles: before?.events.filter(event => event.k === 'rattle').length, wrong: after?.tally.wrong, last: after?.events.at(-1) });
        if (!rattled || !before?.events.some(event => event.k === 'rattle' && event.s === innocent)) report.errors.push(`${label}: the phone's rattle did not happen`);
        else if (after?.tally.wrong !== 1) (fps >= 4 ? report.errors : report.warnings).push(`${label}: the wrong accusation did not land`);
        await shot(tv, `${label}-g-tv-wrong`); await shot(glasses, `${label}-g-glasses-wrong`);
      } catch (error) { if ((await seen(tv))?.stage === 'hunt') throw error; report.warnings.push(`${label}: the hunt ended before the bait could be played (${fps} frames a second)`); }
      await wearer.rest();
      // The glasses come off (the stand-in's page hides): the hunt pauses, then picks up where it was.
      if (quiet && (await seen(tv))?.phase === 'live') {
        const before = (await seen(tv)).left; await glasses.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
        const paused = await phase(tv, ['paused'], 30000).catch(() => null); await sleep(600); await shot(tv, `${label}-h-tv-paused`); if (first) await shot(first.page, `${label}-h-phone-paused`);
        await glasses.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); }); const resumed = await phase(tv, ['live'], 30000).catch(() => null);
        note('glasses off and on', { paused: paused?.phase === 'paused', resumed: resumed?.phase === 'live', before, after: resumed?.left }); if (paused?.phase !== 'paused' || resumed?.phase !== 'live') report.errors.push('Taking the glasses off did not pause the hunt, or putting them on did not resume it.');
      }
    }
    // The reveal: each change in turn, then the sums.
    const recap = await phase(tv, ['recap', 'finale', 'handoff', 'ready'], 90000);
    if (recap.phase === 'recap') { await sleep(3600); await shot(tv, `${label}-i-tv-reveal`); await shot(glasses, `${label}-i-glasses-reveal`); if (phones[0]) await shot(phones[0].page, `${label}-i-phone-reveal`); await checkLayout(tv, `${label} tv reveal`);
      const reveal = recap.reveal; note(`${label} reveal`, { items: reveal.items.map(item => `${recap.roster.find(seat => seat.id === item.by)?.name} ${KINDS[item.kind]} ${item.found ? 'found' : 'survived'} +${item.pay}`), gains: reveal.gains, wrongs: reveal.wrongs });
      await until(async () => { const view = await seen(tv); return view?.phase !== 'recap' || Date.now() - began > 0 && (await tv.locator('.so-gains').count()) > 0; }, 'the sums', 60000).catch(() => {}); await sleep(500); await shot(tv, `${label}-j-tv-sums`); if (phones[0]) await shot(phones[0].page, `${label}-j-phone-sums`); await shot(glasses, `${label}-j-glasses-sums`); }
    return { name };
  }
  const began = Date.now();
  /** The named wearer passes from their own phone until the final scores are up. */
  const passAll = async () => { for (let pass = 0; pass < 16 && !(await over()); pass++) { const view = await phase(tv, ['handoff', 'ready', 'finale'], 60000); if (await over()) break; const name = nameOf(view); await click(byName(name).page, 'Skip my turn'); await until(async () => { const next = await seen(tv); return next?.turn !== view.turn || next?.phase === 'finale' || next?.phase === 'results'; }, 'the next turn', 60000); note('passed', { name, turn: view.turn }); } };

  if (args.mode === 'solo') { await turn('t1'); await phase(tv, ['handoff', 'ready', 'finale'], 60000); await turn('t2'); }
  else if (args.mode === 'pass') {
    // Final scores stay up for twenty seconds: the press is lined up now and lands the moment the button is drawn.
    const rematch = phones[0].page.getByRole('button', { name: 'Play again', exact: true }).click({ timeout: 600000 }).then(() => true, () => false);
    await shot(phones[0].page, 'p-a-phone-wearer'); await passAll(); if (!(await rematch)) throw new Error('The final scores never offered Play again on the phone.');
    const again = await phase(tv, ['handoff', 'ready'], 60000); note('rematch inside the round', { turn: again.turn, scores: again.scores }); if (again.phase === 'results') report.errors.push('The rematch did not start another evening inside the round.');
    await shot(tv, 'p-b-tv-rematch'); await passAll();
  } else if (args.mode === 'phones') {
    const first = await turn('t1', { from: 'phone', quiet: true }); await phase(tv, ['handoff', 'ready', 'finale'], 60000);
    const second = await turn('t2'); if (second && first && second.name === first.name) report.errors.push('The same person wore the glasses twice in a row.');
  } else {
    await checkLayout(tv, 'tv ready, 8 phones'); const first = await turn('t1'); for (const phone of phones.slice(0, 4)) await checkLayout(phone.page, `after the turn: ${phone.name}`);
    // Everyone else passes: the rotation reaches all eight people.
    const worn = [first?.name];
    for (let pass = 0; pass < 8; pass++) { const view = await phase(tv, ['handoff', 'ready', 'finale'], 60000); if (view.phase === 'finale' || view.phase === 'results') break; const name = nameOf(view); worn.push(name); if (pass === 0) { await sleep(800); await shot(tv, 't2-a-tv-handoff'); await shot(byName(name).page, 't2-a-wearer-phone'); } await click(byName(name).page, 'Skip my turn'); await until(async () => nameOf((await seen(tv)) ?? view) !== name || await over(), 'the next wearer', 30000); }
    note('rotation', { worn }); if (new Set(worn).size !== 8) report.errors.push(`The glasses went to ${new Set(worn).size} people, not 8: ${worn}`);
  }
  if ((await phase(tv, ['finale'], 120000)).phase === 'finale') { await sleep(800); await shot(tv, 'f-tv-finale'); if (args.mode === 'solo') await shot(glasses, 'f-glasses-finale'); if (phones[0]) { await shot(phones[0].page, 'f-phone-finale'); await checkLayout(phones[0].page, 'finale phone'); } await checkLayout(tv, 'finale tv'); }
  await tv.locator('.kp-round-results').waitFor({ timeout: 120000 }); await sleep(600); await shot(tv, 'r-tv-results'); if (phones[0]) await shot(phones[0].page, 'r-phone-results');
  note('results', { text: (await tv.locator('.kp-round-results').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
  // Play again: the same seats, a fresh lobby, and a new round reaches its first turn.
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); for (const phone of phones) await readyPhone(phone.page);
  await glasses.locator('.pxr-lobby-seat').waitFor(); await click(glasses, 'Ready'); await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again');
  await begin(); const again = await phase(tv, ['ready'], 120000); await sleep(1000); await shot(tv, 'z-tv-second-round'); note('second round started', { phase: again.phase, turn: again.turn, scores: again.scores });
  for (const [name, page] of pages) for (const error of page.errors) report.errors.push(`${name}: ${error}`);
} catch (error) { report.errors.push(String(error?.stack ?? error)); for (const [name, page] of pages) { await page.screenshot({ path: `${out}/fail-${name}.png` }).catch(() => {}); report.errors.push(`${name} showed: ${(await page.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 240)}`); } }
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close();
if (report.warnings.length) console.log(`WARNINGS\n${report.warnings.join('\n')}`);
console.log(report.errors.length ? `FAILED\n${report.errors.join('\n')}` : 'PASSED'); process.exit(report.errors.length ? 1 : 0);
