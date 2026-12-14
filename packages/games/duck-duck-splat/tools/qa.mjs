/**
 * QA scenarios for a real Duck Duck Splat room, run by the XR demo recorder (packages/party-xr/tools/record-demo.mjs) on its
 * stepped clock, so a busy machine cannot fake a bug. DDS_QA picks one:
 *   loop   two people, quick turns: a first-time wearer taught by the lesson (timed), started by a pinch; the second wearer
 *          measures their swat, asks for a gentle turn, turns a tuning number and waves the lesson away inside the glasses and
 *          starts from their own phone; the evening's show, the platform's results, Play again, the next round's first throw
 *   solo   the glasses alone against three computer chefs, through the lesson, the show, the results and Play again
 *   full   the advertised maximum, thirty-two people (two phone pages and thirty seats that are only a socket), four of them
 *          wearing: one whole turn with shifts at the counter, orders from the kitchen and everybody charging the big one
 *          (who did nothing is counted), a wearer skipped by somebody else after the wait, the rest passing, the house's
 *          credit in the final scores, Same again
 *   pinch  the glasses alone, before a turn: every button in the glasses pressed the way a wearer does it, the ray pointed at it
 *          and a pinch (the other scenarios call a button's handler), and a pinch at the card for "go"
 *   party  what a real party does to it: a sixteen-letter name, a chef's phone reloading mid-turn and throwing again, hands
 *          lost by tracking, somebody leaving for good, somebody arriving late, the glasses coming off mid-turn and going back
 *          on, a turn passed, a seated gentle turn chosen from a phone, the host changing kitchen and house rules between
 *          rounds, Play again with the late arrival playing
 * Every screen is photographed at each checkpoint and report.json lists what was checked, in DDS_OUT (default
 * output/xr-prototypes/duck-duck-splat/qa/<mode>/). Only the last two seconds are filmed: the checks are the evidence.
 *
 *   DDS_QA=loop PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/duck-duck-splat/tools/qa.mjs --port 4432 --fps 15 \
 *     --out output/xr-prototypes/duck-duck-splat/qa/loop/run.mp4
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { look, press, Puppet, setRule, steer, thumb, wearerInPage } from './driver.mjs';


const MODE = process.env.DDS_QA ?? 'loop', OUT = resolve(process.env.DDS_OUT ?? `output/xr-prototypes/duck-duck-splat/qa/${MODE}`), LONG = 'Wilhelmina Stoat';
const CROWD = ['Ada', 'Cy', 'Dee', 'Eve', 'Flo', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lou', 'Max', 'Nell', 'Oz', 'Pip', 'Quin', 'Ray', 'Sky', 'Tess', 'Uma', 'Val', 'Wes', 'Xan', 'Yas', 'Zed', 'Ash', 'Bea', 'Cal', 'Dot', 'Eli'];
const SETUP = {
  loop: { phones: ['Sam', 'Bo'], extra: [], rules: { length: 'quick', world: 'vr' } },
  solo: { phones: [], extra: [], rules: { length: 'quick', world: 'vr' } },
  pinch: { phones: [], extra: [], rules: { length: 'quick', world: 'vr' } },
  full: { phones: ['Sam', 'Bo'], extra: CROWD, rules: { length: 'quick', world: 'vr', wearers: 4, lesson: false } },
  party: { phones: ['Sam', LONG], extra: ['Ada', 'Cy'], rules: { length: 'quick', world: 'vr', lesson: false, kitchen: 'parlour' } },
}[MODE];
const puppets = [], sleep = ms => new Promise(done => setTimeout(done, ms));
export default {
  game: 'duck-duck-splat', title: `Duck Duck Splat · QA: ${MODE}`, subtitle: 'Stepped clock · stand-in headset · software rendering', phones: SETUP.phones, phoneEvery: 1,
  /** The evening's rules, set through the host's real rules dialog; then the socket seats join. */
  async lobby({ tv, headset, phones, click, base, code }) {
    await click(tv, 'Settings'); await click(tv, 'Game rules'); for (const [key, value] of Object.entries(SETUP.rules)) { if (!await setRule(tv, key, value)) throw new Error(`No control for ${key}`); await sleep(120); } await click(tv, 'Apply settings'); await sleep(800);
    for (const [page, name] of [[headset, 'Ready'], ...phones.map(phone => [phone.page, 'I’m on a phone · Ready'])]) { const button = page.getByRole('button', { name, exact: true }); if (await button.count()) await button.first().click(); }
    for (const name of SETUP.extra) { const puppet = await new Puppet(base, code, name).joined; puppet.ready(); puppets.push(puppet); }
  },
  async play(ctx) {
    const { tv, headset, phones, fps, base, code } = ctx, people = !phones.length ? 1 : phones.length + SETUP.extra.length; ctx.record(false);
    let lastPhoto = '';
    const screens = [['tv', tv], ['glasses', headset], ...phones.map((phone, index) => [`phone${index + 1}`, phone.page])], PANES = { tv: 'tv', glasses: 'wearer', phone1: 'phone0', phone2: 'phone1' }, report = { mode: MODE, fps, people, checks: [], turns: [], shots: [], measured: {} };
    mkdirSync(OUT, { recursive: true }); for (const [name, page] of screens) { page.on('pageerror', error => console.log(`  PAGE ERROR on ${name}: ${(error.stack ?? error.message).slice(0, 900)}`)); page.on('console', said => { if (/socket closed/.test(said.text())) (report.socketsClosed ??= []).push(`${name}: ${said.text()}`); if (said.type() === 'error' || /context|WebGL|socket closed|clock answer/i.test(said.text())) console.log(`  CONSOLE on ${name}: ${said.text().slice(0, 400)}`); }); }
    const save = () => writeFileSync(`${OUT}/report.json`, JSON.stringify({ ...report, failed: report.checks.filter(item => !item.ok).map(item => item.name) }, null, 1));
    const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail: String(detail) }); console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`); save(); return !!ok; };
    /**
     * Every screen as it is right now: one recorded frame, whose pictures are the ones the compositor has already drawn. (A DevTools
     * screenshot re-rasters a 3D page for seconds here and holds its main thread meanwhile; past ten seconds the room server's
     * real-time heartbeat drops that page, which looks like the game losing its connection.)
     */
    const notices = new Map(), noticed = async () => { for (const [name, page] of screens) { const notice = await page.evaluate(() => [...document.querySelectorAll('.kp-status-notice, .kp-notice, [role=alert], [role=status]')].map(node => node.textContent).join(' | ')).catch(() => ''); if (notice !== (notices.get(name) ?? '')) { notices.set(name, notice); console.log(`  NOTICE on ${name}: ${notice.slice(0, 400) || '(gone)'}`); } } };
    const shoot = async name => { await noticed(); ctx.record(true); await ctx.frame(); ctx.record(false); for (const [pane] of screens) { const frames = `${OUT}/run.mp4.frames/${PANES[pane]}`, newest = readdirSync(frames).sort().at(-1); if (newest) copyFileSync(`${frames}/${newest}`, `${OUT}/${name}-${pane}.jpg`); } report.shots.push(name); };
    let seed = 99, last = null, frames = 0, paced = 0, round = 0, creamed = null, rubbed = false; const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const actors = phones.map((phone, index) => thumb(phone.page, {}, 11 + index * 12)), events = {}, seen = new Set(), threw = new Set(), kinds = {}, did = {}, lines = {}, air = {}, open = {};
    /** One video frame: every thumb and socket seat moves, every clock steps, and what the TV knows is noted. */
    const tick = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        for (const actor of actors) await actor.next(); for (const puppet of puppets) if (!puppet.gone) puppet.step(rand);
        // Every third frame is a recorded one: the recorder then waits for each screen to have drawn it. Stepped with no such wait, the
        // 3D pages fall seconds behind their own drawing, stop answering their sockets, and the server's real-time heartbeat drops them.
        ctx.record(paced++ % 3 === 0); await ctx.frame(); ctx.record(false);
        const now = last = await look(tv); if (!now) continue; const key = `${round}:${now.turn}`;
        for (const result of now.results) if (!seen.has(`${key}:${result.id}`)) { seen.add(`${key}:${result.id}`); if (result.l) continue; events[result.verdict] = (events[result.verdict] ?? 0) + 1; (kinds[key] ??= new Set()).add(result.kind); if (result.by >= 0) threw.add(now.names[result.by]); }
        if (now.phase === 'live') {
          air[key] = Math.max(air[key] ?? 0, now.air); (lines[key] ??= new Set()).add(now.line.join()); const turn = did[key] ??= now.names.map(() => ({ n0: -1, throws: 0, orders: 0, had: 0, taps: 0, counter: 0 })); if (now.stage === 'warm' || now.stage === 'frenzy') open[key] ??= now.now;
          // Who did what this turn, from the room's own counters: throws seen, orders that went on the pass, taps on the big one.
          now.names.forEach((_, index) => { const row = turn[index], n = now.kt[index * 6 + 3], order = now.kt[index * 6 + 1]; if (row.n0 < 0) row.n0 = n; row.throws = Math.max(row.throws, n - row.n0); if (row.throws && row.first === undefined && open[key]) row.first = +((now.now - open[key]) / 1000).toFixed(1); if (order && !row.had) row.orders++; row.had = order; row.taps = Math.max(row.taps, now.kt[index * 6 + 4]); if (now.line.includes(index)) row.counter++; });
        }
        // A filmed phone that gets creamed, and whether its thumb then rubs it clean through the real cream sheet.
        if (++frames % 4 === 0) for (const phone of phones) { const mine = await look(phone.page); if (!mine) continue; if (mine.creamed && !creamed) { creamed = phone.name; await ctx.frame(6); await shoot(`creamed-${phone.name.split(' ')[0].toLowerCase()}`); } else if (creamed === phone.name && !mine.creamed && mine.phase === 'live') rubbed = true; }
      }
    };
    const until = async (what, test, max = 60) => {
      for (let i = 0; i < max * fps; i++) { const value = last && await test(last); if (value) return value === true ? last : value; await tick(); }
      await noticed();
      check(`waited for: ${what}`, false, `gave up after ${max} s in ${last?.phase}/${last?.stage}`); throw new Error(`QA waited too long for: ${what}`);
    };
    const said = (page, selector = 'body') => page.evaluate(wanted => document.querySelector(wanted)?.innerText ?? '', selector), pageOf = name => phones.find(phone => phone.name === name)?.page, puppetOf = name => puppets.find(puppet => puppet.name === name && !puppet.gone);
    const errors = () => screens.flatMap(([name, page]) => (page.errors ?? []).map(error => `${name}: ${error}`));
    /** A page that has been reloaded: its clock is the recorder's again, and it is back in its seat when the room answers. */
    const back = async (page, what) => { await page.evaluate(() => { window.__partyDemoFrozen = true; }); for (let i = 0; i < 40 * fps; i++) { await tick(); const mine = await look(page).catch(() => null); if (mine?.names) return mine; } check(`${what} is back in the room`, false, 'no view after 40 s'); throw new Error(`${what} did not come back`); };

    /**
     * One whole turn: named, ready, whatever the wearer does before starting (`before`), started by a pinch or from the wearer's
     * phone, the lesson if this wearer is taught, the parts of the turn (with `during` once it is under way), the replay and the tally.
     */
    const playTurn = async (label, { start = 'pinch', before, during } = {}) => {
      const ready = await until(`${label} ready`, now => now.phase === 'ready' && now.wearer >= 0, 40), who = ready.names[ready.wearer], phone = pageOf(who);
      await tick(fps); await shoot(`${label}-1-ready`);
      check(`${label}: the TV names the wearer`, (await said(tv)).toLowerCase().includes(`${who} is in the glasses`.toLowerCase()), who);
      if (phone) { const body = await said(phone); check(`${label}: the wearer's phone offers to start${people > 1 ? ', to skip' : ''}, to measure and a gentle turn`, ['Start my turn', 'Measure my swat', 'Gentle or seated turn', ...(people > 1 ? ['Skip my turn'] : [])].every(text => body.includes(text))); }
      for (const other of phones) if (other.name !== who) check(`${label}: ${other.name}'s phone is told to get ready`, /Get ready to (throw|cook)/.test(await said(other.page)));
      await before?.(ready, phone);
      if (start === 'phone' && phone) await ctx.tap(phone, 'Start my turn'); else await ctx.standIn('tap');
      const live = await until(`${label} live`, now => now.phase === 'live', 20), chefs = live.throwers.length, turn = { label, wearer: who, kitchen: live.kitchen, gentle: live.gentle, chefs, counter: live.line.length };
      check(`${label}: started by ${start === 'phone' && phone ? 'the wearer’s phone' : 'a pinch'}; ${chefs} chefs, ${live.line.length} at the counter`, chefs === Math.max(3, people - 1) && live.line.length === Math.min(6, chefs), live.line.map(index => live.names[index]).join(', '));
      check(`${label}: the wearer does not throw`, !live.throwers.includes(live.wearer));
      if (live.teach) {
        // The lesson: off the clock, four moves by doing, and never more than half a minute.
        check(`${label}: a first-time wearer starts with the lesson`, live.stage === 'lesson'); let step = -1, passed = 0;
        const done = await until(`${label} lesson over`, async now => { if (now.lesson && now.lesson[0] !== step && now.lesson[0] < 4) { step = now.lesson[0]; await tick(Math.round(fps * 1.2)); await shoot(`${label}-lesson-${step + 1}`); } passed = now.lesson?.[1] ?? passed; return now.stage !== 'lesson'; }, 45);
        turn.lessonSeconds = +((done.now - live.phaseAt) / 1000).toFixed(1); check(`${label}: the lesson teaches lean, wipe, swat and punch by doing, in under half a minute`, turn.lessonSeconds < 30 && passed === 15, `${turn.lessonSeconds} s, steps passed ${passed.toString(2).padStart(4, '0')}`);
      } else check(`${label}: no lesson`, live.stage !== 'lesson', live.stage);
      if (phone) check(`${label}: the wearer's phone says to put it down`, /You are in the glasses/.test(await said(phone)));
      if (last.rule !== 'rush') { await until(`${label} warm-up`, now => now.stage === 'warm' || now.stage === 'frenzy', 10); await tick(Math.round(fps * 3)); await shoot(`${label}-2-warm`); }
      await until(`${label} frenzy`, now => now.stage === 'frenzy'); await tick(Math.round(fps * 2.5)); await shoot(`${label}-3-frenzy`);
      await during?.(live);
      await until(`${label} volley call`, now => now.volleyAt > 0 || now.stage === 'charge'); await tick(Math.round(fps * 1.5)); await shoot(`${label}-4-volley`);
      await until(`${label} charge`, now => now.stage === 'charge'); await tick(Math.round(fps * 2.5)); await shoot(`${label}-5-charge`);
      const charged = await until(`${label} big one`, now => now.stage === 'cake'); await tick(Math.round(fps * 2.2)); await shoot(`${label}-6-big-one`);
      const recap = await until(`${label} recap`, now => now.phase === 'recap', 20), clocks = Object.fromEntries(await Promise.all(screens.map(async ([name, page]) => [name, Math.round(((await look(page))?.now ?? NaN) - recap.phaseAt)])));
      // What the TV shows, not what the room holds: the replay is timed from the room's clock, so a screen whose clock has wandered plays it to nobody.
      let replay = ''; for (let i = 0; i < fps * 4 && !(replay = await said(tv, '.dds-tv-replay')); i++) await tick(); await tick(Math.round(fps * 1.5)); await shoot(`${label}-7-replay`);
      check(`${label}: every screen is on the room's clock as the turn ends`, Object.values(clocks).every(ms => ms > -150 && ms < 2500), Object.entries(clocks).map(([name, ms]) => `${name} ${ms} ms into the recap`).join(', '));
      check(`${label}: the TV plays the turn's best moment again, slowly`, !recap.clip || /replay/i.test(replay), replay.replace(/\s+/g, ' '));
      check(`${label}: the big one was charged and decided`, charged.cake[1] >= 1 && recap.tally.cake !== 0, `${charged.cake[1]} tiers, ${recap.tally.cake > 0 ? 'punched away' : 'landed'}`);
      check(`${label}: the recap replays the turn's best moment`, !!recap.clip, recap.clip ? `${recap.clip.verdict}, ${recap.clip.kind}` : 'none');
      if (MODE === 'loop' && label === 'turn1' && recap.clip) {
        const page = phones[0].page;
        await ctx.tap(page, 'Splat Cam'); await tick(3);
        await ctx.tap(page, 'Pause'); await tick(2);
        const scrubber = await ctx.rect(page, { selector: '.dds-camera input' });
        await page.mouse.click(scrubber.left + scrubber.width * .68, scrubber.y); await tick(3);
        const held = await page.locator('.dds-camera input').inputValue();
        const clearFrame = () => page.evaluate(() => {
          const image = document.querySelector('canvas[data-role="phone"]').getBoundingClientRect();
          return ['header', 'footer'].every(tag => {
            const panel = document.querySelector('.dds-camera ' + tag).getBoundingClientRect();
            return panel.bottom <= image.top || image.bottom <= panel.top || image.right <= panel.left;
          });
        });
        check('Splat Cam keeps its controls outside the picture', await clearFrame());
        await shoot('splat-cam-face'); await ctx.tap(page, 'Side'); await tick(3);
        check('Splat Cam switches angle and holds the chosen moment on just this phone', Math.abs(Number(held) - 2720) < 150 && await page.locator('.dds-camera input').inputValue() === held && await page.locator('.dds-camera [aria-pressed=true]').textContent() === 'Side' && !await phones[1].page.locator('.dds-camera').count(), held);
        await shoot('splat-cam-side');
        const photo = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
        await ctx.tap(page, 'Save photo'); await tick(3);
        const download = await photo;
        if (download) await download.saveAs(`${OUT}/splat-cam.jpg`);
        check('Splat Cam saves the rendered view on the phone', download?.suggestedFilename() === 'duck-duck-splat.jpg');
        await ctx.tap(page, 'Counter'); await tick(2); await shoot('splat-cam-counter');
        const edge = download && await page.evaluate(async data => {
          const image = new Image(); image.src = 'data:image/jpeg;base64,' + data;
          await image.decode(); return Math.max(image.naturalWidth, image.naturalHeight);
        }, readFileSync(`${OUT}/splat-cam.jpg`, 'base64'));
        check('Splat Cam saves a high-resolution photograph', edge >= (process.env.XR_QUALITY === 'low' ? 959 : 1439), `${edge}px`);
        await ctx.tap(page, 'Impact'); await tick(2);
        check('Impact freezes the replay just before contact', Number(await page.locator('.dds-camera input').inputValue()) === 2550);
        await ctx.tap(page, 'Face'); await tick(2); await shoot('splat-cam-impact');
        const size = page.viewportSize(); await page.setViewportSize({ width: 568, height: 320 }); await tick(3);
        check('Splat Cam keeps the picture clear on a short landscape phone', await clearFrame());
        await shoot('splat-cam-landscape'); await page.setViewportSize(size); await tick(3);
        await ctx.tap(page, 'Play'); await tick(3); await ctx.tap(page, 'Scores'); await tick(2);
        check('Splat Cam returns to scores without moving the room', !await page.locator('.dds-camera').count() && last.phase === 'recap');
      }
      if (MODE === 'loop' && label === 'turn2' && recap.clip) {
        const page = phones[0].page;
        await ctx.tap(page, 'Splat Cam'); await tick(3); await ctx.tap(page, 'Impact'); await tick(3);
        lastPhoto = await page.locator('.dds-camera header span').innerText();
      }
      const later = await until(`${label} tally card`, async now => now.phase !== 'recap' || /scored/.test(await said(tv, '.dds-tv-card')), 20); if (later.phase === 'recap') { await tick(fps); await shoot(`${label}-8-tally`); }
      const key = `${round}:${recap.turn}`, rows = did[key] ?? [];
      Object.assign(turn, { stand: recap.stand, turnSeconds: +((recap.now - live.phaseAt) / 1000).toFixed(1), tally: recap.tally, mostInTheAir: air[key] ?? 0, counters: lines[key]?.size ?? 0, kinds: [...(kinds[key] ?? [])], scores: Object.fromEntries(recap.names.map((name, index) => [name, recap.turnScores[index]]).filter(([, score]) => score)), did: Object.fromEntries(recap.names.map((name, index) => [name, rows[index]]).filter(([, row]) => row).map(([name, row]) => [name, `${row.throws} throws, ${row.orders} orders, ${row.taps} taps`])),
        // Seconds from the first moment anybody may throw to each filmed phone's first throw by thumb.
        firstThrow: Object.fromEntries(phones.map(phone => [phone.name, rows[recap.names.indexOf(phone.name)]?.first]).filter(([, seconds]) => seconds !== undefined)) });
      report.turns.push(turn); save(); return { ...recap, key, rows };
    };
    /** The end of the evening: the title, the best splats again, the awards, then everybody's score. */
    const show = async (label, clips = true) => {
      const finale = await until(`${label}: the finale`, now => now.phase === 'finale' && !!now.show, 40), part = () => tv.evaluate(() => document.querySelector('.dds-tv')?.dataset.show ?? '');
      check(`${label}: the show has the evening's best moments and its awards`, (!clips || finale.show.clips > 0) && finale.show.awards.length > 0, `${finale.show.clips} clips; ${finale.show.awards.join(', ')}`);
      for (const [name, wait] of [['title', 1.2], ['clip', 3.4], ['award', 1.5], ['scores', 1.5]]) {
        if (!finale.show.clips && (name === 'title' || name === 'clip')) continue;
        await until(`${label}: the show's ${name}`, async () => await part() === name, 120);
        await tick(Math.round(fps * wait));
        if (name === 'title' && lastPhoto) {
          const page = phones[0].page;
          check('The last photo stays open when the show starts', lastPhoto === await page.locator('.dds-camera header span').innerText() &&
            Number(await page.locator('.dds-camera input').inputValue()) === 2550);
          if (finale.show.clips > 1) {
            await ctx.tap(page, 'Next clip'); await tick(2);
            check('Next clip now offers earlier turns', !!await ctx.rect(page, 'Pause'));
          }
          await ctx.tap(page, 'Back to show'); await tick(2);
        }
        await shoot(`${label}-show-${name}`);
        const visor = await headset.evaluate(() => [window.__dds?.show, window.__dds?.miniature]);
        const pages = await Promise.all(phones.map(({ page }) => page.evaluate(() => [
          document.querySelector('.dds-phone')?.dataset.show, !!document.querySelector('.dds-highlight'), !!document.querySelector('.dds-card-final'),
        ])));
        const miniature = name === 'clip' || name === 'award';
        check(`${label}: TV, glasses and phones all show ${name}`, visor[0] === name && visor[1] === miniature &&
          pages.every(([part, highlight, scores]) => part === name && highlight === (name !== 'scores') && scores === (name === 'scores')), JSON.stringify({ visor, pages }));
        if (MODE === 'loop' && name === 'clip') {
          const page = phones[0].page;
          await ctx.tap(page, 'Splat Cam'); await tick(3);
          check('Splat Cam opens the exact moment you chose', !!await ctx.rect(page, 'Play'));
          const held = await page.locator('.dds-camera input').inputValue(); await tick(fps);
          check('The private camera can pause while the other phone follows the TV', held === await page.locator('.dds-camera input').inputValue() &&
            await phones[1].page.locator('.dds-phone').getAttribute('data-show') === await part());
          await ctx.tap(page, 'Back to show'); await tick(3);
          check('Back to show catches up to the TV', !await page.locator('.dds-camera').count() && await page.locator('.dds-phone').getAttribute('data-show') === await part());
        }
      }
      return { ...finale, board: await said(tv, '.dds-tv-final') };
    };
    /** Everybody the lobby has un-readied readies again: pages with a real tap, socket seats with the same message. */
    const everyoneReady = async label => {
      // Somebody who left for good keeps a seat until the host takes it away: the lobby says so, and the host does.
      for (const puppet of puppets) if (puppet.gone && await ctx.rect(tv, `Remove ${puppet.name}`)) { check(`${label}: the lobby waits for ${puppet.name}, who left, until the host removes their seat`, /remove their seats/.test(await said(tv))); await tv.evaluate(name => [...document.querySelectorAll('button')].find(node => node.textContent.trim() === `Remove ${name}`)?.scrollIntoView({ block: 'center' }), puppet.name); await tick(2); await ctx.tap(tv, `Remove ${puppet.name}`); await tick(4); }
      for (const [name, page] of screens.slice(1)) for (const button of ['Ready', 'I’m on a phone · Ready']) if (await ctx.rect(page, button)) { await ctx.tap(page, button); console.log(`  ${name} taps ${button}`); await tick(4); }
      for (const puppet of puppets) if (!puppet.gone) puppet.ready();
      for (let i = 0; i < 20 * fps && !/Everyone is ready/.test(await said(tv)); i++) await tick();
      await shoot(`${label}-lobby-again`); return check(`${label}: back in the lobby, everyone ready`, /Everyone is ready/.test(await said(tv)), (await said(tv)).match(/ON PHONES[^\n]*\n[^\n]*/i)?.[0]?.replace(/\n/g, ' ') ?? '');
    };
    /** The platform's results, then its Play again: back through the lobby (where the host may change the rules) into a new round. */
    const resultsAndAgain = async (label, rules = null) => {
      for (let i = 0; i < 60 * fps && !await tv.evaluate(() => !!document.querySelector('.kp-round-results')); i++) await tick();
      await tick(fps); await shoot(`${label}-results`);
      const board = await said(tv, '.kp-round-results'); check(`${label}: the platform shows the results`, /wins|tie|points/.test(board), board.replace(/\s+/g, ' ').slice(0, 200));
      check(`${label}: results list people only`, !/Bot /.test(board) && (MODE === 'solo' || !/Glasses/.test(board)));
      for (const phone of phones) check(`${label}: ${phone.name}'s phone shows the results`, /wins|tie|points/.test(await said(phone.page)));
      await ctx.tap(tv, 'Play again'); await tick(fps * 2);
      if (rules) {
        await ctx.tap(tv, 'Settings'); await tick(4); await ctx.tap(tv, 'Game rules'); await tick(4);
        for (const [key, value] of Object.entries(rules)) { await setRule(tv, key, value); await tick(2); }
        const apply = await ctx.rect(tv, 'Apply settings'), sheet = await ctx.rect(tv, { selector: '.kp-dialog' });
        check(`${label}: the rules fit the TV: Apply settings is in reach without scrolling`, apply && sheet && apply.top + apply.height <= sheet.top + sheet.height + 1, `button ends at ${Math.round(apply?.top + apply?.height)} px, the sheet at ${Math.round(sheet?.top + sheet?.height)} px`);
        await shoot(`${label}-rules`); await ctx.tap(tv, 'Apply settings'); await tick(fps);
        check(`${label}: the lobby shows the rules the host just chose`, /Noodle/i.test(await said(tv, '.dds-tonight')) && /Rush hour/.test(await said(tv, '.dds-tonight')), await said(tv, '.dds-tonight'));
      }
      await everyoneReady(label); round++;
      await ctx.tap(tv, 'Start game');
      const fresh = await until(`${label} next round ready`, now => now.phase === 'ready' && now.scores.every(score => score === 0), 90);
      await ctx.standIn('tap'); await until(`${label} next round live`, now => now.phase === 'live', 20);
      const before = seen.size; await until(`${label} next round: something is thrown and decided`, () => seen.size > before, 60); await tick(fps); await shoot(`${label}-next-round`);
      check(`${label}: Play again starts a new round that plays`, true, `${fresh.names[fresh.wearer]} wears first in ${fresh.kitchen}`); return fresh;
    };

    await tick(fps); await shoot('00-lobby');
    const seats = await tv.locator('.pxr-lobby-seats strong').allTextContents();
    check('lobby: one glasses seat and the people', seats[0] === 'Glasses' && seats[1] === (people > 3 ? `${people} of ${people} ready` : SETUP.phones.join(', ') || 'Friends or bots'), seats.join(' · '));
    const rules = await said(tv, '.dds-tonight');
    check('lobby: the TV explains the game and shows the chosen rules', /food fight you dodge for real/i.test(await said(tv)) && /Classic/i.test(rules) && /32-second turns/.test(rules), rules.replace(/\s+/g, ' '));
    await ctx.tap(tv, 'Start game');
    const first = await until('the round to load', now => now.phase === 'handoff' || now.phase === 'ready', 120);
    check('round: everyone is on the roster, computer chefs fill the counter to three', first.names.filter((_, index) => !first.bots[index]).length === people && first.names.length === people + Math.max(0, 3 - Math.max(0, people - 1)), `${first.names.length} on the roster: ${first.names.slice(0, 8).join(', ')}${first.names.length > 8 ? '…' : ''}`);
    await headset.evaluate(wearerInPage, 5);
    const shapes = await tv.evaluate(() => Object.fromEntries(Object.entries(window.__dds.ammo).map(([kind, ammo]) => [kind, ammo.shape])));

    if (MODE === 'pinch') {
      // The ray through a button's place on the view and a short pinch: party-xr's own hit test decides what was pressed.
      const point = async name => { await steer(headset, { point: name }); await tick(4); const on = await headset.evaluate(wanted => !!window.__dds?.where?.(wanted), name); if (on) await ctx.standIn('tap'); await tick(4); await steer(headset, { point: null }); await tick(2); return on; };
      const ready = await until('pinch: ready', now => now.phase === 'ready' && now.wearer >= 0, 40); await tick(fps); await shoot('pinch-1-ready');
      check('pinch: Measure my swat starts the measuring', await point('measure') && !!await until('measuring to begin', now => !!now.calib, 10)); await tick(fps); await shoot('pinch-2-measuring');
      check('pinch: the same button, now Stop, stops it', await point('measure') && !!await until('measuring to stop', now => !now.calib, 10));
      check('pinch: Gentle turn', await point('gentle') && !!await until('the turn to be gentle', now => now.gentle === true, 10));
      check('pinch: Tune opens the table', await point('tune') && await headset.evaluate(() => window.__dds.where('more') !== null)); await tick(fps); await shoot('pinch-3-tune');
      const was = JSON.stringify(ready.tune); check('pinch: + turns the number up for the whole room', await point('more') && !!await until('the tuned number', now => JSON.stringify(now.tune) !== was, 10), Object.keys(last.tune).filter(key => last.tune[key] !== ready.tune[key]).map(key => `${key} ${ready.tune[key]} → ${last.tune[key]}`).join(', '));
      check('pinch: › moves to the next number, Reset puts the first back', await point('next') && await point('reset') && !!await until('the reset', now => JSON.stringify(now.tune) === was, 10));
      check('pinch: Done closes the table', await point('done') && await headset.evaluate(() => window.__dds.where('more') === null));
      check('pinch: I know how waves the lesson away', ready.teach && await point('lesson') && !!await until('the lesson to be off', now => now.teach === false, 10)); await tick(fps); await shoot('pinch-4-three-buttons');
      check('pinch: none of that started the turn', last.phase === 'ready', last.phase);
      await ctx.standIn('tap'); check('pinch: a pinch at the card is "go"', !!await until('the turn to start', now => now.phase === 'live', 10)); await tick(fps * 2); await shoot('pinch-5-live');
    } else if (MODE === 'solo') {
      const recap = await playTurn('solo');
      check('solo: the glasses’ seat is the player, against three computer chefs', recap.names[recap.wearer] === 'Glasses' && recap.bots.filter(Boolean).length === 3);
      await show('solo'); await resultsAndAgain('solo');
    } else if (MODE === 'loop') {
      // Swat what can be swatted in the first turn, so a phone gets creamed and has to rub itself clean.
      await steer(headset, { acts: { pie: 'swat', tomato: 'swat', baguette: 'swat', bao: 'swat', leek: 'swat', scoop: 'swat' } });
      const one = await playTurn('turn1', { start: 'pinch' });
      await steer(headset, { acts: { pie: undefined, tomato: undefined, baguette: undefined, bao: undefined, leek: undefined, scoop: undefined }, miss: .2 });
      const two = await playTurn('turn2', { start: 'phone', async before(ready) {
        // Everything the wearer can do for themselves inside the glasses before a turn: measure, gentle, tune, wave the lesson away.
        const speed = ready.tune.swatSpeed; check('glasses: Measure my swat is offered and starts lobbing practice pies', await press(headset, 'measure'));
        await until('measuring to begin', now => !!now.calib, 10); await tick(Math.round(fps * 3)); await shoot('turn2-0-measuring');
        const measured = await until('the swat to be measured', now => !!now.calib?.[2], 60); await tick(fps); await shoot('turn2-0-measured');
        check('glasses: five real swats set the swat speed for the evening', measured.calib[2] > 0 && measured.tune.swatSpeed >= .3 && measured.tune.swatSpeed <= 1.5, `${measured.calib[0]} swats; ${speed} → ${measured.tune.swatSpeed} m/s (40% of the middle swat)`); report.measured.swat = { before: speed, after: measured.tune.swatSpeed, swats: measured.calib[0] };
        await until('measuring to clear', now => !now.calib, 20);
        check('glasses: Gentle turn', await press(headset, 'gentle')); const gentle = await until('the turn to be gentle', now => now.gentle, 10); check('gentle: the TV says so', /· gentle/.test(await said(tv, '.dds-tv-wearer')));
        check('glasses: Tune opens the tuning table', await press(headset, 'tune')); await tick(fps); await shoot('turn2-0-tune');
        const was = JSON.stringify(gentle.tune); check('glasses: a number can be turned up', await press(headset, 'more')); const tuned = await until('the tuned number to reach the room', now => JSON.stringify(now.tune) !== was, 10);
        check('glasses: the tuned number is the room’s for the rest of the evening', true, Object.keys(tuned.tune).filter(key => tuned.tune[key] !== gentle.tune[key]).map(key => `${key} ${gentle.tune[key]} → ${tuned.tune[key]}`).join(', ')); await press(headset, 'done'); await tick(fps);
        check('glasses: I know how waves the lesson away', await press(headset, 'lesson')); await until('the lesson to be off', now => !now.teach, 10); await tick(fps); await shoot('turn2-0-ready');
      } });
      check('rotation: a different person wore each turn', one.wearer !== two.wearer, `${one.names[one.wearer]}, then ${two.names[two.wearer]}`);
      check('gentle: nothing that must be ducked was thrown in the gentle turn', report.turns[1].gentle && report.turns[1].kinds.every(kind => shapes[kind] !== 'disc'), report.turns[1].kinds.join(', '));
      check('kitchen tour: each turn was in a different kitchen', report.turns[0].kitchen !== report.turns[1].kitchen, `${report.turns[0].kitchen}, then ${report.turns[1].kitchen}`);
      const finale = await show('loop');
      check('finale: totals are both turns added up', finale.scores.every((score, index) => score === (report.turns[0].scores[finale.names[index]] ?? 0) + (report.turns[1].scores[finale.names[index]] ?? 0)), JSON.stringify(Object.fromEntries(finale.names.map((name, index) => [name, finale.scores[index]]))));
      for (const phone of phones) check(`finale: ${phone.name}'s phone offers Same again`, /Same again/.test(await said(phone.page)));
      await resultsAndAgain('loop');
    } else if (MODE === 'full') {
      const one = await playTurn('turn1'), wearer = one.wearer, idle = one.names.filter((_, index) => index !== wearer && !one.bots[index] && !(one.rows[index]?.throws + one.rows[index]?.orders + one.rows[index]?.taps));
      const counter = one.rows.filter((row, index) => index !== wearer && row.counter > 0).length, cooks = one.rows.filter((row, index) => index !== wearer && row.orders > 0).length, tappers = one.rows.filter((row, index) => index !== wearer && row.taps > 0).length;
      check('full room: thirty-one chefs, never more than six at the counter', one.throwers.length === 31 && report.turns[0].counter === 6);
      check('full room: the counter changed hands during the turn', report.turns[0].counters >= 2, `${report.turns[0].counters} different sixes at the counter; ${counter} people stood there`);
      check('full room: nobody had nothing to do', idle.length === 0, `${counter} threw from the counter, ${cooks} sent an order from the kitchen, ${tappers} tapped the big one; idle: ${idle.join(', ') || 'nobody'}`);
      check('full room: the wearer is not buried', report.turns[0].mostInTheAir <= 12, `most in the air at once ${report.turns[0].mostInTheAir}; ${one.tally.taken} splats taken, ${one.tally.backs} sent back, ${one.tally.shaves} close shaves`);
      Object.assign(report.measured, { counter, cooks, tappers, idle: idle.length, mostInTheAir: report.turns[0].mostInTheAir });
      // The second wearer keeps the room waiting: after twelve seconds somebody else moves things on.
      const slow = await until('turn 2 named', now => now.turn !== one.turn && (now.phase === 'handoff' || now.phase === 'ready'), 30), slowName = slow.names[slow.wearer], other = phones.find(phone => phone.name !== slowName), order = [];
      check('skip: nobody else can skip straight away', !new RegExp(`Skip ${slowName}`).test(await said(other.page)));
      await tick(Math.round(fps * 12.6)); await shoot('skip-after-wait');
      check(`skip: after the wait ${other.name} can skip ${slowName}`, !!await ctx.rect(other.page, `Skip ${slowName}`)); await ctx.tap(other.page, `Skip ${slowName}`);
      let now = await until('turn 3 named', value => value.turn !== slow.turn, 20);
      // Everybody else passes for themselves: a phone page with its button, a socket seat with the same action.
      for (let guard = 0; guard < 8 && now.phase !== 'finale'; guard++) {
        const name = now.names[now.wearer], turn = now.turn; order.push(name);
        if (pageOf(name)) await ctx.tap(pageOf(name), 'Skip my turn'); else puppetOf(name)?.act('skip');
        now = await until(`${name} to be skipped`, value => value.turn !== turn || value.phase === 'finale', 20);
      }
      check('rotation: four people were named, as the host set', new Set([one.names[wearer], slowName, ...order]).size === 4, [one.names[wearer], slowName, ...order].join(', '));
      const finale = await show('full'), missing = SETUP.extra.concat(SETUP.phones).filter(name => !new RegExp(`\\b${name}\\b`).test(finale.board));
      check('finale: all thirty-two people are in the final scores', missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : finale.board.replace(/\s+/g, ' ').slice(0, 160));
      check('finale: the house evens up an evening in which only one wore the glasses', finale.show.house !== 0 && /from the house/.test(finale.board), `${finale.show.house} from the house`);
      await ctx.tap(phones[0].page, 'Same again');
      const again = await until('Same again', value => (value.phase === 'handoff' || value.phase === 'ready') && value.scores.every(score => score === 0), 20);
      await tick(fps); await shoot('same-again'); check('Same again restarts the evening inside the round, with somebody who has not worn them first', again.wearer >= 0 && again.names[again.wearer] !== one.names[wearer], `${again.names[again.wearer]} wears first`);
    } else {
      const played = [], skipped = [], named = []; let late = null, left = null, stage = 0;
      for (let now = first; now.phase !== 'finale' && named.length < 6;) {
        const ready = await until('a wearer to be named', value => value.phase === 'handoff' || value.phase === 'ready' || value.phase === 'finale', 40); if (ready.phase === 'finale') break;
        const who = ready.names[ready.wearer], turn = ready.turn, phone = pageOf(who); named.push(who);
        if (stage === 0) {
          // The first turn takes everything a party can throw at a room.
          stage = 1; played.push(who);
          await playTurn('chaos', { async during(live) {
            // The glasses come off mid-turn (the page goes away), and go back on. First, while a quick turn has the time: the clock stops for it.
            if (last.stage === 'frenzy' && last.left > 6000) {
              const before = last.left, url = headset.url(); await headset.goto('about:blank');
              const paused = await until('the turn to pause', value => value.phase === 'paused' || value.phase === 'recap', 12); await tick(fps * 2); await shoot('chaos-a-paused');
              const phoneSays = await Promise.all(phones.map(phone => said(phone.page)));
              check('glasses off mid-turn: the turn pauses and every screen says so', paused.phase === 'paused' && /Glasses off/i.test(await said(tv)) && phoneSays.every(text => /paused/i.test(text) && /Glasses off/i.test(text)), `${paused.phase}; in the air: ${last.air}; phones: ${phoneSays.map(text => text.match(/paused[^]*?back on\./i)?.[0].replace(/\s+/g, ' ') ?? 'nothing').join(' | ')}`);
              const stopped = last.left; await tick(fps * 3); check('paused: the clock is stopped', last.left === stopped, `${stopped} ms left before and after three seconds`);
              await headset.goto(url); await back(headset, 'the glasses'); await headset.evaluate(wearerInPage, 6);
              const resumed = await until('the turn to resume', value => value.phase === 'live' || value.phase === 'recap', 40); await tick(fps); await shoot('chaos-b-resumed');
              check('glasses back on: the same turn resumes', resumed.phase === 'live' && resumed.turn === turn, `${resumed.phase}/${resumed.stage}; ${before} ms left when they came off, ${resumed.left} ms when it resumed`);
            } else check('glasses off mid-turn', false, `too late in the turn to try (${last.stage}, ${last.left} ms left)`);
            // Tracking loses both hands for two seconds.
            await steer(headset, { hands: false }); await tick(fps * 2); await steer(headset, { hands: true }); check('hands lost for two seconds: the turn carries on', last.phase === 'live', `${last.phase}/${last.stage}`);
            // Somebody leaves for good, and somebody arrives late.
            left = puppets.find(puppet => puppet.name !== who && !puppet.gone); left.close(); left.gone = true; await tick(fps);
            late = new Puppet(base, code, 'Zed'); await Promise.race([late.joined, sleep(8000)]).catch(() => {}); for (let i = 0; i < 6 * fps && !late.view; i++) await tick();
            check('late arrival: Zed is let into the room and watches this round', !!late.id && !!late.view && late.me < 0, late.error ?? `in the room: ${!!late.id}; sees the turn: ${late.view?.phase ?? 'no'}; on the roster: ${late.me >= 0}`); puppets.push(late);
            check(`leaver: ${left.name} left and the turn carries on`, last.phase === 'live', `${last.phase}/${last.stage}`);
            // A phone reloads mid-turn. It is the last thing tried, so in a quick turn it may come back for the charge and not the frenzy.
            const victim = phones.find(candidate => candidate.name !== who && live.line.includes(live.names.indexOf(candidate.name))) ?? phones.find(candidate => candidate.name !== who), index = live.names.indexOf(victim.name), threwBefore = last.kt[index * 6 + 3];
            const tapsBefore = last.kt[index * 6 + 4]; await victim.page.reload(); const mine = await back(victim.page, `${victim.name}'s reloaded phone`);
            check(`reload: ${victim.name}'s phone comes back in its own seat, mid-turn`, mine.me === index && mine.phase === 'live', `seat ${mine.me}, ${mine.phase}/${mine.stage}`); await tick(fps); await shoot('chaos-c-phone-back');
            // A reloaded phone counts its throws from nothing again, and tells the room so before it is touched.
            const heard = await until(`the room to hear from ${victim.name}'s reloaded phone`, value => value.phase !== 'live' || value.kt[index * 6 + 3] === 0, 10); check(`reload: the room counts ${victim.name}'s throws afresh`, heard.kt[index * 6 + 3] === 0, `${threwBefore} thrown before the reload`);
            const played = value => value.kt[index * 6 + 3] > 0 || value.kt[index * 6 + 4] > (value.stage === 'frenzy' ? 0 : tapsBefore), again = await until(`${victim.name} to play on`, value => played(value) || value.phase !== 'live' || value.stage === 'cake', 40);
            check(`reload: ${victim.name} plays on after the reload`, played(again), `${threwBefore} thrown before the reload; since: ${again.kt[index * 6 + 3]} thrown, ${again.kt[index * 6 + 4]} taps on the big one`);
          } });
        } else if (stage === 1) {
          // The next person does not fancy it.
          stage = 2; skipped.push(who); if (phone) await ctx.tap(phone, 'Skip my turn'); else puppetOf(who)?.act('skip');
          const next = await until(`${who} to pass`, value => value.turn !== turn || value.phase === 'finale', 20); check(`skip: ${who} passes their own turn`, next.turn !== turn || next.phase === 'finale');
        } else if (stage === 2) {
          // The next cannot stand: a gentle turn, asked for on their own phone, played sitting down.
          stage = 3; played.push(who); await steer(headset, { sit: 1.1 });
          await playTurn('seated', { start: 'phone', async before() {
            if (phone) await ctx.tap(phone, 'Gentle or seated turn'); else puppetOf(who)?.act('gentle');
            await until('the turn to be gentle', value => value.gentle, 10); await tick(fps * 2); await shoot('seated-0-ready');
            if (phone) check('gentle: the wearer’s phone shows it is on', /Gentle turn: on/.test(await said(phone)));
          } });
          const turnDone = report.turns.at(-1), key = `${round}:${turn}`; await steer(headset, { sit: 0 });
          check('seated: the turn measured a seated eye height and played to the end', turnDone.gentle && turnDone.stand < 1.3, `eye height ${turnDone.stand} m; ${turnDone.tally.taken} splats taken, ${turnDone.tally.backs} sent back`);
          check('seated: nothing had to be ducked', turnDone.kinds.every(kind => shapes[kind] !== 'disc'), turnDone.kinds.join(', '));
          check('seated: sitting is never called leaving the spot', ![...seen].some(id => id.startsWith(`${key}:`)) || !(events.out > 0), `out verdicts all evening: ${events.out ?? 0}`);
        } else { skipped.push(who); if (phone) await ctx.tap(phone, 'Skip my turn'); else puppetOf(who)?.act('skip'); await until(`${who} to pass`, value => value.turn !== turn || value.phase === 'finale', 20); }
        now = last;
      }
      check('rotation: the person who left is never asked to wear the glasses', !named.includes(left?.name) || named.indexOf(left.name) === 0, `named: ${named.join(', ')}; left: ${left?.name}`);
      const finale = await show('party');
      check('finale: the long name is in the final scores, the late arrival is not', new RegExp(LONG).test(finale.board) && !/Zed/.test(finale.board), finale.board.replace(/\s+/g, ' ').slice(0, 200));
      // Between rounds the host picks another kitchen and house rules; the late arrival plays this time.
      const fresh = await resultsAndAgain('party', { kitchen: 'noodle', rule: 'rush' });
      check('new round: the host’s new kitchen and house rules are what is played', fresh.kitchen === 'noodle' && fresh.rule === 'rush', `${fresh.kitchen}, ${fresh.rule}`);
      check('new round: the late arrival is on the roster', fresh.names.includes('Zed'), fresh.names.join(', '));
      check('rush hour: no warm-up', last.stage === 'frenzy', last.stage);
    }
    if (phones.length) check('throwing: every phone page threw by touch', phones.every(phone => threw.has(phone.name) || report.turns.every(turn => turn.wearer === phone.name)), [...threw].slice(0, 12).join(', '));
    if (MODE !== 'pinch') check('verdicts seen', Object.keys(events).length > 0, Object.entries(events).map(([verdict, count]) => `${verdict} ${count}`).join(', '));
    // In a full room a filmed phone's own pie may never be the one swatted back: there it is a note, not a failure.
    if (MODE === 'loop') check('a creamed phone was rubbed clean by touch', creamed && rubbed, creamed ?? 'no filmed phone was creamed this run');
    report.events = events;
    check('no page errors', errors().length === 0, [...new Set(errors())].slice(0, 6).join(' | '));
    for (const puppet of puppets) puppet.close();
    save(); console.log(`QA ${MODE}: ${report.checks.filter(item => item.ok).length}/${report.checks.length} checks passed`);
    ctx.record(true); await ctx.frame(fps * 2);
  },
};
