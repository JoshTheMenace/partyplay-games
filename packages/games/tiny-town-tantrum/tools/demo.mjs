/**
 * The demo, and the whole loop in a real room on the stepped clock. A scenario for packages/party-xr/tools/record-demo.mjs:
 *
 *   npm run build:isolated -- <run>
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules nice -n 10 node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <run> --scenario packages/games/tiny-town-tantrum/tools/demo.mjs --port 4442 --max-seconds 125 --keep-frames \
 *     --out output/xr-prototypes/tiny-town-tantrum/raw.mp4
 *   node packages/games/tiny-town-tantrum/tools/compose.mjs --phone-every 2      # raw.mp4.frames + captions.json -> demo.mp4
 *
 * The room: the stand-in glasses, Sam's and Bo's phones (on screen) and a third person, Mira, on a phone that is never
 * shown. The scenario passes turns until Mira is the giant, so both phones on screen are driving. Her hands are the
 * scripted giant (src/hands.ts) on the stand-in headset's page: stamped poses judged by the server, like real hands.
 * Sam and Bo are steered through their own sticks (tools/drive.mjs).
 *
 * Recorded: Mira's ready card, her whole turn, the recap, and the glasses passing on. Not recorded but still played on
 * the same stepped clock, and checked: every other turn passed, the finale, the platform's results, Play again, and a
 * second round reaching its first turn. What happened is written to demo-report.json beside the video. On a machine that
 * takes seconds to draw a frame that tail costs an hour; TTT_TAIL=0 stops after the recorded part (tools/qa-room.mjs covers
 * the same ground in real time). TTT_TRIAL=1 records a few seconds only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { joinSeat, launch, openPage, readyPhone } from '../../../party-xr/tools/room.mjs';
import { D, DRIVE, FLAT, FLY, HELD, LOTS, RAY, SHOPS, W } from '../src/model.ts';
import { PhoneDriver, giant, pinch, tvState } from './drive.mjs';

const OUT = 'output/xr-prototypes/tiny-town-tantrum', TRIAL = Number(process.env.TTT_TRIAL ?? 0), TAIL = process.env.TTT_TAIL !== '0';
let extra = null, mira = null;
/**
 * Mira's phone is never shown, so it must not cost a software-rendered frame: its animation frames wait in a queue that
 * runs only while the page is awake. Asleep, the page still talks to the room (its timers are real) but draws nothing.
 */
const QUIET = `(() => { let next = 1, queue = new Map(); const raf = callback => { const id = next++; queue.set(id, callback); return id; }, cancel = id => { queue.delete(id); };
  Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, get: () => raf, set() {} }); Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, get: () => cancel, set() {} });
  setInterval(() => { if (window.__tttAsleep) return; const batch = queue; queue = new Map(); const now = performance.now(); for (const callback of batch.values()) { try { callback(now); } catch (error) { console.error(error); } } }, 50); })();`;
const asleep = on => mira?.evaluate(value => { window.__tttAsleep = value; }, on).catch(() => {});
const report = { steps: [], errors: [] }, note = (step, detail = {}) => { report.steps.push({ step, ...detail }); console.log(new Date().toISOString().slice(11, 19), step, JSON.stringify(detail)); };
const save = captions => { mkdirSync(OUT, { recursive: true }); if (captions) writeFileSync(`${OUT}/captions.json`, JSON.stringify(captions, null, 1)); writeFileSync(`${OUT}/demo-report.json`, JSON.stringify(report, null, 2)); };

export default {
  game: 'tiny-town-tantrum', title: 'Tiny Town Tantrum', phones: ['Sam', 'Bo'], headsetViewport: { width: 960, height: 540 }, phoneEvery: 2,
  subtitle: 'XR prototype · scripted demo · stand-in headset',
  /** Real time, in the lobby: a third person joins on a phone that stays off screen. The turn is the default 90 seconds. */
  async lobby(ctx) {
    extra = await launch(); mira = await openPage(extra, { viewport: { width: 220, height: 300 }, mobile: true, init: QUIET }); await joinSeat(mira, ctx.base, ctx.code, 'Mira'); await readyPhone(mira);
    note('lobby', { code: ctx.code, people: ['Sam', 'Bo', 'Mira'], seconds: 90 });
  },
  async play(ctx) {
    const { tv, headset, phones, fps } = ctx, drivers = phones.map((phone, index) => ({ ...phone, driver: new PhoneDriver(phone.page, 17 + index * 31), mode: {} })), captions = [];
    let recorded = 0, recording = false, virtual = 0;
    const record = on => { recording = on; ctx.record(on); };
    /** One video frame; the phones' sticks are moved a few times a second, like thumbs. */
    const step = async (count = 1) => { for (let i = 0; i < count; i++) { await ctx.frame(); virtual += 1000 / fps; if (recording) recorded++; if (Math.round(virtual / (1000 / fps)) % 3 === 0) for (const phone of drivers) await phone.driver.step(virtual, phone.mode); } };
    const seconds = s => step(Math.round(s * fps)), wait = ms => step(Math.max(1, Math.round(ms / (1000 / fps))));
    const until = async (test, what, max = 90) => { for (let i = 0; i < max * fps; i++) { const value = await test(); if (value) return value; await step(); } throw new Error(`Ran out of time waiting for ${what}.`); };
    const caption = text => { captions.push({ frame: recorded, text }); note('caption', { at: (recorded / fps).toFixed(1), text }); };
    const state = () => tvState(tv), phase = (wanted, max) => until(async () => { const seen = await state(); return seen && wanted.includes(seen.phase) ? seen : null; }, `phase ${wanted}`, max);
    const wearer = () => tv.evaluate(() => document.querySelector('.ttt-scores li[data-giant="true"] span')?.textContent ?? null);
    /** The giant's name, once the TV has drawn it (a frame or two after the turn changes). */
    const named = () => until(wearer, 'the TV to name the giant', 20);
    /** The giant passes from their own phone, once that phone has drawn the button (a phone can be a frame behind the TV). */
    const pass = async name => { const { page } = drivers.find(item => item.name === name); await until(() => ctx.rect(page, 'Skip my turn'), `${name}’s Skip button`, 20); await ctx.tap(page, 'Skip my turn'); };
    const hook = page => page.evaluate(() => window.__tttPhone ? { id: window.__tttPhone.id, view: window.__tttPhone.view } : null);
    /** Where a phone's vehicle is, and its index among the drivers. */
    const car = async phone => { const seen = await hook(phone.page), index = seen.view.drivers.indexOf(seen.id), wire = seen.view.cars[index]; return { index, x: wire[0] / 1000, z: wire[1] / 1000, state: wire[4], view: seen.view }; };
    const play = moves => giant(headset, 'play', moves);
    /** Hands that work: a zap leaves them limp for a moment, and a scripted move would only wait in the queue. */
    const steady = () => until(async () => !(await car(drivers[0])).view.limp, 'the giggles to pass', 6).catch(() => {});
    /**
     * The giant goes for a phone's vehicle. Its driver has stopped (to look up at the shadow, as people do), so the hand finds it.
     * A zap can interrupt: tickled hands drop what they were doing, so the move waits for the giggles to pass and is tried again
     * if it did not land.
     */
    const goFor = async (phone, kind, holdSeconds, text) => {
      const landed = { squash: FLAT, sweep: FLY, grab: HELD }[kind], from = recorded;
      for (let attempt = 0; attempt < 2; attempt++) {
        // Wait for a fair target: driving, out in the open, not sheltering by the ray (which would sting the hand instead), and hands that work.
        await until(async () => { const at = await car(phone); return !at.view.limp && at.state === DRIVE && Math.hypot(at.x - RAY.x, at.z - RAY.z) > RAY.keepOut + .12 && Math.abs(at.x) < W / 2 - .05 && Math.abs(at.z) < D / 2 - .05; }, 'a vehicle in the open', 8).catch(() => {});
        // The caption goes up as the hand goes for it, not while a zap is still being laughed off.
        if (!attempt) caption(text);
        phone.mode = { freeze: true, wriggle: false }; await seconds(.5); const target = await car(phone); await play([{ kind, car: target.index }]);
        const hit = await until(async () => (await car(phone)).state === landed, `the ${kind} to land`, 2.4).catch(() => false);
        if (hit) break; note('missed', { kind, attempt });
      }
      await seconds(Math.max(1.2, holdSeconds - (recorded - from) / fps + .5)); phone.mode = {};
    };

    try {
      record(false);
      await ctx.tap(tv, 'Start game'); await phase(['handoff', 'ready'], 120); note('round started'); await asleep(true);
      // Pass the glasses along until Mira has them: Sam and Bo both drive in what is recorded.
      for (let passes = 0, name; (name = await named()) !== 'Mira'; passes++) { if (passes > 3) throw new Error('Mira never got the glasses.'); await pass(name); await until(async () => { const now = await wearer(); return now && now !== name; }, 'the next giant', 20); note('passed', { name }); }
      const ready = await phase(['ready'], 30); note('Mira is the giant', { turn: ready.turn });
      await headset.addStyleTag({ content: '.ttt-standin { visibility: hidden; }' }); await seconds(1.5);

      // ---- Recorded from here.
      record(true);
      caption('One player wears the XR glasses and becomes a giant. A toy town floats in front of them at table height.');
      await seconds(TRIAL ? 1 : 4);
      caption('First they clear a space: their own arms are about to swing. Then they pinch Start.');
      await seconds(TRIAL ? .5 : 2); await pinch(headset, 'start', wait); await phase(['live'], 20); note('live');
      await play([{ kind: 'rest', ms: 3500 }]);
      caption('Everyone else is a tiny driver on their phone, seen from behind their own car.');
      await seconds(TRIAL ? 2 : 5);
      if (!TRIAL) {
        caption('The town’s job: run batteries from the yellow shops to the Tickle Ray in the middle. Fill it and it zaps the giant.');
        await seconds(5);
        await goFor(drivers[0], 'squash', 2.2, 'The giant’s real hands are the weapons. Slam a flat hand down: first the shadow, then the hand.'); await seconds(2.3);
        await goFor(drivers[1], 'sweep', 2.2, 'Swat sideways and cars fly. Anything knocked off the island parachutes back in.'); await seconds(2.8);
        await goFor(drivers[0], 'grab', 3.6, 'Pinch a car to pick it up, have a look, and toss it.'); await seconds(2);
        await steady(); caption('Lean in to stare down a street: cars under the giant’s nose lose their nerve and slow down.');
        const stared = await car(drivers[1]); await play([{ kind: 'peer', x: stared.x, z: stared.z, ms: 3200 }]); await seconds(4.2);
        await steady(); caption('Flatten a battery shop and someone has to park beside it and pump it back up.');
        const view = (await car(drivers[0])).view, shop = SHOPS.map(lot => LOTS[lot]).filter((lot, index) => view.stock[index] && !view.flat[SHOPS[index]]).sort((a, b) => Math.abs(b.x) + b.z - Math.abs(a.x) - a.z)[0] ?? LOTS[SHOPS[0]];
        await play([{ kind: 'slam', x: shop.x, z: shop.z }]); await seconds(3.5);
        caption('Enough batteries fire the ray. Three zaps and the town wins the turn; if the clock runs out, the tantrum does.');
        await giant(headset, 'auto', true);
        // The rest of the turn plays itself: the scripted giant picks its own targets, the phones keep delivering.
        // A caption stays up long enough to read before the next thing that happens replaces it: a zap first, otherwise the next thing worth knowing.
        const asides = ['Nothing stays flat: cars, shops and houses all pop back. Nobody is ever out.', 'A hand that only rests on the town does nothing. It takes a real slam, swat or pinch.', 'Computer drivers fill the empty seats, so it plays with one phone or with eight.'];
        let zapped = (await car(drivers[0])).view.zaps, told = false, free = recorded + 5 * fps;
        await until(async () => {
          const seen = await state(); if (!seen || seen.phase !== 'live') return true;
          const zaps = (await car(drivers[0])).view.zaps, fresh = zaps > zapped; zapped = zaps;
          // Said once, and only as it happens: a zap may cut the caption before it a little short, never arrive late.
          if (fresh && !told && recorded >= free - 1.5 * fps) { told = true; free = recorded + 4.5 * fps; caption('Zap! The giant is helpless with giggles for a moment and drops whatever it was holding.'); }
          else if (recorded >= free && asides.length) { free = recorded + 6.5 * fps; caption(asides.shift()); }
          return false;
        }, 'the end of the turn', 100);
        const recap = await phase(['recap'], 10), won = (await car(drivers[0])).view.won; note('recap', { won, scores: recap.scores, card: await tv.evaluate(() => document.querySelector('.ttt-card')?.textContent ?? '') });
        caption(`${won === 'town' ? 'A third zap: the town wins this turn.' : 'Time is up: the tantrum wins this turn.'} Points for every squash, swat, toss, delivery and zap, so both sides score.`);
        await seconds(5.5);
        const next = await phase(['handoff', 'ready'], 15); caption('Then the glasses pass to the next player, and the last giant gets a car.');
        await seconds(4); note('next giant', { name: await wearer(), turn: next.turn });
      }
      record(false); save(captions); note('recording stopped', { seconds: (recorded / fps).toFixed(1) });
    } catch (error) { save(captions); throw error; }

    // ---- Not recorded: the rest of the evening, on the same clock.
    if (TRIAL || !TAIL) { await extra?.close().catch(() => {}); return; }
    try {
      for (let passes = 0; passes < 4 && (await state()).phase !== 'finale'; passes++) { await phase(['handoff', 'ready'], 20); const name = await named(); if (!drivers.some(item => item.name === name)) break; await pass(name); await until(async () => (await wearer()) !== name || (await state()).phase === 'finale', 'the turn to pass', 20); note('passed', { name }); }
      const finale = await phase(['finale'], 30); note('finale', { scores: finale.scores });
      await until(() => tv.locator('.kp-round-results').count(), 'the platform results', 40); note('results', { text: (await tv.locator('.kp-round-results').innerText()).replace(/\s+/g, ' ').slice(0, 300) });
      await asleep(false); await ctx.tap(tv, 'Play again'); await until(() => tv.locator('.pxr-lobby').count(), 'the lobby again', 30);
      for (const phone of drivers) { await until(() => ctx.rect(phone.page, 'I’m on a phone · Ready'), 'a phone’s Ready button', 20); await ctx.tap(phone.page, 'I’m on a phone · Ready'); }
      await readyPhone(mira).catch(error => note('Mira ready', { reason: String(error.message).slice(0, 80) }));
      await until(() => ctx.rect(headset, 'Ready'), 'the glasses’ Ready button', 20); await ctx.tap(headset, 'Ready');
      await until(() => tv.getByRole('button', { name: 'Start game', exact: true }).isEnabled(), 'Start enabled again', 30); await ctx.tap(tv, 'Start game');
      const second = await phase(['handoff', 'ready'], 120); note('second round started', { phase: second.phase, turn: second.turn, scores: second.scores });
    } catch (error) { report.errors.push(String(error?.stack ?? error)); console.error('AFTER THE RECORDING:', error); }
    finally { for (const [name, page] of [['tv', tv], ['glasses', headset], ...drivers.map(phone => [phone.name, phone.page])]) for (const message of page.errors ?? []) report.errors.push(`${name}: ${message}`); save(null); await extra?.close().catch(() => {}); console.log(report.errors.length ? `DEMO CHECKS FAILED\n${report.errors.join('\n')}` : 'DEMO CHECKS PASSED'); }
  },
};
