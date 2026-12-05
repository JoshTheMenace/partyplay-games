/**
 * Real-browser check of Bad Advice on an isolated build: a TV page, a stand-in headset page and phone pages play through
 * the shell's own UI, in real time. Run from the platform root against a server you started:
 *
 *   HOST=127.0.0.1 npm run serve:isolated -- <run> 4462
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node --import tsx packages/games/bad-advice/tools/qa-room.mjs --port 4462 --mode phones
 *
 * phones: two people. One starts the turn from their phone; the other is an adviser beside two computer advisers and
 *         plants a flag through the phone's own controls; the stand-in points, pinches and holds: a deed the script
 *         expects to be wrong, the glasses go quiet (pause, resume), a deed it expects to be right, a two-step
 *         contraption; the accusation; the reveal; the second turn starts from the in-world button; final scores;
 *         results; Play again.
 * solo:   the glasses and three computer advisers, two turns: deeds, a contraption left to run out of its 45 seconds,
 *         accusations, final scores, results, Play again, a second round starts.
 * pass:   one person who passes every turn: final scores, the rematch button on their phone, passing again, results, Play again.
 * full:   eight phones and the glasses (the advertised maximum), all headless: one turn with seven advisers, then every
 *         other wearer passes. Ten software-rendered 3D pages may not load in time on a busy machine; the real-socket test
 *         (tests/room.test.ts) covers the same roster without a browser.
 * On every look the script checks who was sent a secret (never the glasses, never the TV, never the wearer's own phone;
 * an adviser's phone only while a turn is live) and that the TV's and the glasses' public view names no liar and no answer
 * before the game has told everyone. Screenshots and report.json go to --out (default output/xr-prototypes/bad-advice/qa-<mode>).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { fitting } from '../src/model.ts';
import { Wearer, plant, press, sent, sleep, spoilers } from './drive.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4462' }, mode: { type: 'string', default: 'phones' }, out: { type: 'string' } } });
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? `output/xr-prototypes/bad-advice/qa-${args.mode}`, report = { mode: args.mode, base, steps: [], errors: [], warnings: [] };
mkdirSync(out, { recursive: true });
const browser = await launch(), pages = [], note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` }).catch(error => note(`screenshot ${name} failed`, { reason: String(error.message).slice(0, 80) }));
const until = async (check, what, ms = 120000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { const value = await check(); if (value) return value; } throw new Error(`Timed out: ${what}`); };
/** The public view the TV was sent, or `{ phase: 'results' }` once the platform's results screen is up (every wait ends there). */
const seen = async tv => (await tv.locator('.kp-round-results').count()) ? { phase: 'results', scores: [] } : (await sent(tv))?.view ?? null;
const phase = (tv, wanted, ms) => until(async () => { const view = await seen(tv); return view && (view.phase === 'results' || wanted.includes(view.phase)) ? view : null; }, `TV phase ${wanted}`, ms);
/** Wait for a stage of a contraption (or for the turn to be over). */
const stage = (tv, wanted, round, ms) => until(async () => { const view = await seen(tv); return view && (view.phase !== 'live' && view.phase !== 'paused' || wanted.includes(view.stage) && (round === undefined || view.round >= round)) ? view : null; }, `stage ${wanted}`, ms);
/** Anything wider than its box (unless it is meant to end in an ellipsis), or a page that scrolls sideways. */
const layout = page => page.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('.ba-hud *, .ba-phone *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow !== 'visible' && getComputedStyle(node).textOverflow !== 'ellipsis').map(node => node.className || node.tagName).slice(0, 6) }));
const checkLayout = async (page, label) => { const found = await layout(page); note(`layout ${label}`, found); if (found.scrollWidth > found.width + 1 || found.clipped.length) report.errors.push(`${label}: layout overflows (${JSON.stringify(found)})`); };
const sizes = [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 }, { width: 568, height: 320 }, { width: 360, height: 640 }, { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 360, height: 640 }];
const NAMES = ['Sam', 'Bo', 'Maximiliana-Rose', 'Kit', 'Juno', 'Wilhelmina Fitzy', 'Ed', 'Zofia'];

try {
  const tv = await openPage(browser, { viewport: { width: 1280, height: 720 } }), glasses = await openPage(browser, { viewport: { width: 800, height: 450 } }); pages.push(['tv', tv], ['glasses', glasses]);
  const code = await hostGame(tv, base, 'bad-advice'); note('room created', { code });
  // The setting goes through the host's own settings sheet: the longest clock, because the script stops to take slow screenshots.
  await click(tv, 'Settings'); await click(tv, 'Game rules'); const pace = '45'; await tv.getByLabel('Each contraption gets').selectOption(pace); await shot(tv, '00-tv-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor(); note('settings applied', { pace });
  const count = { solo: 0, pass: 1, phones: 2 }[args.mode] ?? 8, phones = [];
  for (let index = 0; index < count; index++) { const page = await openPage(browser, { viewport: sizes[index], mobile: true }); await joinSeat(page, base, code, NAMES[index]); await readyPhone(page); phones.push({ name: NAMES[index], page }); pages.push([NAMES[index], page]); note('phone joined', { name: NAMES[index] }); }
  await joinSeat(glasses, base, code, 'Glasses'); await claimHeadset(glasses, { standIn: true });
  await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled'); await shot(tv, '01-lobby-tv'); if (phones[0]) await shot(phones[0].page, '01-lobby-phone'); await shot(glasses, '01-lobby-glasses');
  const begin = async () => { await click(tv, 'Start game'); await phase(tv, ['handoff', 'ready'], 240000); };
  await begin(); note('round started');
  // The stand-in moves a frame of its own page at a time (at two frames a second a timer would point at where a card was drawn, not where
  // it is), and in as few frames as pointing takes: the eased, many-frame moves are for the demo's stepped clock.
  const wearer = new Wearer(glasses, () => Promise.all([sleep(60), glasses.evaluate(() => new Promise(done => requestAnimationFrame(() => done())))])), byName = name => phones.find(phone => phone.name === name), over = async () => ['finale', 'results'].includes((await seen(tv))?.phase);
  const nameOf = view => view.roster.find(seat => seat.id === view.wearer)?.name ?? null, idOf = (view, name) => view.roster.find(seat => seat.name === name)?.id;
  /** Who was sent a secret, and what the public view gives away, on every screen the script can see. */
  const secrets = async label => {
    const onTv = await sent(tv), view = onTv?.view; if (!view) return;
    const onGlasses = await sent(glasses), told = { glasses: !!onGlasses?.secret, tv: !!onTv.secret, phones: Object.fromEntries(await Promise.all(phones.map(async phone => [phone.name, !!(await sent(phone.page))?.secret]))) };
    const leaks = [...spoilers(view).map(key => `TV ${key}`), ...(onGlasses?.view ? spoilers(onGlasses.view).map(key => `glasses ${key}`) : [])], live = view.phase === 'live' || view.phase === 'paused';
    note(`secrets ${label}`, { ...told, wearer: nameOf(view), phase: view.phase, stage: view.stage, leaks });
    if (told.glasses) report.errors.push(`${label}: the glasses were sent a secret`);
    if (told.tv) report.errors.push(`${label}: the TV was sent a secret`);
    if (told.phones[nameOf(view)]) report.errors.push(`${label}: the wearer's own phone was sent a secret`);
    // A phone's last snapshot can be a moment older than the TV's: look again before calling it a leak.
    if (!live && Object.values(told.phones).some(Boolean)) { await sleep(900); const still = (await Promise.all(phones.map(async phone => (await sent(phone.page))?.secret ? phone.name : null))).filter(Boolean), view2 = (await sent(tv))?.view; if (still.length && view2 && view2.phase !== 'live' && view2.phase !== 'paused') report.errors.push(`${label}: ${still} still held a secret outside a live turn`); }
    if (leaks.length) report.errors.push(`${label}: a public view names ${leaks.join(', ')}`);
  };

  /** One turn from "ready" to the reveal. `from` is who presses Start: the glasses' in-world button, or the wearer's own phone. */
  async function turn(label, { from = 'glasses', quiet = false, runOut = false } = {}) {
    const ready = await phase(tv, ['ready', 'live'], 120000); if (ready.phase === 'results') { note(`${label} was over before the script looked`); return null; }
    const name = nameOf(ready), advisers = phones.filter(phone => phone.name !== name), first = advisers[0]; note(`${label} ready`, { wearer: name, turn: ready.turn, advisers: ready.advisers.length });
    // A turn starts by itself half a minute after the glasses go on, and software-rendered screenshots are slow: look at all the screens at once.
    await Promise.all([shot(glasses, `${label}-a-glasses-ready`), shot(tv, `${label}-a-tv-ready`), first && shot(first.page, `${label}-a-phone-ready`), byName(name) && shot(byName(name).page, `${label}-a-wearer-phone`), secrets(`${label} ready`)]);
    if ((await seen(tv))?.phase !== 'ready') from = 'the half-minute timer'; else if (from === 'phone' && byName(name)) { if (!(await press(byName(name).page, 'Start my turn'))) from = 'the half-minute timer'; } else if (!(await wearer.start())) note(`${label}: no Start button in the glasses`);
    if (!(await phase(tv, ['live', 'recap', 'finale'], 60000).catch(() => null))) { if (!byName(name)) throw new Error(`${label}: the turn never started`); report.warnings.push(`${label}: no turn a minute after Start was pressed from ${from}; the wearer's phone started it.`); from = `phone, after ${from} did not start it`; await click(byName(name).page, 'Start my turn'); await phase(tv, ['live', 'recap', 'finale'], 60000); }
    const fps = await glasses.evaluate(() => new Promise(done => { let frames = 0; const began = performance.now(), tick = () => { frames++; if (performance.now() - began > 2000) done(Math.round(frames / (performance.now() - began) * 10000) / 10); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
    note(`${label} live`, { startedFrom: from, headsetFramesPerSecond: fps });
    const blame = fps >= 4 ? report.errors : report.warnings;

    for (let round = 0; round < ready.rounds; round++) {
      const advice = await stage(tv, ['advice', 'accuse'], round, 60000); if (advice.phase !== 'live' || advice.stage !== 'advice') break;
      if (advice.round > round) { report.warnings.push(`${label}: the script fell behind its screenshots and contraption ${round + 1} went by unplayed`); round = advice.round; }
      const tag = `${label}-c${round + 1}`, secret = first ? await until(async () => (await sent(first.page))?.secret, 'the adviser to be told', 15000).catch(() => null) : null, rig = advice.rig;
      if (first && !secret) report.errors.push(`${tag}: ${first.name}'s phone was never told its part`);
      // What the script expects of a thing: the liar's phone knows the answer; a helper's clue rules things out.
      const answer = secret?.answer ?? null, allowed = secret && !secret.liar ? fitting(secret.clues, rig.options, 0) : null, all = rig.options.map((_, option) => option);
      const wrong = answer ? all.find(option => !answer.includes(option)) : allowed ? all.find(option => !allowed.includes(option)) : undefined, right = answer ? answer[0] : allowed ? allowed[0] : 1 % all.length;
      // The adviser plants a flag through the real controls.
      if (first && secret) { const flagged = await plant(first.page, round % all.length), flags = await until(async () => { const nudges = (await sent(tv))?.view.nudges; return nudges?.length ? nudges : null; }, 'the flag on the TV', 5000).catch(() => []); note(`${tag} flag`, { name: first.name, pressed: flagged, nudges: flags }); if (!flags?.length) report.errors.push(`${tag}: the phone's flag did not reach the bench`); await checkLayout(first.page, `${tag} phone`); }
      await Promise.all([shot(tv, `${tag}-a-tv-advice`), shot(glasses, `${tag}-a-glasses-advice`), first && shot(first.page, `${tag}-a-phone-advice`), secrets(`${tag} advice`)]); await checkLayout(tv, `${tag} tv`);
      // The glasses come off (the stand-in's page hides): the turn pauses, then picks up where it was.
      if (quiet && round === 1) {
        const before = (await seen(tv)).left; await glasses.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
        const paused = await phase(tv, ['paused'], 30000).catch(() => null); await sleep(600); await shot(tv, `${tag}-b-tv-paused`); if (first) await shot(first.page, `${tag}-b-phone-paused`); const held = (await seen(tv))?.left;
        await glasses.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); }); const resumed = await phase(tv, ['live'], 30000).catch(() => null);
        note('glasses off and on', { paused: paused?.phase === 'paused', resumed: resumed?.phase === 'live', before, held, after: resumed?.left }); if (paused?.phase !== 'paused' || resumed?.phase !== 'live') report.errors.push('Taking the glasses off did not pause the turn, or putting them on did not resume it.');
      }
      if (runOut && round === ready.rounds - 1) { note(`${tag}: left to run out of time`); const result = await stage(tv, ['result', 'accuse'], round, 70000); note(`${tag} result`, { ok: result.result?.ok, why: result.result?.why }); if (result.stage === 'result' && result.result?.why !== 'time') report.errors.push(`${tag}: the clock ran out but the result says ${JSON.stringify(result.result)}`); await sleep(1500); await Promise.all([shot(tv, `${tag}-c-tv-timeout`), shot(glasses, `${tag}-c-glasses-timeout`)]); continue; }
      // The deed: point, pinch and hold, a step at a time, until the contraption is done or goes wrong.
      for (let step = 0; step < rig.steps; step++) {
        const now = (await seen(tv)); if (now.phase !== 'live' || now.stage !== 'advice' || now.round !== round) break;
        const option = round === 0 && wrong !== undefined ? wrong : answer ? answer[step] : all.find(candidate => !now.done.includes(candidate) && (step ? candidate !== right : candidate === right)) ?? right, aimed = await wearer.pointAt(now, option, 2, 3);
        if (step === 0) await shot(glasses, `${tag}-c-glasses-aimed`);
        const done = await wearer.hold(async () => { const view = await seen(tv); return view.phase !== 'live' || view.stage !== 'advice' || view.round !== round || view.done.length > now.done.length; }, 60), after = await seen(tv);
        note(`${tag} deed`, { option, expected: round === 0 && wrong !== undefined ? 'wrong' : answer ? 'right' : 'unknown', aimed, done, stage: after.stage, result: after.result, doneList: after.done });
        if (!done) blame.push(`${tag}: pointing and holding at thing ${option} did nothing (aimed: ${aimed}, ${fps} frames a second)`);
        else if (after.stage === 'result' && after.result) { if (after.result.chosen !== option && after.result.ok === false) blame.push(`${tag}: the result names thing ${after.result.chosen}, not ${option}`); if (answer && after.result.ok !== (round !== 0 || wrong === undefined)) (after.result.why === 'time' ? blame : report.errors).push(`${tag}: expected ${round === 0 ? 'a wrong' : 'a right'} deed, got ${JSON.stringify(after.result)}`); if (!answer && allowed && round === 0 && after.result.ok) report.errors.push(`${tag}: a thing the helper's clue rules out was right`); }
      }
      await wearer.rest(); await sleep(1700); await Promise.all([shot(tv, `${tag}-d-tv-result`), shot(glasses, `${tag}-d-glasses-result`), first && shot(first.page, `${tag}-d-phone-result`), secrets(`${tag} result`)]);
      if (round === 0) { await sleep(1800); await shot(tv, `${tag}-e-tv-result-late`); }
    }
    // The accusation: the liar's card if the script knows who lied, else the first.
    const accuse = await stage(tv, ['accuse'], undefined, 60000);
    if (accuse.phase === 'live' && accuse.stage === 'accuse') {
      // Fifteen seconds to choose, and one slow screenshot is most of that: point and pinch first, and look at the screens while the pinch is held.
      const liar = first && (await sent(first.page))?.secret?.liar ? accuse.advisers.indexOf(idOf(accuse, first.name)) : -1, card = liar >= 0 ? liar : 0, aimed = await wearer.pointCard(accuse, card, 2, 3);
      const [done] = await Promise.all([wearer.hold(async () => (await seen(tv)).phase !== 'live', 80), secrets(`${label} accuse`), checkLayout(tv, `${label} tv accuse`), first && checkLayout(first.page, `${label} phone accuse`), sleep(700).then(() => Promise.all([shot(glasses, `${label}-f-glasses-accuse`), shot(tv, `${label}-f-tv-accuse`), first && shot(first.page, `${label}-f-phone-accuse`)]))]); await wearer.rest();
      const picked = (await seen(tv)).reveal?.accused ?? null; note(`${label} accused`, { card, name: accuse.roster.find(seat => seat.id === accuse.advisers[card])?.name, knewLiar: liar >= 0, aimed, done, registered: picked === accuse.advisers[card] }); if (picked !== accuse.advisers[card]) blame.push(`${label}: pointing and holding at card ${card} did not accuse them (aimed: ${aimed}, ${fps} frames a second)`);
    }
    // The reveal: the accused card, any liar who got away, then the sums.
    const recap = await phase(tv, ['recap', 'finale', 'handoff', 'ready'], 60000);
    if (recap.phase === 'recap') {
      const reveal = recap.reveal, names = ids => ids.map(id => recap.roster.find(seat => seat.id === id)?.name); note(`${label} reveal`, { liars: names(reveal.liars), accused: names([reveal.accused])[0] ?? null, caught: reveal.caught, rounds: reveal.rounds, gains: reveal.gains });
      await sleep(2600); await Promise.all([shot(tv, `${label}-g-tv-reveal`), shot(glasses, `${label}-g-glasses-reveal`), phones[0] && shot(phones[0].page, `${label}-g-phone-reveal`)]); await checkLayout(tv, `${label} tv reveal`);
      await until(async () => (await seen(tv))?.phase !== 'recap' || (await tv.locator('.ba-sums').count()) > 0, 'the sums', 60000).catch(() => {}); await sleep(700); await Promise.all([shot(tv, `${label}-h-tv-sums`), shot(glasses, `${label}-h-glasses-sums`), phones[0] && shot(phones[0].page, `${label}-h-phone-sums`), secrets(`${label} sums`)]); await checkLayout(tv, `${label} tv sums`); if (phones[0]) await checkLayout(phones[0].page, `${label} phone sums`);
    }
    return { name };
  }
  /** The named wearer passes from their own phone until the final scores are up. */
  const passAll = async () => { for (let pass = 0; pass < 16 && !(await over()); pass++) { const view = await phase(tv, ['handoff', 'ready', 'finale'], 60000); if (await over()) break; const name = nameOf(view); await click(byName(name).page, 'Skip my turn'); await until(async () => { const next = await seen(tv); return next?.turn !== view.turn || next?.phase === 'finale' || next?.phase === 'results'; }, 'the next turn', 60000); note('passed', { name, turn: view.turn }); } };

  // One person alone wears the glasses twice.
  if (args.mode === 'solo') { await turn('t1', { runOut: true }); await phase(tv, ['handoff', 'ready', 'finale'], 60000); await turn('t2'); }
  else if (args.mode === 'pass') {
    // Final scores stay up for twenty seconds: the press is lined up now and lands the moment the button is drawn.
    const rematch = phones[0].page.getByRole('button', { name: 'Play again', exact: true }).click({ timeout: 600000 }).then(() => true, () => false);
    await shot(phones[0].page, 'p-a-phone-wearer'); await checkLayout(phones[0].page, 'wearer phone'); await passAll(); if (!(await rematch)) throw new Error('The final scores never offered Play again on the phone.');
    const again = await phase(tv, ['handoff', 'ready'], 60000); note('rematch inside the round', { turn: again.turn, scores: again.scores }); if (again.phase === 'results') report.errors.push('The rematch did not start another evening inside the round.');
    await shot(tv, 'p-b-tv-rematch'); await passAll();
  } else if (args.mode === 'phones') {
    const first = await turn('t1', { from: 'phone', quiet: true }); await phase(tv, ['handoff', 'ready', 'finale'], 60000);
    const second = await turn('t2'); if (second && first && second.name === first.name) report.errors.push('The same person wore the glasses twice in a row.');
  } else {
    await checkLayout(tv, 'tv ready, 8 phones'); const first = await turn('t1'); for (const phone of phones.slice(0, 4)) await checkLayout(phone.page, `after the turn: ${phone.name}`);
    // Everyone else passes: the rotation reaches all eight people. Ten software-rendered pages draw under a frame a second, so the
    // phones shrink to cut the drawing, and each wearer skips before anything slow: a turn starts by itself half a minute after
    // the hand-over, and one that does is left to play itself out on its clocks.
    const worn = [first?.name]; for (const phone of phones) await phone.page.setViewportSize({ width: 320, height: 480 });
    for (let pass = 0; pass < 8; pass++) {
      const view = await phase(tv, ['handoff', 'ready', 'finale'], 300000); if (view.phase === 'finale' || view.phase === 'results') break; const name = nameOf(view); worn.push(name);
      const skipped = await until(async () => (await seen(tv))?.phase === 'live' ? 'late' : await press(byName(name).page, 'Skip my turn'), `${name}'s Skip button`, 60000); if (skipped === 'late') report.warnings.push(`${name}'s turn started by itself before the script could skip it, and ran out on its clocks.`);
      if (pass === 0) { await checkLayout(tv, 'tv handoff, 8 phones'); await shot(tv, 't2-a-tv-handoff'); }
      await until(async () => { const next = await seen(tv); return next && (next.phase === 'finale' || next.phase === 'results' || next.turn !== view.turn); }, 'the next wearer', 300000);
    }
    note('rotation', { worn }); if (new Set(worn).size !== 8) report.errors.push(`The glasses went to ${new Set(worn).size} people, not 8: ${worn}`);
  }
  if ((await phase(tv, ['finale'], 120000)).phase === 'finale') { await sleep(800); await shot(tv, 'f-tv-finale'); if (args.mode === 'solo') await shot(glasses, 'f-glasses-finale'); if (phones[0]) { await shot(phones[0].page, 'f-phone-finale'); await checkLayout(phones[0].page, 'finale phone'); } await checkLayout(tv, 'finale tv'); await secrets('finale'); }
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
