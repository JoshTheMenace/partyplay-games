/**
 * Real-browser check of Thin Air on an isolated build: a TV page, a stand-in headset page and (optionally) two phone
 * pages play through the shell's own UI. Run from the platform root against a server you started:
 *
 *   HOST=127.0.0.1 npm run serve:isolated -- <run> 4441
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/thin-air/tools/qa-room.mjs --port 4441 --mode solo
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/thin-air/tools/qa-room.mjs --port 4441 --mode phones
 *
 * solo: the glasses and computer guessers, three turns, results, Play again.
 * phones: two people typing; a near miss and a hit; a phone and the TV reload mid-turn; the next person's turn; a rematch
 * inside the round; passing; results; Play again. Screenshots and report.json go to --out.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone, sleep } from '../../../party-xr/tools/room.mjs';
import { draw, frames, guess, pinch } from './drive.mjs';
import { SHAPES } from './shapes.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4441' }, mode: { type: 'string', default: 'solo' }, out: { type: 'string' } } });
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? `output/xr-prototypes/thin-air/qa-${args.mode}`, report = { mode: args.mode, base, steps: [], errors: [] };
mkdirSync(out, { recursive: true });
const browser = await launch(), pages = [], note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(step, JSON.stringify(detail)); };
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` });
const until = async (check, what, ms = 90000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { const value = await check(); if (value) return value; } throw new Error(`Timed out: ${what}`); };
const hud = page => page.evaluate(() => { const node = document.querySelector('.ta-hud'); return node ? { phase: node.getAttribute('data-phase'), turn: Number(node.getAttribute('data-turn')), ink: Number(node.getAttribute('data-ink')), text: node.textContent } : null; });
const phase = (tv, wanted, ms) => until(async () => { const state = await hud(tv); return state && wanted.includes(state.phase) ? state : null; }, `TV phase ${wanted}`, ms);
const secret = glasses => glasses.evaluate(() => window.__thinAirTargets?.() ?? null);
const metrics = page => page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('.ta-hud *, .ta-phone *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow !== 'visible').length }));

try {
  const tv = await openPage(browser, { viewport: { width: 1280, height: 720 } }), glasses = await openPage(browser, { viewport: { width: 1280, height: 720 } }); pages.push(['tv', tv], ['glasses', glasses]);
  const code = await hostGame(tv, base, 'thin-air'); note('room created', { code });
  // With phones: the host lengthens the turn in the game's own settings, so two reloads fit inside one drawing.
  if (args.mode === 'phones') { await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Drawing time').selectOption('90'); await shot(tv, '00-tv-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor(); note('settings applied', { seconds: 90 }); }
  const people = args.mode === 'phones' ? [['Mira', { width: 390, height: 844 }], ['Oskar', { width: 320, height: 568 }]] : [], phones = [];
  for (const [name, viewport] of people) { const page = await openPage(browser, { viewport, mobile: true }); await joinSeat(page, base, code, name); await readyPhone(page); phones.push({ name, page }); pages.push([name, page]); }
  await joinSeat(glasses, base, code, 'Glasses'); await claimHeadset(glasses, { standIn: true });
  await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled'); await shot(tv, '01-lobby-tv'); if (phones[0]) await shot(phones[0].page, '01-lobby-phone');
  const start = async () => { await click(tv, 'Start game'); await phase(tv, ['handoff', 'ready']); await phase(tv, ['ready']); };
  await start(); note('round started');
  const guessersOf = async () => { const wearer = await tv.evaluate(() => document.querySelector('.ta-scores li[data-draws="true"] span')?.textContent); return { wearer, guessers: phones.filter(phone => phone.name !== wearer) }; };

  /** One turn: unlock, pick, draw, let `during` act, and wait for the reveal. Returns the word. */
  async function turn(label, { during = async () => {}, strokes = 99, done = false } = {}) {
    await phase(tv, ['ready']); await shot(glasses, `${label}-a-glasses-ready`);
    // A solo wearer goes straight to the words; with people in the room the new wearer first confirms the glasses are on.
    await sleep(600); if (!(await secret(glasses))?.choices) await pinch(glasses, 'unlock');
    const { choices } = await until(async () => { const state = await secret(glasses); return state?.choices ? state : null; }, 'word cards');
    await sleep(500); await shot(glasses, `${label}-b-glasses-words`); await shot(tv, `${label}-b-tv-choosing`);
    const tvText = (await tv.evaluate(() => document.body.innerText)).toLowerCase(), phoneText = (await Promise.all(phones.map(phone => phone.page.evaluate(() => document.body.innerText)))).join(' ').toLowerCase();
    const whole = (text, word) => new RegExp(`\\b${word}\\b`).test(text), leaked = choices.filter(word => whole(tvText, word) || whole(phoneText, word)); if (leaked.length) report.errors.push(`${label}: ${leaked} visible outside the glasses while choosing`);
    await pinch(glasses, 'cards', 0); await phase(tv, ['live']);
    const word = (await secret(glasses)).word, shape = (SHAPES[word] ?? SHAPES.house).slice(0, strokes);
    note(`${label} live`, { choices, word, scripted: !!SHAPES[word], leaked });
    await draw(glasses, shape.slice(0, 2), { step: 80, speed: 1.6 }); await sleep(400);
    await shot(glasses, `${label}-c-glasses-drawing`); await shot(tv, `${label}-c-tv-drawing`);
    const midText = (await tv.evaluate(() => document.body.innerText)).toLowerCase(); if (whole(midText, word)) report.errors.push(`${label}: the word is on the TV during the turn`);
    // A turn can end at any moment once everyone has the word, so the rest of the drawing is best effort.
    const turnId = (await hud(tv)).turn, live = async () => { const state = await hud(tv); return state?.phase === 'live' && state.turn === turnId; };
    // The pen stops as soon as the turn does, so the nine-second reveal is never missed behind a long stroke.
    const whileLive = async ms => { await frames(glasses)(ms); if (!(await live())) throw new Error('the turn ended'); };
    await during(word); if (await live()) await draw(glasses, shape.slice(2), { step: 80, speed: 1.6, wait: whileLive }).catch(error => note(`${label} drawing cut short`, { reason: String(error.message).slice(0, 90) }));
    if (done && await live()) await pinch(glasses, 'done').catch(() => {});
    const reveal = await until(async () => { const state = await hud(tv); return state && (state.phase === 'recap' || state.turn !== turnId) ? state : null; }, `${label} reveal`, 150000);
    if (reveal.phase !== 'recap') { report.errors.push(`${label}: the reveal passed before the script looked`); return word; }
    await sleep(1200); await shot(tv, `${label}-e-tv-reveal`); await shot(glasses, `${label}-e-glasses-reveal`);
    if (!reveal.text.toLowerCase().includes(word)) report.errors.push(`${label}: the reveal does not show ${word}`);
    note(`${label} reveal`, { ink: reveal.ink, scores: await tv.evaluate(() => [...document.querySelectorAll('.ta-scores li')].map(row => row.textContent)) });
    return word;
  }

  if (args.mode === 'solo') {
    await turn('t1', { during: async () => { await glasses.evaluate(() => window.__partyXrStandIn.look(0, -.5)); await sleep(500); await shot(glasses, 't1-d-glasses-palette'); await glasses.evaluate(() => window.__partyXrStandIn.look(0, 0)); for (let tries = 0; tries < 40 && (await hud(tv))?.phase === 'live' && await tv.locator('.ta-feed li').count() < 2; tries++) await sleep(500); await shot(tv, 't1-d-tv-guesses'); } });
    await turn('t2', { strokes: 2, done: true }); await turn('t3', { strokes: 2, done: true });
  } else {
    const first = await guessersOf(), [typist] = first.guessers; note('turn 1 seats', { wearer: first.wearer, typist: typist.name });
    await shot(phones.find(phone => phone.name === first.wearer).page, 't1-a-wearer-phone');
    await turn('t1', { during: async word => {
      await guess(typist.page, 'a very suspicious looking potato'); await sleep(700); // A near miss that is never the word itself: part of a phrase, a stem of a long word, or one letter too many.
      await guess(typist.page, word.includes(' ') ? word.split(' ')[0] : word.length >= 6 ? word.slice(0, 4) : `${word}q`); await sleep(700);
      await typist.page.getByPlaceholder('Type a guess').fill('half a tho'); await shot(typist.page, 't1-d-phone-near-miss'); await shot(tv, 't1-d-tv-guesses'); note('phone layout', await metrics(typist.page));
      // The phone reloads mid-turn: its seat, its guesses and its half-typed draft come back.
      await typist.page.reload(); await typist.page.getByPlaceholder('Type a guess').waitFor(); await sleep(600);
      const back = await typist.page.evaluate(() => ({ draft: document.querySelector('#ta-guess').value, mine: [...document.querySelectorAll('.ta-mine li')].map(row => row.textContent) }));
      note('phone reloaded', back); if (back.draft !== 'half a tho' || back.mine.length !== 2) report.errors.push('The phone did not get its draft and guesses back after a reload.');
      // The TV reloads mid-turn: the whole drawing comes back with its first snapshot.
      const before = await hud(tv); await tv.reload(); const after = await phase(tv, ['live']); await sleep(2500); await shot(tv, 't1-d-tv-after-reload');
      note('tv reloaded', { inkBefore: before.ink, inkAfter: after.ink }); if (!before.ink || after.ink !== before.ink) report.errors.push(`The TV came back with ${after.ink} strokes, not ${before.ink}.`);
      await guess(typist.page, word); await typist.page.locator('.ta-got, .ta-answer').first().waitFor(); await shot(typist.page, 't1-d-phone-correct');
    } });
    await shot(typist.page, 't1-e-phone-reveal');
    // The next person wears the glasses; the first wearer now guesses.
    await phase(tv, ['ready']); const second = await guessersOf(); note('turn 2 seats', { wearer: second.wearer }); if (second.wearer === first.wearer) report.errors.push('The same person wears twice in a row.');
    await turn('t2', { strokes: 2, done: true, during: async word => { await guess(second.guessers[0].page, word); await sleep(500); await shot(second.guessers[0].page, 't2-d-phone-correct'); } });
    await turn('t3', { strokes: 1, done: true }); await turn('t4', { strokes: 1, done: true });
    await phase(tv, ['finale']); await sleep(800); await shot(tv, 'f-tv-finale'); await shot(phones[0].page, 'f-phone-finale'); await shot(glasses, 'f-glasses-finale');
    // A rematch inside the round, then everyone passes so the evening ends.
    await click(phones[0].page, 'Play again'); const again = await phase(tv, ['handoff', 'ready']); note('rematch', { turn: again.turn, scores: await tv.evaluate(() => [...document.querySelectorAll('.ta-scores strong')].map(node => node.textContent)) });
    for (let pass = 0; pass < 4; pass++) { const { wearer } = await until(async () => { const seats = await guessersOf(); return seats.wearer ? seats : null; }, 'a wearer'); await phones.find(phone => phone.name === wearer).page.getByRole('button', { name: /pass the glasses on/ }).click(); await until(async () => (await guessersOf()).wearer !== wearer || (await hud(tv))?.phase === 'finale', 'the next wearer', 30000); note('passed', { wearer }); if ((await hud(tv))?.phase === 'finale') break; }
  }
  await phase(tv, ['finale'], 60000); await sleep(600); if (args.mode === 'solo') { await shot(tv, 'f-tv-finale'); await shot(glasses, 'f-glasses-finale'); }
  await tv.locator('.kp-round-results').waitFor({ timeout: 60000 }); await sleep(500); await shot(tv, 'r-tv-results'); if (phones[0]) await shot(phones[0].page, 'r-phone-results');
  note('results', { text: (await tv.locator('.kp-round-results').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
  // Play again: the same seats, a fresh lobby, and a new round reaches its first turn.
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); for (const phone of phones) await readyPhone(phone.page);
  // The seat is still the glasses after a rematch: it only has to say Ready again.
  await glasses.locator('.pxr-lobby-seat').waitFor(); await click(glasses, 'Ready'); await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again');
  await start(); await shot(tv, 'z-tv-second-round'); note('second round started', await hud(tv));
  for (const [name, page] of [['tv', tv], ['glasses', glasses], ...phones.map(phone => [phone.name, phone.page])]) for (const error of page.errors) report.errors.push(`${name}: ${error}`);
} catch (error) { report.errors.push(String(error?.stack ?? error)); for (const [name, page] of pages) { await page.screenshot({ path: `${out}/fail-${name}.png` }).catch(() => {}); report.errors.push(`${name} showed: ${(await page.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 240)}`); } }
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close();
console.log(report.errors.length ? `FAILED\n${report.errors.join('\n')}` : 'PASSED'); process.exit(report.errors.length ? 1 : 0);
