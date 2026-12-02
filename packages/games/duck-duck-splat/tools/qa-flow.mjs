/**
 * Browser QA for Duck Duck Splat on a served build: a TV page, a stand-in headset page and phone pages play a whole
 * evening through the real UI. Writes screenshots and report.json. Run from the platform root:
 *
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/duck-duck-splat/tools/qa-flow.mjs \
 *     --base http://127.0.0.1:4431 --out output/xr-prototypes/duck-duck-splat/qa-duo --phones 2
 *
 * --phones 0 is one person alone with the glasses and computer throwers. Phones throw by touch.
 *
 * The game runs in real time and does not wait for this script, so the script watches the game and acts on what it sees:
 * it never assumes it kept up. On a machine without a GPU the two 3D pages draw at --fps (default 8) to leave the box
 * usable; that changes how often the stand-in's pose is sent, not the rules.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { GL_ARGS, aimAt, claimStandIn, click, headOnTv, headPath, host, join, openPage, playwright, pull, readyPhone, sleep, sling, standIn } from './room.mjs';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; };
const base = arg('base', 'http://127.0.0.1:4431'), out = arg('out', 'output/xr-prototypes/duck-duck-splat/qa'), count = Number(arg('phones', '2')), fps = Number(arg('fps', '8')), minutes = Number(arg('minutes', '16'));
mkdirSync(out, { recursive: true });
const report = { base, phones: count, fps, steps: [], feed: [], throws: {}, shots: [], errors: [] }, note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(step, JSON.stringify(detail)); };
const browser = await playwright().chromium.launch({ headless: true, args: GL_ARGS });
// Read text that may not be on screen without waiting a minute for it.
const text = async locator => await locator.count() ? (await locator.first().innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ') : '', texts = async locator => (await locator.allInnerTexts().catch(() => [])).map(value => value.replace(/\s+/g, ' '));
const taken = new Set(), shot = async (page, name) => { if (taken.has(name)) return; taken.add(name); await page.screenshot({ path: `${out}/${name}.png` }); report.shots.push(name); };
// Draw the 3D pages a few times a second instead of as fast as software rendering allows.
const slow = `(() => { const real = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = callback => setTimeout(() => real(callback), ${Math.round(1000 / fps)}); window.cancelAnimationFrame = id => clearTimeout(id); })()`;
try {
  const tv = await openPage(browser, { init: slow }), code = await host(tv, base);
  // Rules are set before anyone readies, because new rules reset Ready.
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption(arg('turn', '60')); await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
  const glasses = await openPage(browser, { init: slow }); await join(glasses, base, code, 'Glasses'); await shot(glasses, '01-headset-join'); await claimStandIn(glasses);
  const sizes = [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 390, height: 844 }], names = ['Marguerite', 'Bartholomew Vole', 'Jo'], phones = [];
  for (let i = 0; i < count; i++) { const phone = await openPage(browser, { viewport: sizes[i % 3], mobile: true }); await join(phone, base, code, names[i]); if (i === 0) await shot(phone, '01-phone-lobby'); await readyPhone(phone); phones.push(phone); report.throws[names[i]] = 0; }
  await tv.getByRole('button', { name: 'Start game', exact: true }).waitFor(); await shot(tv, '01-tv-lobby'); await shot(glasses, '01-headset-lobby');
  note('lobby', { code, seats: 1 + count });
  await click(tv, 'Start game'); await tv.locator('.dds-tv[data-phase]').waitFor({ timeout: 180000 }); await glasses.locator('canvas[data-phase]').waitFor({ timeout: 180000 });

  // The lightest page that knows the phase and the turn: a phone when there is one, else the TV's overlay.
  const light = phones[0] ?? tv, read = () => light.evaluate(() => { const root = document.querySelector('.dds-phone[data-phase], .dds-tv[data-phase]'); return root ? { phase: root.dataset.phase, turn: Number(root.dataset.turn) } : { phase: null, turn: 0 }; });
  const feed = async () => { for (const line of await tv.locator('.dds-tv-feed li').allInnerTexts()) { const text = line.replace(/\s+/g, ' '); if (!report.feed.includes(text)) report.feed.push(text); } };
  const wearerPhone = async () => { for (const phone of phones) if (await phone.getByText('Your turn in the glasses').count()) return phone; return null; };
  const sway = []; for (let t = 0; t < 120000; t += 900) sway.push([t + 900, .34 * Math.sin(t / 700), 1.6 - (t % 5400 < 900 ? .28 : 0), 0]);
  const started = new Set(), recapped = new Set(), turnsSeen = new Set(); let finales = 0, again = false, skipped = 0, liveSteps = 0, firstTurn = 0;
  for (const deadline = Date.now() + minutes * 60000; Date.now() < deadline && !await tv.locator('.dds-results').count();) {
    const { phase, turn } = await read(); if (!phase) { await sleep(300); continue; }
    firstTurn ||= turn; const n = turn - firstTurn + 1;
    if (!turnsSeen.has(turn)) { turnsSeen.add(turn); note('turn named', { turn, phase, wearer: await text(tv.locator('.dds-tv-wearer span')) }); }
    if ((phase === 'handoff' || phase === 'ready') && again && skipped < count) {
      // Second evening: every person passes on their turn, which ends it at once.
      const own = await wearerPhone(); if (own && await own.getByRole('button', { name: 'Skip my turn' }).count()) { await shot(own, '45-phone-skip'); await click(own, 'Skip my turn'); skipped++; note('skipped', { turn }); await sleep(1200); }
    } else if (phase === 'ready' && !started.has(turn)) {
      started.add(turn); await shot(tv, '10-tv-ready'); await shot(glasses, '10-headset-ready'); if (phones[0]) await shot(phones[0], '10-phone0-ready'); if (phones[1]) await shot(phones[1], '10-phone1-ready');
      const own = await wearerPhone(), now = await read();
      // The first turn starts with a pinch in the glasses; later turns from the wearer's own phone, the fallback. (Left alone it starts by itself.)
      if (now.phase === 'ready' && now.turn === turn) { if (n === 1 || !own) await standIn(glasses, 'tap'); else await click(own, 'Start my turn'); note('turn started', { turn, by: n === 1 || !own ? 'pinch' : 'the wearer’s phone' }); } else note('turn started', { turn, by: 'itself, while the script was taking screenshots' });
      await headPath(glasses, sway); liveSteps = 0;
    } else if (phase === 'live') {
      liveSteps++;
      for (const [i, phone] of phones.entries()) {
        const canvas = phone.locator('.dds-sling canvas'); if (!await canvas.count() || await canvas.getAttribute('data-ready') !== 'true') continue;
        const head = await headOnTv(tv); if (!head) continue;
        const [u, v] = await aimAt(phone, head);
        if (!taken.has('20-phone-pull')) { const held = await pull(phone, u, v); await sleep(300); await shot(phone, '20-phone-pull'); await held.release(); }
        else await sling(phone, u + (liveSteps % 3 - 1) * .1, v, { holdMs: 120 });
        report.throws[names[i]]++; await sleep(200);
      }
      await feed();
      if (liveSteps === 2) { await shot(tv, `2${n}-tv-live`); await shot(glasses, `2${n}-headset-live`); const thrower = phones.find((_, i) => report.throws[names[i]] > 0); if (thrower) await shot(thrower, `2${n}-phone-live`); }
      if (liveSteps === 5 && n === 1) { await tv.setViewportSize({ width: 1920, height: 1080 }); await sleep(2500); await shot(tv, '22-tv-live-1080'); await tv.setViewportSize({ width: 1280, height: 720 }); }
      if (liveSteps === 6) { await shot(glasses, `2${n}-headset-live-b`); await shot(tv, `2${n}-tv-live-b`); }
      if (liveSteps === 7 && !taken.has('23-phone-landscape-844')) {
        const thrower = phones.find(phone => phone.viewportSize().width === 390); 
        if (thrower && await thrower.locator('.dds-sling canvas').count()) { const size = thrower.viewportSize(); await thrower.setViewportSize({ width: 844, height: 390 }); await sleep(900); await shot(thrower, '23-phone-landscape-844'); await sling(thrower, 0, 1.5).catch(() => {}); await thrower.setViewportSize({ width: 568, height: 320 }); await sleep(900); await shot(thrower, '23-phone-landscape-568'); await thrower.setViewportSize(size); await sleep(500); }
      }
      if (!phones.length) await sleep(1500);
    } else if (phase === 'recap' && !recapped.has(turn)) {
      recapped.add(turn); await feed(); await shot(tv, `3${n}-tv-recap`); if (n === 1) { await shot(glasses, '31-headset-recap'); if (phones[0]) await shot(phones[0], '31-phone0-recap'); }
      note('turn over', { turn, card: await text(tv.locator('.dds-tv-card h1')), tally: await texts(tv.locator('.dds-tv-card .dds-tally li')) });
    } else if (phase === 'finale' && finales === 0) {
      // Same again keeps everyone in the round, and the wearer in XR. Press it first: the finale only lasts 25 seconds.
      finales = 1; if (phones[0]) await shot(phones[0], '40-phone0-finale'); note('finale', { standings: await texts(tv.locator('.dds-tv-final .dds-standings li')) });
      if (count) { await click(phones[0], 'Same again'); again = true; await sleep(500); note('same again', await read()); } else { await shot(tv, '40-tv-finale'); await shot(glasses, '40-headset-finale'); }
    } else if (phase === 'finale' && finales === 1 && again && skipped >= count) { finales = 2; note('second finale', { standings: await texts(tv.locator('.dds-tv-final .dds-standings li')) }); await shot(tv, '40-tv-finale'); await shot(glasses, '40-headset-finale'); }
    await sleep(250);
  }
  // The finale hands over to the platform's results by itself.
  await tv.locator('.dds-results').waitFor({ timeout: 90000 }); await sleep(500); await shot(tv, '50-tv-results'); if (phones[0]) await shot(phones[0], '50-phone-results'); await shot(glasses, '50-headset-results');
  note('results', { heading: await text(tv.locator('.dds-results h1')), rows: await texts(tv.locator('.dds-results .dds-standings li')) });
  await click(tv, 'Play again'); await tv.locator('.pxr-lobby').waitFor(); await sleep(800); await shot(tv, '60-tv-lobby-again');
  note('play again', { glasses: await text(tv.locator('.pxr-lobby-seats strong').first()), phones: await text(tv.locator('.pxr-lobby-seats strong').nth(1)) });
  for (const [name, page] of [['tv', tv], ['glasses', glasses], ...phones.map((phone, i) => [`phone${i}`, phone])]) if (page.errors.length) report.errors.push({ page: name, errors: page.errors.slice(0, 8) });
} catch (error) { report.errors.push({ fatal: String(error?.stack ?? error) }); console.error(error); process.exitCode = 1; }
finally { writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1)); await browser.close(); }
