/**
 * Browser acceptance for Teapot Tiptoe in a real room. Run from the platform root on an isolated build:
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules nice -n 10 node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build <run> --phones 2 [--sockets 8] --out output/xr-prototypes/teapot-tiptoe/qa-two [--port 4422] [--tv 1920x1080] [--seconds 45]
 * One TV page, one stand-in headset page, `--phones` real phone pages (0 plays solo against computer mice) and `--sockets`
 * socket phones (tools/room-bot.ts; 2 pages + 8 sockets is the full house of ten) go through join → mark the headset →
 * start → every turn → final results → play again, through the real UI. It writes screenshots and report.json (events seen,
 * what the wearer's hands did, results, layout checks, console errors). Emulated phones are not physical devices.
 * The room runs on the stepped clock of tools/rig.mjs from the moment the game starts, a tenth of a second a step, so game
 * time is exact on a busy machine: the glasses draw every step, a phone every third and the TV every sixth (and each before
 * its picture is taken). Socket phones answer in real time, which is faster than the stepped game.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { claimHeadset, click, hostGame, joinSeat, readyPhone, sleep } from '../../../party-xr/tools/room.mjs';
import { joinBots } from '../../../../../scripts/qa/room-bots.ts';
import { GADGETS, RATTLES, ROOMS } from '../src/model.ts';
import { Phone, Seeker, readMice, readProps, tap } from './driver.mjs';
import { openRig } from './rig.mjs';
import socketPhone from './room-bot.ts';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const port = arg('port', '4422'), count = Number(arg('phones', '2')), sockets = Number(arg('sockets', '0')), seconds = arg('seconds', '45'), out = arg('out', `output/xr-prototypes/teapot-tiptoe/qa-${count + sockets}`);
const SIZES = [[844, 390], [568, 320], [390, 844], [320, 568]], NAMES = ['Maya', 'Bartholomew Long', 'Priya', 'Sam'], [tvWidth, tvHeight] = arg('tv', '1280x720').split('x').map(Number), CENTRES = ROOMS.map(room => [(room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2]);
// Bare floor to take hold of (a pinch that starts on a ringed suspect is a poke): the hallway, then the garden.
const FLOOR = [[.55, .02], [-.6, .02], [1.5, .95], [0, 1]];
if (!arg('build')) throw new Error('Usage: node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build <run> --phones 2 [--sockets 8] --out <folder>');
mkdirSync(out, { recursive: true });
const rig = await openRig({ build: arg('build'), port, saveRoot: `${out}/saves` }), base = rig.base;
const report = { build: arg('build'), clock: 'stepped, 100 ms a step, from Start game on', phones: count, sockets, tv: `${tvWidth}x${tvHeight}`, turnSeconds: Number(seconds), turns: [], hands: { slid: null, sized: null, turned: null, pokes: 0, rattles: 0 }, shots: [], layout: [], errors: {}, results: null, replay: null, drops: null };
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
// A picture of a software-rendered page can take many seconds on a busy machine (the stepped clock stands still meanwhile): time each one, and never let one sink the flow.
const shot = async (page, name) => { const began = Date.now(); try { await Promise.race([rig.shot(page, `${out}/${name}.png`), sleep(60000).then(() => { throw new Error('slow'); })]); report.shots.push({ name: `${name}.png`, ms: Date.now() - began }); } catch { report.shots.push({ name: `${name}.png`, missed: true }); log('no picture', name); } };
let crowd = null;

try {
  // The TV hosts and picks the turn length before anyone is ready (a settings change resets readiness).
  const tv = await rig.open(tvWidth, tvHeight), code = await hostGame(tv, base, 'teapot-tiptoe');
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption(seconds); await shot(tv, '00-tv-game-rules'); await click(tv, 'Apply settings');
  while (await tv.locator('dialog[open]').count()) { await tv.keyboard.press('Escape'); await sleep(200); } await shot(tv, '01-tv-lobby-empty');
  const glasses = await rig.open(1280, 720), actors = [];
  /** A step of the game: every driver moves a little, then a tenth of a second passes for the server and every page. `lazy` thins the phones' and the TV's drawing in the later turns of a long evening. */
  let steps = 0, lazy = 1;
  const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await Promise.all(actors.map(actor => actor.tick())); if (!rig.frozen) { await sleep(70); continue; } await rig.step(100, rig.pages.filter(page => page === glasses || !(steps % ((page === tv ? 6 : 3) * lazy)))); steps++; } };
  /** Let steps pass until a test holds. */
  const wait = async (test, limit = 60) => { for (let i = 0; i < limit * 10; i++) { const value = await test(); if (value) return value; await frame(); } throw new Error(`A wait ran out of game time: ${test}`); };
  const seeker = new Seeker(glasses, frame); actors.push(seeker);
  await joinSeat(glasses, base, code, 'Glasses'); await shot(glasses, '02-glasses-lobby'); await claimHeadset(glasses, { standIn: true });
  const phones = [];
  for (let i = 0; i < count; i++) { const [width, height] = SIZES[i % SIZES.length], page = await rig.open(width, height, true); await joinSeat(page, base, code, NAMES[i]); if (!i) await shot(page, '03-phone-lobby'); await readyPhone(page); phones.push(new Phone(page, NAMES[i])); }
  if (sockets) crowd = await joinBots({ port, code, players: sockets, host: '127.0.0.1', hook: socketPhone, log: line => log('socket', line) });
  actors.push(...phones);
  await tv.getByText('Start game').waitFor(); await sleep(500); await shot(tv, '04-tv-lobby-ready');
  await rig.freeze(); await tap(tv, 'Start game'); await wait(() => seeker.view, 120); log('round started', code);

  const seen = new Set(), events = [], TYPES = ['hunt', 'miss', 'catch', 'spot', 'rattle', 'squeak', 'door', 'prank', 'home', 'over'];
  /** Note each new event in the seeker's view once. */
  const track = view => { for (const fx of view?.fx ?? []) if (!seen.has(`${view.turn}:${fx.n}`)) { seen.add(`${view.turn}:${fx.n}`); events.push({ turn: view.turn, t: fx.t }); } return view; };
  /** Let frames pass until the seeker's view satisfies a test; null once the scene has gone (the platform's results are up). */
  const until = async (test, limit = 240) => { for (const end = steps + limit * 10, was = !!seeker.view; ;) { await frame(); const view = track(seeker.view); if (view && test(view)) return view; if ((was || seen.size) && !seeker.seen) { if (seeker.error && seeker.error !== report.driverError) log('driver:', report.driverError = seeker.error); return null; } if (steps > end) throw new Error(`Ran out of game time waiting on the seeker's view (${view?.phase}/${view?.sub}).`); } };
  for (let turn = 1; ; turn++) {
    let view = await until(v => v.phase === 'finale' || v.turn === turn && (v.phase === 'handoff' || v.phase === 'ready'));
    if (!view || view.phase === 'finale') break;
    const wearer = view.cast.find(person => person.id === view.wearer), wearing = phones.find(phone => phone.name === wearer.name), hiding = phones.filter(phone => phone !== wearing), tag = `t${turn}`, taken = new Set(), full = turn <= 2;
    lazy = full ? 1 : 3; const once = async (name, page) => { if (!full || taken.has(name)) return; taken.add(name); await shot(page, `${tag}-${name}`); };
    log(`turn ${turn}: ${wearer.name} seeks, phone pages hiding: ${hiding.map(phone => phone.name).join(', ') || 'none'}`);
    if (full) { await shot(tv, `${tag}-tv-handoff`); if (wearing) await shot(wearing.page, `${tag}-phone-seeker-handoff`); if (hiding[0]) await shot(hiding[0].page, `${tag}-phone-hider-wait`); }
    // Put the house down (first turn only: it stays where it is), then start the turn: turn one by pinching Start, later turns from the wearer's own phone when that is a page.
    if (!seeker.seen?.placed) { seeker.gaze = [0, 0, -1.25]; await frame(6); await shot(glasses, `${tag}-glasses-placing`); await seeker.pinch(); await until(() => seeker.seen?.placed, 30); }
    seeker.gaze = [0, 0, .2]; view = await until(v => v.turn === turn && v.phase !== 'handoff');
    if (view?.phase === 'ready') {
      // The wearer's own phone starts the turn. If the flow was too slow, the turn has already started by itself and there is no button.
      if (wearing && turn > 1) report.phoneStart = await wearing.tap('Start the hunt');
      else { await frame(4); if (full) { await shot(glasses, `${tag}-glasses-ready`); await shot(tv, `${tag}-tv-ready`); } await seeker.press('start'); }
    }
    view = await until(v => v.turn !== turn || v.sub === 'hide' || v.sub === 'hunt', 90);
    // Mice run in from their holes by the game's own routes; the first phone page disguises in a far room, the second heads for a gadget.
    await until(() => hiding.every(phone => phone.mouse) || seeker.view?.sub !== 'hide', 20);
    for (const [i, phone] of hiding.entries()) if (phone.mouse) phone.go(...(i ? [GADGETS[turn % GADGETS.length].x, GADGETS[turn % GADGETS.length].z] : CENTRES[turn % 3]));
    await frame(8); if (hiding[0]) await once('phone-hide', hiding[0].page); await once('tv-hide', tv); await once('glasses-hide', glasses);
    view = await until(v => v.turn !== turn || v.sub !== 'hide', 60); if (hiding[0]?.mouse) { hiding[0].stop(); await hiding[0].tap('Disguise'); }
    for (const [i, phone] of hiding.entries()) await once(`phone${i}-hunt`, phone.page);
    // The hunt: look round the rooms; slide, resize and turn the house; poke plain mice, try a prop, rattle a table. The second phone page runs about and squeaks.
    let pauses = 0, paused = false, step = 0, lastPoke = 0; const tried = new Set();
    for (; ;) {
      await frame(); view = track(seeker.view); if (!view) break;
      // The server pauses the turn when the glasses go quiet: count that rather than hide it.
      if (view.phase === 'paused') { if (!paused) pauses++; paused = true; continue; } paused = false; if (view.turn !== turn || view.sub !== 'hunt') break;
      if (step === 3) { await once('tv-hunt', tv); await once('glasses-hunt', glasses); }
      for (const [i, phone] of hiding.entries()) { const level = phone.seen?.level; if (level === 'watch3' || level === 'spotted' || level === 'caught') await once(`phone${i}-${level}`, phone.page); }
      for (const type of ['catch', 'miss', 'rattle']) if (events.some(event => event.turn === turn && event.t === type)) await once(`tv-${type}`, tv);
      const runner = hiding[1], mice = readMice(view.mice).filter(mouse => !mouse.caught), props = readProps(view.props).filter(prop => !tried.has(prop.id)), room = CENTRES[Math.floor(step / 6) % CENTRES.length];
      if (runner?.mouse && runner.arrived) { runner.go(...CENTRES[(step + turn) % CENTRES.length]); if (step % 3 === 0) await runner.tap('Squeak'); }
      if (step === 1) { for (const from of FLOOR) if (await seeker.drag(from, [0, -.55], 16)) { await frame(3); report.hands.slid = seeker.seen?.hold; break; } }
      else if (step === 5) { await seeker.press('size'); await frame(6); report.hands.sized = seeker.seen?.hold; }
      else if (step === 8) { await seeker.press('turn'); await frame(6); report.hands.turned = seeker.seen?.hold; }
      else if (mice.length && steps - lastPoke > 9) { if (await seeker.poke(mice[0], 24)) report.hands.pokes++; lastPoke = steps; }
      else if (step % 9 === 8 && props.length) { const prop = props[step % props.length]; tried.add(prop.id); if (await seeker.poke(prop, 24)) report.hands.pokes++; lastPoke = steps; }
      else if (step % 23 === 22) { if (await seeker.poke(RATTLES[step % RATTLES.length], 24)) report.hands.rattles++; }
      else { seeker.gaze = [room[0] + Math.sin(step) * .3, .03, room[1] + Math.cos(step * 1.3) * .25]; seeker.head = [room[0] * .05, 1.14, room[1] * .05 - .04]; }
      step++;
    }
    for (const phone of hiding) phone.stop();
    await frame(); const after = track(seeker.view), recap = after?.turn === turn && after.sub === 'over'; if (after?.turn === turn) view = after;
    if (recap && full) { await shot(tv, `${tag}-tv-recap`); await shot(glasses, `${tag}-glasses-recap`); if (phones[0]) await shot(phones[0].page, `${tag}-phone-recap`); }
    report.turns.push({ turn, wearer: wearer.name, pauses, steps: step, recapSeen: recap, events: Object.fromEntries(TYPES.map(type => [type, events.filter(event => event.turn === turn && event.t === type).length])), mice: view?.cast.filter(person => person.role === 'hide').length, cast: view?.cast.map(person => `${person.name} ${person.score}`), shots: [...taken] });
    log(`turn ${turn} over`, JSON.stringify(report.turns.at(-1).events), view?.cast.map(person => `${person.name} ${person.score}`).join(', '), `dropped sockets so far: ${JSON.stringify(await rig.drops())}`);
  }
  // Finale in the scene, then the platform's results.
  if (seeker.view?.phase === 'finale') { await shot(tv, 'f1-tv-finale'); await shot(glasses, 'f1-glasses-finale'); }
  const has = (page, selector) => page.evaluate(wanted => !!document.querySelector(wanted), selector);
  await wait(() => has(tv, '.tt-results'), 90); await frame(4); await shot(tv, 'f2-tv-results'); for (const [i, phone] of phones.entries()) await shot(phone.page, `f2-phone${i}-results`);
  report.results = await tv.evaluate(() => document.querySelector('.tt-results').innerText); log('results', report.results.replace(/\n/g, ' | '));
  // Layout: nothing on a phone or the TV results spills outside its viewport.
  for (const [name, page] of [['tv', tv], ...phones.map((phone, i) => [`phone${i}`, phone.page])]) report.layout.push({ page: name, ...await page.evaluate(() => ({ viewport: [innerWidth, innerHeight], scrollWidth: document.documentElement.scrollWidth, overflowX: document.documentElement.scrollWidth > innerWidth })) });
  // Play again: seats and the glasses' claim survive; everyone readies and a new evening reaches its first handoff.
  await tap(tv, 'Play again'); await wait(() => has(tv, '.pxr-lobby')); await frame(6); await shot(tv, 'r1-tv-lobby-again');
  for (const phone of phones) await wait(() => phone.tap('I’m on a phone · Ready'), 20);
  await wait(() => tap(glasses, 'Ready'), 20); await wait(() => tap(tv, 'Start game'));
  await wait(() => seeker.view?.turn === 1 && seeker.view.phase === 'handoff', 120);
  await frame(4); const again = seeker.view; report.replay = { phase: again.phase, turn: again.turn, cast: again.cast.map(person => `${person.name} ${person.score}`) }; await shot(tv, 'r2-tv-replay-handoff'); await shot(glasses, 'r2-glasses-replay');
  log('replay reached', JSON.stringify(report.replay));
  for (const [name, page] of [['tv', tv], ['glasses', glasses], ...phones.map((phone, i) => [`phone${i}`, phone.page])]) report.errors[name] = page.errors;
  if (crowd) report.socketErrors = crowd.bots.flatMap(bot => bot.errors.map(error => `${bot.name}: ${error}`));
} catch (error) { report.failed = String(error?.stack ?? error); console.error(error); process.exitCode = 1; report.pages = await rig.diagnose(out); for (const page of report.pages) log('page', page.page, JSON.stringify(page).slice(0, 700)); }
finally { report.drops = await rig.drops().catch(() => null); writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); crowd?.close(); await rig.close(); }
process.exit();
