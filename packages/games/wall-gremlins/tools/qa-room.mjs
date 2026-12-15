/**
 * Wall Gremlins end to end in a real room: the real room server, a TV page, a stand-in headset page, up to two phone pages
 * and socket phones (scripts/qa/room-bots.ts playing tools/room-bots.ts), all on the stepped stage (see stage.mjs for why the
 * clock is stepped on this box). Everything is pressed through the real controls. From the platform root:
 *
 *   npm run build:isolated -- wall-gremlins
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/wall-gremlins/tools/qa-room.mjs \
 *     --mode solo|room|sweep|max [--phones 5] [--gentle] [--build wall-gremlins] [--port 4413] [--out <dir>]
 *
 * One wearer: the stage puts a phone in the room, Ready, before the glasses join, and the glasses seat still wears every
 * turn. No phone is ever driven as a wearer, and every phone page is checked for words or buttons that offer it the glasses.
 *
 * solo   the glasses and computer gremlins, one turn a game: the lesson by doing (timed), a charm pinched in the glasses, a
 *        whole turn, the finale, Play again inside the glasses, the tuning panel and the flinch calibration inside the
 *        glasses, a second game that runs out of time, the platform's results, Play again from the TV. --gentle sets the
 *        gentle rules.
 * room   five phones (pages at 390 and 320 px, three socket phones with 16-character names), three turns. Turn 1: a
 *        first-time gremlin's first trap (timed), then every kind of mischief from a phone and what the wearer does about
 *        each. Turn 2: a phone reloaded, the TV reloaded, the glasses taken off and put back, the glasses' page reloaded, a
 *        hand lost mid-pinch, a socket dropped, somebody joins late and somebody leaves. Turn 3: the glasses are never put
 *        on; no phone is offered them, and after the wait a phone skips the turn. Then the finale, the results, new rules,
 *        Play again and a gentle turn of the rematch, chosen in the glasses.
 * sweep  a plain quick game for --phones N (2 to 63): two turns for the one wearer, gremlins of every size play, results,
 *        Play again.
 * max    sweep at the advertised 63 phones (two pages, 61 sockets) on a 1080p TV, and a 64th phone is turned away.
 *
 * Screenshots and report.json go to output/xr-prototypes/wall-gremlins/qa-<mode>[-<phones>][-gentle]/. A failed check fails
 * the run. Emulated phones and a stand-in headset are not physical devices.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { aimAt, buttonAt, flinch, hopTo, lookAt, nextHop, pinchAt, pinchButton, readHouse, readView, runTo, targetOf } from './driver.mjs';
import { openStage } from './stage.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string', default: 'wall-gremlins' }, port: { type: 'string', default: '4413' }, mode: { type: 'string', default: 'solo' }, phones: { type: 'string' }, out: { type: 'string' }, gentle: { type: 'boolean', default: false } } });
const MODE = args.mode, COUNT = { solo: 0, room: 5, sweep: Number(args.phones ?? 3), max: 63 }[MODE], BIG = COUNT > 16;
if (COUNT === undefined || !(COUNT >= 0 && COUNT <= 63) || MODE === 'sweep' && COUNT < 2) throw new Error('--mode solo | room | sweep --phones 2…63 | max');
const NAMES = ['Sam', 'Bo'].slice(0, COUNT), SOCKETS = COUNT - NAMES.length, SECONDS = { solo: 120, room: 180, sweep: 60, max: 60 }[MODE], TURNS = { solo: 1, room: 3, sweep: 2, max: 2 }[MODE];
const out = resolve(args.out ?? `${process.env.XR_OUT ?? 'output/xr-prototypes/wall-gremlins'}/qa-${MODE}${MODE === 'sweep' ? `-${COUNT}` : ''}${args.gentle ? '-gentle' : ''}`); mkdirSync(out, { recursive: true });
const report = { mode: MODE, phones: COUNT, pages: NAMES.length, sockets: SOCKETS, gentle: args.gentle, clock: 'stepped by the stage', steps: [], checks: {}, numbers: {}, turns: [], notes: [], errors: {} }, t0 = Date.now(), acts = { sent: 0, accepted: 0, refused: {} };
const save = () => writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
const step = (name, detail) => { report.steps.push({ at: Math.round((Date.now() - t0) / 100) / 10, name, ...(detail === undefined ? {} : { detail }) }); console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(7), name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 300)); };
const check = (name, ok, detail) => { report.checks[name] = { ok: !!ok, ...(detail === undefined ? {} : { detail }) }; step(`${ok ? 'ok' : 'FAILED'}: ${name}`, detail); save(); return !!ok; };
let runs = [], bots = [], joinBots = null, hook = null, crowdBusy = true;

const ctx = await openStage({
  build: args.build, port: args.port, people: NAMES, phoneSize: index => index ? { width: 320, height: 568 } : { width: 390, height: 844 },
  /** Real time: the lobby is looked at, the host sets the rules through the real dialog, everyone readies again, the socket phones join. */
  async lobby({ tv, headset, phones, click, readyPhone, base, code }) {
    if (BIG) await tv.setViewportSize({ width: 1920, height: 1080 });
    check('lobby: the glasses seat is marked and everyone is ready', await tv.getByText('Everyone is ready').count() > 0);
    await tv.screenshot({ path: `${out}/00-tv-lobby.png` }); await headset.screenshot({ path: `${out}/00-glasses-lobby.png` }); if (phones[1]) await phones[1].page.screenshot({ path: `${out}/00-phone-lobby-320.png` });
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption(String(SECONDS));
    await tv.getByLabel('Turns for the wearer').selectOption(String(TURNS));
    if (MODE === 'max' && !args.gentle) await tv.getByRole('combobox', { name: 'House', exact: true }).selectOption('moonwick');
    if (args.gentle) { await tv.getByRole('switch', { name: /^Jump scares/ }).click(); await tv.getByLabel('How the wearer moves').selectOption('glide'); await tv.getByLabel('Gremlins and traps on the TV').selectOption('off'); }
    // The owner's tuning panel is in the host's rules too: one number is changed here and must reach the glasses.
    if (MODE === 'solo') { await tv.locator('.wg-settings .wg-tune-box summary').click(); await tv.getByRole('button', { name: 'Raise Wisp size' }).click(); await tv.screenshot({ path: `${out}/01-tv-rules-tuning.png` }); } else await tv.screenshot({ path: `${out}/01-tv-rules.png` });
    await click(tv, 'Apply settings'); await tv.locator('.pxr-lobby').waitFor();
    for (const phone of phones) await readyPhone(phone.page); await headset.getByRole('button', { name: 'Ready', exact: true }).click();
    if (SOCKETS) {
      ({ joinBots } = await import(pathToFileURL(resolve('scripts/qa/room-bots.ts')).href)); const { gremlins } = await import('./room-bots.ts');
      hook = gremlins({ busy: () => crowdBusy, sent: (_, action, result) => { acts.sent++; if (result.accepted) acts.accepted++; else { const key = `${action.k}${action.kind ? ` ${action.kind}` : ''}: ${result.reason}`; acts.refused[key] = (acts.refused[key] ?? 0) + 1; } } });
      const join = (players, offset) => joinBots({ port: new URL(base).port, code, players, offset, host: '127.0.0.1', hook, log: line => report.notes.push(line) });
      // In the deep room each socket phone is its own run, so one of them can leave for good (a bot of a shared run would rejoin).
      if (MODE === 'room') for (let index = 0; index < SOCKETS; index++) runs.push(await join(1, index)); else runs.push(await join(SOCKETS, 0));
      bots = runs.flatMap(run => run.bots);
      if (MODE === 'max') { const extra = await joinBots({ port: new URL(base).port, code, players: 1, offset: 62, host: '127.0.0.1', log: () => {} }).then(run => { run.close(); return 'let in'; }, error => String(error.message ?? error)); check('max: a 64th phone is turned away', extra !== 'let in', extra); }
      await tv.getByText('Everyone is ready').waitFor(); await tv.screenshot({ path: `${out}/02-tv-lobby-full.png` });
    }
  },
});
let shots = 2, failed = null;
try {
  const { tv, headset, phones } = ctx, every = COUNT > 3 ? 5 : 3;
  const snap = (page, name) => ctx.snap(page, `${out}/${String(++shots).padStart(2, '0')}-${name}.png`);
  // The room server ends a socket that misses its heartbeat in real time, which a loaded machine can cause. The TV rejoins by
  // itself, so a view that was there a moment ago is waited for, and the report says that it happened.
  let had = false;
  const view = async () => {
    let value = await readView(tv).catch(() => null);
    for (let i = 0; !value && had && i < 200; i++) { if (!i) step('the TV had no game view for a moment', await tv.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 160)).catch(() => 'reloading')); await ctx.skip(.2, { ms: 200, every: 1 }); value = await readView(tv).catch(() => null); }
    had = !!value; return value;
  };
  const pause = (count = 1) => ctx.skip(count * .1, { every }), settle = () => ctx.skip(.3, { every: 1 }), now = () => ctx.now();
  /** Step until `test(view)` is truthy; coarse steps when nothing needs looking at. */
  const until = async (label, test, max = 30, ms = 100) => { for (let i = 0; i < max * 1000 / ms; i++) { const value = await view(); if (value && test(value)) return value; await ctx.skip(ms / 1000, { ms, every: ms > 100 ? 6 : every }); } throw new Error(`Timed out waiting for ${label}`); };
  const text = (page, selector) => page.evaluate(wanted => document.querySelector(wanted)?.textContent ?? null, selector), has = (page, selector) => page.evaluate(wanted => !!document.querySelector(wanted), selector), heard = page => page.evaluate(() => (window.__partyXrSfxLog ?? []).map(event => event.name));
  const steps = { pause: () => pause(), steps: 3, settle: 1 }, peek = (fn, value) => tv.evaluate(fn, value);
  const seatOf = (game, name) => game.people.find(person => person.name === name), gremlinOf = (game, name) => { const seat = seatOf(game, name); return seat ? game.gremlins[seat.pack] : undefined; };
  const kinds = game => game.events.map(event => event.kind === 'placed' ? `placed ${event.play}` : event.kind === 'bonk' ? `bonk ${event.hit}` : event.kind);
  /** Nothing spills off a page and nothing is cut short without an ellipsis. (A 44px ring moved by a fraction of a pixel can measure 43.99998.) */
  const layout = async (page, name, whole = false) => {
    const blocked = await page.evaluate(() => [...document.querySelectorAll('.wg-rings button')].filter(button => {
      const box = button.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return box.width < 43.9 || box.height < 43.9 || button.disabled !== (button.dataset.shut === 'true') || (button.disabled ? !!hit?.closest('.wg-rings button') : hit?.closest('button') !== button);
    }).map(button => { const box = button.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return `${button.dataset.node} ${button.disabled ? 'shut' : 'open'} at ${Math.round(box.x + box.width / 2)},${Math.round(box.y + box.height / 2)} ${Math.round(box.width)}x${Math.round(box.height)} under ${hit?.dataset?.node ?? (hit?.className || hit?.tagName)}`; }));
    if (blocked.length) check(`rings: ${name}`, false, blocked);
    const box = await page.evaluate(() => ({ screen: [innerWidth, innerHeight], wide: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight, clipped: [...document.querySelectorAll('.wg-tv *, .wg-phone *, .wg-results *')].filter(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflow === 'hidden' && getComputedStyle(node).textOverflow !== 'ellipsis' && !node.closest('svg') && !node.classList.contains('wg-vent')).map(node => `${node.className || node.tagName}`.slice(0, 40)).slice(0, 6) })); return check(`layout: ${name}`, box.wide <= box.screen[0] + 1 && !box.clipped.length && (!whole || box.tall <= box.screen[1] + 1), box);
  };
  /** The same page held sideways for a moment: a small phone in landscape. `whole` also wants it on one screen with no scrolling. */
  const sideways = async (phone, name, whole = false) => { const size = phone.page.viewportSize(); await phone.page.setViewportSize({ width: 568, height: 320 }); await ctx.skip(.8, { every: 1 }); await snap(phone.page, `${name}-sideways`); await layout(phone.page, `${name}, on a 568 × 320 phone held sideways`, whole); await phone.page.setViewportSize(size); await ctx.skip(.5, { every: 1 }); };
  /** What this script guards against: a phone told it is up, or given a control over the glasses. Null when it is offered nothing. */
  const offered = page => page.evaluate(() => (document.body.innerText.match(/start my turn|skip my turn|pass the glasses|you.re up|you.re next|your turn|put the glasses on|take the glasses/i) ?? [null])[0]);
  /** One thing tried; a failure is a failed check, not the end of the run. */
  const attempt = async (name, fn) => { try { await fn(); } catch (error) { check(name, false, String(error?.message ?? error).slice(0, 300)); } };

  // ---- The wearer, on the stand-in ----
  /** One blink toward `goal` (the nearest cog, then the Great Door, by default). Null when there is nowhere to go. */
  const hop = async (goal = null, single = false) => {
    const game = await view(); if (!game || game.turn.phase !== 'live' || game.openAt) return null;
    while (now() < Math.max(game.wearer.hopReadyAt, game.wearer.tiedUntil)) await pause();
    const next = await nextHop(tv, goal, single); if (next === null) return null;
    await hopTo(headset, next, steps); await pause(2);
    // What a frame costs to draw, for the README: the dearest seen in the glasses (one eye on the stand-in) and on the TV.
    for (const [name, page] of [['glasses', headset], ['tv', tv]]) { const cost = await page.evaluate(() => window.__wallGremlins?.cost ?? null), most = (report.numbers.cost ??= {})[name]; if (cost && (!most || cost.calls > most.calls)) report.numbers.cost[name] = cost; }
    return next;
  };
  const startle = () => flinch(headset, { pause: () => ctx.skip(.034, { ms: 34, every: 1 }) });
  /** An in-world button, pinched; the HUD is given a moment to settle in front of the head first. */
  const press = async (name, done, label = name) => { for (let i = 0; i < 4; i++) { await pause(i ? 6 : 3); if (!await pinchButton(headset, name, { pause: () => pause() })) continue; await pause(3); const game = await view(); if (game && done(game)) return true; } return check(`glasses: the ${label} button can be pinched`, false, await headset.evaluate(() => Object.keys(window.__wallGremlins?.buttons?.() ?? {}))); };
  /** The lesson, done as the cards ask: blink to a wisp, bonk the straw gremlin, look at the fake cog and pop it. */
  async function lesson(tag) {
    let game = await until('the lesson', value => value.turn.phase === 'ready' && value.lesson, 60); const began = now(); await settle(); await snap(headset, `${tag}-glasses-lesson-1-blink`); await snap(tv, `${tag}-tv-lesson`);
    check('lesson: the TV says what the wearer is learning', await has(tv, '.wg-tv-lesson'), await text(tv, '.wg-tv-lesson'));
    await hopTo(headset, (await peek(node => window.__wallGremlins.hops(node).filter(spot => window.__wallGremlins.house.nodes[spot].room === window.__wallGremlins.house.nodes[node].room), game.wearer.node))[0], steps);
    game = await until('lesson step 1', value => value.lesson?.step >= 1, 8); await settle(); await snap(headset, `${tag}-glasses-lesson-2-glove`);
    await pinchAt(headset, await targetOf(tv, { lesson: true }), steps); game = await until('lesson step 2', value => value.lesson?.step >= 2, 8); await settle(); await snap(headset, `${tag}-glasses-lesson-3-lantern`);
    for (let i = 0; i < 8 && (await view()).lesson?.step === 2; i++) {
      const fake = await targetOf(tv, { trap: game.lesson.trap });
      await pinchAt(headset, fake, steps); await pause(4);
    }
    game = await until('lesson step 3', value => value.lesson?.step === 3, 6); const seconds = Math.round((now() - began) / 100) / 10; report.numbers.lessonSeconds = seconds; await settle(); await snap(headset, `${tag}-glasses-charms`); await snap(tv, `${tag}-tv-charms`);
    check('lesson: blink, glove and lantern are learned by doing in under half a minute', seconds < 30, { seconds });
  }
  /** Get from `ready` to `live`: through the lesson or past it, then a charm pinched in the glasses. Nothing here is done from a phone. */
  async function begin({ tag, learn = 'skip', charm = 'galoshes', gentle = false } = {}) {
    let game = await until('the glasses to be on', value => value.turn.phase === 'ready', 90);
    if (gentle) { await press('gentle', value => value.turn.gentle, 'Gentle turn'); game = await until('a gentle turn', value => value.turn.gentle, 6); }
    if (game.lesson && game.lesson.step < 3) {
      if (learn === 'do') await lesson(tag);
      else await press('skip', value => value.lesson?.step === 3 && !value.traps.length, 'Skip lesson');
    }
    await press(charm, value => value.turn.phase === 'live', `${charm} charm`);
    game = await until('the turn to go live', value => value.turn.phase === 'live', 20); if (game.turn.charm !== charm) check(`glasses: the ${charm} charm is the one taken`, false, game.turn.charm); return game;
  }
  /** The wearer plays as a person would until the turn ends or `stop(view)` says so: on to the next cog, then the door; a flinch at a scare; a look at a thief. */
  async function wander({ stop = () => false, jump = true, spot = true, bonk = false, max = 600, seen = new Set(), shots: wanted = null } = {}) {
    let jumped = -1, bonked = false;
    for (let i = 0; i < max; i++) {
      const game = await view(); if (!game) continue; for (const kind of kinds(game)) seen.add(kind);
      if (game.turn.phase !== 'live' || await stop(game)) break;
      if (game.sprung && game.sprung.id !== jumped) { jumped = game.sprung.id; await pause(2); if (wanted && !wanted.scare) { wanted.scare = true; await settle(); await snap(headset, `${wanted.tag}-glasses-scare`); await snap(tv, `${wanted.tag}-tv-scare`); } if (jump) await startle(); else await pause(5); continue; }
      if (game.grab && spot) { const thief = await targetOf(tv, { gremlin: game.grab.by }); if (thief) { await lookAt(headset, thief, steps); await pause(4); } continue; }
      if (bonk && !bonked) { const peeker = await peek(at => { const { view: value, house } = window.__wallGremlins, found = value.gremlins.find(gremlin => at < gremlin.peekUntil && at >= gremlin.arriveAt && at >= gremlin.safeUntil && house.sees(value.wearer.node, house.vents[gremlin.vent].node, value.machines)); return found?.id ?? null; }, now()); if (peeker) { await pinchAt(headset, await targetOf(tv, { gremlin: peeker }), steps); await pause(3); bonked = (await view()).events.some(event => event.kind === 'bonk' && event.hit === 'gremlin'); if (bonked && wanted) { await settle(); await snap(headset, `${wanted.tag}-glasses-bonk`); } continue; } }
      if (wanted && i === 5) { await settle(); await snap(tv, `${wanted.tag}-tv-live`); await snap(headset, `${wanted.tag}-glasses-live`); }
      if (wanted && game.awake && !wanted.awake) { wanted.awake = true; await settle(); await snap(tv, `${wanted.tag}-tv-awake`); await snap(headset, `${wanted.tag}-glasses-awake`); }
      if (await hop() === null) { if (wanted && game.openAt && !wanted.door) { wanted.door = true; await ctx.skip(.6, { every: 1 }); await snap(tv, `${wanted.tag}-tv-door-opens`); await snap(headset, `${wanted.tag}-glasses-door-opens`); } await pause(3); }
    }
    return seen;
  }
  /** From the end of a turn to its recap; the turn is written to the report. */
  async function recap(tag, note = {}) {
    const game = await until('the recap', value => value.turn.phase === 'recap' && value.recap || value.turn.phase === 'finale', 320, 200); await ctx.skip(1.6, { every: 1 });
    if (game.recap) { report.turns.push({ tag, wearer: game.turn.wearerName, escaped: game.recap.escaped, seconds: Math.round(game.recap.ms / 1000), cogs: game.recap.cogs, score: game.recap.score, best: game.recap.best, top: game.recap.top, ...note }); await snap(tv, `${tag}-tv-recap`); await snap(headset, `${tag}-glasses-recap`); }
    return game;
  }

  // ---- A gremlin, on a phone page ----
  const energy = (gremlin, points) => until(`${gremlin.name} to have ${points} energy`, value => gremlinOf(value, gremlin.name)?.energy >= points * 10, 120);
  /** Tap a vent on the plan and wait to arrive. */
  const run = async (gremlin, vent) => { const house = await readHouse(tv); if (gremlinOf(await view(), gremlin.name).vent !== vent) { await settle(); await runTo(gremlin.page, house, vent); await until(`${gremlin.name} at vent ${vent}`, value => { const me = gremlinOf(value, gremlin.name); return me.vent === vent && now() >= me.arriveAt + 200 && now() >= me.dazedUntil; }, 14); } await settle(); };
  /** A vent that looks into the room a hop spot is in. */
  const ventFor = async node => { const house = await readHouse(tv); return house.vents.findIndex(vent => vent.room === house.nodes[node].room); };
  /** Where the wearer is headed: the hop spot `ahead` blinks along their way. */
  const ahead = (count = 2, free = true) => peek(([far, open]) => { const { view: value, house, route } = window.__wallGremlins, here = value.wearer.node, goal = value.cogs.length ? [...value.cogs].sort((a, b) => route(here, a).length - route(here, b).length)[0] : house.exit, path = (route(here, goal) ?? []).slice(1).filter(node => !open || node !== house.exit && !value.traps.some(trap => trap.node === node) && !value.cogs.includes(node)); return path[Math.min(far, path.length) - 1] ?? null; }, [count, free]);
  const drag = async (gremlin, kind, node) => {
    await settle(); const from = await ctx.rect(gremlin.page, { selector: `.wg-token[data-kind=${kind}]` }), to = await ctx.rect(gremlin.page, { selector: `.wg-rings [data-node="${node}"]` }); if (!from || !to) return false;
    await gremlin.page.mouse.move(from.x, from.y); await gremlin.page.mouse.down(); await pause();
    for (let i = 1; i <= 4; i++) { await gremlin.page.mouse.move(from.x + (to.x - from.x) * i / 4, from.y + (to.y - from.y) * i / 4); await pause(); }
    await gremlin.page.mouse.up(); await pause(3); return true;
  };
  const tapTrap = async (gremlin, kind, node) => { await settle(); await ctx.tap(gremlin.page, { selector: `.wg-token[data-kind=${kind}]` }); await pause(2); await settle(); await ctx.tap(gremlin.page, { selector: `.wg-rings [data-node="${node}"]:enabled` }); await pause(3); };
  const pull = async (gremlin, kind) => { await settle(); await ctx.tap(gremlin.page, { selector: `.wg-pull[data-kind=${kind}]` }); await pause(3); };
  const trapAt = async (kind, node) => (await view()).traps.some(trap => trap.kind === kind && trap.node === node);
  /** Walk the wearer one blink at a time toward a spot until `done(view)`. */
  const walkTo = async (node, done, max = 8) => { for (let i = 0; i < max; i++) { const game = await view(); if (game.turn.phase !== 'live' || done(game)) return true; if (await hop(node, true) === null) await pause(3); } return done(await view()); };

  /** Every kind of mischief a phone has, placed through the phone and met by the wearer on purpose. `part` 1 and 2 share them out over two turns. */
  async function tour(gremlin, part, tag) {
    const page = gremlin.page, me = async () => gremlinOf(await view(), gremlin.name), points = async () => (await me()).points;
    if (part === 1) {
      // A first-time gremlin: the coach holds a trap out and points at the rings; one tap places it.
      const live = (await view()).turn.phaseAt; await settle(); await snap(page, `${tag}-phone-first-look`); await snap(tv, `${tag}-tv-live`); await snap(headset, `${tag}-glasses-live`);
      check('gremlin phone: the vent camera drew the room', await page.evaluate(() => { const canvas = document.querySelector('.wg-vent canvas'); return !!canvas && canvas.width > 0 && !document.querySelector('.wg-vent-off'); }));
      await layout(page, `${gremlin.name}'s gremlin board (${(await page.evaluate(() => innerWidth))} px)`, true); await sideways(gremlin, `${tag}-phone-board`, true);
      await attempt('first trap: a first-time gremlin is coached and places one with a single tap inside ten seconds', async () => {
        const coach = await text(page, '.wg-coach'), ring = await ctx.rect(page, { selector: '.wg-rings [data-node]:enabled' }); await page.mouse.click(ring.x, ring.y); await pause(3);
        const game = await view(), seconds = Math.round((now() - live) / 100) / 10; report.numbers.firstTrapSeconds = seconds;
        check('first trap: a first-time gremlin is coached and places one with a single tap inside ten seconds', !!coach && game.traps.some(trap => trap.by === gremlinOf(game, gremlin.name).id) && seconds <= 10, { coach, seconds, traps: game.traps.length }); await settle(); await snap(page, `${tag}-phone-first-trap`);
      });
      await attempt('boo trap: dragged from the tray onto a ring, it springs as the wearer comes close and the flinch pays', async () => {
        const target = await ahead(2); await run(gremlin, await ventFor(target)); await energy(gremlin, 2); const before = await points();
        const placed = await drag(gremlin, 'boo', target) && await trapAt('boo', target); if (!placed) throw new Error(`not placed: ${await text(page, '.wg-toast')}`); await settle(); await snap(page, `${tag}-phone-boo-set`);
        await walkTo(target, game => !!game.sprung); let game = await view(); if (!game.sprung) throw new Error('it never sprang'); await pause(2); await settle(); await snap(headset, `${tag}-glasses-scare`); await snap(tv, `${tag}-tv-scare`); await startle();
        game = await until('the flinch score', value => value.flinch, 5); await ctx.skip(.8, { every: 1 }); await snap(tv, `${tag}-tv-flinch-replay`); await snap(page, `${tag}-phone-flinch-paid`); report.numbers.flinch = { score: game.flinch.score, points: game.flinch.points };
        check('boo trap: dragged from the tray onto a ring, it springs as the wearer comes close and the flinch pays', game.flinch.score >= 30 && game.flinch.points > 0 && await points() > before && await has(tv, '.wg-replay'), { flinch: game.flinch.score, points: game.flinch.points }); await ctx.skip(3.4, { every });
      });
      await attempt('goo: placed with two taps; the wearer lands in it and is slowed', async () => {
        const target = await ahead(2); await run(gremlin, await ventFor(target)); await energy(gremlin, 3); await tapTrap(gremlin, 'goo', target); if (!await trapAt('goo', target)) throw new Error(`not placed: ${await text(page, '.wg-toast')}`);
        await walkTo(target, game => game.wearer.node === target); const game = await view(); await settle(); await snap(headset, `${tag}-glasses-goo`);
        check('goo: placed with two taps; the wearer lands in it and is slowed', game.events.some(event => event.kind === 'goo') && game.wearer.gooUntil > now(), { gooFor: game.wearer.gooUntil - now() });
      });
      await attempt('snatch: a paw in the pocket is caught red-pawed when the wearer looks at it', async () => {
        if (!(await view()).wearer.cogs) await wander({ stop: game => game.wearer.cogs > 0, max: 60 });
        const vent = await peek(() => { const { view: value, house } = window.__wallGremlins; return house.vents.findIndex(item => item.node === value.wearer.node || house.nextTo(item.node, value.machines).includes(value.wearer.node)); }); if (vent < 0) throw new Error('no vent beside the wearer');
        await run(gremlin, vent); await energy(gremlin, 4); await until('the snatch to wind back', () => true, 1); await pull(gremlin, 'snatch'); let game = await view(); if (!game.grab) throw new Error(`no grab: ${await text(page, '.wg-toast')}`);
        await settle(); await snap(headset, `${tag}-glasses-paw-in-pocket`); await snap(tv, `${tag}-tv-paw-in-pocket`); await snap(page, `${tag}-phone-snatching`);
        await lookAt(headset, await targetOf(tv, { gremlin: game.grab.by }), steps); game = await until('the grab to end', value => !value.grab, 5);
        check('snatch: a paw in the pocket is caught red-pawed when the wearer looks at it', game.events.some(event => event.kind === 'spotted'), kinds(game).slice(-4)); await settle(); await snap(tv, `${tag}-tv-red-pawed`);
      });
      await attempt('lever: the machine moves and every cog and the door can still be reached', async () => {
        const house = await readHouse(tv), before = JSON.stringify((await view()).machines), here = house.nodes[(await view()).wearer.node]; await energy(gremlin, 4);
        for (const vent of house.vents.map((_, at) => at).filter(at => house.vents[at].machine >= 0).sort((a, b) => Math.hypot(house.vents[a].x - here.x, house.vents[a].z - here.z) - Math.hypot(house.vents[b].x - here.x, house.vents[b].z - here.z))) { await run(gremlin, vent); await pull(gremlin, 'lever'); if (JSON.stringify((await view()).machines) !== before) break; step('lever refused', await text(page, '.wg-toast')); }
        const game = await view(), fair = await peek(() => { const { view: value, house: built } = window.__wallGremlins; return built.solvable(value.wearer.node, value.cogs, value.machines); }); await ctx.skip(.7, { every: 1 }); await snap(tv, `${tag}-tv-machine-moving`); await snap(page, `${tag}-phone-after-lever`); await snap(headset, `${tag}-glasses-machine`);
        check('lever: the machine moves and every cog and the door can still be reached', JSON.stringify(game.machines) !== before && fair, { before, after: game.machines, says: await text(page, '.wg-toast') });
      });
      await attempt('glove: a gremlin in sight is bonked and its phone sees stars', async () => {
        const hide = await peek(() => { const { view: value, house } = window.__wallGremlins; return house.vents.findIndex(vent => house.nodes[vent.node].room === house.nodes[value.wearer.node].room && house.sees(value.wearer.node, vent.node, value.machines)); }); if (hide < 0) throw new Error('no vent in sight');
        await run(gremlin, hide); await until('the gremlin to be fair game', value => now() >= gremlinOf(value, gremlin.name).safeUntil, 8); while (now() < (await view()).wearer.bonkReadyAt) await pause();
        await pinchAt(headset, await targetOf(tv, { gremlin: gremlin.name }), steps); await pause(2); const mine = await me(); await settle(); await snap(page, `${tag}-phone-bonked`); await snap(headset, `${tag}-glasses-bonk`); await snap(tv, `${tag}-tv-bonk`);
        check('glove: a gremlin in sight is bonked and its phone sees stars', mine.dazedUntil > now() && await has(page, '.wg-stars'), { dazedFor: mine.dazedUntil - now() }); await until('the stars to stop', value => now() > gremlinOf(value, gremlin.name).dazedUntil + 300, 12);
      });
    } else {
      await attempt('clatterbug: wound up and driven with the thumb; flipped by the glove, or it catches the wearer', async () => {
        await energy(gremlin, 4); const far = await peek(() => { const { view: value, house, route } = window.__wallGremlins, here = house.nodes[value.wearer.node]; return house.vents.map((vent, at) => ({ at, vent })).filter(({ vent }) => Math.hypot(house.nodes[vent.node].x - here.x, house.nodes[vent.node].z - here.z) > 3 && route(vent.node, value.wearer.node)).sort((a, b) => route(a.vent.node, value.wearer.node).length - route(b.vent.node, value.wearer.node).length)[0]?.at ?? -1; });
        await run(gremlin, far); await pull(gremlin, 'bug'); await pause(4); await settle(); const pad = await ctx.rect(page, { selector: '.kp-steer-pad' }), bug0 = (await view()).bugs[0]; if (!pad || !bug0) throw new Error(`no bug: ${await text(page, '.wg-toast')}`);
        await page.mouse.move(pad.x, pad.y); await page.mouse.down(); await page.mouse.move(pad.x, pad.y - pad.height * .4); await pause(10); await settle(); await snap(page, `${tag}-phone-driving`); await snap(tv, `${tag}-tv-clatterbug`);
        const bug1 = (await view()).bugs[0], moved = bug1 ? Math.hypot(bug1.x - bug0.x, bug1.z - bug0.z) : 0; await page.mouse.up(); const at = await targetOf(tv, { bug: true }); if (at) { await pinchAt(headset, at, steps); await pause(2); await settle(); await snap(headset, `${tag}-glasses-clatterbug`); }
        const game = await view(); check('clatterbug: wound up and driven with the thumb; flipped by the glove, or it catches the wearer', moved > .8 && (game.events.some(event => event.kind === 'bonk' && event.hit === 'bug') || game.events.some(event => event.kind === 'caught') || !!game.bugs.length), { moved: Math.round(moved * 100) / 100, events: kinds(game).slice(-3) });
        await until('the bug to wind down', value => !value.bugs.length, 20);
      });
      await attempt('lights out: the house goes dark', async () => {
        await energy(gremlin, 4); await until('the lights to be ready', value => now() >= value.darkReadyAt, 30); await pull(gremlin, 'dark'); await ctx.skip(.8, { every: 1 }); const game = await view(); await snap(headset, `${tag}-glasses-dark`); await snap(tv, `${tag}-tv-dark`);
        check('lights out: the house goes dark', game.darkUntil > now(), await text(page, '.wg-toast'));
      });
      await attempt('fake cog: the lantern shows the bite out of its rim, and grabbing it costs time', async () => {
        const target = await ahead(2); await run(gremlin, await ventFor(target)); await energy(gremlin, 3); await tapTrap(gremlin, 'decoy', target); if (!await trapAt('decoy', target)) throw new Error(`not placed: ${await text(page, '.wg-toast')}`);
        await settle(); await snap(page, `${tag}-phone-fake-set`); await walkTo(target, game => game.traps.every(trap => trap.node !== target) || game.wearer.node === target, 10); await settle(); await snap(headset, `${tag}-glasses-fake`); await snap(tv, `${tag}-tv-fake`);
        const game = await view(); check('fake cog: the lantern shows the bite out of its rim, and grabbing it costs time', game.events.some(event => event.kind === 'decoy' || event.kind === 'bonk' && event.hit === 'decoy'), kinds(game).slice(-4));
      });
      await attempt('rattle: one cooldown for the whole grille', async () => {
        await pull(gremlin, 'rattle');
        const game = await view(), mine = await me();
        check('rattle: one cooldown for the whole grille', game.events.some(event => event.kind === 'rattle') && mine.rattleUntil > now() && mine.rattleReadyAt > mine.rattleUntil && await has(page, '.wg-pull[data-kind=rattle]:disabled'), kinds(game).slice(-2));
      });
      await attempt('pounce: out of the vent in their face from right above', async () => {
        const vent = await peek(() => { const { view: value, house } = window.__wallGremlins; return house.vents.findIndex(item => item.node === value.wearer.node || house.nextTo(item.node, value.machines).includes(value.wearer.node)); }); if (vent < 0) throw new Error('no vent beside the wearer');
        await run(gremlin, vent); await energy(gremlin, 3); await until('the stage to be clear', value => !value.sprung, 8); await pull(gremlin, 'pounce'); let game = await view(); if (game.sprung?.kind !== 'pounce') throw new Error(`no pounce: ${await text(page, '.wg-toast')}`);
        await pause(2); await settle(); await snap(headset, `${tag}-glasses-pounce`); await snap(tv, `${tag}-tv-pounce`); await startle(); game = await until('the flinch score', value => value.flinch?.scare === 'pounce', 5);
        check('pounce: out of the vent in their face from right above', game.flinch.score > 0, { flinch: game.flinch.score, points: game.flinch.points }); await ctx.skip(3, { every });
      });
      await attempt('snatch: left unseen, the paw gets the cog and the cog goes back into the house', async () => {
        if (!(await view()).wearer.cogs) await wander({ stop: game => game.wearer.cogs > 0, max: 80 }); const had = (await view()).wearer.cogs; if (!had) throw new Error('the wearer never found a cog');
        const vent = await peek(() => { const { view: value, house } = window.__wallGremlins; return house.vents.findIndex(item => item.node === value.wearer.node || house.nextTo(item.node, value.machines).includes(value.wearer.node)); }); if (vent < 0) throw new Error('no vent beside the wearer');
        await run(gremlin, vent); await energy(gremlin, 4); for (let i = 0; i < 40 && !(await view()).grab; i++) { await pull(gremlin, 'snatch'); if (!(await view()).grab) await pause(8); }
        let game = await view(); if (!game.grab) throw new Error(`no grab: ${await text(page, '.wg-toast')}`);
        // The wearer looks the other way.
        const thief = await targetOf(tv, { gremlin: game.grab.by }), here = (await readHouse(tv)).nodes[game.wearer.node]; await lookAt(headset, { x: here.x * 2 - thief.x, y: 1.4, z: here.z * 2 - thief.z }, steps);
        game = await until('the grab to end', value => !value.grab, 6); await settle(); await snap(tv, `${tag}-tv-pickpocketed`); await snap(headset, `${tag}-glasses-pickpocketed`);
        check('snatch: left unseen, the paw gets the cog and the cog goes back into the house', game.events.some(event => event.kind === 'snatched') && game.wearer.cogs === had - 1 && game.cogs.length > 0, { cogs: [had, game.wearer.cogs], inTheHouse: game.cogs.length });
      });
    }
  }

  await ctx.tap(tv, 'Start game'); step('started');
  const finaleFits = () => tv.evaluate(() => { const card = document.querySelector('.wg-tv-finale'), frame = document.querySelector('.wg-tv'); if (!card || !frame) return false; const a = card.getBoundingClientRect(), b = frame.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 && card.scrollHeight <= card.clientHeight + 1; });
  /** Left alone, the finale hands over to the platform's results; the host plays again from there. */
  const toResults = async () => { for (let i = 0; i < 500 && !await has(tv, '.kp-round-results'); i++) await ctx.skip(.2, { ms: 200, every: 6 }); await ctx.skip(1, { every: 1 }); return has(tv, '.kp-round-results'); };
  /** Back in the lobby under the frozen clock: everybody readies and the host starts. */
  const restart = async () => {
    for (const page of [...phones.map(phone => phone.page), headset]) { for (let i = 0; i < 20; i++) { const ready = await ctx.rect(page, 'Ready') ?? await ctx.rect(page, 'I’m on a phone · Ready'); if (ready) { await page.mouse.click(ready.x, ready.y); break; } await ctx.skip(.2, { every: 1 }); } await ctx.skip(.2, { every: 1 }); }
    for (let i = 0; i < 100 && !await ctx.rect(tv, 'Start game'); i++) await ctx.skip(.2, { every: 1 }); await ctx.skip(.5, { every: 1 }); await ctx.tap(tv, 'Start game');
  };

  if (MODE === 'solo') {
    let game = await until('the solo turn to be ready', value => value.turn.phase === 'ready', 60);
    check('solo: computer gremlins fill the walls', game.gremlins.length >= 2 && game.gremlins.every(gremlin => gremlin.bot), game.gremlins.map(gremlin => gremlin.name));
    check('tuning: a number changed in the host’s rules reaches the room', game.tuning.wisp === 110, game.tuning.wisp);
    if (args.gentle) check('gentle: the rules from the dialog are in force', !game.settings.scares && game.settings.comfort === 'glide' && game.hush && game.turn.gentle, { ...game.settings, hush: game.hush });
    await settle(); await snap(tv, 'tv-ready'); await layout(tv, 'TV, before the turn (720p)');
    await begin({ tag: 'e1', learn: 'do', charm: 'wick' }); const seen = await wander({ bonk: true, jump: true, shots: { tag: 'e1' } });
    game = await recap('e1'); for (const kind of kinds(game)) seen.add(kind); report.numbers.seen = [...seen];
    check('solo: the computer gremlins made mischief', [...seen].some(kind => kind.startsWith('placed')), [...seen]);
    check('solo: the wearer got out through the Great Door', !!report.turns[0]?.escaped, report.turns[0]);
    if (args.gentle) { check('gentle: nothing jumped out and no flinch was scored', !['sprung', 'flinch', 'placed boo', 'placed pounce'].some(kind => seen.has(kind)), [...seen]); check('gentle: the TV hides the cutaway and the gremlins', await has(tv, '.wg-tv[data-corner="false"]'), await tv.evaluate(() => document.querySelector('.wg-tv')?.dataset)); }
    game = await until('the finale', value => value.turn.phase === 'finale', 30); await settle(); await snap(tv, 'e1-tv-finale'); await snap(headset, 'e1-glasses-finale'); check('solo: the finale fits the TV', await finaleFits()); await layout(tv, 'TV, finale (720p)');
    // Play again is a button in the house, below the scores.
    const first = game.turn.id; await press('again', value => value.turn.phase !== 'finale', 'Play again'); game = await until('the second evening', value => value.turn.phase === 'ready', 60);
    check('solo: Play again, pinched inside the glasses, starts a new evening with no lesson', game.turn.id !== first && !game.lesson, { turn: game.turn.id, lesson: game.lesson });
    // The owner's panel inside the glasses: one number at a time.
    await attempt('tuning: the panel inside the glasses changes a number for the room at once', async () => {
      await press('tune', () => true, 'Tune the glasses'); await pause(4); await settle(); await snap(headset, 'e2-glasses-tuning'); const before = (await view()).tuning;
      await press('plus', value => value.tuning.tilt === before.tilt + 1, '+'); await press('next', () => true, 'Next'); await press('minus', value => value.tuning.recoil === before.recoil - 1, '−'); await settle(); await snap(headset, 'e2-glasses-tuning-2');
      const after = (await view()).tuning, kept = await headset.evaluate(() => JSON.parse(localStorage.getItem('wall-gremlins.tuning.v1') ?? '{}'));
      check('tuning: the panel inside the glasses changes a number for the room at once', after.tilt === before.tilt + 1 && after.recoil === before.recoil - 1 && kept.tilt === after.tilt, { tilt: [before.tilt, after.tilt], recoil: [before.recoil, after.recoil], remembered: kept.tilt });
    });
    if (args.gentle) {
      check('gentle: no Set flinch or calibration', !await buttonAt(headset, 'calibrate') && !(await view()).cal);
      await press('done', () => true, 'Done');
    } else await attempt('calibration: flinch in place on three cues and set the meter inside a minute', async () => {
      await press('calibrate', value => !!value.cal, 'Set flinch');
      await press('stop', value => !value.cal, 'Stop calibration');
      await press('tune', () => true, 'Tune the glasses');
      const began = now(), before = (await view()).tuning; await press('calibrate', value => !!value.cal, 'Set flinch'); await settle(); await snap(headset, 'e2-glasses-calibrate-look'); await snap(tv, 'e2-tv-calibrate');
      const yaw = await headset.evaluate(() => window.__partyXrStandIn.yaw); let boo = -1, t = 0, shot = false;
      for (let i = 0; i < 900; i++) {
        const cal = (await view()).cal; if (!cal || cal.step === 'done') break;
        if (cal.step === 'boo' && cal.n !== boo) { boo = cal.n; await pause(2); if (!shot) { shot = true; await snap(headset, 'e2-glasses-calibrate-boo'); } await startle(); continue; }
        t += .1; await ctx.standIn('look', yaw + Math.sin(t * 1.3) * .8, Math.sin(t * 2.1) * .2); await pause();
      }
      const game = await until('the result', value => value.cal?.step === 'done' || !value.cal, 10), seconds = Math.round((now() - began) / 1000); await settle(); await snap(headset, 'e2-glasses-calibrated'); report.numbers.calibration = { seconds, result: game.cal?.result, tuning: game.tuning };
      check('calibration: flinch in place on three cues and set the meter inside a minute', seconds <= 60 && !!game.cal?.result && game.cal.result.jumps.every(score => score >= 50) && game.cal.result.look <= 20 && JSON.stringify(game.tuning) !== JSON.stringify(before), report.numbers.calibration);
      await ctx.standIn('look', yaw, 0); await until('the card to clear', value => !value.cal, 12);
    });
    // The second evening: the wearer dawdles and the clock runs out.
    game = await begin({ tag: 'e2', charm: 'glove' }); for (let i = 0; i < 3; i++) await hop(); await settle(); await snap(tv, 'e2-tv-live'); await snap(headset, 'e2-glasses-live');
    await until('the last ten seconds', value => value.turn.remainingMs <= 9000 || value.turn.phase !== 'live', 200, 200); await settle(); await snap(headset, 'e2-glasses-last-seconds'); await snap(tv, 'e2-tv-last-seconds');
    game = await recap('e2'); check('solo: a turn that runs out of time ends with the door shut', report.turns[1] && !report.turns[1].escaped, report.turns[1]);
    await until('the finale', value => value.turn.phase === 'finale', 30); check('results: the platform shows them after the finale', await toResults(), await text(tv, '.kp-round-results h1')); await snap(tv, 'results-tv');
    await ctx.tap(tv, 'Play again'); await ctx.skip(1.5, { every: 1 }); check('play again: back in the lobby with the glasses still seated', await has(tv, '.pxr-lobby')); await snap(tv, 'again-tv-lobby'); await restart();
    game = await until('the third evening', value => value.turn.phase === 'ready' && value.standings.every(row => !row.total), 90).catch(() => null); check('play again: another evening starts from the lobby', !!game, game && { turn: game.turn.id, tuning: game.tuning.tilt });
  } else if (MODE === 'room') {
    // Both phone pages are gremlins all game; the mischief is driven from the first.
    const gremlin = phones[0];
    // Turn 1: the lesson in the glasses, then half of the mischief from a phone.
    let game = await until('turn 1', value => value.turn.phase === 'ready', 60); step('turn 1'); await settle(); await snap(tv, 't1-tv-ready'); await layout(tv, 'TV, before a turn (720p)');
    check('one wearer: a phone was Ready before the glasses joined, and the glasses seat is the wearer', game.turn.wearer === game.headsetId && game.turn.wearerName === 'Glasses' && game.turn.count === TURNS && !game.people.some(person => person.id === game.headsetId), { wearer: game.turn.wearerName, turns: game.turn.count });
    for (const phone of phones) { await snap(phone.page, `t1-phone-${phone.name.toLowerCase()}-waiting`); await layout(phone.page, `${phone.name}’s phone, waiting`); check(`one wearer: ${phone.name}’s phone is offered nothing to do with the glasses`, !await offered(phone.page), await offered(phone.page)); }
    check('room: five phones make five gremlins, one each', game.gremlins.length === COUNT && game.gremlins.every(item => item.size === 1 && !item.bot), game.gremlins.map(item => `${item.name}×${item.size}`));
    crowdBusy = false; await begin({ tag: 't1', learn: 'do', charm: 'wick' }); await tour(gremlin, 1, 't1'); crowdBusy = true;
    await wander({ bonk: true, shots: { tag: 't1' } }); await recap('t1');
    // Turn 2: the other half, then everything that goes wrong at a party.
    game = await until('turn 2', value => value.turn.id !== game.turn.id && value.turn.phase === 'ready', 90); step('turn 2'); check('one wearer: the same player is up for turn 2', game.turn.wearer === game.headsetId && game.turn.index === 1, game.turn);
    crowdBusy = false; await begin({ tag: 't2', charm: 'glove' }); await tour(gremlin, 2, 't2');
    await attempt('a reloaded phone comes back to its own gremlin', async () => {
      const before = gremlinOf(await view(), gremlin.name); await ctx.reload(gremlin.page, '.wg-board'); await ctx.skip(1.5, { every: 1 }); const after = gremlinOf(await view(), gremlin.name); await snap(gremlin.page, 't2-phone-reloaded');
      check('a reloaded phone comes back to its own gremlin', after.id === before.id && after.points === before.points && await has(gremlin.page, '.wg-vent canvas') && !await has(gremlin.page, '.wg-coach'), { points: [before.points, after.points], coach: await text(gremlin.page, '.wg-coach') });
    });
    await attempt('a reloaded TV shows the same turn and replays no old sounds', async () => {
      const before = await view(); had = false; await ctx.reload(tv, '.wg-tv'); await ctx.skip(1.5, { every: 1 }); had = true; const after = await view(), sounds = await heard(tv); await snap(tv, 't2-tv-reloaded');
      check('a reloaded TV shows the same turn and replays no old sounds', after.turn.id === before.turn.id && after.wearer.cogs === before.wearer.cogs && !sounds.some(name => ['go', 'cog', 'flinch', 'spring', 'lesson'].includes(name)), { sounds });
    });
    await attempt('glasses off: the turn pauses and the clock stops; back on, it carries on', async () => {
      await ctx.hidden(headset, true); let paused = await until('the pause', value => value.turn.phase === 'paused', 12); await ctx.skip(5, { every }); const later = await view(); await settle(); await snap(tv, 't2-tv-paused'); await snap(gremlin.page, 't2-phone-paused');
      await ctx.hidden(headset, false); const back = await until('the turn to carry on', value => value.turn.phase === 'live', 12);
      check('glasses off: the turn pauses and the clock stops; back on, it carries on', later.turn.phase === 'paused' && Math.abs(later.turn.remainingMs - paused.turn.remainingMs) < 400 && back.wearer.node === paused.wearer.node, { clock: [paused.turn.remainingMs, later.turn.remainingMs, back.turn.remainingMs] });
    });
    await attempt('the glasses’ own page reloaded mid-turn: the seat, the place in the house and the cogs come back', async () => {
      const before = await view(); await ctx.reload(headset, 'canvas'); await until('the glasses to be back', value => value.turn.phase === 'live' && !!value.pose, 40); await ctx.skip(1.5, { every: 1 }); const after = await view(); await snap(headset, 't2-glasses-reloaded');
      const moved = await hop(); await pause(4); check('the glasses’ own page reloaded mid-turn: the seat, the place in the house and the cogs come back', after.wearer.cogs === before.wearer.cogs && after.wearer.node === before.wearer.node && (moved === null || (await view()).wearer.node === moved), { node: [before.wearer.node, after.wearer.node, (await view()).wearer.node], cogs: after.wearer.cogs });
    });
    await attempt('a hand lost mid-pinch: one pinch is one hop, and a bounce inside the pinch wait is ignored', async () => {
      while (now() < Math.max((await view()).wearer.hopReadyAt, (await view()).wearer.tiedUntil)) await pause(); const from = (await view()).wearer.node, house = await readHouse(headset), next = await nextHop(tv, null, true); if (next === null) throw new Error('nowhere to hop');
      const spot = house.nodes[next]; await lookAt(headset, { x: spot.x, y: spot.y + 1.05, z: spot.z }, steps); await aimAt(headset, { x: spot.x, y: spot.y + 1.05, z: spot.z }); await pause(); const hops = (await heard(headset)).filter(name => name === 'hop').length;
      // Pinch; the hand drops out of the cameras' sight while still pinched; it comes back still pinched; let go; a bounce.
      await ctx.standIn('press'); await pause(); await ctx.standIn('aim', null); await pause(2); await ctx.standIn('release'); await ctx.skip(.05, { ms: 50, every: 1 }); await ctx.standIn('press'); await ctx.skip(.05, { ms: 50, every: 1 }); await ctx.standIn('release'); await pause(4);
      const after = await view(), sounds = (await heard(headset)).filter(name => name === 'hop').length - hops; check('a hand lost mid-pinch: one pinch is one hop, and a bounce inside the pinch wait is ignored', after.wearer.node === next && sounds === 1, { from, to: after.wearer.node, wanted: next, hops: sounds });
    });
    await attempt('a dropped socket rejoins its seat and plays on', async () => {
      const bot = bots.find(item => item.connected), seenBefore = bot.snapshots; bot.drop(); await ctx.skip(4, { every }); for (let i = 0; i < 100 && !(bot.connected && bot.snapshots > seenBefore); i++) await ctx.skip(.3, { every });
      const result = await bot.act({ k: 'play', turn: (await view()).turn.id, kind: 'rattle' }); check('a dropped socket rejoins its seat and plays on', bot.connected && (result.accepted || /wait|rattl|still|soon/i.test(result.reason ?? '')), result);
    });
    await attempt('somebody who joins late watches this evening and is told so', async () => {
      const late = await joinBots({ port: args.port, code: ctx.code, players: 1, offset: 20, host: '127.0.0.1', log: line => report.notes.push(line) }); await ctx.skip(2, { every }); const result = await late.bots[0].act({ k: 'wind', turn: (await view()).turn.id }); runs.push(late);
      check('somebody who joins late watches this evening and is told so', !result.accepted && /joined after|Spectators cannot/.test(result.reason ?? '') && (await view()).people.length === COUNT, result);
    });
    const leaver = bots.find(item => item.connected); runs.find(item => item.bots.includes(leaver)).close(); step('somebody leaves for good', leaver.name);
    crowdBusy = true; await wander({ shots: { tag: 't2' } }); game = await recap('t2');
    // Turn 3: the glasses are never put on. Nobody on a phone is offered them; after the wait any phone can skip the turn.
    await ctx.hidden(headset, true); const before = game.turn.id; game = await until('turn 3', value => value.turn.id !== before && value.turn.phase === 'handoff', 90);
    step('turn 3: nobody puts the glasses on'); await settle(); await snap(tv, 't3-tv-handoff'); await snap(gremlin.page, 't3-phone-waiting');
    check('an idle wearer: the turn is still theirs, and no phone can skip it at once', game.turn.wearer === game.headsetId && !await ctx.rect(gremlin.page, 'Skip this turn') && !await offered(gremlin.page), await offered(gremlin.page));
    await ctx.skip(76, { ms: 200, every: 8 }); await settle(); const button = await ctx.rect(gremlin.page, 'Skip this turn'); await snap(gremlin.page, 't3-phone-skip'); if (button) await gremlin.page.mouse.click(button.x, button.y);
    game = await until('the scores', value => value.turn.phase === 'finale', 30).catch(() => null); check('an idle wearer: after the wait a phone skips the turn with a button that is on the screen, and the last turn skipped leads to the scores', !!button && button.y < 844 && !!game, { button });
    await ctx.hidden(headset, false); game = await until('the finale', value => value.turn.phase === 'finale', 120, 200); await settle(); await snap(tv, 'finale-tv'); await snap(headset, 'finale-glasses'); for (const phone of phones) await snap(phone.page, `finale-phone-${phone.name.toLowerCase()}`);
    check('finale: everyone is in the standings, the wearer and the leaver too, and there are honours', game.standings.length === COUNT + 1 && game.standings.some(row => row.wore && row.id === game.headsetId) && game.standings.some(row => row.name === leaver.name) && game.awards.length > 0, { rows: game.standings.map(row => `${row.name} ${row.total}`), awards: game.awards.map(award => award.title) });
    check('finale: it fits the TV', await finaleFits()); await layout(tv, 'TV, finale (720p)'); for (const phone of phones) await layout(phone.page, `${phone.name}'s phone, finale`);
    check('results: the platform shows them on the TV and the phones', await toResults() && await has(phones[0].page, '.kp-round-results'), await text(tv, '.kp-round-results h1')); await snap(tv, 'results-tv'); await snap(phones[1].page, 'results-phone-320');
    const again = await ctx.rect(tv, 'Play again'), lowest = await tv.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.kp-round-results .wg-standings li')].map(row => row.getBoundingClientRect().bottom)));
    check('results: every row on the TV is clear of its buttons', !!again && lowest > 0 && lowest <= again.top + 1, { lowest: Math.round(lowest), buttons: again && Math.round(again.top) });
    had = false; await ctx.tap(tv, 'Play again'); await ctx.skip(1.5, { every: 1 }); check('play again: back in the lobby with the seats kept', await has(tv, '.pxr-lobby'));
    // New rules between rounds, through the real dialog (its selects are set the way a tap sets them: the clock is frozen).
    await ctx.tap(tv, 'Settings'); await ctx.skip(.5, { every: 1 }); await ctx.tap(tv, 'Game rules'); await ctx.skip(.5, { every: 1 });
    await tv.evaluate(() => { const set = (label, value) => { const select = [...document.querySelectorAll('.wg-settings label')].find(item => item.textContent.startsWith(label)).querySelector('select'); select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }; set('Turn length', '60'); set('House', 'playhouse'); });
    await ctx.skip(.5, { every: 1 }); await snap(tv, 'again-tv-new-rules'); await tv.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Apply settings')?.scrollIntoView({ block: 'center' })); await ctx.skip(.3, { every: 1 }); await ctx.tap(tv, 'Apply settings'); await ctx.skip(1, { every: 1 }); await snap(tv, 'again-tv-lobby');
    // The seat of the person who left is still at the table and the lobby will not start without it: the host removes it, as the lobby asks.
    const gone = await tv.evaluate(() => { const button = [...document.querySelectorAll('.kp-roster button')].find(item => item.textContent.trim().startsWith('Remove')); button?.scrollIntoView({ block: 'center' }); return button?.textContent.trim() ?? null; });
    if (gone) { await ctx.skip(.3, { every: 1 }); await ctx.tap(tv, gone); await ctx.skip(1, { every: 1 }); } check('play again: the host removes the seat of the person who left', !!gone, gone); await restart();
    game = await until('the rematch', value => value.turn.phase === 'ready' && value.standings.every(row => !row.total), 120).catch(() => null);
    check('play again: the rematch starts with the new rules, the late joiner in and the leaver out', !!game && game.turn.totalMs <= 90000 && (await readHouse(tv)).id === 'playhouse' && game.people.length === COUNT, game && { ms: game.turn.totalMs, house: (await readHouse(tv)).id, people: game.people.length });
    // The rematch's first turn is a gentle one, chosen in the glasses: the room's rules still allow scares, this turn has none.
    if (game) {
      check('play again: the glasses seat still wears', game.turn.wearer === game.headsetId && game.turn.wearerName === 'Glasses', game.turn);
      const scaresOn = game.settings.scares; game = await begin({ tag: 'r1', charm: 'galoshes', gentle: true }); await settle(); await snap(tv, 'again-tv-gentle'); await snap(gremlin.page, 'again-phone-gentle-board');
      check('gentle for one turn: the room’s rules still allow scares, this turn has none, and no boo trap is on the tray', scaresOn && game.turn.gentle && !await has(gremlin.page, '.wg-token[data-kind=boo]') && await has(gremlin.page, '.wg-token[data-kind=goo]'), { gentle: game.turn.gentle });
      const calm = await wander({ jump: false }); await recap('r1', { gentle: true });
      check('gentle for one turn: nothing jumped out and no flinch was scored', !['sprung', 'flinch', 'placed boo'].some(kind => calm.has(kind)), [...calm]);
    }
  } else {
    // A plain quick game at any size. Once the round is running (a hidden page never finishes loading), the glasses are held
    // off for a moment at each handoff so the cards can be looked at.
    await until('the first turn', value => ['handoff', 'ready'].includes(value.turn.phase), 60); await ctx.hidden(headset, true); await ctx.skip(3, { every: 1 }); let game = await until('the first handoff', value => value.turn.phase === 'handoff', 10); const sizes = game.gremlins.map(item => item.size), wearers = [], turns = game.turn.count;
    report.numbers.room = { phones: COUNT, turns, gremlins: game.gremlins.length, sizes, computer: game.gremlins.filter(item => item.bot).length };
    check(`${COUNT} phones: everybody on a phone is in a gremlin, at most eight gremlins`, game.gremlins.length <= 8 && game.people.length === COUNT && game.people.every(person => person.pack >= 0) && sizes.reduce((sum, size) => sum + size, 0) === COUNT + game.gremlins.filter(item => item.bot).length, report.numbers.room);
    check('one wearer: a phone was Ready before the glasses joined, and the glasses seat is the wearer', game.turn.wearer === game.headsetId && game.turn.wearerName === 'Glasses' && turns === TURNS && !game.people.some(person => person.id === game.headsetId), { wearer: game.turn.wearerName, turns, phase: game.turn.phase });
    await settle(); await snap(tv, 'tv-first-handoff'); await layout(tv, `TV, before a turn (${BIG ? '1080p' : '720p'})`); check('first handoff: the TV calls the glasses seat and nobody else', /Glasses on, Glasses!/.test(await text(tv, '.wg-tv-card h1') ?? ''), await text(tv, '.wg-tv-card'));
    for (const phone of phones) { await snap(phone.page, `first-handoff-phone-${phone.name.toLowerCase()}`); check(`first handoff: ${phone.name}’s phone is a gremlin’s and is offered nothing to do with the glasses`, !await offered(phone.page) && /Glasses is getting ready/.test(await text(phone.page, '.wg-phone-card h1') ?? ''), await offered(phone.page) ?? await text(phone.page, '.wg-phone-card h1')); }
    await ctx.hidden(headset, false); await ctx.skip(.4, { every: 1 }); await snap(headset, 'first-handoff-glasses');
    for (let number = 1; number <= turns; number++) {
      game = await until(`turn ${number}`, value => value.turn.index === number - 1 && value.turn.phase === 'ready', 120); wearers.push(game.turn.wearer); step(`turn ${number} of ${turns}`);
      const watchers = phones, tag = `t${number}`;
      if (number === 1) { await settle(); await snap(tv, 't1-tv-ready'); for (const phone of phones) { await snap(phone.page, `t1-phone-${phone.name.toLowerCase()}-ready`); await layout(phone.page, `${phone.name}'s phone before the turn (${COUNT} phones)`); } }
      if (MODE === 'max') crowdBusy = false;
      game = await begin({ tag, learn: number === 1 ? 'do' : 'skip', charm: ['galoshes', 'wick', 'glove'][number % 3] });
      if (MODE === 'max' && !args.gentle && number === 1) {
        const house = await readHouse(tv);
        check('Moonwick Conservatory opens with the full roster', house.id === 'moonwick' && house.rooms.length === 9 && house.vents.length === 17);
      }
      // The phone pages play too: a page that holds its paw places a boo trap (the one trick a full room's starting energy of 2 buys at once); one that does not winds the spring.
      for (const phone of watchers) await attempt(`turn ${number}: ${phone.name}'s phone plays its part`, async () => {
        await ctx.skip(1, { every: 1 }); const mine = gremlinOf(await view(), phone.name), paw = mine.paw === seatOf(await view(), phone.name).id;
        if (paw) { const ring = await ctx.rect(phone.page, { selector: '.wg-rings button:enabled' }); if (!await has(phone.page, '.wg-token[aria-pressed=true]')) await ctx.tap(phone.page, { selector: args.gentle ? '.wg-token[data-kind=goo]' : '.wg-token[data-kind=boo]' }); await pause(2); await settle(); const at = await ctx.rect(phone.page, { selector: '.wg-rings button:enabled' }) ?? ring; await phone.page.mouse.click(at.x, at.y); await pause(3); }
        else {
          const key = await ctx.rect(phone.page, { selector: '.wg-wind .kp-hold-button' });
          await phone.page.mouse.move(key.x, key.y); await phone.page.mouse.down();
          try {
            await pause(20); // Longer than one wind. Keeping the key down must renew it.
            check(`${tag} ${phone.name} can hold Wind`, await has(phone.page, '.wg-wind [aria-pressed=true]') && gremlinOf(await view(), phone.name).wind > 0);
          } finally { await phone.page.mouse.up(); }
          await settle(); check(`${tag} ${phone.name} releases Wind`, await has(phone.page, '.wg-wind [aria-pressed=false]'));
        }
        const after = await view(), mineNow = gremlinOf(after, phone.name); if (number <= 2) { await settle(); await snap(phone.page, `${tag}-phone-${phone.name.toLowerCase()}-${paw ? 'paw' : 'winding'}`); await layout(phone.page, `${phone.name}'s board, ${paw ? 'holding the paw' : 'winding'} (${COUNT} phones)`, true); if (number === 1) await sideways(phone, `${tag}-phone-${phone.name.toLowerCase()}-${paw ? 'paw' : 'winding'}`, true); }
        check(`turn ${number}: ${phone.name}'s phone plays its part`, paw ? after.traps.some(trap => trap.by === mineNow.id) || mineNow.energy < mine.energy : mineNow.wind > 0 || mineNow.size === 1, { paw, wind: mineNow.wind, traps: after.traps.length, says: await text(phone.page, '.wg-toast') });
      });
      if (MODE === 'max') {
        // Put a real phone page and a socket teammate at opposite ends of a shortcut.
        const house = await readHouse(tv);
        for (const phone of watchers) {
          const value = await view(), mine = gremlinOf(value, phone.name), me = seatOf(value, phone.name), driver = mine.paw === me.id;
          const mate = bots.find(bot => value.people.some(person => person.id === bot.playerId && person.pack === me.pack && (driver || person.id === mine.paw)));
          if (!mate) continue;
          const vent = (mine.vent + 6) % house.vents.length;
          if (driver) await mate.act({ k: 'signal', turn: value.turn.id, vent });
          else {
            await runTo(phone.page, house, vent); await settle();
            check(`${tag} ${phone.name} scouts another room`, await has(phone.page, '.wg-vent[data-state=scout]') && !await has(phone.page, '.wg-rings'));
            await ctx.tap(phone.page, { selector: '.wg-signal' });
          }
          await settle(); await snap(phone.page, `${tag}-${phone.name}-${driver ? 'shortcut' : 'scout'}`);
          check(`${tag} ${phone.name} sees the pack signal`, gremlinOf(await view(), phone.name).signal?.vent === vent && await has(phone.page, '.wg-signal-ring'));
          if (driver) await ctx.tap(phone.page, { selector: '.wg-shortcut' }); else await mate.act({ k: 'go', turn: value.turn.id, vent });
          await settle();
          const moved = gremlinOf(await view(), phone.name);
          check(`${tag} ${phone.name} takes the signalled route`, moved.vent === vent && !moved.signal && moved.arriveAt > moved.leftAt);
          break;
        }
        crowdBusy = true;
      }
      if (number === 1) { await settle(); await snap(tv, 't1-tv-live'); await layout(tv, `TV, a live turn (${COUNT} phones)`); }
      const seen = await wander({ bonk: true, shots: number === 1 ? { tag } : null }); game = await recap(tag, { seen: [...seen].filter(kind => kind.startsWith('placed')).length });
      for (const phone of phones) {
        const card = await phone.page.evaluate(() => ({
          table: !!document.querySelector('.wg-phone .wg-standings'), pass: document.querySelector('.wg-phone-card p b')?.textContent,
        }));
        check(`${tag}: ${phone.name} is told the same player goes again, with running totals; after the last turn, to wait for the scores`,
          card.table === number < turns && card.pass === (number < turns ? `Glasses goes again: turn ${number + 1} of ${turns}.` : 'Final scores next.') && !await offered(phone.page), card);
        await snap(phone.page, `${tag}-recap-phone-${phone.name.toLowerCase()}`); if (number === 1) await layout(phone.page, `${phone.name}'s phone, recap (${COUNT} phones)`);
      }
      if (number === 1) await layout(tv, `TV, recap (${COUNT} phones)`);
      if (number < turns) {
        // Between two turns: nothing is handed over. The glasses stay off a moment so the card can be read.
        await ctx.hidden(headset, true); game = await until('the next handoff', value => value.turn.index === number && value.turn.phase === 'handoff', 30); await settle(); await snap(tv, `${tag}-between-tv`);
        check(`after turn ${number}: the TV says the same player goes again`, game.turn.wearer === game.headsetId && /Glasses goes again/.test(await text(tv, '.wg-tv-card h1') ?? ''), await text(tv, '.wg-tv-card'));
        for (const phone of phones) { await snap(phone.page, `${tag}-between-phone-${phone.name.toLowerCase()}`); check(`after turn ${number}: ${phone.name}’s phone is offered nothing to do with the glasses`, !await offered(phone.page), await offered(phone.page) ?? await text(phone.page, '.wg-phone-card h1')); }
        await ctx.hidden(headset, false); await ctx.skip(.4, { every: 1 }); await snap(headset, `${tag}-between-glasses`);
      }
    }
    check('one wearer: the glasses seat wore every turn, and the game ended after the turns the host chose', wearers.length === TURNS && wearers.every(id => id === game.headsetId) && report.turns.length === TURNS, { turns: report.turns.length });
    game = await until('the finale', value => value.turn.phase === 'finale', 60, 200); await settle(); await snap(tv, 'finale-tv'); await snap(headset, 'finale-glasses'); for (const phone of phones) { await snap(phone.page, `finale-phone-${phone.name.toLowerCase()}`); await layout(phone.page, `${phone.name}'s phone, finale (${COUNT} phones)`); } await sideways(phones[0], 'finale-phone');
    const rows = await tv.evaluate(() => document.querySelectorAll('.wg-tv-finale .wg-standings li').length), more = await text(tv, '.wg-tv-finale .wg-more');
    for (const phone of phones) check(`${phone.name} sees the standings at the final reveal`, await phone.page.locator('.wg-phone .wg-standings li').count() > 0);
    check('finale: everyone is in the standings, the wearer too, and the TV shows the top of the table on one screen', game.standings.length === COUNT + 1 && game.standings.some(row => row.wore && row.id === game.headsetId) && rows > 0 && rows <= 9 && (COUNT < 8 ? rows === COUNT + 1 : !!more) && await finaleFits(), { standings: game.standings.length, rows, more }); await layout(tv, `TV, finale (${COUNT} phones)`);
    if (SOCKETS) { report.numbers.socketPhones = { ...acts, share: acts.sent ? Math.round(acts.accepted / acts.sent * 100) / 100 : null }; check('socket phones: every one of them played, and most of what they tried was allowed', acts.accepted > SOCKETS && acts.accepted / acts.sent > .5, report.numbers.socketPhones); check('socket phones: every one stayed connected', bots.every(bot => bot.connected), bots.filter(bot => !bot.connected).map(bot => bot.name)); }
    check('results: the platform shows them on the TV and a phone', await toResults() && await has(phones[0].page, '.kp-round-results'), await text(tv, '.kp-round-results h1')); await snap(tv, 'results-tv'); await snap(phones[0].page, 'results-phone'); await snap(phones[1].page, 'results-phone-320'); if (COUNT < 8) check('results: the wearer has a row among the players', (await text(tv, '.kp-round-results') ?? '').includes('Glasses'), (await text(tv, '.kp-round-results') ?? '').slice(0, 200)); await layout(tv, `TV, results (${COUNT} phones)`); await layout(phones[1].page, `results on a 320 px phone (${COUNT} phones)`);
    had = false; await ctx.tap(tv, 'Play again'); await ctx.skip(1.5, { every: 1 }); check('play again: back in the lobby with the seats kept', await has(tv, '.pxr-lobby')); await snap(tv, 'again-tv-lobby'); await restart();
    game = await until('the second game', value => value.turn.phase === 'ready' && value.standings.every(row => !row.total), 180).catch(() => null);
    check('play again: a second game starts and the glasses seat still wears', !!game && game.turn.wearer === game.headsetId && game.turn.wearerName === 'Glasses' && game.turn.index === 0, game && game.turn);
    if (game) { await settle(); await snap(tv, 'again-tv-ready'); await snap(phones[0].page, 'again-phone-ready'); check('play again: no phone is offered the glasses', !await offered(phones[0].page) && !await offered(phones[1].page)); await begin({ tag: 'again', charm: 'wick' }); for (let i = 0; i < 3; i++) await hop(); await settle(); await snap(tv, 'again-tv-live'); }
  }
} catch (error) {
  failed = error; step('FAILED', String(error?.stack ?? error).split('\n').slice(0, 4).join(' | '));
  // What every screen showed when the run stopped.
  for (const [name, page] of [['tv', ctx.tv], ['glasses', ctx.headset], ...ctx.phones.map(phone => [phone.name.toLowerCase(), phone.page])]) await ctx.snap(page, `${out}/failed-${name}.png`).catch(() => {});
}
report.errors = ctx.errors(); report.passed = !failed && Object.values(report.checks).every(item => item.ok) && !Object.keys(report.errors).length; save();
step(report.passed ? 'PASSED' : 'NOT PASSED', { failed: Object.entries(report.checks).filter(([, item]) => !item.ok).map(([name]) => name), errors: report.errors });
for (const run of runs) run.close(); await ctx.close(); process.exit(report.passed ? 0 : 1);
