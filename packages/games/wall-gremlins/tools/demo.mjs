/**
 * The Wall Gremlins demo film: a first turn in a real room, from the lesson to the Great Door, with captions for someone
 * who has never seen the game. Three people (Sam wears the glasses; Bo and Kit are the gremlins whose phones are shown), the
 * stand-in headset moved like a person, every press made through the real controls. Nothing is staged in the rules, and
 * nothing is tied to one arrangement of the house: each beat reads the room and picks its own spots.
 *
 *   npm run build:isolated -- wall-gremlins
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/wall-gremlins/tools/demo.mjs \
 *     [--build wall-gremlins] [--port 4412] [--fps 30] [--out output/xr-prototypes/wall-gremlins/demo.mp4] [--house moonwick] [--stop <beat>] [--dry] [--keep-frames]
 *
 * --fps 10 is a quick draft of the same film; --stop ends it after the named beat (lesson, trap, bonk, lever, thief, dark,
 * door). --dry plays it without filming and keeps a picture of the TV and the glasses for every second in <out>.dry/.
 */
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buttonAt, createHead, readHouse, readView, runTo, spotFor, targetOf } from './driver.mjs';
import { openStage } from './stage.mjs';

const { values: args } = parseArgs({ options: { house: { type: 'string', default: 'moonwick' }, build: { type: 'string', default: 'wall-gremlins' }, port: { type: 'string', default: '4412' }, fps: { type: 'string', default: '30' }, out: { type: 'string' }, stop: { type: 'string' }, dry: { type: 'boolean', default: false }, 'keep-frames': { type: 'boolean', default: false } } });
const out = resolve(args.out ?? 'output/xr-prototypes/wall-gremlins/demo.mp4'), film = `${out}.frames`, fps = Number(args.fps), dt = 1 / fps, dry = args.dry;
/** The eight frames kept as stills. */
const STILLS = ['lesson', 'trap', 'flinch', 'bonk', 'lever', 'thief', 'door', 'next'];
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
const ctx = await openStage({
  build: args.build, port: args.port, people: ['Sam', 'Bo', 'Kit'], shown: ['Bo', 'Kit'], fps, film: dry ? null : film,
  async lobby({ tv, headset, phones, click, readyPhone }) {
    if (args.house === 'tour') return;
    await click(tv, 'Settings'); await click(tv, 'Game rules');
    await tv.getByRole('combobox', { name: 'House', exact: true }).selectOption(args.house);
    await click(tv, 'Apply settings');
    await headset.getByRole('button', { name: 'Ready', exact: true }).click();
    for (const phone of phones) await readyPhone(phone.page);
  },
});
let failed = null;
try {
  const { tv, headset } = ctx, bo = ctx.named('Bo'), kit = ctx.named('Kit'), head = createHead(headset), view = () => readView(tv);
  // Several people act at once, so the film is directed in frames: every actor does a little and waits for the next frame.
  let live = 0, parked = [], wake = null, together = false;
  const check = () => { if (wake && parked.length >= live) { const go = wake; wake = null; go(); } };
  const look = async (name, panes) => { for (const [pane, page] of panes) await ctx.snap(page, `${out}.dry/${name}-${pane}.png`); };
  const one = async () => { await head.tick(dt); await ctx.frame(); if (dry && ctx.frames && ctx.frames % fps === 0) await look(`t${String(ctx.frames / fps).padStart(3, '0')}`, [['tv', tv], ['glasses', headset]]); };
  const mark = async name => { if (STILLS.includes(name)) ctx.mark(name); log(`mark: ${name} at ${ctx.filmSeconds.toFixed(1)} s`); if (dry) await look(`mark-${name}`, [['bo', bo], ['kit', kit]]); };
  const frame = () => together ? new Promise(done => { parked.push(done); check(); }) : one();
  const wait = async seconds => { for (let i = 0; i < Math.round(seconds * fps); i++) await frame(); };
  const until = async (test, seconds = 12) => { for (let i = 0; i < seconds * fps; i++) { const value = await test(); if (value) return value; await frame(); } return null; };
  const all = async (...actors) => {
    together = true; live = actors.length; const running = actors.map(actor => actor().finally(() => { live--; check(); }));
    while (live) { await new Promise(go => { wake = go; check(); }); if (!live) break; await one(); for (const done of parked.splice(0)) done(); }
    together = false; await Promise.all(running);
  };
  const beat = name => { log(`beat: ${name} at ${ctx.filmSeconds.toFixed(1)} s`); };
  const stopAt = name => { if (args.stop === name) throw Object.assign(new Error('stop'), { stop: true }); };

  await ctx.tap(tv, 'Start game');
  await ctx.skip(60, { every: 1, test: async () => ['handoff', 'ready'].includes((await view())?.turn.phase) });
  // Sam is the one in the glasses in this film: anybody dealt in ahead of Sam passes them on, as a person may.
  for (let i = 0; i < 3 && (await view()).turn.wearerName !== 'Sam'; i++) { const name = (await view()).turn.wearerName; log(`${name} passes the glasses on`); await ctx.tap(ctx.named(name), 'Pass the glasses on'); await ctx.skip(2.5, { every: 1 }); }
  await ctx.skip(30, { every: 1, test: async () => { const game = await view(); return game.turn.phase === 'ready' && !!game.lesson; } });
  if ((await view()).turn.wearerName !== 'Sam' || !(await view()).lesson) throw new Error('Sam never got the glasses and a lesson.');
  await ctx.skip(1.5, { every: 1 }); await head.sync(); const house = await readHouse(tv);
  const spot = (node, up = 1.05) => ({ x: house.nodes[node].x, y: house.nodes[node].y + up, z: house.nodes[node].z });
  const peek = (fn, arg) => tv.evaluate(fn, arg), here = async () => (await view()).wearer.node;
  /** Look at a wisp, hold still a moment as a person does, pinch; resolves once the wearer has landed there. */
  const blink = async (node, { settle = .16, after = .3 } = {}) => {
    await until(async () => { const game = await view(); return ctx.now() >= Math.max(game.wearer.hopReadyAt, game.wearer.tiedUntil); }, 5);
    for (let attempt = 0; attempt < 3; attempt++) {
      await head.toward(spot(node), .17); await until(async () => head.off < .05, 1.5); await wait(settle);
      await ctx.standIn('tap');
      if (await until(async () => await here() === node, .9)) { await wait(after); return true; }
    }
    log(`could not blink to ${node}; at ${await here()}`); return false;
  };
  /** The wearer's next blink toward what they need (a cog, then the Great Door): the farthest wisp along the way. */
  const onward = () => peek(() => { const at = window.__wallGremlins, game = at.view, from = game.wearer.node, goal = game.cogs.length ? [...game.cogs].sort((a, b) => at.route(from, a).length - at.route(from, b).length)[0] : at.house.exit, path = at.route(from, goal), reach = at.hops(from); return !path || path.length < 2 ? null : path[2] !== undefined && reach.includes(path[2]) ? path[2] : path[1]; });
  /** Keep walking until `done` says so (it is given the view after each blink), at most `max` blinks. */
  const walk = async (done, max = 14, options = { after: .2 }) => { for (let i = 0; i < max; i++) { const game = await view(); if (game.turn.phase !== 'live' || game.openAt || done(game)) return true; const next = await onward(); if (next === null || !await blink(next, options)) return false; } return done(await view()); };
  /** A finger drags a trap from the tray onto a ring in the vent view. */
  const drag = async (phone, kind, node, seconds = 1) => {
    const from = await ctx.rect(phone, { selector: `.wg-token[data-kind=${kind}]` }), to = await ctx.rect(phone, { selector: `.wg-rings [data-node="${node}"]` }); if (!from || !to) { log(`no drag: ${kind} to ${node}`); return false; }
    await phone.mouse.move(from.x, from.y); await phone.mouse.down(); await wait(.12); const steps = Math.max(2, Math.round(seconds * fps));
    for (let i = 1; i <= steps; i++) { const t = i / steps, eased = t * t * (3 - 2 * t); await phone.mouse.move(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased - Math.sin(t * Math.PI) * 26); await frame(); }
    await wait(.12); await phone.mouse.up(); return true;
  };
  const touch = async (phone, selector) => { const box = await ctx.rect(phone, { selector }); if (!box) { log(`nothing to tap: ${selector}`); return false; } await phone.mouse.click(box.x, box.y); return true; };
  const press = (phone, kind) => touch(phone, `.wg-pull[data-kind=${kind}]`);
  const gremlin = async name => (await view()).gremlins.find(item => item.name === name);
  const arrived = name => until(async () => ctx.now() >= (await gremlin(name)).arriveAt, 9);
  /** Send a gremlin to the best of some vents (the first it is not already at), and wait for it to get there. */
  const send = async (phone, name, vents) => { const me = await gremlin(name); if (!vents.length) return false; if (!vents.includes(me.vent)) { await runTo(phone, house, vents[0]); await wait(.3); } await arrived(name); return true; };
  const ventsIn = room => house.vents.map((vent, index) => ({ vent, index })).filter(item => item.vent.room === room).map(item => item.index);
  const ventPoint = index => { const vent = house.vents[index]; return { x: vent.x + vent.nx * .1, y: vent.y, z: vent.z + vent.nz * .1 }; };

  // ── The room, before anyone is in the house ──
  await ctx.roll(); beat('lesson');
  ctx.caption(`One player explores ${house.name} in the glasses. Everyone else plays a gremlin in the walls from their phone.`);
  await wait(2); head.glance(.55, .05, .8); await wait(2.3); head.glance(-1, -.02, 1); await wait(2.5);
  ctx.caption('Sam follows the arrow to a glowing wisp. Pinch thumb to index finger to blink there.');
  const first = (await peek(() => { const at = window.__wallGremlins, node = at.view.wearer.node; return at.hops(node).filter(item => at.house.nodes[item].room === at.house.nodes[node].room); }))[0];
  await wait(.8); await blink(first, { settle: .5, after: 1.4 }); await until(async () => (await view()).lesson?.step >= 1, 4);
  ctx.caption('Aim at the straw gremlin and pinch to send the glove flying out on its spring.');
  await head.toward(await targetOf(tv, { lesson: true }), .35); await until(async () => head.off < .05, 2); await wait(1.3); await ctx.standIn('tap'); await until(async () => (await view()).lesson?.step >= 2, 4); await wait(.5); await mark('lesson'); await wait(1.2);
  ctx.caption('Look at the cog. The lantern reveals crooked teeth and a bite out of the rim. Pinch to pop the fake!');
  for (let i = 0; i < 6 && (await view()).lesson?.step === 2; i++) {
    const game = await view(), fake = await targetOf(tv, { trap: game.lesson.trap });
    if (fake) { await head.toward(fake, .35); await until(async () => head.off < .05, 2); await wait(2); await ctx.standIn('tap'); await wait(1.2); }
  }
  await until(async () => (await view()).lesson?.step >= 3, 3);
  ctx.caption('Sam picks a charm for this turn. Long Wick lets the lantern see further.');
  for (let i = 0; i < 4 && (await view()).turn.phase !== 'live'; i++) { await wait(i ? .8 : 1.6); const at = await buttonAt(headset, 'wick'); if (!at) continue; await head.toward(at, .3); await until(async () => head.off < .04, 1.5); await wait(.7); await ctx.standIn('tap'); await until(async () => (await view()).turn.phase === 'live', 1.2); }
  if ((await view()).turn.phase !== 'live') throw new Error('The charm was never pinched.');
  stopAt('lesson');

  // ── In: a boo trap on the way to the first cog ──
  beat('trap');
  ctx.caption('In! Three cogs wake the Great Door. In the walls, Bo looks down from a vent and leaves a boo trap at Sam’s next landing spot.');
  const way = await peek(() => { const at = window.__wallGremlins, game = at.view, from = game.wearer.node, goal = [...game.cogs].sort((a, b) => at.route(from, a).length - at.route(from, b).length)[0]; return at.route(from, goal); });
  // The trap goes in a room Sam will cross that a vent looks into: two blinks ahead or more, so there is time to see it placed.
  const rooms = [...new Set(way.slice(2).map(node => house.nodes[node].room))].filter(room => ventsIn(room).length), trapRoom = rooms[0] ?? house.nodes[way.at(-1)].room;
  let trapNode = null;
  await all(
    async () => { await wait(.8); head.glance(.7, .08, .55); await wait(1.8); head.glance(-1.2, .1, .7); await wait(2); head.glance(.5, -.12, .5); await wait(1.6); },
    async () => { await wait(.6); await send(bo, 'Bo', ventsIn(trapRoom)); await wait(.5); trapNode = await spotFor(tv, 'Bo'); if (trapNode !== null && !await touch(bo, `.wg-rings [data-node="${trapNode}"]:enabled`)) await drag(bo, 'boo', trapNode); },
    async () => { await wait(1.2); await send(kit, 'Kit', ventsIn(house.nodes[way[Math.min(1, way.length - 1)]].room)); },
  );
  await wait(.6); await mark('trap'); await wait(1.2);
  let sprung = null;
  for (let i = 0; i < 10 && !sprung; i++) { const next = await onward(); if (next === null) break; await head.toward(spot(next), .17); await until(async () => head.off < .05, 1.5); await wait(.16); await ctx.standIn('tap'); sprung = await until(async () => (await view()).sprung, .7); if ((await view()).wearer.cogs) break; }
  if (sprung) {
    ctx.caption('It springs! The TV replays Sam’s flinch and puts a number on it. A tenth of the flinch is Bo’s.');
    await wait(.22); head.startle(.8); const prop = house.props[sprung.node]; if (prop) await head.toward({ x: prop[0], y: house.nodes[sprung.node].y + 1.6, z: prop[1] }, .16); await wait(1.3); await mark('flinch'); await wait(4.6);
  } else log('the trap did not spring');
  stopAt('trap');

  // ── A gremlin leans out, and gets the glove ──
  beat('bonk');
  await all(
    async () => { await wait(.4); head.glance(.5, .05, .5); await wait(1.4); },
    async () => { const room = house.nodes[await here()].room; await send(kit, 'Kit', ventsIn(room)); const at = await spotFor(tv, 'Kit', { avoidCogs: true }); if (at !== null) await drag(kit, 'goo', at, .9); },
  );
  ctx.caption('Every trick makes a gremlin lean out of its vent. Sam spots Kit leaving goo and pinches. Bonk! Kit’s phone sees stars.');
  for (let i = 0; i < 3; i++) { const at = await targetOf(tv, { gremlin: 'Kit' }); if (!at) break; await head.toward(at, .3); await until(async () => head.off < .05, 1.5); await wait(.5); await ctx.standIn('tap'); if (await until(async () => (await gremlin('Kit')).dazedUntil > ctx.now(), 1)) break; }
  await wait(.5); await mark('bonk'); await wait(3);
  await walk(game => game.wearer.cogs >= 1);
  stopAt('bonk');

  // ── The house moves ──
  beat('lever');
  {
    const game = await view(), room = house.nodes[game.wearer.node].room, ahead = (await peek(() => { const at = window.__wallGremlins, v = at.view, from = v.wearer.node, goal = v.cogs.length ? [...v.cogs].sort((a, b) => at.route(from, a).length - at.route(from, b).length)[0] : at.house.exit; return at.route(from, goal); })).map(node => house.nodes[node].room);
    const levers = house.vents.map((vent, index) => ({ vent, index })).filter(item => item.vent.machine >= 0).sort((a, b) => (a.vent.room === room ? -2 : ahead.includes(a.vent.room) ? -1 : 0) - (b.vent.room === room ? -2 : ahead.includes(b.vent.room) ? -1 : 0));
    ctx.caption('Bo pulls a lever. The gremlins can change the route through the house, but they must leave Sam a way out.');
    for (const { vent, index } of levers.slice(0, 3)) {
      const machine = house.machines[vent.machine], before = JSON.stringify(game.machines);
      await all(async () => { await send(bo, 'Bo', [index]); }, async () => { await wait(.5); const next = await onward(); await head.toward(vent.room === room && machine?.at ? { x: machine.at[0], y: house.nodes[game.wearer.node].y + 1.4, z: machine.at[1] } : spot(next ?? game.wearer.node), .45); });
      await until(async () => (await gremlin('Bo')).energy >= 40, 8); await wait(.4); await press(bo, 'lever');
      if (await until(async () => JSON.stringify((await view()).machines) !== before, 1.5)) break; log(`the lever at vent ${index} did nothing`);
    }
    await wait(2); await mark('lever'); await wait(2.6);
  }
  stopAt('lever');

  // ── A paw in the pocket ──
  beat('thief');
  {
    const close = await peek(() => { const at = window.__wallGremlins, game = at.view, spot = game.wearer.node; return at.house.vents.map((vent, index) => ({ index, node: vent.node })).filter(item => item.node === spot || at.house.nextTo(item.node, game.machines).includes(spot)).map(item => item.index); });
    await all(async () => { head.glance(-.6, .05, .6); await wait(1.5); head.glance(.9, 0, .6); await wait(1.2); }, async () => { await send(kit, 'Kit', close); await until(async () => { const me = await gremlin('Kit'); return me.energy >= 40 && me.dazedUntil < ctx.now(); }, 10); });
    await press(kit, 'snatch'); const grab = await until(async () => (await view()).grab, 1.2);
    if (grab) {
      ctx.caption('A paw in Sam’s pocket! Look at the thief inside two seconds, or a cog goes back into the house.');
      await wait(.7); await head.toward(ventPoint(grab.vent), .22); await until(async () => !(await view()).grab, 2.4); await wait(.4); await mark('thief'); await wait(3);
    } else log('no snatch: Kit was not close enough or had no energy');
  }
  stopAt('thief');

  // ── Lights out on the way to the last cog ──
  beat('dark');
  await walk(game => game.wearer.cogs >= 2);
  if (await press(bo, 'dark') && await until(async () => (await view()).darkUntil > ctx.now(), 1)) { ctx.caption('Lights out! The lantern, wisps and cogs still glow. A scare in the dark pays half as much again.'); head.glance(.6, .05, .7); await wait(1.6); head.glance(-.9, 0, .7); await wait(1.4); }
  await walk(game => game.wearer.cogs >= 3);
  stopAt('dark');

  // ── The house wakes, and out ──
  beat('door');
  ctx.caption('Three cogs! The house wakes, the Great Door unlocks and the gremlins wind up faster. Run for it.');
  await wait(2); await walk(game => !!game.openAt, 16);
  const done = await until(async () => { const game = await view(); return game.openAt || game.turn.phase !== 'live' ? game : null; }, 4);
  ctx.caption(done?.openAt ? 'Out, with time to spare! Sam scores for the escape. Bo and Kit score for every trick that worked.' : 'Time! The door stays shut. Sam scores for the cogs. Bo and Kit score for mischief.');
  await until(async () => (await view()).turn.phase === 'recap', 6); await wait(1.8); await mark('door'); await wait(4.6);
  const after = await until(async () => { const game = await view(); return ['handoff', 'ready', 'finale'].includes(game.turn.phase) ? game : null; }, 10);
  ctx.caption(after?.turn.phase === 'finale' ? 'The evening ends with scores and awards for the biggest jump and the lightest fingers.' : `Pass the glasses and switch sides. Next up in ${(await readHouse(tv)).name}, Sam gets to play a gremlin.`);
  await wait(1.6); head.glance(.7, .05, .9); await wait(1.6); await mark('next'); head.glance(-1.3, 0, 1.1); await wait(2.4); head.glance(.6, -.05, .9); await wait(1.8);
} catch (error) { if (!error.stop) { failed = error; console.error('The film failed:', error); } }
try {
  log(`film: ${ctx.filmSeconds.toFixed(1)} s`, JSON.stringify(ctx.errors()));
  if (ctx.frames > 0 && !dry) await ctx.cut({ out, title: 'Wall Gremlins', subtitle: 'A first turn in a real room · scripted players · stand-in headset · software rendering', labels: { tv: 'The TV follows Sam and reveals the rooms from above' }, shots: failed || args.stop || fps < 18 ? null : resolve(out, '../shots') });
} catch (error) { failed = error; console.error(error); }
await ctx.close(); if (!args['keep-frames'] && !failed) rmSync(film, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
