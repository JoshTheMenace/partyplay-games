/**
 * Isolated real room and real-time UI test. The browser owner runs solo, pass, phones, crew32 or full.
 * Full uses two browser phones and one real socket for every other player, with 16-character names at every seat.
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { captureStill, claimHeadset, click, hostGame, joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { MAX_PHONES } from '../src/manifest.ts';
import { PREVIEW, deskOf, fitting } from '../src/model.ts';
import { Puppet, Wearer, plant, sent, sleep, spoilers } from './drive.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4462' }, mode: { type: 'string', default: 'phones' }, out: { type: 'string' } } });
const base = `http://127.0.0.1:${args.port}`, out = args.out ?? process.env.XR_OUT ?? `output/astra-xr/bad-advice/qa-${args.mode}`;
const report = { mode: args.mode, base, steps: [], errors: [], warnings: [] };
const count = { solo: 0, pass: 1, phones: 2, crew32: 32, full: MAX_PHONES }[args.mode];
assert(count !== undefined, 'Use --mode solo, pass, phones, crew32 or full.');
const full = count > 8, phones = [], puppets = [], pages = [], captures = [];
const note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const shot = (page, name) => captureStill(page, `${out}/${name}.png`).catch(error => report.warnings.push(`${name}: ${error.message}`));
// Readbacks on software renderers can outlive a whole result. Queue them outside the input path.
const capture = (...shots) => { captures.push(...shots); };
const until = async (check, what, ms = 45000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const value = await check(); if (value) return value; }
  throw new Error(`Timed out waiting for ${what}.`);
};
const sizes = [[390, 844], [844, 390], [320, 568], [667, 375], [360, 640], [568, 320]];
const viewport = ([width, height]) => ({ width, height });
const nameOf = (view, id) => view.roster.find(seat => seat.id === id)?.name;
async function layout(page, label, rows) {
  const box = await page.evaluate(() => {
    const offscreen = [];
    for (const element of document.querySelectorAll('.ba-hud li, .ba-hud .ba-card, .ba-caption, .ba-phone button, .ba-secret')) {
      const r = element.getBoundingClientRect();
      if (r.x < -1 || r.y < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || element.scrollWidth > element.clientWidth + 2)
        offscreen.push([element.textContent.trim().slice(0, 40), Math.round(r.x), Math.round(r.y), Math.round(r.right), Math.round(r.bottom)]);
    }
    return { rows: document.querySelectorAll('.ba-hud .ba-gains li').length, width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, offscreen, metrics: window.__baMetrics };
  });
  note(`layout ${label}`, box);
  if (rows !== undefined) assert.equal(box.rows, rows, `${label}: scoreboard rows`);
  if (box.scrollWidth > box.width + 2 || box.offscreen.length) report.errors.push(`${label}: layout overflow ${JSON.stringify(box)}`);
}

/** Platform results live outside the in-game HUD. Phones scroll vertically, the entire TV board must fit above replay. */
async function checkResults(page, names, phone = false) {
  await page.locator('.kp-round-results .ba-results .ba-gains').waitFor();
  const metrics = await page.evaluate(async handheld => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const panel = document.querySelector('.kp-round-results'), board = panel.querySelector('.ba-results');
    const actions = panel.querySelector('.kp-result-actions'), bounds = board.getBoundingClientRect();
    const rows = [...board.querySelectorAll('.ba-gains li')], problems = [];
    const top = actions?.getBoundingClientRect().top ?? innerHeight;
    const visible = (el, label) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.left < -1 || r.right > innerWidth + 1 || !handheld && (r.top < -1 || r.bottom > innerHeight + 1))
        problems.push(`offscreen ${label}`);
      if (el.scrollWidth > el.clientWidth + 2) problems.push(`overflow ${label}`);
      return r;
    };
    visible(board, 'board');
    if (!handheld) {
      if (!actions || actions.querySelectorAll('button').length !== 2) problems.push('missing replay controls');
      else for (const button of actions.querySelectorAll('button')) visible(button, button.textContent.trim());
      if (bounds.bottom > top + 1) problems.push('board overlaps replay controls');
    }
    const seen = rows.map((row, i) => {
      const r = visible(row, `row ${i + 1}`), name = row.querySelector('span'), score = row.querySelector('strong');
      const cell = visible(name, `name ${i + 1}`), total = visible(score, `score ${i + 1}`);
      const range = document.createRange(); range.selectNodeContents(name);
      const text = range.getBoundingClientRect();
      if (!text.width || text.left < cell.left - 1 || text.right > cell.right + 1 || name.scrollHeight > name.clientHeight + 3 ||
        !handheld && text.height > parseFloat(getComputedStyle(name).lineHeight) * 1.65) problems.push(`clipped or split name ${i + 1}`);
      if (r.left < bounds.left - 1 || r.right > bounds.right + 1 || text.right > total.left + 1 || !handheld && r.bottom > top + 1)
        problems.push(`overlap row ${i + 1}`);
      return name.textContent;
    });
    return { seen, width: innerWidth, height: innerHeight, bottom: Math.round(bounds.bottom), controls: actions ? Math.round(top) : null, problems };
  }, phone);
  const { seen, ...summary } = metrics;
  if (JSON.stringify(seen.sort()) !== JSON.stringify([...names].sort())) summary.problems.push('results differ from the full roster');
  const label = `${phone ? 'phone' : 'TV'} results ${metrics.width}×${metrics.height}`;
  note(label, { rows: seen.length, ...summary });
  if (summary.problems.length) report.errors.push(`${label}: ${summary.problems.join(', ')}`);
}

mkdirSync(out, { recursive: true });
const browser = await launch();
try {
  const tv = await openPage(browser, { viewport: viewport([1280, 720]) }), glasses = await openPage(browser, { viewport: viewport([960, 540]) });
  pages.push(['tv', tv], ['glasses', glasses]);
  const code = await hostGame(tv, base, 'bad-advice'); note('room created', { code });
  await click(tv, 'Settings'); await click(tv, 'Game rules');
  await tv.getByLabel('Each contraption gets').selectOption(count ? '45' : '20');
  await tv.getByLabel('Contraptions a turn').selectOption(full ? '4' : count ? '3' : '2');
  await tv.getByLabel('Turn order').selectOption(full ? 'quick' : 'party');
  await shot(tv, '00-tv-settings'); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
  for (let i = 0; i < count; i++) {
    const name = full ? `WWWWWWWWWWWWWW${String(i).padStart(2, '0')}` : ['Sam', 'Bo'][i];
    if (i < 2) {
      const page = await openPage(browser, { viewport: viewport(sizes[i]), mobile: true });
      await joinSeat(page, base, code, name); await readyPhone(page);
      phones.push({ name, page }); pages.push([name, page]);
    } else {
      const puppet = await new Puppet(base, code, name).joined;
      puppets.push(puppet); puppet.ready();
    }
  }
  await joinSeat(glasses, base, code, 'Glasses'); await claimHeadset(glasses, { standIn: true });
  const startable = () => until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'enabled Start button');
  await startable(); await shot(tv, '01-lobby-tv'); if (phones.length) await shot(phones[0].page, '01-lobby-phone'); await shot(glasses, '01-lobby-glasses');
  const current = async () => (await sent(tv))?.view;
  const wait = (accept, label, timeout) => until(async () => { const v = await current(); return v && accept(v) ? v : null; }, label, timeout);
  const phase = (...phases) => wait(v => phases.includes(v.phase), phases.join(' or '), 120000);
  const begin = async () => {
    await click(tv, 'Start game');
    const v = await phase('ready');
    assert.equal(v.roster.filter(p => !p.bot).length, Math.max(1, count));
    assert(v.scores.every(n => n === 0)); return v;
  };
  const wearer = new Wearer(glasses, () => Promise.all([sleep(55), glasses.evaluate(() => new Promise(done => requestAnimationFrame(() => done())))]));
  async function aim(view, index, card = false) {
    // The wearer may receive their snapshot a frame or two behind the TV on a saturated computer.
    const expected = card ? 'accuse' : 'advice';
    for (let attempt = 1; attempt <= 3; attempt++) {
      const hit = await wearer[card ? 'pointCard' : 'pointAt'](view, index, 1, 1);
      const trace = wearer.trace;
      note('aim', { attempt, hit, ...trace });
      if (hit && trace.stage === expected && trace.phase === 'live') return;
      if (trace.phase !== 'live' || trace.stage === expected && trace.ms < 1200) break;
    }
    throw new Error(`Missed ${card ? 'accusation card' : 'part'} #${index + 1} · ${JSON.stringify(wearer.trace)}`);
  }
  const secrets = async label => {
    const screens = await Promise.all(pages.map(([, page]) => sent(page)));
    for (const screen of screens) {
      assert(screen?.view, `${label}: missing screen`); assert.deepEqual(spoilers(screen.view), []);
      if (screen.role !== 'phone') assert(!screen.secret, 'TV or glasses received private state');
    }
    for (const [i, phone] of phones.entries()) {
      const { view, secret } = screens[i + 2], wearing = nameOf(view, view.wearer) === phone.name;
      assert.equal(!!secret, !wearing && ['live', 'paused'].includes(view.phase), `wrong private data at ${phone.name}`);
    }
    for (const puppet of puppets) if (puppet.view) {
      assert.deepEqual(spoilers(puppet.view), []);
      assert.equal(!!puppet.secret, puppet.view.wearer !== puppet.id && ['live', 'paused'].includes(puppet.view.phase));
    }
    note(`privacy ${label}`, { wearer: nameOf(screens[0].view, screens[0].view.wearer), phones: count });
  };
  const ready = await begin();
  note('round started', { turns: ready.turns, roster: ready.roster.length, cards: ready.advisers.length });
  if (args.mode === 'pass') {
    for (const iteration of [0, 1]) {
      for (let n = 0; n < ready.turns; n++) {
        const v = await phase('ready', 'handoff');
        await phones[0].page.locator(`.ba-phone[data-turn="${v.turn}"]`).getByRole('button', { name: 'Skip my turn' }).click();
        await wait(next => next.turn !== v.turn || next.phase === 'finale', 'turn skipped');
      }
      await phase('finale');
      if (!iteration) {
        await click(phones[0].page, 'Play again'); const rematch = await phase('ready', 'handoff');
        note('rematch inside the round', { turn: rematch.turn, scores: rematch.scores });
      }
    }
  } else {
    const worn = [];
    for (let turn = 0; turn < ready.turns; turn++) {
      const start = await phase('ready'), tag = `t${turn + 1}`, who = nameOf(start, start.wearer); worn.push(who);
      const mine = phones.find(p => p.name === who), advisers = phones.filter(p => p !== mine), active = puppets.filter(p => p.id !== start.wearer);
      const take = suffix => Promise.all([shot(tv, `${tag}-${suffix}-tv`), shot(glasses, `${tag}-${suffix}-glasses`), ...advisers.map(({ page }, i) => shot(page, `${tag}-${suffix}-phone${i}`))]);
      await take('a-ready'); await secrets('ready'); await layout(tv, 'ready');
      if (mine && !turn) await click(mine.page, 'Start my turn');
      else assert(await wearer.start(), 'Start button never appeared in the glasses');
      await phase('live');
      let flags = 0, firstLiar = null;
      for (let round = 0; round < ready.rounds; round++) {
        const name = `c${round + 1}`;
        const { rig } = await wait(v => v.phase === 'live' && ['intro', 'advice'].includes(v.stage) && v.round === round, 'machine');
        if (!count && !turn && round + 1 === ready.rounds) {
          const timeout = await wait(v => v.stage === 'result', 'timeout');
          assert.equal(timeout.result.why, 'time'); capture(take(`${name}-timeout`)); continue;
        }
        for (let step = 0; step < rig.steps; step++) {
          const v = await current();
          if (v.stage === 'result') break;
          const all = rig.options.map((_, option) => option).filter(i => !v.done.includes(i));
          const fresh = ({ view, secret }) => view?.turn === start.turn && view.round === round && view.done.length === step && secret?.nudge === -1;
          const roles = await until(async () => {
            const got = await Promise.all(advisers.map(({ page }) => sent(page)));
            return got.every(s => s && fresh(s)) && active.every(fresh) && got.map(s => s.secret);
          }, 'fresh private clues', 8000);
          // The only source of any answer is an actual liar's phone, if a human has that role.
          firstLiar ??= active.find(p => p.secret?.liar) ?? advisers.find((_, i) => roles[i].liar);
          const liar = [...roles, ...active.map(p => p.secret)].find(part => part.liar);
          const truth = liar?.answer?.[step], allowed = roles[0] && !roles[0].liar ? fitting(roles[0].clues, rig.options, step) : all;
          const miss = all.find(i => truth !== undefined ? truth !== i : !allowed.includes(i));
          const target = round === 0 && miss !== undefined ? miss : truth ?? all.find(i => allowed.includes(i)) ?? all[0];
          const stamp = !round && !step;
          // Phones can flag as soon as the machine starts to rise. Exercise portrait and landscape in parallel.
          for (const p of active) p.act({ kind: 'nudge', turn: v.turn, round, step, option: p.secret.liar ? miss ?? all[0] : truth ?? all[0], stamp });
          const plantFlags = advisers.map(async ({ page }, i) => {
            const size = sizes[rig.options.length === 6 ? [2, 5][(i + step) % 2] : (round * 2 + i) % sizes.length];
            await page.setViewportSize(viewport(size));
            const selector = `.ba-phone[data-turn="${v.turn}"][data-round="${round}"][data-step="${step}"] .ba-chips`;
            await page.locator(selector).waitFor({ timeout: 5000 });
            const option = roles[i].liar ? miss ?? all[0] : truth ?? target;
            if (!step || rig.options.length === 6) {
              capture(shot(page, `${tag}-${name}-a-advice${step}-phone${i}-${size.join('x')}`));
              await layout(page, `${name} choices ${i} step ${step}`);
            }
            assert(await plant(page, option, () => sleep(80), 32, stamp), 'Could not plant a flag');
            await until(async () => (await sent(page))?.secret?.nudge === option, 'accepted flag on phone', 5000);
          });
          const [advice] = await Promise.all([
            wait(next => next.stage === 'advice' && next.round === round, 'advice'),
            ...plantFlags, until(() => active.every(p => p.secret?.nudge >= 0), 'all socket flags accepted', 5000),
          ]);
          flags += advisers.length + active.length;
          if (!step) {
            capture(shot(tv, `${tag}-${name}-a-advice-tv`), shot(glasses, `${tag}-${name}-a-advice-glasses`));
            await secrets(name);
            if (!round) {
              await until(() => glasses.evaluate(() => window.__ba?.view?.stage === 'advice'), 'advice in glasses', 5000);
              assert(await wearer.scan(2, 2), 'No Scan target');
              const scanned = await wait(next => next.scan, 'scanner clue', 6000);
              note('scan', { clue: scanned.scan, available: scanned.scanner }); capture(shot(glasses, `${tag}-scan`));
              await wearer.look(0, PREVIEW.pitch, 2);
            }
            if (args.mode === 'phones' && !turn && round === 1) {
              await glasses.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
              const pause = await phase('paused'); await take(`${name}-pause`);
              await glasses.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
              const resumed = await phase('live'); note('resume', { before: pause.left, after: resumed.left }); assert(resumed.left > pause.left - 1000);
            }
          }
          await Promise.all([layout(tv, `${name} flags`), aim(advice, target)]);
          capture(take(`${name}-b-flag${step}`));
          assert(await wearer.hold(async () => { const got = await current(); return got.stage === 'result' || got.done.length > step; }), 'Pinch did not resolve');
          await wearer.rest();
          const after = await current();
          note('deed', { round, index: step, target, truth, result: after.result });
          if (after.result) { assert.equal(after.result.chosen, target); if (truth !== undefined) assert.equal(after.result.ok, target === truth); }
          else assert.equal(after.done.at(-1), target);
        }
        // Capture the reaction while getting ready for the next machine. The final result is already prediction time.
        capture(sleep(1650).then(() => take(`${name}-d-result`)));
        if (round + 1 < ready.rounds) await wearer.look(0, PREVIEW.pitch, 2);
      }
      const vote = await wait(v => v.phase === 'live' && v.stage === 'result' && v.round + 1 === v.rounds, 'predictions open');
      const id = firstLiar && vote.roster.find(p => p.name === firstLiar.name)?.id;
      const card = id ? deskOf(vote, id) : 0;
      for (const p of active) p.act({ kind: 'predict', card, turn: vote.turn });
      const predictions = advisers.map(async ({ page }, i) => {
        await page.locator(`.ba-predict [data-card="${card}"]`).click({ timeout: 6000 });
        await layout(page, `predict ${i}`);
      });
      // Aim the moment the cards open. Do not select one until all prediction receipts have arrived.
      const [accuse, locked] = await Promise.all([
        wait(v => v.phase === 'live' && v.stage === 'accuse', 'accusation').then(async v => { await aim(v, card, true); return v; }),
        wait(v => v.ballots === advisers.length + active.length, 'all predictions accepted', 11000),
        ...predictions,
      ]);
      note('accepted actions', { flags, predictions: locked.ballots, socketAcks: active.flatMap(p => p.acks).length, openedMs: accuse.left, aimedMs: wearer.trace.ms });
      if (full) {
        assert.equal(flags, (count - 1) * 6); assert.equal(locked.ballots, count - 1);
        assert(active.every(p => p.acks.length === 7 && p.acks.every(ack => ack.accepted)));
      }
      capture(take('f-accuse'));
      const [held] = await Promise.all([wearer.hold(async () => (await current()).phase === 'recap'), secrets('accusation'), layout(tv, 'accuse')]);
      assert(held, 'Accusation did not land');
      await wearer.rest();
      const recap = await phase('recap'); assert.equal(recap.reveal.accused, recap.advisers[card]); if (firstLiar) assert(recap.reveal.caught);
      note('reveal', recap.reveal);
      await wearer.look(0, PREVIEW.pitch, 2); await sleep(1700); capture(take('g-reveal'));
      await tv.locator('.ba-sums').waitFor({ timeout: 12000 });
      await sleep(320); capture(take('h-sums')); await Promise.all([layout(tv, 'sums', Math.max(1, count)), secrets('sums')]);
    }
    if (args.mode === 'phones') assert.equal(new Set(worn).size, 2);
  }
  await phase('finale'); await sleep(350); await layout(tv, 'finale', Math.max(1, count)); await secrets('finale');
  capture(shot(tv, 'f-tv-finale'), shot(glasses, 'f-glasses-finale'), phones[0] && shot(phones[0].page, 'f-phone-finale'));
  await tv.locator('.kp-round-results').waitFor({ timeout: 60000 }); await sleep(500);
  const names = ready.roster.filter(p => !p.bot).map(p => p.name);
  for (const size of [[1280, 720], [1920, 1080]]) {
    await tv.setViewportSize(viewport(size)); await checkResults(tv, names);
    await shot(tv, size[1] === 720 ? 'r-tv-results' : 'r-tv-results-1080');
  }
  await tv.setViewportSize(viewport([1280, 720]));
  if (phones[0]) { await checkResults(phones[0].page, names, true); await shot(phones[0].page, 'r-phone-results'); }
  note('results', { text: (await tv.locator('.kp-round-results').innerText()).slice(0, 300) });
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor();
  for (const phone of phones) await readyPhone(phone.page);
  for (const p of puppets) p.ready();
  await glasses.locator('.pxr-lobby-seat').waitFor();
  if (await glasses.locator('.pxr-more').count()) await claimHeadset(glasses, { standIn: true }); else await click(glasses, 'Ready');
  await startable(); const again = await begin();
  await shot(tv, 'z-tv-second-round'); note('second round started', { phase: again.phase, turn: again.turn, scores: again.scores });
  for (const [name, page] of pages) for (const error of page.errors) report.errors.push(`${name}: ${error}`);
} catch (error) {
  report.errors.push(String(error?.stack ?? error));
  for (const [name, page] of pages) {
    await shot(page, `fail-${name}`);
    note(`${name} failure`, { body: (await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 360) });
  }
} finally {
  await Promise.all(captures);
  for (const p of puppets) p.close();
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close();
}
console.log(report.errors.length ? `FAILED\n${report.errors.join('\n')}` : 'PASSED');
process.exitCode = Number(report.errors.length > 0);
