/**
 * Browser acceptance for Teapot Tiptoe on a served build. Run from the platform root:
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/teapot-tiptoe/tools/qa-flow.mjs --port 4421 --phones 2 --out output/xr-prototypes/teapot-tiptoe/qa-two [--tv 1920x1080]
 * One TV page, one stand-in headset page and `--phones` real phone pages (0 plays solo against computer mice) go through
 * join → mark the headset → start → every turn → final results → play again, through the real UI. It writes screenshots
 * and report.json (events seen, results, layout checks, console errors). Emulated phones are not physical devices.
 * Screenshots of software-rendered pages take seconds each on a busy machine, so the flow acts first and photographs after;
 * `--seconds 90` gives the hunt room for them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep } from '../../../party-xr/tools/room.mjs';
import { Phone, Seeker, readMice, readProps } from './driver.mjs';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const port = arg('port', '4421'), count = Number(arg('phones', '2')), seconds = arg('seconds', '45'), out = arg('out', `output/xr-prototypes/teapot-tiptoe/qa-${count}`), base = `http://127.0.0.1:${port}`;
const SIZES = [[844, 390], [568, 320], [390, 844], [320, 568]], NAMES = ['Maya', 'Bartholomew Long', 'Priya', 'Sam'], [tvWidth, tvHeight] = arg('tv', '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });
const report = { base, phones: count, tv: `${tvWidth}x${tvHeight}`, turnSeconds: Number(seconds), build: await (await fetch(`${base}/api/health`)).json().then(health => health.games.length + ' games'), turns: [], shots: [], layout: [], errors: {}, results: null, replay: null };
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
// A screenshot of a software-rendered page can take many seconds on a busy machine: time each one, and never let one sink the flow.
const browser = await launch(), shot = async (page, name) => { const began = Date.now(); try { await page.screenshot({ path: `${out}/${name}.png`, timeout: 20000 }); report.shots.push({ name: `${name}.png`, ms: Date.now() - began }); } catch { report.shots.push({ name: `${name}.png`, missed: true }); log('no picture', name); } };

try {
  // The TV hosts and picks quick turns before anyone is ready (a settings change resets readiness).
  const tv = await openPage(browser, { viewport: { width: tvWidth, height: tvHeight } }), code = await hostGame(tv, base, 'teapot-tiptoe');
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption(seconds); await shot(tv, '00-tv-game-rules'); await click(tv, 'Apply settings');
  while (await tv.locator('dialog[open]').count()) { await tv.keyboard.press('Escape'); await sleep(200); } await shot(tv, '01-tv-lobby-empty');
  const glasses = await openPage(browser, { viewport: { width: 1280, height: 720 } }), seeker = new Seeker(glasses);
  await joinSeat(glasses, base, code, 'Glasses'); await shot(glasses, '02-glasses-lobby'); await claimHeadset(glasses, { standIn: true });
  const phones = [];
  for (let i = 0; i < count; i++) { const [width, height] = SIZES[i], page = await openPage(browser, { viewport: { width, height }, mobile: true }); await joinSeat(page, base, code, NAMES[i]); if (!i) await shot(page, '03-phone-lobby'); await readyPhone(page); phones.push(new Phone(page, NAMES[i])); }
  await tv.getByText('Start game').waitFor(); await sleep(500); await shot(tv, '04-tv-lobby-ready'); await click(tv, 'Start game');
  await glasses.waitForFunction(() => window.__teapotTiptoe?.view, null, { timeout: 90000 }); log('round started', code);

  const seen = new Set(), events = [];
  /** Note each new event in the seeker's view once. */
  const track = view => { for (const fx of view.fx) if (!seen.has(`${view.turn}:${fx.n}`)) { seen.add(`${view.turn}:${fx.n}`); events.push({ turn: view.turn, t: fx.t }); } return view; };
  for (let turn = 1; ; turn++) {
    let view = await seeker.until(v => v.phase === 'finale' || v.turn === turn && (v.phase === 'handoff' || v.phase === 'ready'));
    if (!view || view.phase === 'finale') break;
    const wearer = view.cast.find(person => person.id === view.wearer), wearing = phones.find(phone => phone.name === wearer.name), hiding = phones.filter(phone => phone !== wearing), tag = `t${turn}`, taken = new Set();
    const once = async (name, page) => { if (!taken.has(name)) { taken.add(name); await shot(page, `${tag}-${name}`); } };
    log(`turn ${turn}: ${wearer.name} seeks, phones hiding: ${hiding.map(phone => phone.name).join(', ') || 'none'}`);
    await shot(tv, `${tag}-tv-handoff`); if (wearing) await shot(wearing.page, `${tag}-phone-seeker-handoff`); if (hiding[0]) await shot(hiding[0].page, `${tag}-phone-hider-wait`);
    // Put the parlour down (first turn only: it stays where it is), then ring the bell: turn one by pinching, later turns from the wearer's phone.
    if (!await seeker.placed()) { await seeker.settle(4); await shot(glasses, `${tag}-glasses-placing`); await seeker.pinch(); await glasses.waitForFunction(() => window.__teapotTiptoe.placed); }
    view = await seeker.until(v => v.phase === 'ready');
    // The wearer's own phone rings the bell. If the flow was too slow, the turn has already started by itself (45 s) and there is no button.
    if (wearing && turn > 1) { const bell = wearing.page.getByRole('button', { name: 'Start the hunt' }); report.phoneStart = await bell.click({ timeout: 8000 }).then(() => true, () => false); }
    else { await seeker.settle(4); await shot(glasses, `${tag}-glasses-ready`); await shot(tv, `${tag}-tv-ready`); await seeker.press('start'); }
    view = await seeker.until(v => v.sub === 'hide' || v.sub === 'hunt');
    // Mice run in from their holes; the first phone disguises, the second stays a plain mouse on the move.
    for (const [i, phone] of hiding.entries()) { await phone.page.locator('.tt-phone').waitFor(); const at = await phone.mouse(); if (at) await phone.stick(i ? .6 : -.5, at.z < 0 ? 1 : -1); }
    if (hiding[0]) await shot(hiding[0].page, `${tag}-phone-hide`);
    await shot(tv, `${tag}-tv-hide`); if (turn === 1) await shot(glasses, `${tag}-glasses-hide`); for (const phone of hiding) await phone.stick(0, 0);
    view = await seeker.until(v => v.sub === 'hunt'); if (hiding[0]) await hiding[0].disguise(true);
    for (const [i, phone] of hiding.entries()) await shot(phone.page, `${tag}-phone${i}-hunt`);
    // The hunt: walk around the room; stare at a phone's mouse while it moves (it should be spotted), poke mice in sight, and try a prop now and then.
    let pauses = 0, paused = false; const tried = new Set(), stations = [[0, 1.0, 1.35], [1.25, .8, .5], [1.1, .9, -.9], [-1.2, .8, -.6], [-1.15, .9, .8]]; let step = 0, lastPoke = 0;
    for (; ;) {
      const next = await seeker.view(); if (!next) break; view = track(next);
      // A stalled software-rendered page goes quiet and the server pauses the turn for it: count that rather than hide it.
      if (view.phase === 'paused') { if (!paused) pauses++; paused = true; await sleep(300); continue; } paused = false; if (view.turn !== turn || view.sub !== 'hunt') break;
      for (const type of ['miss', 'catch', 'spot', 'squeak']) if (events.some(event => event.turn === turn && event.t === type)) { await once(`tv-${type}`, tv); await once(`glasses-${type}`, glasses); }
      if (step === 20) { await once('tv-hunt', tv); await once('glasses-hunt', glasses); }
      for (const [i, phone] of hiding.entries()) { const level = await phone.level(); if (level === 'watch3' || level === 'spotted' || level === 'caught') await once(`phone${i}-${level}`, phone.page); }
      const runner = hiding[1] ?? hiding[0], target = runner && await runner.mouse(), mice = readMice(view.mice), props = readProps(view.props).filter(prop => !tried.has(prop.id));
      if (step % 14 === 0) await seeker.stand(stations[step / 14 % stations.length]);
      if (target && !target.caught && step % 14 < 9) {
        // Follow the running phone mouse with the gaze; its phone keeps moving, so the stare should spot it.
        await runner.stick(Math.sin(step / 3), Math.cos(step / 3)); await seeker.stare([target.x, .03, target.z]);
        if (step % 6 === 5) await runner.squeak();
      } else if (mice.length && Date.now() - lastPoke > 900) { if (runner) await runner.stick(0, 0); await seeker.poke(mice[0]); lastPoke = Date.now(); }
      else if (props.length && Date.now() - lastPoke > 2600) { const prop = props[step % props.length]; tried.add(prop.id); await seeker.poke(prop); lastPoke = Date.now(); }
      else await seeker.stare([Math.sin(step / 2) * .4, 0, Math.cos(step / 3) * .4]);
      step++; await sleep(160);
    }
    for (const phone of hiding) await phone.stick(0, 0);
    // The recap lasts eight seconds; a slow screenshot can outlast it, so it is photographed only if it is still up.
    const after = await seeker.view(), recap = after?.turn === turn && after.sub === 'over'; if (after?.turn === turn) view = track(after);
    if (recap) { await shot(tv, `${tag}-tv-recap`); await shot(glasses, `${tag}-glasses-recap`); if (phones[0]) await shot(phones[0].page, `${tag}-phone-recap`); }
    report.turns.push({ turn, wearer: wearer.name, pauses, recapSeen: recap, events: Object.fromEntries(['hunt', 'miss', 'catch', 'spot', 'squeak', 'over'].map(type => [type, events.filter(event => event.turn === turn && event.t === type).length])), cast: view.cast.map(person => `${person.name} ${person.score}`), shots: [...taken] });
    log(`turn ${turn} over`, JSON.stringify(report.turns.at(-1).events), view.cast.map(person => `${person.name} ${person.score}`).join(', '));
  }
  // Finale in the scene (when the flow is quick enough to see it), then the platform's results.
  if ((await seeker.view())?.phase === 'finale') { await shot(tv, 'f1-tv-finale'); await shot(glasses, 'f1-glasses-finale'); }
  await tv.locator('.tt-results').waitFor({ timeout: 60000 }); await sleep(400); await shot(tv, 'f2-tv-results'); for (const [i, phone] of phones.entries()) await shot(phone.page, `f2-phone${i}-results`);
  report.results = await tv.locator('.tt-results').innerText(); log('results', report.results.replace(/\n/g, ' | '));
  // Layout: nothing on a phone or the TV results spills outside its viewport.
  for (const [name, page] of [['tv', tv], ...phones.map((phone, i) => [`phone${i}`, phone.page])]) report.layout.push({ page: name, ...await page.evaluate(() => ({ viewport: [innerWidth, innerHeight], scrollWidth: document.documentElement.scrollWidth, overflowX: document.documentElement.scrollWidth > innerWidth })) });
  // Play again: seats and the glasses' claim survive; everyone readies and a new evening reaches its first handoff.
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); await sleep(600); await shot(tv, 'r1-tv-lobby-again');
  for (const phone of phones) await readyPhone(phone.page);
  await click(glasses, 'Ready'); await tv.getByText('Start game').waitFor(); await sleep(500); await click(tv, 'Start game');
  seeker.seen = false; await glasses.waitForFunction(() => window.__teapotTiptoe?.view?.turn === 1 && window.__teapotTiptoe.view.phase === 'handoff', null, { timeout: 90000 });
  const again = await seeker.view(); report.replay = { phase: again.phase, turn: again.turn, cast: again.cast.map(person => `${person.name} ${person.score}`) }; await seeker.settle(4); await shot(tv, 'r2-tv-replay-handoff'); await shot(glasses, 'r2-glasses-replay');
  log('replay reached', JSON.stringify(report.replay));
  for (const [name, page] of [['tv', tv], ['glasses', glasses], ...phones.map((phone, i) => [`phone${i}`, phone.page])]) report.errors[name] = page.errors;
} catch (error) { report.failed = String(error?.stack ?? error); console.error(error); process.exitCode = 1; }
finally { writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close(); }
