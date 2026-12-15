/**
 * The owner's report of 2026-12-14, replayed in a real room in real time: Sam joins on a phone and taps Ready, and only then
 * does Josh join as the glasses. Three quick turns, the show, the platform's results, Play again and the next round's first
 * handoff. The whole way the TV must name Josh as the wearer and Sam's phone must never be offered the glasses; every screen
 * is photographed at the first handoff, between two turns, at the final scores and at the results. (The stepped-clock
 * scenarios in qa.mjs go deeper, but the shared recorder that runs them seats the glasses first.) Serve an isolated build,
 * then from the platform root:
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/duck-duck-splat/tools/qa-room.mjs --port 4480 --out <dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep, standIn } from '../../../party-xr/tools/room.mjs';
import { look, setRule, wearerInPage } from './driver.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4480' }, out: { type: 'string', default: 'output/one-wearer/duck-duck-splat' } } });
const base = `http://127.0.0.1:${args.port}`, report = { base, checks: [], wore: [] }, browser = await launch(); mkdirSync(args.out, { recursive: true });
const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail: String(detail) }); console.log(`${new Date().toISOString().slice(11, 19)} ${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`); };
const said = (page, selector = 'body') => page.evaluate(wanted => document.querySelector(wanted)?.innerText.replace(/\s+/g, ' ') ?? '', selector);
try {
  const tv = await openPage(browser), phone = await openPage(browser, { viewport: { width: 390, height: 844 }, mobile: true }), glasses = await openPage(browser, { viewport: { width: 960, height: 540 } }), screens = [['tv', tv], ['phone', phone], ['glasses', glasses]];
  const shoot = name => Promise.all(screens.map(([pane, page]) => captureStill(page, `${args.out}/${name}-${pane}.png`).catch(error => console.log(`  no picture of ${pane}: ${error.message}`))));
  /** Wait on what the TV knows. Every look also notes who wears, and reads the phone for anything only a wearer should be told. */
  const offered = new Set(), until = async (what, test, seconds = 180) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(300)) {
      const now = await look(tv).catch(() => null), mine = await look(phone).catch(() => null);
      if (now?.wearer >= 0 && !report.wore.includes(now.names[now.wearer])) report.wore.push(now.names[now.wearer]);
      if (mine && mine.wearer >= 0 && mine.me === mine.wearer) offered.add('the phone’s own seat is the wearer');
      for (const hit of (await said(phone).catch(() => '')).match(/[^.!·]*\b(my turn|your turn|you are in the glasses|put the glasses on|up first|you.re next)\b[^.!·]*/gi) ?? []) offered.add(hit.trim());
      if (now && await test(now)) return now;
    }
    throw new Error(`Waited too long for ${what}`);
  };
  const code = await hostGame(tv, base, 'duck-duck-splat');
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await setRule(tv, 'length', 'quick'); await setRule(tv, 'lesson', false); await click(tv, 'Apply settings');
  // The phone first: in the room and Ready before anybody has joined as the glasses.
  await joinSeat(phone, base, code, 'Sam'); await readyPhone(phone); await tv.locator('.pxr-lobby-seats div:nth-child(2)[data-filled=true]').waitFor();
  const before = await tv.locator('.pxr-lobby-seats strong').allTextContents();
  await joinSeat(glasses, base, code, 'Josh'); await claimHeadset(glasses, { standIn: true }); await tv.getByText('Everyone is ready').waitFor();
  const seats = await tv.locator('.pxr-lobby-seats strong').allTextContents();
  check('lobby: Sam was in and Ready before anybody was the glasses; then Josh joined as the glasses, and every screen says he wears', before[1] === 'Sam' && before[0] !== 'Josh' && seats.join() === 'Josh,Sam' && /Josh wears the glasses for the whole game/.test(await said(tv)) && /Josh has the glasses/.test(await said(phone)), `${before.join(' · ')} → ${seats.join(' · ')}`);
  await shoot('0-lobby'); await click(tv, 'Start game');
  const first = await until('the round to load', now => now.phase === 'handoff' || now.phase === 'ready'); await glasses.evaluate(wearerInPage, 5);
  check('round: Josh, who joined second, is first on the roster and wears; Sam and two computer chefs throw', first.names[0] === 'Josh' && first.wearer === 0 && first.names[1] === 'Sam' && first.bots.join() === 'false,false,true,true' && first.throwers.join() === '1,2,3', first.names.join(', '));
  for (let n = 1; n <= 3; n++) {
    await until(`turn ${n} to be ready`, now => now.phase === 'ready' && now.turnOf[0] === n); const words = [await said(tv), await said(phone)];
    if (n === 1) await shoot('1-first-handoff');
    check(`turn ${n}: the TV says Josh is in the glasses; Sam's phone says Josh is ready, turn ${n} of 3, and to get ready`, /Josh is in the glasses/i.test(words[0]) && new RegExp(`Josh is ready · turn ${n} of 3`, 'i').test(words[1]) && /Get ready to (throw|cook)/i.test(words[1]), words[1].match(/Josh is ready.{0,60}/i)?.[0] ?? words[1].slice(0, 120));
    // A pinch starts the turn. On a slow page one can fall between two frames, so pinch until it has started.
    await until(`turn ${n} to start`, async now => now.phase === 'live' || void await standIn(glasses, 'tap'), 60);
    const recap = await until(`turn ${n} to end`, now => now.phase === 'recap'), next = n < 3 ? `turn ${n + 1} of 3 is next` : 'That was the last turn', seen = ['', ''];
    // Between turns both screens say what is true: the same wearer goes again, or that was the last turn.
    await until(`turn ${n}'s tally`, async now => { for (const [i, page] of [tv, phone].entries()) seen[i] ||= (await said(page)).match(new RegExp(i || n === 3 ? next : `Josh keeps the glasses on: ${next}`, 'i'))?.[0] ?? ''; return seen.every(Boolean) || now.turn !== recap.turn || now.phase === 'finale'; }, 40);
    if (n === 1) await shoot('2-between-turns');
    check(`turn ${n}: afterwards the TV and Sam's phone say what comes next`, seen.every(Boolean), `TV: ${seen[0] || 'not seen'} | phone: ${seen[1] || 'not seen'} | Josh scored ${recap.turnScores[0]}, Sam ${recap.turnScores[1]}`);
  }
  const finale = await until('the final scores', now => now.phase === 'finale' && !!now.show);
  check('the game is over after three turns, and only Josh wore the glasses', report.wore.join() === 'Josh' && finale.turnOf.join() === '3,3' && finale.wearer === -1, `wore: ${report.wore.join(', ')}; ${finale.names.map((name, index) => `${name} ${finale.scores[index]}`).join(', ')}`);
  await until('the final table', async () => /Same again/.test(await said(phone)) && !!await said(tv, '.dds-tv-final')); const table = await said(tv, '.dds-tv-final'); await shoot('3-final-scores');
  check('final scores: Josh has a row with everybody else, and Same again is another game with Josh in the glasses', /Josh/.test(table) && /Sam/.test(table) && /another game with Josh in the glasses/i.test(table), table.slice(0, 200));
  await tv.locator('.kp-round-results').waitFor(); await phone.locator('.kp-round-results').waitFor(); await sleep(1500); const board = await said(tv, '.kp-round-results'); await shoot('4-results');
  check('results: the platform lists Josh and Sam and no computer chef, on the TV and on the phone', /Josh/.test(board) && /Sam/.test(board) && !/Bot /.test(board) && /Josh/.test(await said(phone, '.kp-round-results')), board.slice(0, 200));
  // Play again: the phone is Ready first once more, and the glasses are still Josh's.
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); await readyPhone(phone); await click(glasses, 'Ready'); await tv.getByText('Everyone is ready').waitFor(); await click(tv, 'Start game');
  const again = await until('the next round', now => (now.phase === 'handoff' || now.phase === 'ready') && now.turnOf[0] === 1 && now.scores.every(score => score === 0)), told = await said(phone); await shoot('5-play-again');
  check('Play again: the same wearer, turn 1 of 3, and Sam’s phone says so', again.names[again.wearer] === 'Josh' && again.turnOf.join() === '1,3' && /Josh is (getting ready|ready · turn 1 of 3)/i.test(told), told.match(/(turn 1 of 3.{0,40}|Josh is.{0,40})/i)?.[0] ?? told.slice(0, 120));
  check('all game: Sam’s phone was never the wearer’s and never offered the glasses', offered.size === 0, [...offered].join(' | '));
  const errors = screens.flatMap(([pane, page]) => page.errors.map(error => `${pane}: ${error}`)); check('no page errors', errors.length === 0, [...new Set(errors)].slice(0, 6).join(' | '));
  report.socketsClosed = Object.fromEntries(screens.map(([pane, page]) => [pane, page.drops.length]));
} catch (error) { check('the run finished', false, error.stack ?? error); }
finally { writeFileSync(`${args.out}/report.json`, JSON.stringify({ ...report, failed: report.checks.filter(item => !item.ok).map(item => item.name) }, null, 1)); await browser.close(); }
console.log(`QA room: ${report.checks.filter(item => item.ok).length}/${report.checks.length} checks passed`); process.exit(report.checks.every(item => item.ok) ? 0 : 1);
