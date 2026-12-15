/**
 * Real-room QA of Thin Air, as a scenario for packages/party-xr/tools/record-demo.mjs: the real room server on a clock the
 * recorder steps, a TV page, a stand-in headset page, two phone pages and socket phones (scripts/qa/room-bots.ts playing
 * tools/room-bots.ts). Time moves only when the script moves it, so a slow machine cannot miss a phase and a screenshot may
 * take as long as it likes. Everything is pressed through the real controls. From the platform root:
 *
 *   npm run build:isolated -- thin-air-qa
 *   THIN_AIR_QA=solo|room|max PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx \
 *     packages/party-xr/tools/record-demo.mjs --build thin-air-qa --scenario packages/games/thin-air/tools/qa-room.mjs \
 *     --port 4402 --fps 10 --max-seconds 20 --out output/xr-prototypes/thin-air/qa-<mode>/clip.mp4
 *
 * solo  the glasses and computer guessers: the lesson by doing (timed), three drawings (one runs to the clock), the finale,
 *       Play again from inside the glasses, a second evening, the platform's results, Play again from the TV.
 * room  five people in two teams (phone pages at 390 and 320 px, three socket phones with 16-character names): typed
 *       guesses, a near miss, a phone reloaded with a half-typed guess, the TV reloaded, the glasses taken off and put back,
 *       a pinch that drops out mid-line, a socket that drops, a drawing skipped from a phone after a minute with the glasses
 *       off, a phone gone for twenty seconds, somebody joining late, somebody leaving, the laugh vote, the finale, results,
 *       new rules, Play again and a drawing of the rematch. Whoever joined as the glasses draws every word.
 * max   the advertised 63 phones (two pages, 61 sockets) on a 1080p TV: a whole quick evening, results, Play again.
 *
 * Screenshots and report.json go to output/xr-prototypes/thin-air/qa-<mode>/. A failed check fails the run.
 * Emulated phones and a stand-in headset are not physical devices.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ahead, draw, lesson, nod, pickCard, pinch, targets } from './drive.mjs';
import { SOLIDS } from './shapes.mjs';

const MODE = process.env.THIN_AIR_QA ?? 'solo', OUT = process.env.XR_OUT ?? `output/xr-prototypes/thin-air/qa-${MODE}`, SIZE = { solo: 0, room: 3, max: 61 }[MODE];
if (SIZE === undefined) throw new Error('THIN_AIR_QA must be solo, room or max.');
const report = { mode: MODE, clock: 'stepped by the recorder', checks: [], turns: [], numbers: {}, notes: [] }, secret = { word: null }, acts = { sent: 0, refused: {}, ms: [] };
const log = (...parts) => console.log('  qa', ...parts), save = () => { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1)); };
const check = (name, ok, detail) => { report.checks.push({ name, ok: !!ok, ...(detail === undefined ? {} : { detail }) }); log(ok ? 'ok  ' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 200)); save(); };
const percentile = (list, p) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] ?? null;
let bots = [], crowd = null, goer = null, joinBots = null, hook = null;

export default {
  game: 'thin-air', title: `Thin Air · QA (${MODE})`, phones: MODE === 'solo' ? [] : ['Mira', 'Oskar'],
  /** Real time: the host sets the rules through the real dialog, everyone readies again, and the socket phones join. */
  async lobby({ tv, headset, phones, click, readyPhone, base, code }) {
    mkdirSync(OUT, { recursive: true });
    if (MODE === 'max') await tv.setViewportSize({ width: 1920, height: 1080 });
    if (phones[1]) await phones[1].page.setViewportSize({ width: 320, height: 568 });
    await click(tv, 'Settings'); await click(tv, 'Game rules');
    await tv.getByLabel('Drawing time').selectOption(MODE === 'solo' ? '45' : MODE === 'room' ? '90' : '70'); await tv.getByLabel('Length').selectOption(MODE === 'room' ? 'standard' : 'quick');
    if (MODE === 'room') await tv.getByLabel('Twists').selectOption('off'); // a rush job halves the clock, shorter than the third drawing's away-and-back checks; the rematch turns every twist on
    if (MODE !== 'solo') await tv.getByRole('switch', { name: 'Two teams (four or more phones)' }).click();
    await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
    await headset.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
    if (SIZE) {
      ({ joinBots } = await import(pathToFileURL(resolve('scripts/qa/room-bots.ts')).href)); const { guessers } = await import('./room-bots.ts');
      hook = guessers({ word: () => secret.word, sent: (_, action, result, ms) => { acts.sent++; acts.ms.push(ms); if (!result.accepted) acts.refused[`${action.kind}: ${result.reason}`] = (acts.refused[`${action.kind}: ${result.reason}`] ?? 0) + 1; } });
      // In the typical room the last socket phone is its own run, so it can leave for good mid-evening (a bot of the main run would rejoin).
      const own = MODE === 'room' ? 1 : 0, join = (players, offset) => joinBots({ port: new URL(base).port, code, players, offset, host: '127.0.0.1', hook, log: line => report.notes.push(line) });
      crowd = await join(SIZE - own, 0); if (own) goer = await join(1, SIZE - 1); bots = [...crowd.bots, ...(goer?.bots ?? [])];
      if (MODE === 'max') {
        // The room is full at the glasses and 63 phones: one more is turned away.
        const extra = await joinBots({ port: new URL(base).port, code, players: 1, offset: 62, host: '127.0.0.1', log: () => {} }).then(run => { run.close(); return 'let in'; }, error => String(error.message ?? error));
        check('a 64th phone is turned away', extra !== 'let in', extra);
      }
    }
  },
  async play(ctx) {
    const { tv, headset, phones, fps, base, code } = ctx, stepMs = 1000 / fps, wait = ms => ctx.frame(Math.max(1, Math.round(ms / stepMs))), seconds = s => ctx.frame(Math.round(s * fps));
    const view = () => tv.evaluate(() => window.__thinAirView?.() ?? null), now = () => tv.evaluate(() => performance.now());
    const until = (test, max = 60) => ctx.until(async () => { const v = await view(); return v && test(v) ? v : null; }, max), glasses = (test, max = 30) => ctx.until(async () => { const t = await targets(headset); return t && test(t) ? t : null; }, max);
    const has = (page, selector) => page.evaluate(wanted => !!document.querySelector(wanted), selector), text = page => page.evaluate(() => document.body.innerText);
    const sessions = new Map(), shot = async (page, name) => { let cdp = sessions.get(page); if (!cdp) sessions.set(page, cdp = await page.context().newCDPSession(page)); writeFileSync(`${OUT}/${name}.png`, Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
    const layout = async (page, name) => { const box = await page.evaluate(() => ({ viewport: [innerWidth, innerHeight], scrollWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('.ta-hud *, .ta-phone *, .ta-results *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow === 'hidden' && getComputedStyle(node).textOverflow !== 'ellipsis').length })); check(`layout: ${name}`, box.scrollWidth <= box.viewport[0] && !box.clipped, box); };
    const hidden = (page, on) => page.evaluate(off => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => off ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => off }); document.dispatchEvent(new Event('visibilitychange')); }, on);
    /** Load a page again under the frozen clock and wait for `selector` to be back. */
    const reload = async (page, selector, url) => { await (url ? page.goto(url, { waitUntil: 'commit' }) : page.reload({ waitUntil: 'commit' })); await page.evaluate(() => { window.__partyDemoFrozen = true; }).catch(() => {}); await ctx.until(async () => { await page.evaluate(() => { window.__partyDemoFrozen = true; }).catch(() => {}); return has(page, selector).catch(() => false); }, 60); await seconds(.5); };
    const type = async (phone, guess, send = true) => { await ctx.tap(phone.page, { selector: '#ta-guess' }); await phone.page.keyboard.type(guess); if (send) await phone.page.keyboard.press('Enter'); await seconds(.6); };
    const guessing = phone => has(phone.page, '#ta-guess');
    const inkOn = page => page.evaluate(() => {
      const el = document.querySelector('.ta-sketch canvas');
      const data = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
      let pixels = 0, hash = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) { pixels++; hash = (hash * 31 + i * data[i]) >>> 0; }
      return { angle: Number(el.getAttribute('aria-valuenow')), pixels, hash };
    });
    const rotate = async (page, label) => {
      const box = await ctx.rect(page, { selector: '.ta-sketch canvas' }), front = await inkOn(page);
      await page.mouse.move(box.x, box.y); await page.mouse.down();
      await page.mouse.move(box.x + box.width * .28, box.y, { steps: 4 }); await page.mouse.up();
      await wait(200);
      const side = await inkOn(page);
      check(`${label}: dragging turns actual ink on the phone`, front.pixels > 0 && side.pixels > 0 && front.hash !== side.hash && side.angle > 60, { front, side });
      await shot(page, `${label}-phone-side`);
    };
    const canvases = async (label, phase) => {
      if (!phones.length) return;
      const seen = await Promise.all(phones.map(async ({ name, page }) => {
        const wanted = phase === 'gallery' ? ['true'] : phase === 'live' ? ['false'] : [];
        const actual = await page.locator('.ta-sketch').evaluateAll(nodes => nodes.map(node => node.dataset.gallery));
        return { name, wanted, actual };
      }));
      check(`${label}: only the current ${phase} drawing is mounted`, seen.every(p => JSON.stringify(p.actual) === JSON.stringify(p.wanted)), seen);
    };
    const sketchbook = async page => {
      await rotate(page, 'gallery');
      const replay = page.getByLabel('Replay drawing'), full = await inkOn(page);
      await replay.press('Home'); await wait(100); const empty = await inkOn(page);
      await replay.press('End'); await wait(100); const back = await inkOn(page);
      check('the replay slider clears and restores the sketch without losing the angle', !empty.pixels && full.hash === back.hash && full.angle === back.angle, { full, empty, back });
      await ctx.tap(page, { selector: '.ta-play' }); await wait(900);
      const during = await replay.inputValue(); await ctx.tap(page, { selector: '.ta-play' }); await wait(300);
      check('the gallery redraws the strokes and pauses at the selected point', Number(during) > 0 && Number(during) < 100 && await replay.inputValue() === during, during);
      await replay.press('End'); await wait(200);
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), ctx.tap(page, 'Save art')]);
      const path = `${OUT}/${download.suggestedFilename()}`;
      await download.saveAs(path);
      const png = readFileSync(path);
      check('Save art delivers a 1440 × 1080 PNG on this device', png.toString('ascii', 1, 4) === 'PNG' && png.readUInt32BE(16) === 1440 && png.readUInt32BE(20) === 1080, png.length);
      await ctx.tap(page, { selector: '[aria-label="Next drawing"]' }); await wait(200);
      check('the next sketch opens at the front', !(await inkOn(page)).angle && (await text(page)).includes('2 of '));
    };
    const index = (v, name) => v.roster.findIndex(seat => seat.name === name), words = (hay, list) => list.filter(word => new RegExp(`(^|[^a-z])${word.replace(/[^a-z ]/g, '.')}([^a-z]|$)`).test(hay.toLowerCase()));
    /** Nothing but the glasses may hold these words: not the TV's page or view, not a phone's page, not a socket phone's snapshot. */
    const leak = async (label, list, own = false) => {
      const found = [...words(await text(tv), list).map(word => `TV page: ${word}`), ...words(JSON.stringify(await view()), list).map(word => `public view: ${word}`)];
      for (const phone of phones) found.push(...words(await text(phone.page), list).map(word => `${phone.name}: ${word}`));
      for (const bot of bots) { const mine = bot.snapshot?.privateView; if (bot.snapshot && !(own && (mine?.points != null || mine?.authored))) found.push(...words(JSON.stringify(bot.snapshot.publicView) + JSON.stringify({ ...mine, mine: own ? [] : mine?.mine }), list).map(word => `${bot.name}: ${word}`)); }
      check(`secret stays in the glasses (${label})`, !found.length, found.length ? found.slice(0, 6) : `${list.length} words, ${2 + phones.length + bots.length} places`);
    };
    const aspect = await headset.evaluate(() => innerWidth / innerHeight), shape = word => (SOLIDS[word] ?? SOLIDS.doodle).map(([c, points]) => [c, points.map(point => ahead(point, { fov: 56, aspect }))]);
    const live = async () => (await view())?.phase === 'live';

    /** One turn through the glasses' real controls. `o.mid` and `o.late` run part-way through the drawing. */
    async function turn(label, o = {}) {
      let v = await until(now => now.phase === 'ready' || now.phase === 'finale', 90); if (v.phase === 'finale') return null;
      const info = { label, wearer: v.roster.find(seat => seat.id === v.wearer)?.name ?? 'the wearer', index: v.index, twist: v.twist ?? null }; report.turns.push(info);
      let t = await glasses(() => true);
      if (t.lesson !== null) {
        if (o.lesson) { const from = await now(); await shot(headset, `${label}-glasses-lesson`); await shot(tv, `${label}-tv-lesson`); const ticks = new Set(), watched = async ms => { await wait(ms); ticks.add(await tv.evaluate(() => document.querySelectorAll('.ta-lesson li[data-state=done]').length)); }; await lesson(headset, watched); check(`${label}: the TV ticks the lesson off step by step`, [0, 1, 2, 3].every(n => ticks.has(n)), [...ticks].sort()); info.lessonSeconds = +((await now() - from) / 1000).toFixed(1); }
        else await pinch(headset, 'skip', undefined, wait);
      }
      t = await glasses(state => state.choices); info.choices = t.choices; await leak(`${label}, choosing`, t.choices.slice(0, 3));
      if (o.shots) { await seconds(1); await shot(headset, `${label}-glasses-card`); await shot(tv, `${label}-tv-choosing`); if (phones[0]) await shot(phones[0].page, `${label}-phone-choosing`); }
      info.word = await pickCard(headset, o.want ?? ((_, at) => at === 1), wait); v = await until(state => state.phase === 'live', 20); secret.word = info.word; Object.assign(info, { level: v.level, of: v.of, twist: v.twist ?? null, pack: v.pack ?? null });
      log(label, `${info.wearer} draws “${info.word}”`, info.twist ?? '');
      const strokes = shape(info.word), half = Math.ceil(strokes.length / 2), pen = async list => { try { for (const stroke of list) { if (!await live()) return; await draw(headset, [stroke], { wait, step: stepMs, speed: 1.6, color: !(await view()).twist }); } } catch (error) { if (await live()) throw error; } };
      await nod(headset, -.14, wait); await pen(strokes.slice(0, half));
      if (await live()) await canvases(label, 'live');
      if (phones.length && label === 't1' && await live()) {
        const reader = await guessing(phones[1]) ? phones[1] : phones[0];
        await rotate(reader.page, 'live');
        await ctx.tap(reader.page, { selector: '.ta-reset' }); await wait(100);
        check('Front restores the original angle while guessing', !(await inkOn(reader.page)).angle);
      }
      if (await live()) { await leak(`${label}, drawing`, [info.word], true); if (o.shots) { await shot(tv, `${label}-tv-live`); await shot(headset, `${label}-glasses-live`); if (phones[0]) await shot(phones[0].page, `${label}-phone-live`); } await o.mid?.(info); }
      await pen(strokes.slice(half)); if (await live()) await o.late?.(info);
      if (o.finish === 'clock') await until(state => state.phase !== 'live' && state.phase !== 'paused', 120);
      else if (await live() && !(await view()).lastCall) { await seconds(o.linger ?? 3); if (await live() && !(await view()).lastCall) await pinch(headset, 'done', undefined, wait).catch(async error => { if (await live()) throw error; }); }
      v = await until(state => state.phase === 'recap', 120); secret.word = null; await nod(headset, 0, wait);
      Object.assign(info, { got: v.got.length, of: v.of, wrong: v.wrong?.length ?? 0, gains: Math.max(0, ...(v.gains ?? [0])) });
      await seconds(2.5); const tiles = (await text(tv)).toLowerCase().replace(/[^a-z]/g, '');
      check(`${label}: the reveal names the word`, v.word === info.word && tiles.includes(info.word.replace(/[^a-z]/g, '')), { word: v.word, got: `${v.got.length} of ${v.of}` });
      await canvases(label, 'recap');
      const fit = await tv.evaluate(() => {
        const panel = document.querySelector('.ta-after'), bounds = panel.getBoundingClientRect();
        const clipped = [...panel.querySelectorAll('li, .ta-next')].filter(row => row.getBoundingClientRect().bottom > bounds.bottom + 1);
        return { items: panel.querySelectorAll('li').length, clipped: clipped.length, next: !!panel.querySelector('.ta-next') };
      });
      check(`${label}: all TV vote rows and the next-drawing line fit above the inset`, !fit.clipped && fit.next, fit);
      if (o.shots) { await shot(tv, `${label}-tv-reveal`); await shot(headset, `${label}-glasses-reveal`); if (phones[0]) await shot(phones[0].page, `${label}-phone-reveal`); }
      if (o.shots && MODE !== 'solo') {
        const board = await tv.evaluate(() => {
          const side = document.querySelector('.ta-side');
          return { clipped: [...side.querySelectorAll('li span')].filter(el => el.scrollWidth > el.clientWidth + 1).length,
            fits: side.getBoundingClientRect().bottom <= side.parentElement.getBoundingClientRect().bottom };
        });
        check(`${label}: player names and totals fit the TV standings`, !board.clipped && board.fits, board);
        if (v.wrong?.length) for (const { page, name } of phones) {
          const ballot = await page.evaluate(() => {
            const heading = document.querySelector('.ta-laughs p'), top = window.scrollY;
            window.scrollTo(0, document.body.scrollHeight);
            const { y, bottom } = heading.getBoundingClientRect(), last = document.querySelector('.ta-laughs li:last-child').getBoundingClientRect();
            const result = { choices: document.querySelectorAll('.ta-laughs li').length,
              seconds: parseInt(heading.querySelector('[role=timer]').textContent), scrolled: window.scrollY, visible: y >= 0 && last.top >= bottom && last.bottom <= innerHeight + 1 };
            window.scrollTo(0, top);
            return result;
          });
          check(`${label}: ${name} can see the clock and the last choice together`, ballot.visible && ballot.choices === v.wrong.length && ballot.seconds > 0 && ballot.seconds <= 11, ballot);
        }
      }
      await o.recap?.(v, info); await until(state => state.phase !== 'recap' || state.turn !== v.turn, 30);
      return info;
    }
    /** The end-of-evening show, part by part, then the platform's results. */
    async function finale(label, o = {}) {
      const v = await until(state => state.phase === 'finale', 60); check(`${label}: the evening ends in the finale`, true, { gallery: v.gallery.map(item => `${item.word} ${item.got}/${item.of}`), awards: (v.awards ?? []).map(award => `${award.title}: ${v.roster[award.to]?.name} (${award.note})`) });
      for (const [part, selector] of [['intro', '.ta-card:not(.ta-finale)'], ['gallery', '.ta-caption'], ['awards', '.ta-awards li'], ['scores', '.ta-finale']]) {
        if ((part === 'gallery' || part === 'awards') && !v[part]?.length) continue;
        const seen = await ctx.until(() => has(tv, selector), 50).then(() => true, () => false);
        if (part !== 'intro') check(`${label}: the TV shows the ${part}`, seen);
        if (!seen) continue;
        if (part === 'gallery') {
          await seconds(1.6);
          if (phones.length > 1) {
            const progress = await phones[0].page.getByLabel('Replay drawing').evaluate(input => ({
              value: input.valueAsNumber, still: matchMedia('(prefers-reduced-motion: reduce)').matches,
            }));
            check(`${label}: the first phone follows the gallery replay`, progress.still ? progress.value === 100 : progress.value > 0 && progress.value < 100, progress);
            await phones[1].page.getByLabel('Replay drawing').press('Home');
          }
          await seconds(2);
          if (phones.length > 1) {
            const [show, manual] = await Promise.all(phones.slice(0, 2).map(p => inkOn(p.page)));
            check(`${label}: a manual rewind stays private while the other phone finishes the drawing`, show.pixels > 0 && manual.pixels === 0, { show, manual });
            await phones[1].page.getByLabel('Replay drawing').press('End');
          }
        } else await seconds(part === 'awards' ? 2.4 : .8);
        await shot(tv, `${label}-tv-${part}`); if (part === 'scores') await layout(tv, `${label} TV final scores`);
        const visor = await targets(headset);
        check(`${label}: glasses show ${part} with the TV`, visor?.finale === part && (part !== 'gallery' || visor.galleryPoints > 0), { part: visor?.finale, points: visor?.galleryPoints });
        if (part !== 'scores') await shot(headset, `${label}-glasses-${part}`);
        for (const phone of phones) {
          const status = await phone.page.evaluate(() => ({
            part: document.querySelector('.ta-phone')?.dataset.finale, ranking: !!document.querySelector('.ta-rank'),
            awards: document.querySelectorAll('.ta-prizes li').length, replay: document.querySelector('[aria-label="Replay drawing"]')?.value,
          }));
          check(`${label}: ${phone.name} sees ${part} and scores stay hidden until the end`, status.part === part && status.ranking === (part === 'scores')
            && (part !== 'awards' || status.awards > 0), status);
        }
        if (part === 'gallery' && phones[0]) {
          await canvases(label, 'gallery'); await shot(phones[0].page, `${label}-phone-finale`);
        } if (part === 'scores') { await shot(headset, `${label}-glasses-finale`); for (const [i, phone] of phones.entries()) { await shot(phone.page, `${label}-phone${i}-finale`); await layout(phone.page, `${label} ${phone.name} finale`); } }
        if (part === 'scores' && o.again) return o.again();
      }
      await ctx.until(() => has(tv, '.ta-results'), 60); await seconds(.6); await shot(tv, `${label}-tv-results`); await layout(tv, `${label} TV results`);
      for (const [i, phone] of phones.entries()) { await shot(phone.page, `${label}-phone${i}-results`); await layout(phone.page, `${label} ${phone.name} results`); }
      if (v.gallery.length && phones.length) await sketchbook((phones[1] ?? phones[0]).page);
      report.numbers[`${label} results`] = (await tv.evaluate(() => document.querySelector('.ta-results').innerText)).split('\n').slice(0, 14).join(' | ');
    }
    /** From the platform's results back through the lobby into a new round. `rules` is [select index, value] pairs for the game's dialog. */
    async function again(label, rules = []) {
      await ctx.tap(tv, 'Play again'); await ctx.until(() => has(tv, '.pxr-lobby'), 30); await seconds(.6);
      // The platform starts a round only with every seat connected: the host takes out the seat of anybody who left for good.
      const removed = []; for (let n = 0; n < 4 && await ctx.rect(tv, 'Remove '); n++) { const button = tv.getByRole('button', { name: /^Remove / }).first(); removed.push(await button.textContent()); await button.scrollIntoViewIfNeeded(); await ctx.tap(tv, 'Remove '); await seconds(.8); }
      if (rules.length) {
        await ctx.tap(tv, 'Settings'); await seconds(.4); await ctx.tap(tv, 'Game rules'); await ctx.until(() => has(tv, '.ta-settings select'), 20);
        for (const [at, value] of rules) await tv.evaluate(([n, to]) => { const select = document.querySelectorAll('.ta-settings select')[n]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, to); select.dispatchEvent(new Event('change', { bubbles: true })); }, [at, value]);
        await seconds(.4); await shot(tv, `${label}-tv-new-rules`); await tv.getByRole('button', { name: 'Apply settings' }).scrollIntoViewIfNeeded(); await ctx.tap(tv, 'Apply settings'); await ctx.until(async () => !await has(tv, '.ta-settings select'), 20);
      }
      for (const phone of phones) await ctx.until(() => ctx.tap(phone.page, 'I’m on a phone · Ready').then(() => true, () => false), 20);
      await ctx.until(() => ctx.tap(headset, 'Ready').then(() => true, () => false), 20);
      for (const bot of bots) if (bot.connected) bot.send('room.ready', { ready: true, lobbyId: bot.room?.lobbyId });
      await seconds(1); await shot(tv, `${label}-tv-lobby-again`); await ctx.until(() => ctx.tap(tv, 'Start game').then(() => true, () => false), 30);
      return Object.assign(await until(state => state.phase === 'handoff' || state.phase === 'ready', 120), { removed });
    }
    const traffic = () => ({ bytes: bots.reduce((sum, bot) => sum + bot.bytes, 0), snapshots: bots.reduce((sum, bot) => sum + bot.snapshots, 0) });

    ctx.record(false);
    await shot(tv, '00-tv-lobby'); await shot(headset, '00-glasses-lobby'); if (phones[0]) { await shot(phones[0].page, '00-phone-lobby'); await layout(phones[0].page, 'phone lobby'); } await layout(tv, 'TV lobby');
    // A few seconds of video, so the recorder has something to encode: the room starting.
    ctx.record(true); await ctx.tap(tv, 'Start game'); await until(state => state.phase === 'handoff' || state.phase === 'ready', 120); await seconds(2); ctx.record(false);
    const first = await view(); report.numbers.roster = { people: first.roster.filter(seat => !seat.bot).length, computer: first.roster.filter(seat => seat.bot).length, turns: first.turns, teams: !!first.teams };
    check('the round starts with the whole room: the artist in the glasses and everyone on a phone', first.roster.filter(seat => !seat.bot).length === 1 + phones.length + SIZE && first.wearer === first.headsetId && first.roster[0].id === first.headsetId, report.numbers.roster);

    for (const { page, name } of phones) {
      const team = first.roster.find(seat => seat.name === name).team;
      const label = await page.locator('.ta-my-team').textContent();
      check(`${name} sees the assigned team and its average`, label === `Team ${['Coral', 'Sky'][team]} · ${first.teams[team]} avg`, label);
    }
    if (MODE === 'solo') {
      const one = await turn('t1', { lesson: true, shots: true, linger: 20 }); check('the lesson is done by doing in under half a minute', one.lessonSeconds < 30, `${one.lessonSeconds} s of game time, scripted hand`);
      await turn('t2', { shots: false, linger: 6 }); const three = await turn('t3', { finish: 'clock' }); check('a turn nobody ends runs out on the clock', !!three);
      // Play again from inside the glasses, during the finale: the same round, a fresh evening.
      await finale('e1', { again: async () => { await pinch(headset, 'again', undefined, wait); const v = await until(state => state.phase === 'handoff' || state.phase === 'ready', 20); check('Play again in the glasses starts a fresh evening', v.index === 0 && v.scores.every(score => score === 0) && !v.gallery.length, { index: v.index, scores: v.scores }); } });
      for (const label of ['u1', 'u2', 'u3']) await turn(label, { linger: 1 });
      await finale('e2'); const v = await again('r'); check('Play again on the TV starts a new round', v.index === 0 && v.scores.every(score => score === 0), { phase: v.phase, turn: v.turn });
    } else if (MODE === 'room') {
      const [mira, oskar] = phones, lateRun = { run: null }, port = new URL(base).port;
      await turn('t1', { lesson: true, shots: true, linger: 4, mid: async info => {
        const phone = await guessing(mira) ? mira : oskar, other = phone === mira ? oskar : mira;
        await type(phone, 'an umbrella'); check('a typed wrong guess shows on the phone and in the TV feed', (await text(phone.page)).includes('Not it') && (await text(tv)).includes('an umbrella?'));
        const compact = info.word.replace(/[^a-z]/g, ''), near = compact.length >= 7 ? compact.slice(0, Math.max(4, compact.length - 3)) : null;
        if (near) { await type(phone, near); const said = await text(phone.page); check('a near miss says so quietly', said.includes('So close') || said.includes('You got it'), { typed: near, said: said.includes('So close') ? 'so close' : 'counted as right' }); }
        // A phone reloads with a guess half typed: the seat, the guesses so far and the draft all come back.
        if (await guessing(phone)) { const before = await phone.page.evaluate(() => document.querySelectorAll('.ta-mine li').length); await type(phone, 'half a gue', false); await reload(phone.page, '.ta-phone'); const after = await phone.page.evaluate(() => ({ draft: document.querySelector('#ta-guess')?.value ?? null, mine: document.querySelectorAll('.ta-mine li').length })); check('a reloaded phone keeps its seat, its guesses and its half-typed guess', after.draft === 'half a gue' && after.mine === before, after); await shot(phone.page, 't1-phone-reloaded'); await phone.page.evaluate(() => { const input = document.querySelector('#ta-guess'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ''); input.dispatchEvent(new Event('input', { bubbles: true })); }); }
        // The TV reloads mid-drawing: the same ink comes back and nothing already heard plays again.
        const ink = (await view()).ink.length; await reload(tv, '.ta-hud'); const back = await until(state => state.phase === 'live' || state.phase === 'recap', 20), heard = await tv.evaluate(() => (window.__partyXrSfxLog ?? []).map(event => event.name));
        check('a reloaded TV shows the same drawing and replays no sounds', back.ink.length >= ink && !heard.some(name => ['start', 'reveal', 'first', 'right'].includes(name)), { ink: [ink, back.ink.length], heard }); await shot(tv, 't1-tv-reloaded');
        if (await guessing(other)) { await type(other, info.word); check('a typed right guess scores', (await text(other.page)).includes('You got it')); await shot(other.page, 't1-phone-got-it'); await layout(other.page, `${other.name} got it`); }
      }, recap: async v => {
        const voter = phones.find(phone => phone.name !== v.roster[v.wrong?.[0]?.by]?.name) ?? mira;
        if (v.wrong?.length && await has(voter.page, '.ta-laughs button:not(:disabled)')) { await ctx.tap(voter.page, { selector: '.ta-laughs button:not(:disabled)' }); await seconds(.6); check('the laugh vote lands', ((await view()).wrong ?? []).some(item => item.laughs > 0)); await shot(voter.page, 't1-phone-voted'); await layout(voter.page, `${voter.name} reveal`); }
      } });
      // The glasses come off between drawings and stay off: after a minute a phone may skip that drawing, and the same artist has the next.
      { const v = await until(state => state.phase === 'handoff' || state.phase === 'ready', 60); await hidden(headset, true); await until(state => state.phase === 'handoff', 20); await seconds(5);
        check('glasses off for a few seconds: no phone can skip', !(await view()).nudge && !await ctx.rect(mira.page, 'Glasses still off'));
        await until(state => state.nudge, 90); await seconds(.6); await shot(mira.page, 't2-phone-skip'); await shot(tv, 't2-tv-glasses-off'); await layout(mira.page, 'Mira may skip'); await layout(tv, 'TV glasses off'); await ctx.tap(mira.page, 'Glasses still off');
        const next = await until(state => state.turn !== v.turn, 20); await hidden(headset, false);
        check('a drawing skipped after a minute with the glasses off goes to the same artist’s next one', next.wearer === v.wearer && next.wearer === next.headsetId && next.index === v.index + 1 && next.phase !== 'finale', { skipped: v.index + 1, next: next.index + 1, of: next.turns }); }
      await turn('t2', { shots: true, linger: 4, mid: async () => {
        // The glasses come off mid-drawing: the clock stops for everyone and starts again when they are back on.
        await hidden(headset, true); const paused = await until(state => state.phase === 'paused', 20).catch(() => null), left = paused?.remainingMs; await seconds(4); const still = await view(); await shot(tv, 't2-tv-paused'); await shot(mira.page, 't2-phone-paused');
        await hidden(headset, false); const resumed = await until(state => state.phase === 'live', 20).catch(() => null); check('glasses off pauses the clock, glasses on resumes it', !!paused && !!resumed && Math.abs(still.remainingMs - left) < 300, { left, after4s: still.remainingMs });
        // A pinch that tracking drops for a frame does not break the line; a real lift does.
        const before = (await view()).ink.length, line = async (from, to, gap) => { for (let i = 0; i <= 6; i++) { await ctx.standIn('aim', from[0] + (to[0] - from[0]) * i / 6, from[1] + (to[1] - from[1]) * i / 6); if (i === 0) { await wait(100); await ctx.standIn('press'); } await wait(100); if (i === 3) { await ctx.standIn('release'); await wait(gap); await ctx.standIn('press'); } } await ctx.standIn('release'); await seconds(.8); };
        await line([-.6, .2], [-.3, .5], stepMs); const joined = (await view()).ink.length - before; await line([.3, .5], [.6, .2], 500); const split = (await view()).ink.length - before - joined;
        check('a pinch dropped for one frame keeps the line; a real lift ends it', joined === 1 && split === 2, { oneFrameGap: joined, halfSecondGap: split });
        // A phone's connection drops and comes straight back.
        const bot = bots.find(item => item.connected && item.snapshot?.privateView?.points == null) ?? bots.find(item => item.connected), seen = bot.snapshots; bot.drop(); await seconds(4); await ctx.until(() => bot.connected && bot.snapshots > seen, 30).catch(() => {}); const result = await bot.act({ kind: 'guess', turn: (await view()).turn, text: 'back again' });
        check('a dropped socket rejoins its seat and can still guess', bot.connected && (result.accepted || /already got it/i.test(result.reason ?? '')), { accepted: result.accepted, reason: result.reason });
      } });
      await turn('t3', { shots: false, linger: 3, mid: async () => {
        // A phone goes dark for twenty seconds (locked, asleep, out of range) and comes back.
        const url = oskar.page.url(), me = index(await view(), 'Oskar'); await oskar.page.goto('about:blank', { waitUntil: 'commit' }); await seconds(20); const gone = await view(); await shot(tv, 't3-tv-phone-away');
        await reload(oskar.page, '.ta-phone', url); await seconds(1); const back = await view(); check('a phone gone for 20 s is marked away and comes back to its seat', gone.away.includes(me) && !back.away.includes(me), { away: gone.away.length, back: back.away.length }); await shot(oskar.page, 't3-phone-back');
        // Somebody arrives mid-evening, and somebody leaves for good.
        lateRun.run = await joinBots({ port, code, players: 1, offset: 40, host: '127.0.0.1', hook, log: line => report.notes.push(line) }).catch(error => ({ error: String(error.message ?? error) })); await seconds(2);
        const late = lateRun.run.bots?.[0], inside = late && (await view()).roster.some(seat => seat.name === late.name); report.numbers.lateJoiner = lateRun.run.error ? { refused: lateRun.run.error } : { seated: !!late, inThisEvening: !!inside, roomPhase: late?.room?.phase };
        check('a late joiner does not disturb the evening', await live() || (await view()).phase === 'recap', report.numbers.lateJoiner);
        // Nobody says goodbye on this platform: a phone that leaves is a socket that closes and never comes back.
        const leaving = goer.bots[0], at = index(await view(), leaving.name); goer.close(); bots = bots.filter(bot => bot !== leaving); await seconds(22); const after = await view();
        report.numbers.leaver = { name: leaving.name, away: after.away.includes(at), stillListed: after.roster.some(seat => seat.name === leaving.name), phase: after.phase }; check('somebody who leaves for good is marked away and the evening goes on', after.away.includes(at) && ['live', 'recap', 'handoff', 'ready'].includes(after.phase), report.numbers.leaver);
      } });
      await finale('e1');
      // The host changes the rules between rounds (every turn a twist, the spooky pack), then Play again.
      const v = await again('r', [[3, 'spooky'], [4, 'all']]); check('Play again starts a new evening on the new rules (a twist on the first turn)', !!v.twist && v.scores.every(score => score === 0), { twist: v.twist, people: v.roster.filter(seat => !seat.bot).length });
      report.numbers.lateJoiner.inTheRematch = v.roster.some(seat => seat.name === lateRun.run?.bots?.[0]?.name);
      check('the host removes the seat of the one who left, and the rematch starts without them', v.removed.length === 1 && !v.roster.some(seat => seat.name === goer.bots[0].name) && report.numbers.lateJoiner.inTheRematch, { removed: v.removed, people: v.roster.filter(seat => !seat.bot).map(seat => seat.name) });
      const replay = await turn('r1', { shots: true, linger: 2 }); check('the rematch plays, from the pack the host chose', !!replay && replay.twist !== null && replay.pack === 'spooky', replay && { word: replay.word, twist: replay.twist, pack: replay.pack });
      lateRun.run?.close?.();
    } else {
      const start = traffic(), from = Date.now(); let lit = null;
      for (let n = 1; n <= 6; n++) { const info = await turn(`t${n}`, { shots: n === 1, linger: n === 1 ? 14 : 8, mid: n === 1 ? async () => { await layout(tv, 'TV live, 63 phones'); await layout(phones[0].page, 'Mira live, 63 phones'); await shot(phones[1].page, 't1-phone-320-live'); await layout(phones[1].page, 'Oskar live at 320 px'); } : undefined, late: n === 1 ? async () => { await seconds(6); await shot(tv, 't1-tv-live-late'); lit = await tv.evaluate(() => ({ metrics: window.__thinAirMetrics ?? null, feed: document.querySelectorAll('.ta-feed li').length, scores: document.querySelectorAll('.ta-scores li').length, more: document.querySelector('.ta-more')?.textContent ?? null })); } : undefined }); if (!info) break; }
      const end = traffic(), game = (Date.now() - from) / 1000;
      report.numbers.traffic = { realSeconds: +game.toFixed(0), perPhoneKiBps: +((end.bytes - start.bytes) / bots.length / game / 1024).toFixed(2), snapshotBytes: Math.round((end.bytes - start.bytes) / Math.max(1, end.snapshots - start.snapshots)), snapshotsPerSecond: +((end.snapshots - start.snapshots) / bots.length / game).toFixed(1) };
      report.numbers.actions = { sent: acts.sent, refused: acts.refused, ackMs: { median: percentile(acts.ms, .5), p95: percentile(acts.ms, .95), max: Math.max(0, ...acts.ms) } }; report.numbers.tv = lit;
      check('the TV shows a short scoreboard and feed with 63 phones', lit && lit.scores <= 9 && lit.feed <= 5 && /more/.test(lit.more ?? ''), lit);
      check('every phone guess was answered', acts.sent > 100 && !Object.keys(acts.refused).some(reason => !/already|got it|Slow down|One guess at a time|turn/i.test(reason)), report.numbers.actions);
      await finale('e1'); const v = await again('r'); check('Play again with 63 phones starts a new round', v.roster.filter(seat => !seat.bot).length === 64 && v.wearer === v.headsetId && v.scores.every(score => score === 0), { people: v.roster.filter(seat => !seat.bot).length });
      await shot(tv, 'r-tv-handoff');
    }
    report.numbers.turns = report.turns.map(info => `${info.label}: ${info.wearer} drew “${info.word}” (level ${info.level}${info.twist ? `, ${info.twist}` : ''}), ${info.got} of ${info.of} got it`);
    const errors = [tv, headset, ...phones.map(phone => phone.page)].flatMap(page => page.errors ?? []).filter(error => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|WebSocket/.test(error));
    check('no page errors', !errors.length, [...new Set(errors)].slice(0, 8));
    crowd?.close(); goer?.close(); save();
    const failed = report.checks.filter(item => !item.ok); log(`${report.checks.length - failed.length} of ${report.checks.length} checks passed`); if (failed.length) throw new Error(`QA failed: ${failed.map(item => item.name).join('; ')}`);
  },
};
