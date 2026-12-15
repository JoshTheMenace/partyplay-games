/**
 * Browser acceptance for Teapot Tiptoe in a real room. Run from the platform root on an isolated build:
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules nice -n 10 node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build <run> --phones 2 [--sockets 30] --out output/xr-prototypes/teapot-tiptoe/qa-two [--port 4422] [--tv 1920x1080] [--seconds 45] [--house tour] [--rule classic] [--hunts 2] [--party 1] [--skip 1]
 * One TV page, one stand-in headset page, `--phones` real phone pages (0 plays solo against computer mice) and `--sockets`
 * socket phones (tools/room-bot.ts; 2 pages + 30 sockets is the full house of thirty-two) go through join (the first phone
 * joins and readies before the glasses do) → mark the headset → start → every hunt → final results → play again, through the
 * real UI. Whoever joined as the glasses is the giant in every hunt: the run fails if any screen hands the glasses to a phone. It writes screenshots and report.json (events seen,
 * what the wearer's hands did, results, layout checks, console errors). Emulated phones are not physical devices.
 * `--party 1` (with three phone pages) adds what a real party does to a room: the house put down by a steady look instead
 * of a pinch, a tuning value set by the host, the glasses taken off and put back mid-hunt, a phone reloaded mid-hunt, a
 * phone that sleeps through part of a hide, somebody who joins late, somebody who leaves, and a different house and house
 * rule chosen before Play again. `--skip 1` leaves the glasses off before the replay's first hunt: a phone is offered
 * "Skip this hunt" after a minute and not before, and the same giant's next hunt follows.
 * The room runs on the stepped clock of tools/rig.mjs from the moment the game starts, a tenth of a second a step, so game
 * time is exact on a busy machine: the glasses draw every step, a phone every third and the TV every sixth (and each before
 * its picture is taken). Socket phones answer in real time, which is faster than the stepped game.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { claimHeadset, click, hostGame, joinSeat, readyPhone, sleep } from '../../../party-xr/tools/room.mjs';
import { joinBots } from '../../../../../scripts/qa/room-bots.ts';
import { HOUSES, guideTo } from '../src/houses.ts';
import { TALL, padCount } from '../src/model.ts';
import { Phone, Seeker, readMice, readProps, tap } from './driver.mjs';
import { openRig } from './rig.mjs';
import socketPhone from './room-bot.ts';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const port = arg('port', '4422'), count = Number(arg('phones', '2')), sockets = Number(arg('sockets', '0')), seconds = arg('seconds', '45'), party = arg('party', '0') === '1', out = arg('out', `output/xr-prototypes/teapot-tiptoe/qa-${count + sockets}`);
const SIZES = [[844, 390], [568, 320], [390, 844], [320, 568]], NAMES = ['Maya', 'Bartholomew Long', 'WWWWWWWWWWWWWWWW', 'Sam'], [tvWidth, tvHeight] = arg('tv', '1280x720').split('x').map(Number);
if (!arg('build')) throw new Error('Usage: node --import tsx packages/games/teapot-tiptoe/tools/qa-flow.mjs --build <run> --phones 2 [--sockets 30] --out <folder>');
mkdirSync(out, { recursive: true });
const rig = await openRig({ build: arg('build'), port, saveRoot: `${out}/saves` }), base = rig.base;
const report = { build: arg('build'), clock: 'stepped, 100 ms a step, from Start game on', phones: count, sockets, people: count + sockets, tv: `${tvWidth}x${tvHeight}`, settings: { seconds: Number(seconds), house: arg('house', 'tour'), rule: arg('rule', 'classic'), hunts: Number(arg('hunts', '2')) }, turns: [], words: [], hands: { placedBy: null, popped: 0, slid: null, sized: null, turned: null, pokes: 0, rattles: 0, shakes: 0 }, haunts: 0, party: {}, shots: [], layout: [], errors: {}, results: null, replay: null, drops: null };
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
// A picture of a software-rendered page can take many seconds on a busy machine (the stepped clock stands still meanwhile): time each one, and never let one sink the flow.
const shot = async (page, name) => { const began = Date.now(); try { await Promise.race([rig.shot(page, `${out}/${name}.png`), sleep(150000).then(() => { throw new Error('slow'); })]); report.shots.push({ name: `${name}.png`, ms: Date.now() - began }); } catch { report.shots.push({ name: `${name}.png`, missed: true }); log('no picture', name); } };
const has = (page, selector) => page.evaluate(wanted => !!document.querySelector(wanted), selector).catch(() => false);
/** The game's own form in Settings → Game rules: its selects are House, House rules, Time to hide, The hunt, Computer mice, Hunts for the giant. */
const rule = (tv, index, value) => tv.locator('.tt-settings select').nth(index).selectOption(String(value));
/** A phone's playing screen: nothing off the screen, and no button over the stick. */
const fits = page => page.evaluate(() => {
  const box = node => node?.getBoundingClientRect(), pad = box(document.querySelector('.kp-steer-pad')), wrong = [];
  for (const node of document.querySelectorAll('.tt-phone button, .tt-status, .tt-score, .tt-mini, .kp-steer-pad')) { const r = box(node), name = (node.textContent || node.className).trim().slice(0, 24); if (!r.width) continue; if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) wrong.push(`${name}: off the screen`); if (pad && node.closest('.tt-right') && r.left < pad.right && r.right > pad.left && r.top < pad.bottom && r.bottom > pad.top) wrong.push(`${name}: over the stick`); }
  return { viewport: [innerWidth, innerHeight], wrong };
}).catch(() => null);
let crowd = null;

try {
  // The TV hosts and picks the rules before anyone is ready (a settings change resets readiness).
  const tv = await rig.open(tvWidth, tvHeight), code = await hostGame(tv, base, 'teapot-tiptoe');
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await rule(tv, 0, report.settings.house); await rule(tv, 1, report.settings.rule); await rule(tv, 3, seconds); await rule(tv, 5, report.settings.hunts);
  await shot(tv, '00-tv-game-rules');
  // The host's tuning table: one number changed here must be the number the glasses play with.
  if (party) { await tv.locator('.tt-tunebox summary').click(); await tv.getByRole('slider', { name: 'Light pool' }).evaluate(node => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, '40'); node.dispatchEvent(new Event('input', { bubbles: true })); }); await tv.getByRole('slider', { name: 'Light pool' }).scrollIntoViewIfNeeded(); await shot(tv, '00-tv-tuning'); }
  await click(tv, 'Apply settings');
  while (await tv.locator('dialog[open]').count()) { await tv.keyboard.press('Escape'); await sleep(200); } await shot(tv, '01-tv-lobby-empty');
  const glasses = await rig.open(1280, 720), actors = [];
  /** A step of the game: every driver moves a little, then a tenth of a second passes for the server and every page. `lazy` thins the phones' and the TV's drawing in the later turns of a long evening. */
  let steps = 0, lazy = 1, hidden = null;
  const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await Promise.all(actors.map(actor => actor.tick())); if (!rig.frozen) { await sleep(70); continue; } await rig.step(100, rig.pages.filter(page => !page.isClosed() && (page === glasses || !(steps % ((page === tv ? 6 : 3) * lazy))))); steps++; timeHide(); } };
  /** How long each hide really was, in game time: the steps the glasses saw it last, plus what had already gone when they first saw it. Good to a step or two (the page hears of each change a step late). */
  const timeHide = () => { const view = seeker.view; if (view?.sub === 'hide' && view.phase !== 'paused') hidden ??= { from: steps, gone: view.hides * 1000 - view.hide }; else if (hidden && view?.sub === 'hunt') { (report.hideMs ??= []).push((steps - hidden.from) * 100 + hidden.gone); hidden = null; } };
  /** Let steps pass until a test holds. */
  const wait = async (test, limit = 60) => { for (let i = 0; i < limit * 10; i++) { const value = await test(); if (value) return value; await frame(); } throw new Error(`A wait ran out of game time: ${test}`); };
  const seeker = new Seeker(glasses, frame); actors.push(seeker);
  const phones = [], open = async i => { const [width, height] = SIZES[i % SIZES.length], page = await rig.open(width, height, true), phone = new Phone(page, NAMES[i]); await joinSeat(page, base, code, NAMES[i]); await readyPhone(page); phones.push(phone); };
  // As the owner reported it: a phone is in the room and Ready before anybody has joined as the glasses.
  if (count) { await open(0); await sleep(400); await shot(phones[0].page, '02-phone-first-lobby'); await shot(tv, '02-tv-phone-first'); }
  await joinSeat(glasses, base, code, 'Glasses'); await shot(glasses, '02-glasses-lobby'); await claimHeadset(glasses, { standIn: true });
  for (let i = 1; i < count; i++) await open(i);
  if (count) { await sleep(400); await shot(phones[0].page, '03-phone-lobby'); }
  if (sockets) crowd = await joinBots({ port, code, players: sockets, host: '127.0.0.1', hook: socketPhone, log: line => log('socket', line) });
  actors.push(...phones);
  await tv.getByText('Start game').waitFor(); await sleep(500); await shot(tv, '04-tv-lobby-ready');
  await rig.freeze(); await tap(tv, 'Start game'); await wait(() => seeker.view, 120); log('round started', code);

  const seen = new Set(), events = [], TYPES = ['hunt', 'pop', 'miss', 'catch', 'spot', 'rattle', 'squeak', 'door', 'prank', 'home', 'quake', 'yelp', 'fool', 'gold', 'skip', 'over'];
  /** Note each new event in the seeker's view once. */
  const track = view => { for (const fx of view?.fx ?? []) if (!seen.has(`${view.turn}:${fx.n}`)) { seen.add(`${view.turn}:${fx.n}`); events.push({ turn: view.turn, t: fx.t }); } return view; };
  /** Let frames pass until the seeker's view satisfies a test; null once the scene has gone (the platform's results are up). */
  const until = async (test, limit = 240) => { for (const end = steps + limit * 10, was = !!seeker.view; ;) { await frame(); const view = track(seeker.view); if (view && test(view)) return view; if ((was || seen.size) && !seeker.seen) { if (seeker.error && seeker.error !== report.driverError) log('driver:', report.driverError = seeker.error); return null; } if (steps > end) throw new Error(`Ran out of game time waiting on the seeker's view (${view?.phase}/${view?.sub}).`); } };
  const name = (view, id) => view.cast.find(person => person.id === id)?.name;
  /** What the TV and each phone page say at a moment between hunts, kept in the report with who the giant is. Nothing may hand the glasses to anybody. */
  const say = async at => { const text = page => page.evaluate(() => (document.querySelector('.tt-tv-banner, .tt-wait')?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 260)).catch(() => ''), view = seeker.view, entry = { at, wearer: view?.wearer ? name(view, view.wearer) : null, tv: await text(tv), phones: await Promise.all(phones.filter(phone => !phone.gone).map(phone => text(phone.page))) }; report.words.push(entry); log('words', JSON.stringify(entry)); };
  /** Is a phone back in its seat: its socket open, and the clock on its screen running? */
  const alive = async phone => { const read = () => phone.page.evaluate(() => [window.__partySockets.at(-1)?.readyState, [...document.querySelectorAll('.tt-status strong, .tt-score, .tt-wait h1')].map(node => node.textContent).join('|')]).catch(() => [0, '']), [, was] = await read(); await frame(15); const [state, text] = await read(); return state === 1 && text !== was; };
  /** One evening: every turn to the finale. `acts` are the party's interruptions, each done once. */
  const evening = async (label, acts) => {
    for (let last = 0, played = 0; ;) {
      let view = await until(v => v.phase === 'finale' || v.turn > last && (v.phase === 'handoff' || v.phase === 'ready'));
      if (!view || view.phase === 'finale') break;
      const turn = last = view.turn, h = HOUSES[view.house], centres = h.rooms.map(room => [(room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2]);
      const wearer = name(view, view.wearer), hiding = phones.filter(phone => !phone.gone && !phone.late), tag = `${label}${turn}`, taken = new Set(), full = played < 2;
      lazy = full ? 1 : 3; const once = async (shotName, page) => { if (!full || taken.has(shotName)) return; taken.add(shotName); await shot(page, `${tag}-${shotName}`); };
      for (const phone of phones) phone.house = h;
      log(`turn ${turn} in ${h.name}: ${wearer} seeks, phone pages hiding: ${hiding.map(phone => phone.name).join(', ') || 'none'}`);
      if (full) { await shot(tv, `${tag}-tv-handoff`); if (hiding[0]) await shot(hiding[0].page, `${tag}-phone-hider-wait`); await say(`${tag} handoff`); }
      // Put the house down (first turn only: it stays where it is) by a pinch, or by looking steadily at one spot; then the giant starts the hunt by pinching Start.
      if (!seeker.seen?.placed) { seeker.gaze = [0, 0, -1.25]; await frame(6); await shot(glasses, `${tag}-glasses-placing`); if (acts.dwell) await until(() => seeker.seen?.placed, 30); else { await seeker.pinch(); await until(() => seeker.seen?.placed, 30); } report.hands.placedBy = acts.dwell ? 'a steady look' : 'a pinch'; }
      seeker.gaze = [0, 0, .2]; view = await until(v => v.turn === turn && v.phase !== 'handoff');
      // (If the flow was too slow, the hunt has already started by itself.)
      if (view?.phase === 'ready') { await frame(4); if (full) { await shot(glasses, `${tag}-glasses-ready`); await shot(tv, `${tag}-tv-ready`); } await seeker.press('start'); }
      view = await until(v => v.turn !== turn || v.sub === 'hide' || v.sub === 'hunt', 90);
      // Mice run in from their holes by the game's own routes; the first phone page disguises in a far room, the second heads for a gadget.
      await until(() => hiding.every(phone => phone.mouse) || seeker.view?.sub !== 'hide', 20);
      for (const [i, phone] of hiding.entries()) if (phone.mouse) phone.go(...(i ? [h.gadgets[turn % h.gadgets.length].x, h.gadgets[turn % h.gadgets.length].z] : centres[turn % centres.length]));
      let guidingMask = 0;
      const scout = hiding[0], visitPad = () => {
        if (!scout?.mouse) return;
        guidingMask = scout.me.scouted;
        const goal = guideTo(h, scout.mouse.x, scout.mouse.z, guidingMask).at(-1);
        if (goal) scout.go(...goal);
      };
      if (!played && scout?.mouse && !report.practice) visitPad();
      await frame(8); if (hiding[0]) await once('phone-hide', hiding[0].page); await once('tv-hide', tv); await once('glasses-hide', glasses);
      // The hide: the wearer pops dust bunnies on the sheet, slides the house, changes its size and turns it. Forty-five seconds, to the tick.
      const sleeper = acts.sleep && hiding[1]; let asleep = null, joined = false;
      for (let step = 0; ; step++) {
        await frame(); view = track(seeker.view); if (!view || view.turn !== turn || view.sub !== 'hide') break;
        if (!played && scout?.mouse && !report.practice && view.hide > 3000) {
          if (padCount(scout.me.scouted) === 2) {
            scout.stop(); await scout.tap('Disguise'); await frame(6);
            report.practice = { pads: padCount(scout.me.scouted), quiet: scout.me.quiet, score: scout.me.points };
            await once('phone-velvet', scout.page);
            await scout.tap('Drop the'); await frame(4); scout.go(...centres[turn % centres.length]);
          } else if (scout.arrived || scout.me.scouted !== guidingMask) visitPad();
        }
        const drill = view.drill;
        if (step === 2) { for (const from of centres) if (await seeker.drag(from, [0, -.55], 16)) { await frame(3); report.hands.slid ??= seeker.seen?.hold; break; } }
        else if (step === 4) { await seeker.press('size'); await frame(6); report.hands.sized ??= seeker.seen?.hold; await once('glasses-hide-sized', glasses); }
        else if (step === 6) { await seeker.press('turn'); await frame(6); report.hands.turned ??= seeker.seen?.hold; await once('glasses-hide-turned', glasses); }
        else if (drill.length && view.hide > 4000) { seeker.head = [0, 1.15, 0]; if (await seeker.poke({ id: drill[0], x: drill[1] / 1000, z: drill[2] / 1000, tall: TALL.prop, y: TALL.sheet }, 30)) { await frame(3); if ((seeker.view?.popped ?? 0) > view.popped) report.hands.popped++; await once('glasses-hide-pop', glasses); } }
        // A phone goes to sleep in somebody's pocket for a while: its mouse must not stand in the open, and the seat must come back.
        if (sleeper && !asleep && view.hide < 30000) { acts.sleep = false; asleep = { phone: sleeper, at: sleeper.mouse && [sleeper.mouse.x, sleeper.mouse.z], steps }; sleeper.stop(); await rig.hidden(sleeper.page, true); await rig.offline(sleeper.page, true); log(sleeper.name, 'sleeps'); }
        if (asleep && !asleep.woke && steps - asleep.steps > 120) { asleep.woke = steps; await rig.hidden(sleeper.page, false); await rig.offline(sleeper.page, false); await shot(sleeper.page, `${tag}-phone-woke`); }
        // Somebody arrives late: they watch this evening and are in the next.
        if (acts.late && !joined && view.hide < 20000) { joined = true; acts.late = false; const page = await rig.open(...SIZES[3], true); await page.evaluate(() => { window.__partyDemoFrozen = true; }); const phone = Object.assign(new Phone(page, 'Late Lou'), { late: true }); phones.push(phone); actors.push(phone); void page.goto(`${base}/?join=${code}`).catch(() => {}); report.party.late = { opened: true }; }
      }
      if (asleep) { const phone = asleep.phone, back = await wait(() => alive(phone), 30).then(() => true, () => false), now = phone.mouse; report.party.sleep = { who: phone.name, awaySteps: (asleep.woke ?? steps) - asleep.steps, back, movedByItself: !!(asleep.at && now) && Math.hypot(now.x - asleep.at[0], now.z - asleep.at[1]) > .05 }; log('slept', JSON.stringify(report.party.sleep)); }
      // The late arrival types a name and joins as the hunt begins.
      const late = phones.find(phone => phone.late && !phone.joined);
      if (late) { late.joined = true; try { await wait(() => has(late.page, 'input'), 30); await late.page.evaluate(() => { const input = document.querySelector('input:not([maxlength="6"])'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Late Lou'); input.dispatchEvent(new Event('input', { bubbles: true })); }); await frame(2); report.party.late.joined = await tap(late.page, 'Join the room'); await frame(20); report.party.late.sees = await late.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 200)); await shot(late.page, `${tag}-phone-late`); } catch (error) { report.party.late.failed = String(error).split('\n')[0]; } log('late', JSON.stringify(report.party.late)); }
      if (hiding[0]?.mouse) { hiding[0].stop(); await hiding[0].tap('Disguise'); await frame(4); }
      for (const [i, phone] of hiding.entries()) { await once(`phone${i}-hunt`, phone.page); if (full && !played) report.layout.push({ page: `${phone.name} hunting`, ...await fits(phone.page) }); }
      // What a frame costs as the first hunt begins: draw calls and triangles (the same on any machine) and script time (this machine's).
      if (!played && seeker.view?.sub === 'hunt') { const pages = { glasses, tv, ...(hiding[0] ? { phone: hiding[0].page } : {}) }; for (const page of Object.values(pages)) await rig.cost(page); await frame(24); report.cost = { hiders: seeker.view?.cast.length - 1, note: 'a frame each; the stand-in draws one eye, a session draws the scene once for each eye' }; for (const [name, page] of Object.entries(pages)) report.cost[name] = await rig.cost(page); log('cost', JSON.stringify(report.cost)); }
      // The hunt: look round the rooms; poke plain mice, try a prop, rattle a table, shake the house. The second phone page runs about and squeaks; a caught one haunts.
      let pauses = 0, paused = false, step = 0, lastPoke = 0; const tried = new Set();
      for (; ;) {
        await frame(); view = track(seeker.view); if (!view) break;
        // The server pauses the turn when the glasses go quiet: count that rather than hide it.
        if (view.phase === 'paused') { if (!paused) pauses++; paused = true; continue; } paused = false; if (view.turn !== turn || view.sub !== 'hunt') break;
        if (step === 3) { await once('tv-hunt', tv); await once('glasses-hunt', glasses); }
        for (const [i, phone] of hiding.entries()) { const level = phone.seen?.level; if (level === 'watch3' || level === 'spotted' || level === 'ghost' || level === 'quake') await once(`phone${i}-${level}`, phone.page); }
        for (const type of ['catch', 'miss', 'rattle', 'quake', 'fool']) if (events.some(event => event.turn === turn && event.t === type)) await once(`tv-${type}`, tv);
        // The glasses come off in the middle of the hunt and go back on: the clock must wait for them.
        if (acts.off && step === 10) {
          acts.off = false;
          const before = view.left, phone = hiding[0];
          await rig.hidden(glasses, true);
          const frozen = await until(v => v.phase === 'paused', 20).catch(() => null);
          await frame(5);
          const position = () => phone?.mouse && [phone.mouse.x, phone.mouse.z], at = position();
          const disabled = !phone || await phone.page.evaluate(() => {
            const buttons = [...document.querySelectorAll('.kp-steer-pad,.tt-disguise,.tt-squeak')];
            return buttons.length >= 2 && buttons.every(button => button.disabled);
          });
          await frame(30); await shot(tv, `${tag}-tv-paused`);
          if (phone) await shot(phone.page, `${tag}-phone-paused`);
          const still = !phone || !!at && JSON.stringify(position()) === JSON.stringify(at);
          const clockStill = frozen && frozen.left === seeker.view?.left;
          await rig.hidden(glasses, false);
          const again = await until(v => v.phase === 'live', 20).catch(() => null);
          report.party.glassesOff = { paused: !!frozen, disabled, still, clockStill, resumed: !!again, clockLostMs: again ? before - again.left : null };
          log('glasses off and on', JSON.stringify(report.party.glassesOff));
          pauses++; step++; continue;
        }
        // A phone is reloaded in the middle of the hunt: it must come back to the same mouse.
        if (acts.reload && step === 18 && hiding[0]?.me && !hiding[0].me.caught) { acts.reload = false; const phone = hiding[0], slot = phone.me.slot, from = steps; phone.stop(); await phone.stick(0, 0); await phone.page.reload({ waitUntil: 'commit' }).catch(error => log('reload', String(error).split('\n')[0])); await phone.page.evaluate(() => { window.__partyDemoFrozen = true; }).catch(() => {}); phone.seen = null; const back = await wait(async () => { if (!phone.seen?.me) await tap(phone.page, 'Join the room'); return phone.seen?.me; }, 40).then(() => true, () => false); report.party.reload = { who: phone.name, back, sameMouse: phone.me?.slot === slot, steps: steps - from }; await shot(phone.page, `${tag}-phone-reloaded`); log('reloaded', JSON.stringify(report.party.reload)); }
        // Somebody goes home in the middle of a hunt: their mouse carries on by itself, and the game goes on.
        if (acts.leave && played && step === 14 && hiding.at(-1)) { acts.leave = false; const phone = hiding.at(-1); phone.gone = true; await phone.stick(0, 0).catch(() => {}); await phone.page.close(); report.party.leave = { who: phone.name, turn }; log(phone.name, 'left'); }
        const runner = hiding[1], mice = readMice(view.mice).filter(mouse => !mouse.caught), props = readProps(view.props).filter(prop => !tried.has(prop.id)), room = centres[Math.floor(step / 6) % centres.length];
        if (runner?.mouse && !runner.gone && !runner.me?.caught && runner.arrived) { runner.go(...centres[(step + turn) % centres.length]); if (step % 3 === 0) await runner.tap('Squeak'); }
        // A caught phone is a ghost: float to the nearest prop and haunt it.
        for (const phone of hiding) if (phone.me?.caught && !phone.gone) { if (phone.me.haunt >= 0 && !phone.me.rest && !phone.me.ride) { if (await phone.tap('Haunt')) report.haunts++; } else if (phone.arrived && !phone.me.ride) { const near = (phone.seen.props ?? []).filter(prop => !prop.haunted).sort((a, b) => Math.hypot(a.x - phone.mouse.x, a.z - phone.mouse.z) - Math.hypot(b.x - phone.mouse.x, b.z - phone.mouse.z))[0]; if (near) phone.go(near.x, near.z); } }
        if (step === 7 && view.shakes > 0) { await seeker.press('shake'); report.hands.shakes++; await frame(14); }
        else if (mice.length && steps - lastPoke > 9) { if (await seeker.poke(mice[0], 24)) report.hands.pokes++; lastPoke = steps; }
        else if (step % 9 === 8 && props.length) { const prop = props[step % props.length]; tried.add(prop.id); if (await seeker.poke(prop, 24)) report.hands.pokes++; lastPoke = steps; }
        else if (step % 23 === 22) { if (await seeker.poke(h.rattles[step % h.rattles.length], 24)) report.hands.rattles++; }
        else { seeker.gaze = [room[0] + Math.sin(step) * .3, .03, room[1] + Math.cos(step * 1.3) * .25]; seeker.head = [room[0] * .05, 1.14, room[1] * .05 - .04]; }
        step++;
      }
      for (const phone of hiding) phone.stop();
      await frame(); const after = track(seeker.view), recap = after?.turn === turn && after.sub === 'over'; if (after?.turn === turn) view = after;
      if (recap && full) { await shot(tv, `${tag}-tv-recap`); await shot(glasses, `${tag}-glasses-recap`); const page = phones.find(phone => !phone.gone)?.page; if (page) await shot(page, `${tag}-phone-recap`); await say(`${tag} recap`); }
      report.turns.push({ game: label, turn, house: h.name, rule: view?.rule, wearer, pauses, steps: step, recapSeen: recap, events: Object.fromEntries(TYPES.map(type => [type, events.filter(event => event.turn === turn && event.t === type).length]).filter(([, n]) => n)), mice: view?.tally.filter((flags, i) => i % 4 === 2 && (flags & 3) === 1).length, shots: [...taken] });
      log(`turn ${turn} over`, JSON.stringify(report.turns.at(-1).events), `dropped sockets so far: ${JSON.stringify(await rig.drops())}`);
      played++; if (acts.turns && played >= acts.turns) return;
    }
  };
  await evening('t', party ? { dwell: true, off: true, reload: true, sleep: true, late: true, leave: true } : {});
  // Finale in the scene, then the platform's results.
  if (seeker.view?.phase === 'finale') { await shot(tv, 'f1-tv-finale'); await shot(glasses, 'f1-glasses-finale'); const page = phones.find(phone => !phone.gone)?.page; if (page) { await shot(page, 'f1-phone-finale'); report.layout.push({ page: 'phone finale', ...await page.evaluate(wide => ({ viewport: [innerWidth, innerHeight], overflowX: Math.max(document.documentElement.scrollWidth, innerWidth) > wide, mine: document.querySelector('.tt-mine')?.textContent ?? null }), page.viewportSize().width) }); } await say('finale'); }
  if (party) report.party.tuneFromHost = { set: 40, played: seeker.seen?.tune?.pool ?? null };
  const here = phones.filter(phone => !phone.gone);
  await wait(() => has(tv, '.tt-results'), 90); await frame(4); await shot(tv, 'f2-tv-results'); for (const [i, phone] of here.entries()) await shot(phone.page, `f2-phone${i}-results`);
  report.results = await tv.evaluate(() => document.querySelector('.tt-results').innerText); log('results', report.results.replace(/\n/g, ' | '));
  // Layout: nothing on a phone or the TV results spills outside its viewport. (A phone browser zooms out to fit a page that is too wide, so the window growing counts too.)
  for (const [label, page] of [['tv', tv], ...here.map(phone => [phone.name, phone.page])]) report.layout.push({ page: `${label} results`, ...await page.evaluate(wide => ({ viewport: [innerWidth, innerHeight], scrollWidth: document.documentElement.scrollWidth, overflowX: Math.max(document.documentElement.scrollWidth, innerWidth) > wide }), page.viewportSize().width) });
  // Play again: seats and the glasses' claim survive; the host may change the rules; everyone readies and a new evening begins.
  await tap(tv, 'Play again'); await wait(() => has(tv, '.pxr-lobby')); await frame(6); await shot(tv, 'r1-tv-lobby-again');
  if (party) {
    // Between games the host picks another house and another house rule. (The form is driven without Playwright's waits: the clocks are frozen.)
    const choose = (index, value) => tv.evaluate(([at, to]) => { const select = document.querySelectorAll('.tt-settings select')[at]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, to); select.dispatchEvent(new Event('change', { bubbles: true })); }, [index, value]);
    await tap(tv, 'Settings'); await frame(3); await tap(tv, 'Game rules'); await wait(() => has(tv, '.tt-settings select'), 20); await choose(0, 'castle'); await choose(1, 'torch'); await frame(3); await shot(tv, 'r1-tv-rules-changed'); await tap(tv, 'Apply settings'); await frame(4);
    for (let i = 0; i < 4 && await has(tv, 'dialog[open]'); i++) { await tv.keyboard.press('Escape'); await frame(2); }
    report.party.settings = { house: 'castle', rule: 'torch' };
  }
  // Somebody who went home still has a seat, and the lobby will not start around it: the host removes it, as the lobby asks.
  if (phones.some(phone => phone.gone && !phone.late)) { report.party.removed = await tv.evaluate(() => { const buttons = [...document.querySelectorAll('.kp-roster button')].filter(node => node.textContent.trim().startsWith('Remove')); for (const button of buttons) button.click(); return buttons.length; }); await frame(6); }
  // (Somebody who came late may not have been let in: say so instead of stopping.)
  for (const phone of here) await wait(() => phone.tap('I’m on a phone · Ready'), 20).catch(error => { if (!phone.late) throw error; phone.gone = true; report.party.late.ready = false; });
  await wait(() => tap(glasses, 'Ready'), 20); await frame(6); await shot(tv, 'r1-tv-lobby-ready'); await wait(() => tap(tv, 'Start game'));
  await wait(() => seeker.view?.phase === 'handoff' || seeker.view?.phase === 'ready', 120);
  await frame(4); const again = seeker.view; report.replay = { phase: again.phase, turn: again.turn, house: HOUSES[again.house].name, rule: again.rule, wearer: name(again, again.wearer), cast: again.cast.map(person => person.name), scores: again.tally.filter((_, i) => i % 4 === 0) }; await shot(tv, 'r2-tv-replay-handoff'); await shot(glasses, 'r2-glasses-replay'); await say('replay handoff');
  log('replay reached', JSON.stringify(report.replay));
  // Nobody puts the glasses on for the replay's first hunt: a phone is offered the skip after a minute and not before, and the same giant's second hunt follows.
  if (arg('skip', '0') === '1' && here[0]) {
    const phone = here[0].page, offered = () => has(phone, '.tt-pass'), from = steps; await rig.hidden(glasses, true); await frame(560);
    const early = await offered(), late = await wait(offered, 30).then(() => true, () => false); await shot(phone, 'r3-phone-skip-offered'); await shot(tv, 'r3-tv-glasses-off');
    await phone.evaluate(() => document.querySelector('.tt-pass summary')?.click()); await frame(2); const waited = (steps - from) / 10, tapped = await tap(phone, 'Skip this hunt');
    const next = await until(v => v.turn > again.turn, 20).catch(() => null); await rig.hidden(glasses, false); await frame(6); await shot(phone, 'r3-phone-after-skip'); await say('after the skip');
    report.skip = { offeredEarly: early, offered: late, afterSeconds: waited, tapped, turn: next?.turn, nth: next?.nth, wearer: next && name(next, next.wearer), event: events.some(event => event.t === 'skip') }; log('skip', JSON.stringify(report.skip));
  }
  // With the party's changes in force, play the new evening's first turn too: the other house, with the lights out.
  if (party) { seen.clear(); events.length = 0; for (const phone of phones) phone.late = false; await evening('r', { turns: 1 }); report.replay.turnPlayed = report.turns.at(-1); }
  for (const [label, page] of [['tv', tv], ['glasses', glasses], ...here.map(phone => [phone.name, phone.page])]) report.errors[label] = page.errors;
  if (crowd) report.socketErrors = crowd.bots.flatMap(bot => bot.errors.map(error => `${bot.name}: ${error}`));
  // The room's cues the TV played between turns, by name, from its sound log (the rig keeps one on every page).
  report.cues = await tv.evaluate(() => { const count = {}; for (const event of window.__partyXrSfxLog ?? []) if (['next', 'giant', 'pause', 'resume', 'finale'].includes(event.name)) count[event.name] = (count[event.name] ?? 0) + 1; return count; }).catch(() => null); log('cues on the TV', JSON.stringify(report.cues));
  // What fails a run that played through: a control off a phone's screen, a page wider than its screen, or a console error (but for a sleeping phone's own, whose socket is pointed nowhere on purpose).
  report.problems = [...report.layout.filter(entry => entry.overflowX || entry.wrong?.length).map(entry => `${entry.page}: ${entry.overflowX ? 'wider than the screen' : entry.wrong.join(', ')}`), ...Object.entries(report.errors).flatMap(([label, errors]) => [...new Set(errors)].filter(text => !text.includes('127.0.0.1:9/')).map(text => `${label}: ${text}`))];
  if (count && (report.practice?.quiet !== 5000 || report.practice?.score !== 0)) report.problems.push('Did not earn private quiet steps before the hunt');
  // One wearer: the giant is the glasses seat in every hunt and after Play again, and no screen hands the glasses on or offers a phone a turn in them.
  const handsOver = /glasses next|you’re the seeker|pass the glasses|start the hunt|not this time|your turn|you’re up/i;
  if ([...report.turns.map(turn => turn.wearer), report.replay?.wearer, ...report.words.map(entry => entry.wearer).filter(Boolean)].some(who => who !== 'Glasses')) report.problems.push('Somebody other than the glasses seat was the giant');
  for (const entry of report.words) if ([entry.tv.replace('Glasses, you’re up', ''), ...entry.phones].some(text => handsOver.test(text))) report.problems.push(`${entry.at}: a screen hands the glasses on`);
  if (report.skip && (report.skip.offeredEarly || !report.skip.offered || !report.skip.tapped || report.skip.turn !== 2 || report.skip.nth !== 2 || report.skip.wearer !== 'Glasses' || !report.skip.event)) report.problems.push('Skipping a hunt with the glasses off did not go to the same giant’s next hunt');
  const off = report.party.glassesOff;
  if (party && (!off?.paused || !off.resumed || !off.disabled || !off.still || !off.clockStill || off.clockLostMs > 500)) report.problems.push('Glasses off did not freeze the hunt and the phone controls cleanly');
  if (report.hideMs?.some(ms => ms < 45000)) report.problems.push('The hide ended early');
  if (report.problems.length) { log('problems', report.problems.join(' | ')); process.exitCode = 1; }
} catch (error) { report.failed = String(error?.stack ?? error); console.error(error); process.exitCode = 1; report.pages = await rig.diagnose(out); for (const page of report.pages) log('page', page.page, JSON.stringify(page).slice(0, 700)); }
finally { report.drops = await rig.drops().catch(() => null); writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); crowd?.close(); await rig.close(); }
process.exit();
