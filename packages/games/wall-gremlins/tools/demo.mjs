/**
 * The Wall Gremlins demo film: one whole turn in a real room, with captions for someone who has never seen the game.
 * Three people (Sam wears the glasses first; Bo and Kit are the gremlins whose phones are shown), the fixed QA seed, the
 * stand-in headset moved like a person, every press made through the real controls. Nothing is staged in the rules.
 *
 *   npm run build:isolated -- wall-gremlins
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/wall-gremlins/tools/demo.mjs \
 *     [--build wall-gremlins] [--port 4412] [--fps 30] [--out output/xr-prototypes/wall-gremlins/demo.mp4] [--stop <beat>] [--dry] [--keep-frames]
 *
 * --fps 10 is a quick draft of the same film; --stop ends it after the named beat (foyer, scare, shutter, bug, trapdoor, dark,
 * fake, awake). --dry plays it without filming and keeps a picture of the TV and the glasses for every second in <out>.dry/.
 */
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createHead, readHouse, readView, runTo, steer, targetOf } from './driver.mjs';
import { openStage } from './stage.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string', default: 'wall-gremlins' }, port: { type: 'string', default: '4412' }, fps: { type: 'string', default: '30' }, out: { type: 'string' }, stop: { type: 'string' }, dry: { type: 'boolean', default: false }, 'keep-frames': { type: 'boolean', default: false } } });
const out = resolve(args.out ?? 'output/xr-prototypes/wall-gremlins/demo.mp4'), film = `${out}.frames`, fps = Number(args.fps), dt = 1 / fps, dry = args.dry;
/** The six frames kept as stills. */
const STILLS = ['house', 'scare', 'bonk', 'trapdoor', 'pounce', 'escape'];
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);
const ctx = await openStage({ build: args.build, port: args.port, people: ['Sam', 'Bo', 'Kit'], shown: ['Bo', 'Kit'], fps, film: dry ? null : film });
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
  await ctx.skip(60, { every: 1, test: async () => (await view())?.turn.phase === 'ready' });
  if ((await view())?.turn.phase !== 'ready') throw new Error('The turn never became ready.');
  await ctx.skip(1.5, { every: 1 }); await head.sync(); const house = await readHouse(tv);
  const spot = (node, up = 1.05) => ({ x: house.nodes[node].x, y: house.nodes[node].y + up, z: house.nodes[node].z });
  const here = async () => (await view()).wearer.node;
  /** Look at a wisp, hold still a moment as a person does, pinch; resolves once the wearer has landed there. */
  const blink = async (node, { settle = .16, after = .3 } = {}) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      await head.toward(spot(node), .17); await until(async () => head.off < .05, 1.5); await wait(settle);
      await ctx.standIn('tap');
      if (await until(async () => await here() === node, .9)) { await wait(after); return true; }
    }
    log(`could not blink to ${node}; at ${await here()}`); return false;
  };
  /** Blink along the shortest way to a spot, as far as each pinch reaches. */
  const walk = async (goal, options) => {
    for (let i = 0; i < 12; i++) {
      const at = await here(); if (at === goal) return true;
      const next = await tv.evaluate(([from, to]) => { const peek = window.__wallGremlins, path = peek.route(from, to), reach = peek.hops(from); return !path || path.length < 2 ? null : path[2] !== undefined && reach.includes(path[2]) ? path[2] : path[1]; }, [at, goal]);
      if (next === null || !await blink(next, next === goal ? options : { after: .2 })) break;
    }
    log(`could not walk to ${goal}; at ${await here()}`); return false;
  };
  /** A finger drags a trap from the tray onto a ring in the vent view. */
  const drag = async (phone, kind, node, seconds = 1) => {
    const from = await ctx.rect(phone, { selector: `.wg-token[data-kind=${kind}]` }), to = await ctx.rect(phone, { selector: `.wg-rings [data-node="${node}"]` }); if (!from || !to) { log(`no drag: ${kind} to ${node}`); return false; }
    await phone.mouse.move(from.x, from.y); await phone.mouse.down(); await wait(.12); const steps = Math.max(2, Math.round(seconds * fps));
    for (let i = 1; i <= steps; i++) { const t = i / steps, eased = t * t * (3 - 2 * t); await phone.mouse.move(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased - Math.sin(t * Math.PI) * 26); await frame(); }
    await wait(.12); await phone.mouse.up(); return true;
  };
  const press = async (phone, kind) => { const box = await ctx.rect(phone, { selector: `.wg-pull[data-kind=${kind}]` }); if (!box) { log(`no ${kind} button`); return false; } await phone.mouse.click(box.x, box.y); return true; };
  const gremlin = async name => (await view()).gremlins.find(item => item.name === name);
  const arrived = name => until(async () => { const me = await gremlin(name), now = await tv.evaluate(() => Date.now()); return now >= me.arriveAt; }, 9);

  // ── The house, before anyone is in it ──
  await ctx.roll(); beat('house');
  ctx.caption('Wall Gremlins. One of you wears the glasses and walks a crooked old house. Everyone else is a gremlin in its walls, on a phone.');
  await wait(1.6); head.glance(.22, .04, .6); await wait(1.9); await mark('house'); head.glance(-.4, 0, .7); await wait(1.9); head.glance(.18, -.04, .5); await wait(1.1);
  await ctx.standIn('tap'); await until(async () => (await view()).turn.phase === 'live', 4);

  // ── The foyer: looking about, while the gremlins get to work ──
  beat('foyer');
  ctx.caption('Sam is in the glasses. Find three cogs to wake the Great Door. Look at a wisp and pinch to blink there.');
  await all(
    async () => { await wait(1.3); head.glance(.75, .1, .55); await wait(2.1); head.glance(-1.35, .16, .7); await wait(2.3); await mark('foyer'); head.glance(.6, -.26, .55); await wait(2.4); },
    async () => { await wait(4.8); ctx.caption('Bo and Kit watch through the vents. Kit drags a boo trap into the boiler room, beside the first cog.'); await wait(.6); await drag(kit, 'boo', 22, 1.1); },
    async () => { await wait(6.6); await runTo(bo, house, 8); },
  );
  await blink(2); await wait(.5); stopAt('foyer');

  // ── The boo trap ──
  beat('scare');
  await head.toward(spot(20), .2); await wait(.7); await ctx.standIn('tap');
  const sprung = await until(async () => (await view()).sprung, 2.5);
  ctx.caption('It springs! The TV measures how hard Sam’s head flinched. The bigger the jump, the more Kit scores.');
  if (sprung) { await wait(.22); const prop = house.props[sprung.node]; head.startle(.75); await head.toward({ x: prop[0], y: house.nodes[sprung.node].y + 1.7, z: prop[1] }, .16); await wait(1.1); await mark('scare'); await wait(2.9); } else { log('the trap did not spring'); await wait(1); }
  await walk(22); await head.toward({ x: 13.1, y: .4, z: 16.75 }, .5); await wait(1.3); stopAt('scare');

  // ── The rotunda: the house moves, and a gremlin gets bonked ──
  beat('shutter');
  await all(async () => { await blink(19, { after: .2 }); await blink(15, { after: .2 }); ctx.caption('Gremlins can move the house itself. Bo turns the rotunda’s shutter: one door shuts, another opens.'); await blink(12, { after: .4 }); }, async () => { await wait(.4); await runTo(kit, house, 2); });
  await head.toward({ x: 18.3, y: 1.5, z: 6 }, .35); await wait(1.3); await press(bo, 'lever'); await wait(.4);
  await head.toward({ x: 16.4, y: 1.5, z: 8.2 }, .45); await wait(.8); await head.toward({ x: 14.4, y: 1.4, z: 9.3 }, .45); await wait(1.2); await mark('shutter'); await wait(1.1);
  ctx.caption('To play a trick a gremlin leans out of its vent. Bo leaves some goo; Sam spots it and pinches. Bonk! Bo’s phone sees stars.');
  // Bo is leaning out for a couple of seconds after the goo: Sam turns while the drag is still going.
  await all(async () => { await drag(bo, 'goo', 15, 1); }, async () => { await wait(.7); const boAt = await targetOf(tv, { gremlin: 'Bo' }); if (boAt) await head.toward(boAt, .3); });
  await until(async () => head.off < .05, 1.5); await wait(.7); await ctx.standIn('tap'); await wait(.9); await mark('bonk'); await wait(2.3);
  stopAt('shutter');

  // ── The gallery: a clatterbug, driven by thumb ──
  beat('bug');
  await blink(6, { after: .3 }); await arrived('Kit'); await head.toward({ x: 4.4, y: .9, z: 6.6 }, .4);
  ctx.caption('Kit winds up a clatterbug and steers it by thumb, down the gallery at Sam. Caught: laces tied!');
  await wait(.7); await press(kit, 'bug'); await until(async () => (await view()).bugs.length, 2); await wait(.4);
  // Kit's thumb: full ahead, leaning the stick toward the next corner on the way to Sam, the way a person corrects a toy car.
  const stick = await steer(kit, 0, -1), chase = () => tv.evaluate(() => {
    const peek = window.__wallGremlins, game = peek.view, bug = game.bugs[0]; if (!bug || game.wearer.tiedUntil) return null;
    const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), near = peek.nodes.reduce((best, node, index) => far(node, bug) < far(peek.nodes[best], bug) ? index : best, 0), path = peek.route(near, game.wearer.node) ?? [near], next = peek.nodes[path[1] ?? near];
    return { bug, to: far(bug, next) < far(peek.nodes[near], next) + .3 ? next : peek.nodes[near] };
  });
  await all(
    async () => { for (let i = 0; i < 9 * fps; i++) { const now = await chase(); if (!now) break; if (i % 3 === 0) await head.toward({ x: now.bug.x, y: now.bug.y + .3, z: now.bug.z }, .25, -.55); await frame(); } },
    async () => { for (let i = 0; i < 10 * fps; i++) { const now = await chase(); if (!now) break; const off = Math.atan2(-(now.to.x - now.bug.x), -(now.to.z - now.bug.z)) - now.bug.yaw, lean = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(off), Math.cos(off)) * 1.6)); await stick?.to(lean + .12 * Math.sin(i / fps * 5), -1); await frame(); } },
  );
  await stick?.release(); await mark('bug'); await wait(1.1); await head.toward(spot(4, 1.3), .7); await wait(2.2); stopAt('bug');

  // ── The floor drops ──
  beat('trapdoor');
  ctx.caption('The next cog is just across the gallery. So Kit pulls a lever, and the floor drops away.');
  await head.toward(spot(5, .8), .4); await wait(1.6); await press(kit, 'lever'); await wait(.5);
  await head.toward({ x: 8, y: -.6, z: 6.2 }, .5, -.75); await wait(1.9); await mark('trapdoor');
  ctx.caption('Nobody falls, and the server refuses any move that would seal Sam in. There is always another way round.');
  await wait(1.3); head.glance(0, .55, .6); await wait(1.2); stopAt('trapdoor');

  // ── The long way round, in the dark ──
  beat('dark');
  await blink(12, { after: .2 }); await blink(13, { after: .2 }); await blink(11, { after: .1 }); await head.toward(spot(10, 1.2), .45); await wait(.9); await press(bo, 'dark');
  ctx.caption('The other way: a secret passage behind the bookcase. Then Bo puts the lights out. Only Sam’s lantern shows the way.');
  await wait(1.1); await blink(9, { after: .4 }); head.glance(.5, .08, .6); await wait(1.2); await mark('dark'); await blink(8, { after: .6 });
  await all(async () => { head.glance(-.7, .1, .6); await wait(1.7); }, async () => { await runTo(bo, house, 14); });
  stopAt('dark');

  // ── The observatory: a fake, and the last cog ──
  beat('fake');
  ctx.caption('Two cogs. While Sam doubles back to the observatory, Bo plants a fake cog beside the last real one.');
  await all(
    async () => { for (const node of [9, 11, 13, 14]) await blink(node, { after: .2 }); await blink(16, { after: .5 }); },
    async () => { await arrived('Bo'); await wait(.3); await drag(bo, 'decoy', 18, 1.1); },
  );
  ctx.caption('Which is real? In lantern light a fake wobbles green. One pinch pops it.');
  await head.toward(spot(17, 1.25), .35); await wait(1.3);
  const fake = await targetOf(tv, { trap: 18 }); if (fake) { await head.toward(fake, .35); await until(async () => head.off < .05, 1.5); await wait(1.3); await mark('fake'); await wait(.4); await ctx.standIn('tap'); await wait(1.6); } else log('no fake cog to pop');
  stopAt('fake');

  // ── The last cog, and a pounce ──
  beat('awake');
  await blink(17, { after: .4 });
  ctx.caption('Three cogs! The house wakes and the Great Door unlocks. But Bo is waiting above the way out…');
  await head.toward({ x: 22.5, y: 3.4, z: 5 }, .5); await wait(1.7); await mark('observatory');
  await all(async () => { await blink(18, { after: .15 }); }, async () => { await runTo(kit, house, 12); });
  if (await press(bo, 'pounce')) { const pounce = await until(async () => { const scare = (await view()).sprung; return scare?.kind === 'pounce' && scare; }, 1.5); if (pounce) { await wait(.2); head.startle(.8); const at = house.vents[pounce.vent]; await head.toward({ x: at.x, y: at.y, z: at.z }, .16); await wait(.35); await mark('pounce'); await wait(3.1); } else log('no pounce'); }
  stopAt('awake');

  // ── Out ──
  beat('escape');
  await walk(25, { after: .2 });
  ctx.caption('Out, with time to spare! Sam scores for the escape, the gremlins for their mischief. Then the glasses go to the next person.');
  await head.toward({ x: 26.4, y: 1.6, z: 15.6 }, .4); await until(async () => (await view()).turn.phase !== 'live', 6); await wait(.6); await mark('escape');
  await until(async () => (await view()).turn.phase === 'recap', 3); await wait(4.2);
  await until(async () => ['handoff', 'ready'].includes((await view()).turn.phase), 8); await wait(2.6);
} catch (error) { if (!error.stop) { failed = error; console.error('The film failed:', error); } }
try {
  log(`film: ${ctx.filmSeconds.toFixed(1)} s`, JSON.stringify(ctx.errors()));
  if (ctx.frames > 0 && !dry) await ctx.cut({ out, title: 'Wall Gremlins', subtitle: 'XR prototype · scripted demo in a real room · stand-in headset · software rendering', labels: { tv: 'The TV: through the wearer’s eyes, and the house with its lid off' }, shots: failed || args.stop || fps < 30 ? null : resolve(out, '../shots') });
} catch (error) { failed = error; console.error(error); }
await ctx.close(); if (!args['keep-frames'] && !failed) rmSync(film, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
