/** Browser checks against a caller-owned isolated server. At most two real phone pages,
 * plus the TV, stand-in glasses and up to 61 additional WebSocket players. A phone joins and readies
 * before the glasses do: whoever joins as the glasses is the detective every turn and no phone is offered them. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { MAX_PHONES } from '../src/manifest.ts';
import { COLS, CREWS, KINDS, SLOTS, THINGS } from '../src/model.ts';
import { Puppet, aimAndPinch, forecast, press, sent, sleep, standIn, tapKind, tapSlot } from './drive.mjs';

const { values: args } = parseArgs({ options: {
  port: { type: 'string', default: '4450' }, mode: { type: 'string', default: 'phones' },
  out: { type: 'string' }, quick: { type: 'boolean', default: false },
} });
const { mode } = args, base = `http://127.0.0.1:${args.port}`;
const out = args.out ?? `${process.env.XR_OUT ?? 'output/astra-xr/somethings-off'}/qa-${mode}`;
const count = { full: MAX_PHONES, solo: 0, phones: 2 }[mode];
assert(Number.isInteger(count), 'Choose solo, phones or full');
const full = mode === 'full', single = full || args.quick, detective = full ? 'W'.repeat(14) + 'XR' : 'Dee';
const names = Array.from({ length: count }, (_, n) => full ? 'W'.repeat(14) + String(n).padStart(2, '0') : ['Sam', 'Bo'][n]);
const report = { mode, base, steps: [], errors: [], warnings: [] }, pages = [], sockets = [], phones = [];
const note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(step, JSON.stringify(detail)); };
mkdirSync(out, { recursive: true });
const browser = await launch(), shot = (page, name) => captureStill(page, `${out}/${name}.png`);
const until = async (check, what, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const value = await check(); if (value) return value; }
  throw Error(`Timed out waiting for ${what}`);
};
async function layout(page, label, expectedNames) {
  const size = await page.evaluate(() => {
    const labels = element => element.className || element.closest('li')?.querySelector('span')?.textContent || element.parentElement.className;
    const clipped = [...document.querySelectorAll('.so-hud, .so-phone, .so-controls, .so-desk, .so-sheet, .so-caption, .so-rank, .so-grid, .so-gains, .so-gains span, .so-card')]
      .filter(el => el.scrollWidth > el.clientWidth + 2).map(labels);
    const small = [...document.querySelectorAll('.so-phone button')].filter(el => el.offsetHeight < 44 || el.offsetWidth < 44).map(labels);
    const tvStage = document.querySelector('.so-hud')?.getBoundingClientRect();
    const outside = [...document.querySelectorAll('.so-hud > *, .so-hud .so-gains li, .so-desk button')].filter(el => {
      const r = el.getBoundingClientRect();
      const bounds = tvStage ?? document.querySelector('.so-controls').getBoundingClientRect();
      return r.top < bounds.top - 1 || r.left < bounds.left - 1 || r.right > bounds.right + 1 ||
        r.bottom > bounds.bottom + 1 || r.bottom > innerHeight + 1;
    }).map(labels);
    const rows = [...document.querySelectorAll('.so-gains > li')];
    const gaps = [];
    if (tvStage) for (const row of rows) {
      const name = row.querySelector('span'), number = row.querySelector('em:not(:empty), strong');
      const text = document.createRange();
      text.selectNodeContents(name);
      const gap = number.getBoundingClientRect().left - text.getBoundingClientRect().right;
      gaps.push(gap);
      if (gap < 1) clipped.push(`${name.textContent} overlaps ${number.textContent}`);
    }
    const replay = document.querySelector('.so-phone .so-rank + .kp-btn');
    if (replay) {
      const box = replay.getBoundingClientRect();
      if (replay.previousElementSibling.getBoundingClientRect().bottom > box.top || box.bottom > innerHeight + 1) outside.push('Play again');
    }
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clipped, small, outside,
      names: rows.length, minScoreGap: gaps.length ? Math.floor(Math.min(...gaps)) : null };
  });
  note(`layout ${label}`, size);
  if (size.scrollWidth > size.width + 1 || size.clipped.length || size.small.length || size.outside.length ||
    expectedNames !== undefined && size.names !== expectedNames) report.errors.push(`${label} layout · ${JSON.stringify(size)}`);
}
const track = async (page, name) => { pages.push([name, page]); return page; };
const waitForView = (page, test, what, ms) => until(async () => {
  const data = await sent(page);
  return data && test(data.view, data.secret) ? data : null;
}, what, ms);
const shots = async entries => Promise.all(entries.map(([page, name]) => shot(page, name)));
const viewport = [{ width: 390, height: 844 }, { width: 320, height: 568 }];
const page0Waits = page => page.getByText('Waiting for someone to join as the glasses.').waitFor({ timeout: 15000 });

try {
  const tv = await track(await openPage(browser), 'tv');
  const glasses = await track(await openPage(browser, { viewport: { width: 960, height: 540 } }), 'glasses');
  const code = await hostGame(tv, base, 'somethings-off');
  await click(tv, 'Settings'); await click(tv, 'Game rules');
  // The scripted hunt needs about 28 seconds in a full room. Two phones also pause it.
  await tv.getByLabel('The hunt lasts').selectOption({ full: '45', phones: '60', solo: '30' }[mode]);
  if (single) await tv.getByLabel('Visit length').selectOption('single');
  await shot(tv, '00-tv-settings'); await click(tv, 'Apply settings');
  await tv.locator('.pxr-lobby').waitFor();
  for (const [i, name] of names.entries()) {
    if (i < 2) {
      const page = await track(await openPage(browser, { viewport: viewport[i], mobile: true }), name);
      await joinSeat(page, base, code, name); await readyPhone(page);
      phones.push({ page, name, size: viewport[i] });
    } else {
      const socket = await new Puppet(base, code, name).joined;
      sockets.push(socket); socket.ready();
    }
    if (i) continue;
    // The first phone is in the room and Ready before the glasses arrive.
    await page0Waits(phones[0].page);
    await shots([[tv, '01-lobby-tv-phone-first'], [phones[0].page, '01-lobby-phone-first']]);
    await joinSeat(glasses, base, code, detective); await claimHeadset(glasses, { standIn: true });
  }
  if (!count) { await joinSeat(glasses, base, code, detective); await claimHeadset(glasses, { standIn: true }); }
  const enabled = () => until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled', 45000);
  await enabled(); note('lobby', { code, phones: count });
  await shots([[tv, '01-lobby-tv'], [glasses, '01-lobby-glasses'], ...phones.map((p, i) => [p.page, `01-lobby-phone-${i}`])]);
  const wait = async (test, what, ms = 60000) => (await waitForView(tv, test, what, ms)).view;
  const phase = (name, ms) => wait(view => view.phase === name, name, ms);
  const stage = name => wait(view => view.phase === 'live' && view.stage === name, name);
  const start = async () => {
    await click(tv, 'Start game');
    const view = await phase('ready', 180000);
    assert.equal(view.roster.filter(row => !row.bot).length, count + 1);
    assert.equal(view.roster.find(row => row.id === view.wearer)?.name, detective, 'whoever joined as the glasses is the detective');
    assert(view.scores.every(n => !n)); assert.equal(view.turn, 1); assert.equal(view.turns, single ? 1 : 3);
    note('fresh round', { turn: view.turn, turns: view.turns, players: count, detective });
    return view;
  };
  const secretCheck = async (view, label) => {
    assert.equal(view.wearer, view.headsetId, 'the glasses seat wears them every turn');
    await Promise.all(pages.map(async ([seat, page]) => {
      const data = await waitForView(page, v => v.turn === view.turn && v.phase === view.phase && v.stage === view.stage, `${seat} ${label}`, 5000);
      if (seat === 'tv' || seat === 'glasses') return assert.equal(data.secret, null, seat);
      assert.equal(!!data.secret, !!view.stage, `Private projection · ${seat}`);
      assert.equal(await page.getByRole('button', { name: /my turn|Skip/ }).count(), 0, `${seat} was offered the glasses`);
    }));
    await until(() => sockets.every(socket => socket.view?.turn === view.turn && socket.view.stage === view.stage), 'socket projection', 5000);
    for (const socket of sockets) { assert.notEqual(socket.view.wearer, socket.id); assert.equal(!!socket.secret, !!view.stage); }
    note(`private projections checked · ${label}`, { wearer: detective, phones: count });
  };
  const centre = () => standIn(glasses, 'look', 0, 0);
  const point = async (target, stage = 'hunt') => {
    const result = await aimAndPinch(glasses, target, stage);
    note('pinch', result);
    assert(result.ok, `Could not pinch ${target} · ${JSON.stringify(result)}`);
  };
  const quiet = async hidden => {
    await glasses.evaluate(off => {
      if (off) Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      else delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    return phase(hidden ? 'paused' : 'live', 18000);
  };
  const play = async (opening, pause = false) => {
    const label = `t${opening.turn}`, meddlers = phones, first = meddlers[0], machines = sockets;
    if (first) await first.page.getByText(`${detective} has the glasses`).waitFor({ timeout: 8000 });
    await centre();
    await until(() => glasses.evaluate(() => window.__soWearer?.start()), 'in-world start sign');
    await Promise.all([
      shots([[tv, `${label}-a-tv-ready`], [glasses, `${label}-a-glasses-ready`], ...phones.map((p, i) => [p.page, `${label}-a-phone-${i}`])]),
      layout(tv, 'ready'), ...phones.map(p => layout(p.page, `${p.name} ready`)), secretCheck(opening, 'ready'),
    ]);
    // A slow machine can spend the 30 seconds of reading time on the checks above. The turn then starts by itself.
    const begun = await aimAndPinch(glasses, 'start', null);
    note('pinch', begun);
    if (!begun.ok) report.warnings.push(`${label} started without the pinch · ${begun.reason}`);
    const study = await stage('study'), turn = study.turn;
    if (full) assert.equal(study.saboteurs, CREWS.length);
    const hand = async phone => (await waitForView(phone.page, (v, s) => v.stage === 'study' && !!s, 'phone study', 5000)).secret;
    const swapCrew = full ? (await hand(first)).crew : 0;
    const trick = s => full ? ['swap', 'wings', 'halo', 'prank', 'paint'][(s.crew - swapCrew + CREWS.length) % CREWS.length] : 'wings';
    // In a small room each phone has its own case, so two phones never reach for the same exhibit.
    const choose = (s, i = 0) => s.slots[0] ?? [[13, 12, 14, 10, 16, 9, 17], [4, 3, 5, 1, 7, 0, 8]][i].find(n => !s.changes.some(c => c.a === n || c.b === n));
    const mark = async () => {
      const shelf = full ? choose(await hand(first)) : 13;
      await point(shelf, 'study');
      const marked = await wait(v => v.stage === 'study' && v.seals.length > 0, 'marked shelf', 6500);
      assert.equal(marked.seals[0][0], Math.floor(shelf / COLS));
      note('shelf marked', { shelf, left: marked.left });
      await Promise.all([secretCheck(marked, 'study'), layout(tv, 'study'),
        shots([[tv, `${label}-b-tv-study`], [glasses, `${label}-b-glasses-study`]])]);
      await centre();
    };
    const vote = async () => {
      await until(() => machines.every(p => p.secret), 'private crew hands', 5000);
      for (const socket of machines) {
        const { secret } = socket, kind = trick(secret);
        socket.act({ kind: 'pick', turn, slot: choose(secret), change: KINDS.indexOf(kind),
          ...(kind === 'swap' ? { other: secret.slots[1] } : {}) });
      }
    };
    const pick = async (phone, i) => {
      const { page, name } = phone;
      let secret = await hand(phone);
      await Promise.all([layout(page, `${name} study`),
        i === meddlers.length - 1 && shot(page, `${label}-b-phone-study`)]);
      const kind = trick(secret);
      let slot, accepted;
      // A computer meddler can claim our exhibit while we inspect the trick menu. Go back and take the next one.
      for (let attempt = 0; !accepted; attempt++) {
        assert(attempt < 3, `${name} could not save ${kind}`);
        if (!full) secret = await hand(phone);
        slot = choose(secret, i);
        await tapSlot(page, slot);
        await until(() => page.locator('.so-kinds').count(), 'trick buttons', 3000);
        if (!attempt) await Promise.all([layout(page, `${name} tricks`), !i && shot(page, `${label}-b-phone-tricks`)]);
        if (await tapKind(page, kind)) {
          if (kind === 'swap') {
            await until(() => page.locator('button[data-slot]').count(), 'swap targets', 3000);
            await tapSlot(page, secret.slots[1]);
          }
          accepted = await waitForView(page, (v, s) => s?.pick?.a === slot && s.pick.kind === KINDS.indexOf(kind), 'accepted trick', 4000).catch(() => null);
        }
        if (!accepted) await press(page, '', '.so-back');
      }
      note('trick saved', { name, slot, kind, left: accepted.view.left });
      if (kind === 'swap') {
        const pair = secret.slots.slice(0, 2).map(index => THINGS[secret.base[index][0]].name).join(' & ');
        await until(async () => (await page.locator('.so-desk footer').textContent()).includes(pair), 'both exhibits named in the vote', 3000);
      }
      if (!i) await shot(page, `${label}-b-phone-chosen`);
      if (full) {
        await page.setViewportSize(i ? { width: 844, height: 390 } : { width: 568, height: 320 });
        await Promise.all([shot(page, `${label}-b-phone-landscape${i ? '-wide' : ''}`), layout(page, `${name} landscape`)]);
        await page.setViewportSize(phone.size);
      }
      return slot;
    };
    // These are simultaneous players. No screenshots gate the glasses or the socket seats.
    const [slots] = await Promise.all([Promise.all(meddlers.map(pick)), mark(), vote()]);
    const slot = slots[0];
    if (full) await wait(v => v.locked === CREWS.length, 'all crews voted', 4000);
    const dark = await stage('dark');
    await until(() => machines.every(p => p.view.stage === 'dark'), 'socket forecast window', 3000);
    for (const socket of machines) socket.act({ kind: 'forecast', turn, found: 1 });
    await Promise.all([secretCheck(dark, 'dark'), ...meddlers.map(async phone => {
      await waitForView(phone.page, v => v.stage === 'dark', 'phone dark', 3000);
      assert(await forecast(phone.page, 1));
      await waitForView(phone.page, (v, s) => s?.forecast === 1, 'accepted prediction', 3000);
      await layout(phone.page, `${phone.name} forecast`);
    })]);
    await wait(v => v.stage === 'dark' && v.heard.length, 'first clue', 3500);
    await shots([[tv, `${label}-c-tv-dark`], [glasses, `${label}-c-glasses-dark`], ...meddlers.map((p, i) => [p.page, `${label}-c-phone-${i}`])]);
    const hunt = await stage('hunt');
    if (full) assert.equal(new Set(hunt.heard).size, CREWS.length);
    await Promise.all([point('scan'), secretCheck(hunt, 'hunt')]);
    const scanned = await wait(v => !!v.scan, 'scan counts', 6500);
    note('scan', { scan: scanned.scan, seals: scanned.seals, left: scanned.left });
    await Promise.all([layout(tv, 'hunt'), ...meddlers.map(p => layout(p.page, `${p.name} hunt`)),
      shots([[tv, `${label}-d-tv-hunt`], [glasses, `${label}-d-glasses-hunt`], ...meddlers.map((p, i) => [p.page, `${label}-d-phone-${i}`])])]);
    if (first) {
      const { secret } = await sent(first.page);
      const busy = new Set(secret.changes.flatMap(c => [c.a, c.b]));
      const decoy = [13, 12, 14, ...Array.from({ length: SLOTS }, (_, n) => n)].find(n => !busy.has(n));
      assert(busy.has(slot), 'The voted change must be in the cabinet');
      await Promise.all(meddlers.map(async phone => {
        await tapSlot(phone.page, decoy);
        await until(() => phone.page.locator('.so-desk footer button:enabled').count(), 'bait button', 3000);
      }));
      for (const socket of machines) socket.act({ kind: 'rattle', turn, slot: decoy });
      await Promise.all(meddlers.map(async phone => {
        assert(await press(phone.page, 'Bait'));
        await waitForView(phone.page, (v, s) => s?.left === 1, 'accepted rattle', 3500);
      }));
      await wait(v => v.events.some(e => e.k === 'rattle' && e.s === decoy), 'rattle', 3500);
      await Promise.all([point(decoy), shot(tv, `${label}-e-tv-rattle`)]);
      const wrong = await wait(v => v.tally.wrong > 0, 'wrong accusation', 8000);
      assert.equal(wrong.tally.wrong, 1);
      await Promise.all(meddlers.map(p => waitForView(p.page, (v, s) => s?.bait === 3, 'paid bait', 3500)));
      await shots([[tv, `${label}-e-tv-bait`], [first.page, `${label}-e-phone-bait`], [glasses, `${label}-e-glasses-bait`]]);
      await wait(v => !v.frozen, 'pinch lock released');
      await point(slot);
      const caught = await wait(v => v.found.some(item => item.a === slot || item.b === slot), 'caught trick', 8000);
      note(`${label} actions`, { detective, slot, caught: caught.tally.found, decoy, wrong: caught.tally.wrong, left: caught.left });
      await shots([[tv, `${label}-f-tv-found`], [glasses, `${label}-f-glasses-found`], [first.page, `${label}-f-phone-found`]]);
    } else {
      // The solo harness has the same clues as a player. Compare only the public before and after.
      const target = hunt.scene.findIndex((look, i) => look.some((v, k) => v !== study.scene[i][k]));
      assert(target >= 0);
      await point(target); await wait(v => v.tally.found === 1, 'solo catch', 9000);
      await shots([[tv, `${label}-f-tv-found`], [glasses, `${label}-f-glasses-found`]]);
    }
    await centre();
    if (pause && (await sent(tv)).view.left < 12000) report.warnings.push('pause not checked · the hunt was nearly over');
    else if (pause) {
      const before = await quiet(true);
      await sleep(400);
      await shots([[tv, `${label}-g-tv-paused`], [first.page, `${label}-g-phone-paused`]]);
      const resumed = await quiet(false);
      assert(Math.abs(resumed.left - before.left) < 800, 'Clock must pause');
      note('paused and resumed', { before: before.left, after: resumed.left });
    }
    const metrics = await Promise.all([tv, glasses].map(page => page.evaluate(() => window.__soMetrics)));
    note('metrics', { tv: metrics[0], glasses: metrics[1] });
    const recap = await phase('recap');
    await until(() => tv.locator('.so-caption .so-pair').count(), 'first before and after');
    const reveal = recap.reveal;
    assert.equal(reveal.items.length, opening.saboteurs);
    assert.equal(recap.tally.found, 1);
    note('reveal', { items: reveal.items, gains: reveal.gains });
    await Promise.all([layout(tv, 'reveal'), secretCheck(recap, 'recap'),
      shots([[tv, `${label}-i-tv-reveal`], [glasses, `${label}-i-glasses-reveal`], ...meddlers.map((p, i) => [p.page, `${label}-i-phone-${i}`])])]);
    for (const phone of meddlers) {
      const score = reveal.receipts[recap.roster.findIndex(row => row.name === phone.name)];
      assert.equal(score.forecast, 2); assert.equal(score.bait, 3);
    }
    if (full) {
      for (const socket of machines) {
        assert.equal(socket.acks.length, 3, socket.name);
        assert(socket.acks.every(ack => ack.accepted), JSON.stringify(socket.acks));
        const score = reveal.receipts[recap.roster.findIndex(row => row.id === socket.id)];
        assert.equal(score.forecast, 2); assert.equal(score.bait, 3);
      }
      note('socket moves confirmed', { count: machines.length, accepted: machines.reduce((n, socket) => n + socket.acks.length, 0) });
    }
    await until(() => tv.locator('.so-summary .so-gains').count(), 'sums', 35000);
    await Promise.all([layout(tv, 'sums', count + 1),
      shots([[tv, `${label}-j-tv-sums`], [glasses, `${label}-j-glasses-sums`], ...meddlers.map((p, i) => [p.page, `${label}-j-phone-${i}`])])]);
    return recap;
  };
  const initial = await start();
  /** Every turn of one visit, then its final scores. The same detective wears the glasses throughout. */
  const visit = async (opening, tag = '') => {
    let view = opening;
    for (let n = 1; ; n++) {
      assert.equal(view.index, n - 1); assert.equal(view.wearer, initial.wearer, 'the same detective goes again');
      await play(view, mode === 'phones' && view === initial);
      if (n === opening.turns) break;
      const turn = view.turn + 1;
      view = await wait(v => v.phase === 'ready' && v.turn === turn, `turn ${n + 1} of ${opening.turns}`);
    }
    const finale = await phase('finale');
    await Promise.all([tv, ...phones.map(p => p.page)].map(page =>
      until(() => page.locator('[data-phase="finale"] .so-gains').count(), 'final standings', 4500)));
    await sleep(320);
    note('final scores', { turns: opening.turns, scores: Object.fromEntries(finale.roster.map((row, i) => [row.name, finale.scores[i]])) });
    await Promise.all([layout(tv, 'finale', count + 1), ...phones.map(p => layout(p.page, `${p.name} finale`, count + 1)),
      shots([[tv, `f${tag}-tv-finale`], [glasses, `f${tag}-glasses-finale`], ...phones.map((p, i) => [p.page, `f${tag}-phone-${i}`])])]);
    return finale;
  };
  const finale = await visit(initial);
  // A short visit with two phones also tries Play again on a phone at the final scores: a new visit in the same round, same detective.
  if (args.quick && mode === 'phones') {
    await click(phones[0].page, 'Play again');
    const again = await wait(v => v.phase === 'ready' && v.turn > finale.turn, 'in-round rematch');
    assert.equal(again.wearer, initial.wearer); assert(again.scores.every(n => !n));
    note('in-round rematch', { turn: again.turn, wearer: detective });
    await visit(again, '2');
  }
  if (full) {
    await tv.setViewportSize({ width: 1920, height: 1080 });
    await Promise.all([layout(tv, 'finale 1080p', count + 1), shot(tv, 'f-tv-1080')]);
    await tv.setViewportSize({ width: 1280, height: 720 });
  }
  await tv.locator('.kp-round-results').waitFor({ timeout: 45000 });
  await Promise.all(phones.map(p => p.page.locator('.so-results').waitFor()));
  await Promise.all([layout(tv, 'results', count + 1), ...phones.map(p => layout(p.page, `${p.name} results`, count + 1)),
    shots([[tv, 'r-tv-results'], ...phones.map((p, i) => [p.page, `r-phone-${i}`])])]);
  const results = await tv.locator('.kp-round-results').innerText();
  note('platform results', { detectiveListed: results.includes(detective), text: results.slice(0, 500) });
  const lobby = sockets[0]?.lobbyId;
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor();
  await until(() => sockets.every(socket => socket.lobbyId !== lobby), 'replay lobby');
  for (const socket of sockets) socket.ready();
  for (const phone of phones) await readyPhone(phone.page);
  await glasses.locator('.pxr-lobby-seat').waitFor(); await click(glasses, 'Ready'); await enabled();
  await start(); await shots([[tv, 'z-tv-replay'], ...phones.map((p, i) => [p.page, `z-phone-${i}-replay`])]);
  note('platform replay confirmed', { detective });
} catch (error) {
  report.errors.push(String(error?.stack ?? error));
  await Promise.all(pages.map(([name, page]) => shot(page, `fail-${name}`).catch(() => {})));
} finally {
  for (const [name, page] of pages) for (const error of page.errors) report.errors.push(`${name} · ${error}`);
  for (const socket of sockets) { report.errors.push(...socket.errors); socket.close(); }
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(report.errors.length ? JSON.stringify(report.errors) : 'PASSED');
if (report.errors.length) process.exitCode = 1;
