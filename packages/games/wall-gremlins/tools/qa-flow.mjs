/**
 * Wall Gremlins end to end in a real room: a TV, a stand-in headset and phones, on the stepped stage (see stage.mjs for why
 * the clock is stepped on this box). Join → mark the glasses → change a rule through the real dialog → start → every person
 * takes a turn in rotation → the finale → the platform's results → play again. Screenshots and report.json go to --out.
 *
 *   npm run build:isolated -- wall-gremlins
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/wall-gremlins/tools/qa-flow.mjs \
 *     [--build wall-gremlins] [--phones 2] [--port 4413] [--out output/xr-prototypes/wall-gremlins/qa-2-phones]
 *
 * --phones 2  the first turn is a tour of every kind of mischief, played from a gremlin's phone and walked into on purpose;
 *             the second runs out of time.
 * --phones 0  one person alone with computer gremlins; "Play again" is pressed from inside the glasses.
 * --gentle    with --phones 0: the other way to play, set through the rules dialog. Jump scares off, a short glide instead
 *             of a blink, and the cutaway hidden on the TV (the setting for see-through glasses).
 * --phones 8  the biggest room: eight people each take a turn; seven gremlin phones (portrait, small, sideways) act at once.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { unpackPose } from '../../../party-xr/src/pose.ts';
import { EXIT, NODES, VENTS, machineAt, route, sees } from '../src/house.ts';
import { hopTo, pinchAt, readView, targetOf } from './driver.mjs';
import { openStage } from './stage.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string', default: 'wall-gremlins' }, port: { type: 'string', default: '4413' }, phones: { type: 'string', default: '2' }, out: { type: 'string' }, gentle: { type: 'boolean', default: false } } });
const count = Number(args.phones), people = ['Sam', 'Bo', 'Kit', 'Ada', 'Lev', 'Mio', 'Noa', 'Zed'].slice(0, count), out = resolve(args.out ?? `output/xr-prototypes/wall-gremlins/qa-${count ? `${count}-phones` : args.gentle ? 'solo-gentle' : 'solo'}`);
mkdirSync(out, { recursive: true });
const report = { phones: count, steps: [], checks: {}, errors: {} }, t0 = Date.now();
const step = (name, detail) => { report.steps.push({ at: Math.round((Date.now() - t0) / 100) / 10, name, ...(detail === undefined ? {} : { detail }) }); console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(7), name, detail === undefined ? '' : JSON.stringify(detail)); };
const check = (name, ok, detail) => { report.checks[name] = { ok: !!ok, ...(detail === undefined ? {} : { detail }) }; step(`${ok ? 'ok' : 'FAILED'}: ${name}`, detail); return !!ok; };
// A tall phone, a small one, one held sideways, then ordinary ones.
const sizes = [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 844, height: 390 }], seconds = count === 2 ? 180 : 60;
const ctx = await openStage({
  build: args.build, port: args.port, people, phoneSize: index => sizes[index] ?? { width: 360, height: 740 },
  // Real time, in the lobby: the host shortens or lengthens the turn through the real rules dialog; everyone readies up again.
  async lobby({ tv, headset, phones, click, readyPhone }) {
    check('lobby: the glasses seat is marked and everyone is ready', await tv.getByText('Everyone is ready').count() > 0);
    await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption(String(seconds)); if (args.gentle) { await tv.getByRole('switch', { name: /^Jump scares/ }).click(); await tv.getByLabel('How the wearer moves').selectOption('glide'); await tv.getByRole('switch', { name: /^Cutaway/ }).click(); } await tv.screenshot({ path: `${out}/00-tv-settings.png` }); await click(tv, 'Apply settings');
    await headset.getByRole('button', { name: 'Ready', exact: true }).click(); for (const phone of phones) await readyPhone(phone.page);
    await tv.screenshot({ path: `${out}/01-tv-lobby.png` }); if (phones[0]) await phones[0].page.screenshot({ path: `${out}/02-phone-lobby.png` });
  },
});
let shots = 2, failed = null;
try {
  const { tv, headset, phones } = ctx, every = count > 3 ? 4 : 1;
  const snap = (page, name) => ctx.snap(page, `${out}/${String(++shots).padStart(2, '0')}-${name}.png`);
  // The room server ends a socket that misses its heartbeat in real time, which a loaded machine can cause. The TV rejoins
  // by itself, so a view that was there a moment ago is waited for, and the report says that it happened and what the TV showed.
  let had = false;
  const view = async () => {
    let value = await readView(tv);
    for (let i = 0; !value && had && i < 150; i++) { if (!i) { step('the TV had no game view for a moment', await tv.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 160))); await snap(tv, 'tv-lost-view'); } await ctx.skip(.2, { ms: 200, every: 1 }); value = await readView(tv); }
    had = !!value; return value;
  };
  const pause = (steps = 1) => ctx.skip(steps * .1, { every }), settle = () => ctx.skip(.3, { every: 1 });
  /** Step until `test(view)` is truthy; coarse steps when nothing needs looking at. */
  const until = async (label, test, max = 30, ms = 100) => { for (let i = 0; i < max * 1000 / ms; i++) { const value = await view(); if (value && test(value)) return value; await ctx.skip(ms / 1000, { ms, every: ms > 100 ? 6 : every }); } throw new Error(`Timed out waiting for ${label}`); };
  const now = () => tv.evaluate(() => Date.now()), text = (page, selector) => page.evaluate(wanted => document.querySelector(wanted)?.textContent ?? null, selector), has = (page, selector) => page.evaluate(wanted => !!document.querySelector(wanted), selector);
  const steps = { pause: () => pause(), steps: 3, settle: 1 };
  const mine = async phone => (await view()).gremlins.find(item => item.name === phone.name);
  const energy = async (phone, points) => { await until(`${points} energy`, value => value.gremlins.find(item => item.name === phone.name).energy >= points * 10, 60); await settle(); };
  /** A gremlin taps a vent on its plan and waits to get there. */
  const run = async (phone, vent) => {
    if ((await mine(phone)).vent === vent) return; const box = await ctx.rect(phone.page, { selector: '.wg-phone-plan' }), item = VENTS[vent], plan = await tv.evaluate(() => window.__wallGremlins.plan);
    await phone.page.mouse.click(box.left + (item.x - item.nx * .25 - plan.x0) / (plan.x1 - plan.x0) * box.width, box.top + (item.z - item.nz * .25 - plan.z0) / (plan.z1 - plan.z0) * box.height);
    await until(`${phone.name} at vent ${vent}`, value => value.gremlins.find(gremlin => gremlin.name === phone.name).vent === vent, 6); const arrive = (await mine(phone)).arriveAt;
    while (await now() < arrive + 200) await pause(); await settle();
  };
  const ventIn = room => VENTS.findIndex(vent => vent.room === room);
  /** Drag a trap from the tray onto a ring in the vent view, a step at a time. */
  const drag = async (phone, kind, node) => {
    const from = await ctx.rect(phone.page, { selector: `.wg-token[data-kind=${kind}]` }), to = await ctx.rect(phone.page, { selector: `.wg-rings [data-node="${node}"]` }); if (!from || !to) return false;
    await phone.page.mouse.move(from.x, from.y); await phone.page.mouse.down(); await pause();
    for (let i = 1; i <= 4; i++) { await phone.page.mouse.move(from.x + (to.x - from.x) * i / 4, from.y + (to.y - from.y) * i / 4); await pause(); }
    await phone.page.mouse.up(); await pause(3); return true;
  };
  /** One blink toward `goal` (the nearest cog, then the Great Door, by default). Null when there is nowhere to go. */
  const hop = async (goal = null, single = false) => {
    const game = await view(); if (game.turn.phase !== 'live' || game.openAt) return null;
    const here = game.wearer.node, target = goal ?? (game.cogs.length ? [...game.cogs].sort((a, b) => route(here, a, game.machines).length - route(here, b, game.machines).length)[0] : EXIT), path = route(here, target, game.machines); if (!path || path.length < 2) return null;
    const reach = await tv.evaluate(node => window.__wallGremlins.hops(node), here), next = !single && path[2] !== undefined && reach.includes(path[2]) ? path[2] : path[1];
    while (await now() < Math.max(game.wearer.hopReadyAt, game.wearer.tiedUntil)) await pause();
    await hopTo(headset, next, steps); await pause(2); return next;
  };
  const startle = async () => { const start = await headset.evaluate(() => ({ yaw: window.__partyXrStandIn.yaw, pitch: window.__partyXrStandIn.pitch })); for (const [tilt, back] of [[.3, .06], [.52, .1], [.4, .09], [.2, .05], [0, 0]]) { await headset.evaluate(([yaw, pitch, y, z]) => { window.__partyXrStandIn.look(yaw, pitch); window.__partyXrStandIn.lean(0, y, z); }, [start.yaw, start.pitch + tilt, 1.6 + back * .3, back]); await pause(); } };
  const eventsOf = async kind => (await view()).events.filter(event => event.kind === kind);

  await ctx.tap(tv, 'Start game'); step('started');
  /** The first turn with a person on a gremlin phone: every kind of mischief, placed through the phone and walked into. */
  async function tour(gremlin) {
    const page = gremlin.page; let game = await view();
    await snap(tv, 't1-tv-live'); await snap(headset, 't1-glasses-live'); await snap(page, 't1-gremlin-phone');
    check('gremlin phone: the vent camera drew the room', await page.evaluate(() => { const canvas = document.querySelector('.wg-vent canvas'); return !!canvas && canvas.width > 0 && !document.querySelector('.wg-vent-off'); }));
    check('gremlin phone: nothing spills off the screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, screen: innerWidth, tall: document.documentElement.scrollHeight, height: innerHeight })));
    // A boo trap, dragged onto a ring two blinks ahead; the wearer walks into it and jumps.
    let path = route(game.wearer.node, [...game.cogs].sort((a, b) => route(game.wearer.node, a, game.machines).length - route(game.wearer.node, b, game.machines).length)[0], game.machines), target = path[Math.min(2, path.length - 1)];
    await run(gremlin, ventIn(NODES[target].room)); await energy(gremlin, 3);
    check('boo trap: dragged from the tray onto a ring', await drag(gremlin, 'boo', target) && (await view()).traps.some(trap => trap.kind === 'boo' && trap.node === target), await text(page, '.wg-toast')); await snap(page, 't1-gremlin-trap-set');
    for (let i = 0; i < 4 && !(await view()).sprung; i++) await hop(target, true);
    game = await view(); check('boo trap: sprang as the wearer came close', !!game.sprung, game.sprung); await pause(2); await snap(headset, 't1-glasses-scare'); await snap(tv, 't1-tv-scare'); await startle();
    game = await until('the flinch score', value => value.flinch, 4); check('flinch meter: a jump scores, and pays the gremlin', game.flinch.score >= 30 && game.flinch.points > 0, game.flinch); await settle(); await snap(tv, 't1-tv-flinch');
    await ctx.skip(3.2, { every });
    // Goo, by tapping the token and then a ring; the wearer lands in it.
    game = await view(); path = route(game.wearer.node, game.cogs.length ? game.cogs[0] : EXIT, game.machines); target = path[Math.min(2, path.length - 1)];
    await run(gremlin, ventIn(NODES[target].room)); await energy(gremlin, 2);
    await ctx.tap(page, { selector: '.wg-token[data-kind=goo]' }); await pause(2); await ctx.tap(page, { selector: `.wg-rings [data-node="${target}"]` }); await pause(3);
    check('goo: placed with two taps', (await view()).traps.some(trap => trap.kind === 'goo' && trap.node === target), await text(page, '.wg-toast'));
    for (let i = 0; i < 5 && (await view()).wearer.node !== target; i++) await hop(target, true);
    check('goo: the wearer landed in it and is slowed', (await eventsOf('goo')).length > 0 && (await view()).wearer.gooUntil > await now()); await settle(); await snap(headset, 't1-glasses-goo');
    // A lever: the house changes and stays solvable.
    await energy(gremlin, 4); game = await view(); const before = JSON.stringify(game.machines);
    for (const vent of VENTS.map((_, index) => index).filter(index => machineAt(index)).sort((a, b) => Math.hypot(VENTS[a].x - NODES[game.wearer.node].x, VENTS[a].z - NODES[game.wearer.node].z) - Math.hypot(VENTS[b].x - NODES[game.wearer.node].x, VENTS[b].z - NODES[game.wearer.node].z))) {
      await run(gremlin, vent); await ctx.tap(page, { selector: '.wg-pull[data-kind=lever]' }); await pause(3); if (JSON.stringify((await view()).machines) !== before) break; step('lever refused', await text(page, '.wg-toast'));
    }
    game = await view(); check('lever: the house moved and every cog and the door can still be reached', JSON.stringify(game.machines) !== before && [...game.cogs, EXIT].every(goal => route(game.wearer.node, goal, game.machines)), { before, after: game.machines, says: await text(page, '.wg-toast') });
    await ctx.skip(.8, { every: 1 }); await snap(tv, 't1-tv-machine-moving'); await snap(page, 't1-gremlin-after-lever');
    // The glove: the gremlin comes to the wearer's room and gets bonked; its phone sees stars.
    game = await view(); const room = NODES[game.wearer.node].room, hide = VENTS.findIndex(vent => vent.room === room && sees(game.wearer.node, vent.node, game.machines));
    if (hide >= 0) {
      await run(gremlin, hide); await pinchAt(headset, await targetOf(tv, { gremlin: gremlin.name }), steps); await pause(2);
      const me = await mine(gremlin); check('glove: a bonked gremlin is dazed and its phone shows stars', me.dazedUntil > await now() && await has(page, '.wg-stars'), { dazedFor: me.dazedUntil - await now() }); await snap(page, 't1-gremlin-bonked'); await snap(headset, 't1-glasses-bonk');
      while (await now() < (await mine(gremlin)).dazedUntil + 300) await pause(3);
    } else check('glove: a bonked gremlin is dazed and its phone shows stars', false, 'no vent in sight to hide in');
    // A clatterbug, driven with the steering pad; the wearer flips it with the glove.
    await energy(gremlin, 5); game = await view();
    const far = VENTS.map((_, index) => index).filter(index => Math.hypot(NODES[VENTS[index].node].x - NODES[game.wearer.node].x, NODES[VENTS[index].node].z - NODES[game.wearer.node].z) > 3 && route(VENTS[index].node, game.wearer.node, game.machines)).sort((a, b) => route(VENTS[a].node, game.wearer.node, game.machines).length - route(VENTS[b].node, game.wearer.node, game.machines).length)[0];
    await run(gremlin, far); await ctx.tap(page, { selector: '.wg-pull[data-kind=bug]' }); await pause(4);
    const pad = await ctx.rect(page, { selector: '.kp-steer-pad' }), bug0 = (await view()).bugs[0];
    check('clatterbug: wound up, and the phone turns into a steering pad', !!pad && !!bug0, await text(page, '.wg-toast'));
    if (pad && bug0) {
      await page.mouse.move(pad.x, pad.y); await page.mouse.down(); await page.mouse.move(pad.x, pad.y - pad.height * .4); await pause(8); await snap(page, 't1-gremlin-driving'); await snap(tv, 't1-tv-bug');
      const bug1 = (await view()).bugs[0]; check('clatterbug: it drives where the thumb says', !!bug1 && Math.hypot(bug1.x - bug0.x, bug1.z - bug0.z) > .8, bug1 && { moved: Math.hypot(bug1.x - bug0.x, bug1.z - bug0.z) });
      await page.mouse.up(); const at = await targetOf(tv, { bug: true }); if (at) { await pinchAt(headset, at, steps); await pause(2); }
      const after = await view(); check('clatterbug: flipped by the glove, or it caught the wearer', after.events.some(event => event.kind === 'bonk' && event.hit === 'bug') || after.events.some(event => event.kind === 'caught'), after.events.slice(-3).map(event => `${event.kind}${event.hit ? `:${event.hit}` : ''}`));
      await until('the bug to wind down', value => !value.bugs.length, 16);
    }
    // Lights out.
    await energy(gremlin, 4); while (await now() < (await view()).darkReadyAt) await pause(3);
    await ctx.tap(page, { selector: '.wg-pull[data-kind=dark]' }); await pause(6); game = await view();
    check('lights out: the house goes dark', game.darkUntil > await now(), await text(page, '.wg-toast')); await snap(headset, 't1-glasses-dark'); await snap(tv, 't1-tv-dark');
  }
  /** One turn: who is up, the handoff screens, the turn itself, the recap. */
  async function turn(number, { play = 'escape', startFromPhone = false, shots: wanted = false } = {}) {
    let game = await until(`turn ${number} to be ready`, value => value.turn.id >= number && value.turn.phase === 'ready', 60);
    const wearer = phones.find(phone => phone.name === game.turn.wearerName), gremlins = phones.filter(phone => phone !== wearer); step(`turn ${number}: the glasses go to`, game.turn.wearerName); await settle();
    if (wanted) { await snap(tv, `t${number}-tv-ready`); await snap(headset, `t${number}-glasses-ready`); if (wearer) await snap(wearer.page, `t${number}-phone-you-are-up`); if (gremlins[0]) await snap(gremlins[0].page, `t${number}-phone-gremlin-waiting`); }
    if (startFromPhone && wearer) { await ctx.tap(wearer.page, 'Start my turn'); step(`turn ${number}: started from the wearer's phone`); } else await ctx.standIn('tap');
    await until('the turn to go live', value => value.turn.id === number && value.turn.phase === 'live', 10); await ctx.skip(1, { every: 1 });
    if (play === 'tour') await tour(gremlins[0]);
    else if (gremlins.length) {
      // Everyone on a phone does something at once: a trap in the room behind their vent.
      for (const [index, gremlin] of gremlins.entries()) { const me = await mine(gremlin), game = await view(), room = VENTS[me.vent].room, spot = NODES.map((_, node) => node).find(node => NODES[node].room === room && node !== game.wearer.node && node !== EXIT && !game.traps.some(trap => trap.node === node)); if (spot === undefined) continue; if (index % 2) await drag(gremlin, 'goo', spot); else { await ctx.tap(gremlin.page, { selector: '.wg-token[data-kind=goo]' }); await pause(2); await ctx.tap(gremlin.page, { selector: `.wg-rings [data-node="${spot}"]` }); await pause(2); } }
      game = await view(); check(`turn ${number}: every gremlin phone set a trap`, gremlins.every(gremlin => game.traps.some(trap => trap.by === game.gremlins.find(item => item.name === gremlin.name)?.id)), { traps: game.traps.length, gremlins: gremlins.length });
      if (wanted) { await snap(tv, `t${number}-tv-live`); for (const gremlin of gremlins.slice(0, 3)) await snap(gremlin.page, `t${number}-phone-${gremlin.name.toLowerCase()}`); }
    }
    if (play === 'timeout') { for (let i = 0; i < 3; i++) await hop(); await until('time to run out', value => value.turn.phase !== 'live', seconds + 20, 200); }
    else for (let i = 0; i < 90 && (await view()).turn.phase === 'live'; i++) if (await hop() === null) await pause(3);
    game = await until('the recap', value => value.turn.phase === 'recap' || value.turn.phase === 'finale', 30);
    if (game.recap) { check(`turn ${number}: ${play === 'timeout' ? 'time ran out' : 'the wearer got out'}`, game.recap.escaped === (play !== 'timeout'), game.recap); await settle(); if (wanted) { await snap(tv, `t${number}-tv-recap`); if (gremlins[0]) await snap(gremlins[0].page, `t${number}-phone-recap`); } }
    return game.recap;
  }

  /** Is the finale card inside the TV's frame? `rows` first pads its list to that many (copies of the last row), to try the biggest room's list in a smaller room. */
  const finaleFits = (rows = 0) => tv.evaluate(wanted => { const card = document.querySelector('.wg-tv-finale'), frame = document.querySelector('.wg-tv'), list = card?.querySelector('ol'); if (!list || !frame) return false; while (list.children.length < wanted) list.append(Object.assign(list.lastElementChild.cloneNode(true), { className: 'qa-pad' })); const a = card.getBoundingClientRect(), b = frame.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 && card.scrollHeight <= card.clientHeight + 1; }, rows);
  const asEight = async name => { check(`${name}: the TV would fit eight people on one screen too`, await finaleFits(8)); await snap(tv, `${name}-tv-as-eight`); await tv.evaluate(() => document.querySelectorAll('.qa-pad').forEach(item => item.remove())); };
  if (!count) {
    // Alone: computer gremlins fill the walls, and the evening is one turn.
    let game = await until('the solo turn to be ready', value => value.turn.phase === 'ready', 60); check('solo: computer gremlins joined', game.gremlins.length >= 2 && game.gremlins.every(gremlin => gremlin.bot), game.gremlins.map(gremlin => gremlin.name)); await settle(); await snap(tv, 'solo-tv-ready'); await snap(headset, 'solo-glasses-ready');
    await ctx.standIn('tap'); game = await until('live', value => value.turn.phase === 'live', 10);
    if (args.gentle) {
      check('gentle: the rules from the dialog are in force', !game.settings.scares && game.settings.comfort === 'glide' && !game.settings.tvMap, game.settings); check('gentle: the TV hides the cutaway', await has(tv, '.wg-tv[data-map="false"]') && !await has(tv, '.wg-cut'));
      // One hop watched closely: a glide carries the head between the two spots (a blink would simply be there). Metres from the spot hopped to, every 50 ms.
      const from = game.wearer.node, to = (await tv.evaluate(node => window.__wallGremlins.hops(node), from))[0], far = Math.hypot(NODES[from].x - NODES[to].x, NODES[from].z - NODES[to].z), track = [];
      await hopTo(headset, to, { ...steps, settle: 0 }); for (let i = 0; i < 10; i++) { await ctx.skip(.05, { ms: 50, every: 1 }); const now = await view(), head = now.pose && now.wearer.node === to && unpackPose(now.pose).head.p; if (head) track.push(Math.round(Math.hypot(head[0] - NODES[to].x, head[2] - NODES[to].z) * 100) / 100); }
      check('gentle: a hop glides', track.some(metres => metres > .4 && metres < far - .4) && track.at(-1) < .4, { hop: Math.round(far * 100) / 100, track });
    }
    const seen = new Set(); let bonked = false;
    for (let i = 0; i < 120 && (await view()).turn.phase === 'live'; i++) {
      game = await view(); for (const event of game.events) seen.add(event.kind === 'placed' ? `placed ${event.play}` : event.kind);
      if (game.sprung && !seen.has('startled')) { seen.add('startled'); await snap(headset, 'solo-glasses-scare'); await snap(tv, 'solo-tv-scare'); await startle(); continue; }
      // Bonk a computer gremlin the moment one peeks in sight.
      const peeker = !bonked && game.gremlins.find(gremlin => gremlin.peekUntil > 0 && sees(game.wearer.node, VENTS[gremlin.vent].node, game.machines));
      if (peeker && await now() < peeker.peekUntil) { await pinchAt(headset, await targetOf(tv, { gremlin: peeker.name }), steps); await pause(2); bonked = (await view()).events.some(event => event.kind === 'bonk' && event.hit === 'gremlin'); if (bonked) await snap(headset, 'solo-glasses-bonk'); continue; }
      if (i === 6) { await snap(tv, 'solo-tv-live'); await snap(headset, 'solo-glasses-live'); }
      if (await hop() === null) await pause(3);
    }
    game = await until('the solo recap', value => value.turn.phase === 'recap' || value.turn.phase === 'finale', 30); for (const event of game.events) seen.add(event.kind === 'placed' ? `placed ${event.play}` : event.kind);
    check('solo: the computer gremlins made mischief', [...seen].some(kind => kind.startsWith('placed')), [...seen]); check('solo: the wearer got out', game.recap?.escaped ?? game.standings[0]?.escapeMs !== null, game.recap ?? game.standings[0]); if (args.gentle) check('gentle: nothing jumped out and no flinch was scored', !['sprung', 'flinch', 'placed boo'].some(kind => seen.has(kind)), [...seen]); report.seen = { solo: [...seen], bonked };
    game = await until('the finale', value => value.turn.phase === 'finale', 20); await settle(); await snap(tv, 'solo-tv-finale'); await snap(headset, 'solo-glasses-finale'); check('solo: the finale fits the TV', await finaleFits()); await asEight('solo');
    // "Play again" is a button in the house, below the scores: look at it and pinch.
    const turnId = game.turn.id, yaw = await headset.evaluate(() => window.__partyXrStandIn.yaw);
    for (const pitch of [-.3, -.26, -.34, -.22, -.38, -.18]) { await headset.evaluate(([turn, tilt]) => { window.__partyXrStandIn.aim(null); window.__partyXrStandIn.look(turn, tilt); }, [yaw, pitch]); await pause(4); await ctx.standIn('tap'); await pause(4); if ((await view()).turn.id !== turnId) break; }
    game = await view(); check('solo: Play again, pressed inside the glasses, starts a new evening', game.turn.id !== turnId && game.turn.phase !== 'finale', { turn: game.turn.id, phase: game.turn.phase });
    await headset.evaluate(turn => window.__partyXrStandIn.look(turn, 0), yaw); game = await until('ready again', value => value.turn.phase === 'ready', 60); await ctx.standIn('tap'); await until('live again', value => value.turn.phase === 'live', 10); for (let i = 0; i < 2; i++) await hop(); await settle(); await snap(tv, 'solo-again-tv-live');
  } else {
    const layouts = [], wearers = [];
    for (let number = 1; number <= count; number++) {
      const game = await until(`turn ${number}`, value => value.turn.id >= number && ['handoff', 'ready'].includes(value.turn.phase), 60); layouts.push(JSON.stringify([game.cogs, game.machines])); wearers.push(game.turn.wearerName);
      await turn(number, { play: count === 2 ? (number === 1 ? 'tour' : 'timeout') : 'escape', startFromPhone: number === 1, shots: number <= 2 });
    }
    check('rotation: everyone wore the glasses once', new Set(wearers).size === count, wearers); check('each turn got a house of its own', new Set(layouts).size > 1, layouts.length);
    let game = await until('the finale', value => value.turn.phase === 'finale', 30); await settle();
    check('finale: everyone is in the standings', game.standings.length === count && await tv.evaluate(() => document.querySelectorAll('.wg-tv-finale .wg-standings li').length) === count, game.standings.map(row => `${row.name} ${row.total}`));
    check('finale: the TV fits it on one screen', await finaleFits());
    await snap(tv, 'finale-tv'); await snap(phones[0].page, 'finale-phone'); if (phones[1]) await snap(phones[1].page, 'finale-phone-small'); if (count < 8) await asEight('finale');
    // Left alone, the finale hands over to the platform's results; the host plays again from there.
    for (let i = 0; i < 400 && !await has(tv, '.kp-round-results'); i++) await ctx.skip(.2, { ms: 200, every: 6 }); await ctx.skip(1, { every: 1 });
    check('results: the platform shows them on the TV and a phone', await has(tv, '.kp-round-results .wg-results') && await has(phones[0].page, '.kp-round-results'), await text(tv, '.kp-round-results h1')); await snap(tv, 'results-tv'); await snap(phones[0].page, 'results-phone');
    const again = await ctx.rect(tv, 'Play again'), lowest = await tv.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.kp-round-results .wg-standings li')].map(row => row.getBoundingClientRect().bottom)));
    check('results: every row on the TV is clear of its buttons', !!again && lowest > 0 && lowest <= again.top + 1, { lowest: Math.round(lowest), buttons: again && Math.round(again.top) });
    had = false; await ctx.tap(tv, 'Play again'); await ctx.skip(1.5, { every: 1 });
    check('play again: back in the lobby with the seats kept', await has(tv, '.pxr-lobby'), await text(tv, '.kp-lobby-launch p')); await snap(tv, 'again-tv-lobby');
    if (await has(headset, '.pxr-lobby')) { for (const page of [headset, ...phones.map(phone => phone.page)]) { const ready = await ctx.rect(page, 'Ready') ?? await ctx.rect(page, 'I’m on a phone · Ready'); if (ready) await page.mouse.click(ready.x, ready.y); await ctx.skip(.2, { every: 1 }); } }
    await ctx.skip(1, { every: 1 }); if (await ctx.rect(tv, 'Start game')) await ctx.tap(tv, 'Start game');
    game = await until('the second evening', value => value.turn.phase === 'ready' && value.standings.every(row => !row.total), 90).catch(() => null);
    check('play again: a second evening starts', !!game, game ? { turn: game.turn.id, wearer: game.turn.wearerName } : await text(tv, '.kp-lobby-launch p')); if (game) { await ctx.standIn('tap'); await until('live', value => value.turn.phase === 'live', 10); for (let i = 0; i < 2; i++) await hop(); await settle(); await snap(tv, 'again-tv-live'); }
  }
} catch (error) { failed = error; step('FAILED', String(error?.stack ?? error).split('\n').slice(0, 4).join(' | ')); }
report.errors = ctx.errors(); report.passed = !failed && Object.values(report.checks).every(item => item.ok) && !Object.keys(report.errors).length;
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
step(report.passed ? 'PASSED' : 'NOT PASSED', { failed: Object.entries(report.checks).filter(([, item]) => !item.ok).map(([name]) => name), errors: report.errors });
await ctx.close(); process.exit(report.passed ? 0 : 1);
