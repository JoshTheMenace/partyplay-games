/**
 * The owner's report of 2026-12-14, replayed in a real room in real time: Sam joins on a phone and taps Ready, and only then
 * does Mira join as the glasses. A quick evening of three drawings: the lesson (once), a drawing guessed from the phone, a
 * drawing the phone skips after the glasses have been off for a minute, the last drawing, the show, the platform's results,
 * Play again and the next round's first cards. The whole way the TV must name Mira as the artist and Sam's phone must never
 * be asked to wear, pass or start anything. Every screen is photographed at the first handoff, at the cards, between two
 * drawings, with the glasses off, at the final scores, at the results and after Play again. (The stepped-clock scenario in
 * qa-room.mjs goes deeper, but the shared recorder that runs it seats the glasses first.) Serve an isolated build, then from
 * the platform root:
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/thin-air/tools/qa-phone-first.mjs --port 4500 --out <dir>
 *
 * An emulated phone and a stand-in headset are not physical devices.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep } from '../../../party-xr/tools/room.mjs';
import { draw, guess, pickCard, pinch, targets } from './drive.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4500' }, out: { type: 'string', default: 'output/one-wearer/thin-air' } } });
const base = `http://127.0.0.1:${args.port}`, report = { base, checks: [], wore: [], scores: null }, browser = await launch(); mkdirSync(args.out, { recursive: true });
const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail: String(detail) }); console.log(`${new Date().toISOString().slice(11, 19)} ${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`); };
/** What a screen says, in one line and lower case: CSS upper-cases some labels and `innerText` follows it. */
const said = (page, selector = 'body') => page.evaluate(wanted => document.querySelector(wanted)?.innerText.replace(/\s+/g, ' ').toLowerCase() ?? '', selector);
/** A stand-in is worn while its page is visible: this takes the glasses off a head, or puts them back. */
const glassesOff = (page, off) => page.evaluate(on => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => on ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')); }, off);
/** What only a wearer should ever be told. Sam's phone is read for it at every look. */
const ASKS = /[^.!·]*\b(you.re up|you are up|my turn|your turn|your go|put the glasses on|put on the glasses|pass the glasses|you.re next|you draw|leave me out|not this time|surprise word)\b[^.!·]*/gi;
try {
  const tv = await openPage(browser), phone = await openPage(browser, { viewport: { width: 390, height: 844 }, mobile: true }), glasses = await openPage(browser, { viewport: { width: 960, height: 540 } }), screens = [['tv', tv], ['phone', phone], ['glasses', glasses]];
  const shoot = name => Promise.all(screens.map(([pane, page]) => captureStill(page, `${args.out}/${name}-${pane}.png`).catch(error => console.log(`  no picture of ${pane}: ${error.message}`))));
  const look = () => tv.evaluate(() => window.__thinAirView?.() ?? null).catch(() => null), name = (view, id) => view.roster.find(seat => seat.id === id)?.name;
  /** Wait on what the TV knows. Every look also notes who the TV says wears, and reads the phone for anything only a wearer should be told. */
  const asked = new Set(), until = async (what, test, seconds = 180) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(300)) {
      const now = await look();
      if (now?.wearer && !report.wore.includes(name(now, now.wearer))) report.wore.push(name(now, now.wearer));
      for (const hit of (await said(phone, '.ta-phone').catch(() => '')).match(ASKS) ?? []) asked.add(hit.trim());
      if (now && await test(now)) return now;
    }
    throw new Error(`Waited too long for ${what}`);
  };
  const visor = async (what, test, seconds = 90) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(300)) { const now = await targets(glasses).catch(() => null); if (now && test(now)) return now; } throw new Error(`Waited too long for ${what} in the glasses`); };
  const both = async () => [await said(tv, '.ta-hud'), await said(phone, '.ta-phone')];
  /** One drawing from the cards on: the artist picks the first card and draws a line, Sam guesses wrong and then right, and the artist pinches Done. */
  const drawing = async n => {
    const cards = await visor(`drawing ${n}'s cards`, now => now.choices && now.card), words = await both(), leaked = cards.choices.filter(word => new RegExp(`(^|[^a-z])${word.replace(/[^a-z ]/g, '.')}([^a-z]|$)`).test(words.join(' ')));
    check(`drawing ${n}: the cards are in the glasses only; the TV and Sam's phone say Mira is choosing`, cards.choices.length >= 3 && /mira is choosing a card/.test(words[0]) && words[0].includes(`drawing ${n} of 3`) && /mira is choosing/.test(words[1]) && !leaked.length, leaked.length ? `on a screen: ${leaked.join(', ')}` : `${cards.choices.length} cards`);
    if (n === 1) await shoot('2-cards');
    const word = await pickCard(glasses, (_, at) => at === 0); await until(`drawing ${n} to start`, now => now.phase === 'live', 60);
    await draw(glasses, [[1, [[-.3, 0, .5], [-.1, .16, .5], [.1, -.02, .5], [.3, .14, .5]]]], { color: false, speed: .9 }); await until(`ink for drawing ${n}`, now => now.ink.length > 0 || now.phase !== 'live', 60);
    const live = await both(); check(`drawing ${n}: Sam's phone says Mira draws and takes a guess`, /mira draws/.test(live[1]) && /guess/.test(live[1]), live[1].slice(0, 90));
    if (n === 1) { await guess(phone, 'a sleepy walrus'); await sleep(900); await shoot('3-drawing'); }
    await guess(phone, word); const got = await until(`Sam's guess at drawing ${n}`, now => now.got.includes(1) || now.phase === 'recap', 60);
    const told = await until(`Sam's phone to say so`, async () => /you got it/.test(await said(phone, '.ta-phone')), 6).then(() => true, () => false); // The phone hears a beat after the TV.
    check(`drawing ${n}: Sam guesses it from the phone`, got.got.includes(1) && told, `“${word}”${told ? '' : `; the phone says: ${(await said(phone, '.ta-phone')).slice(0, 160)}`}${got.got.includes(1) ? '' : `; the TV is at ${got.phase}`}`);
    if (got.phase === 'live' && !got.lastCall) await pinch(glasses, 'done').catch(error => console.log(`  Done was not pinched: ${error.message}`));
    const recap = await until(`drawing ${n}'s reveal`, now => now.phase === 'recap', 120), next = n < 3 ? `Mira draws again: drawing ${n + 1} of 3` : 'That was the last drawing'; await sleep(1500);
    const after = await both(); if (n === 1) await shoot('4-between-drawings');
    check(`drawing ${n}: at the reveal the TV says what is true: ${next}`, after[0].includes(next.toLowerCase()) && after[1].includes(`it was ${word}`), `${after[0].match(/(mira draws again: drawing \d of \d|that was the last drawing)/)?.[0] ?? 'not seen'} | Mira +${recap.gains[0]}, Sam +${recap.gains[1]}`);
    return recap;
  };

  const code = await hostGame(tv, base, 'thin-air');
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Drawing time').selectOption('90'); await tv.getByLabel('Length').selectOption('quick');
  const lengths = (await tv.getByLabel('Length').locator('option').allTextContents()).join(' | '); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
  check('rules: the length is a number of drawings for the one artist', lengths === 'Quick: 3 drawings | Standard: 4 drawings | Long: 8 drawings', lengths);
  // The phone first: in the room and Ready before anybody has joined as the glasses.
  await joinSeat(phone, base, code, 'Sam'); await readyPhone(phone); await tv.locator('.pxr-lobby-seats div:nth-child(2)[data-filled=true]').waitFor();
  const before = await tv.locator('.pxr-lobby-seats strong').allTextContents();
  await joinSeat(glasses, base, code, 'Mira'); await claimHeadset(glasses, { standIn: true }); await tv.getByText('Everyone is ready').waitFor();
  const seats = await tv.locator('.pxr-lobby-seats strong').allTextContents();
  check('lobby: Sam was in and Ready before anybody was the glasses; then Mira joined as the glasses, and every screen says she wears', before[1] === 'Sam' && before[0] !== 'Mira' && seats.join() === 'Mira,Sam' && /mira wears the glasses for the whole game/.test(await said(tv)) && /mira has the glasses/.test(await said(phone)), `${before.join(' · ')} → ${seats.join(' · ')}`);
  await shoot('0-lobby'); await click(tv, 'Start game');
  const first = await until('the round to load', now => now.phase === 'handoff' || now.phase === 'ready'); await visor('the glasses to load', () => true);
  check('round: Mira, who joined second, is first on the roster and wears; Sam and two computer guessers guess; three drawings', first.roster.map(seat => seat.name).slice(0, 2).join() === 'Mira,Sam' && first.wearer === first.headsetId && first.roster.map(seat => seat.bot).join() === 'false,false,true,true' && first.turns === 3, first.roster.map(seat => seat.name).join(', '));
  // The first handoff, with the glasses not yet on a head.
  await glassesOff(glasses, true); await until('the first handoff', now => now.phase === 'handoff', 30); await sleep(1200); const handoff = await both(); await shoot('1-first-handoff');
  check('first handoff: the TV asks Mira to put the glasses on; Sam’s phone says Mira is putting them on, with no skip yet', /mira, glasses on!/.test(handoff[0]) && /drawing 1 of 3/.test(handoff[0]) && /write one for mira to draw/.test(handoff[0]) && /mira is putting the glasses on/.test(handoff[1]) && /write a word for mira to draw/.test(handoff[1]) && !/skip/.test(handoff.join(' ')), handoff[1].slice(0, 110));
  await glassesOff(glasses, false); await until('the lesson', now => now.phase === 'ready' && now.lesson, 60); await visor('the lesson', now => now.lesson !== null); const lesson = await both();
  check('the lesson: a first-time wearer is taught before the first drawing, and both screens say so', lesson.every(text => /mira is learning the pen/.test(text)), lesson[1].slice(0, 80));
  await pinch(glasses, 'skip');

  await drawing(1);
  // Drawing 2: no second lesson. Then the glasses come off and stay off: for a minute nothing, then Sam may skip it.
  const second = await until('drawing 2', now => now.turn === 2 && now.phase === 'ready', 60), again = await visor('drawing 2’s cards', now => now.choices);
  check('drawing 2: the same artist, straight to the cards with no second lesson', second.wearer === second.headsetId && !second.lesson && again.lesson === null, `${name(second, second.wearer)}, drawing ${second.index + 1} of ${second.turns}`);
  await glassesOff(glasses, true); const offAt = Date.now(); await until('the glasses to be off', now => now.phase === 'handoff', 30); await sleep(8000);
  check('glasses off for a few seconds: nothing to skip', !(await look()).nudge && !/skip/.test((await both()).join(' ')), `${Math.round((Date.now() - offAt) / 1000)} s`);
  await until('a minute with the glasses off', now => now.nudge, 90); await sleep(900); const off = await both(); await shoot('5-glasses-off');
  check('glasses off for a minute: the TV says anybody can skip this drawing, and Sam’s phone has the button', /glasses still off\? anybody can skip this drawing from their phone/.test(off[0]) && /glasses still off: skip this drawing/.test(off[1]), `${Math.round((Date.now() - offAt) / 1000)} s`);
  await click(phone, 'Glasses still off: skip this drawing'); const third = await until('the skip', now => now.turn === 3, 30);
  check('the skip moves to Mira’s next drawing, and hands the glasses to nobody', third.wearer === third.headsetId && third.index === 2 && third.turns === 3 && third.phase === 'handoff', `${name(third, third.wearer)}, drawing ${third.index + 1} of ${third.turns}`);
  await glassesOff(glasses, false); await until('the glasses back on', now => now.phase === 'ready', 60);
  check('glasses back on: the offer is gone', !(await look()).nudge && !/skip/.test(await said(phone, '.ta-phone')));
  await drawing(3);

  const finale = await until('the finale', now => now.phase === 'finale', 60); report.scores = Object.fromEntries(finale.roster.map((seat, index) => [seat.name, finale.scores[index]]));
  check('the evening is over after three drawings, and only Mira wore the glasses', report.wore.join() === 'Mira' && finale.wearer === null && finale.turn === 3 && finale.turns === 3, `wore: ${report.wore.join(', ')}; ${Object.entries(report.scores).map(([who, score]) => `${who} ${score}`).join(', ')}`);
  await tv.locator('.ta-finale').waitFor({ timeout: 90000 }); await phone.locator('.ta-rank').waitFor({ timeout: 30000 }); await sleep(800); const table = [await said(tv, '.ta-finale'), await said(phone, '.ta-phone')]; await shoot('6-final-scores');
  check('final scores: Mira has a row with Sam on the TV and on the phone, and both say Play again means Mira draws again', /\d mira \d/.test(table[0]) && /\d sam \d/.test(table[0]) && /\d mira \d/.test(table[1]) && table.every(text => /play again/.test(text) && /mira draws again/.test(text)), table[0].slice(0, 160));
  await tv.locator('.ta-results').waitFor({ timeout: 120000 }); await phone.locator('.ta-results').waitFor({ timeout: 30000 }); await sleep(1500); const board = [await said(tv, '.ta-results'), await said(phone, '.ta-results')]; await shoot('7-results');
  check('results: the platform lists Mira and Sam, on the TV and on the phone', board.every(text => /mira/.test(text) && /sam/.test(text)), board[0].slice(0, 160));
  // Play again: the phone is Ready first once more, the glasses are still Mira's, and she is not taught twice.
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); await readyPhone(phone); await click(glasses, 'Ready'); await tv.getByText('Everyone is ready').waitFor(); await click(tv, 'Start game');
  const replay = await until('the next round', now => now.phase === 'ready' && now.index === 0 && now.scores.every(score => score === 0)); await visor('the next round’s cards', now => now.choices); await sleep(900); const told = await both(); await shoot('8-play-again');
  check('Play again: the same wearer, drawing 1 of 3, no lesson, and Sam’s phone says Mira is choosing', replay.wearer === replay.headsetId && name(replay, replay.wearer) === 'Mira' && replay.turns === 3 && !replay.lesson && /mira is choosing a card/.test(told[0]) && /mira is choosing/.test(told[1]), told[1].slice(0, 80));
  check('all game: Sam’s phone was never asked to wear, pass or start anything', asked.size === 0, [...asked].join(' | '));
  const errors = screens.flatMap(([pane, page]) => page.errors.map(error => `${pane}: ${error}`)); check('no page errors', errors.length === 0, [...new Set(errors)].slice(0, 6).join(' | '));
  report.socketsClosed = Object.fromEntries(screens.map(([pane, page]) => [pane, page.drops.length]));
} catch (error) { check('the run finished', false, error.stack ?? error); }
finally { writeFileSync(`${args.out}/report.json`, JSON.stringify({ ...report, failed: report.checks.filter(item => !item.ok).map(item => item.name) }, null, 1)); await browser.close(); }
console.log(`QA phone first: ${report.checks.filter(item => item.ok).length}/${report.checks.length} checks passed`); process.exit(report.checks.every(item => item.ok) ? 0 : 1);
