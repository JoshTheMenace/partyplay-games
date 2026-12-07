/**
 * Records the demo video: the TV, the glasses' own view and two hiding phones in every frame, with captions.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs \
 *     --build <isolated-run> [--port 4428] [--out output/xr-prototypes/teapot-tiptoe/demo.mp4] [--shots <folder>] [--max-seconds 150] [--stop-after 0] [--keep-frames] [--draft]
 *
 * Run from the platform root on a build made with `npm run build:isolated -- <run>`. The room runs on the stepped clock of
 * tools/rig.mjs. While the camera rolls, each video frame moves the server and every page on by 1/30 s, lets every page draw
 * and takes its picture from the DevTools screencast. This game has its own recorder (the shared one is
 * packages/party-xr/tools/record-demo.mjs) because its phones are the point (they are shown large and in landscape, and three
 * join so that two are always hiding) and because an evening is far longer than a demo: the script CUTS. Between takes the
 * room plays on at a tenth of a second a step with nothing photographed; every cut is said in a caption, the 45-second hide
 * first of all. The soundtrack is what the TV played, synthesized again offline take by take.
 * The script is a choreography, not a test: it reads the hiders' own phones to know where to turn the seeker's head.
 * `--draft` rehearses it three times faster (the pages draw every third frame) and writes no video: it leaves a still of
 * each pane as each caption ends in `<out>.frames/`, and logs the captions with their times.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, openPage, readyPhone, sleep } from '../../../party-xr/tools/room.mjs';
import { unpackPose } from '../../../party-xr/src/pose.ts';
import { HOUSES, doorstep, roomAt, route } from '../src/houses.ts';
import { KIND_NAMES, RATTLE, RULES, TALL, blocked, catchPoints, standable, tableOver } from '../src/model.ts';
import { Phone, Seeker, readMice, readProps, tap } from './driver.mjs';
import { openRig } from './rig.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string' }, port: { type: 'string', default: '4428' }, out: { type: 'string', default: 'output/xr-prototypes/teapot-tiptoe/demo.mp4' }, shots: { type: 'string', default: 'output/xr-prototypes/teapot-tiptoe/shots' }, 'max-seconds': { type: 'string', default: '150' }, 'stop-after': { type: 'string', default: '0' }, 'keep-frames': { type: 'boolean', default: false }, draft: { type: 'boolean', default: false } } });
if (!args.build) throw new Error('Usage: node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --build <run> [--port 4428] [--out <file.mp4>]');
const fps = 30, frameMs = 1000 / fps, maxFrames = Number(args['max-seconds']) * fps, stopAt = Number(args['stop-after']) * fps, STOP = Symbol('stop'), out = resolve(args.out), work = `${out}.frames`, RATE = 44100;
/** The frame, 1920×1080: each pane's box. */
const PANES = { tv: [24, 96, 1120, 630], glasses: [1168, 96, 728, 410], phone0: [24, 764, 675, 312], phone1: [723, 764, 675, 312] }, CAPTION = [1422, 764, 474, 312], NOTE = [1168, 532, 728, 194];
rmSync(work, { recursive: true, force: true }); for (const pane of Object.keys(PANES)) mkdirSync(`${work}/${pane}`, { recursive: true });
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

let frames = 0, owed = 0, skipped = 0, quiet = 0, clock = 0, recording = false, casting = false, stale = 0, failed = null, still = -1;
// (The lobby's join code is drawn for a house address so the TV looks as it does at a party: this server listens on this machine only.)
const rig = await openRig({ build: args.build, port: args.port, saveRoot: `${work}/saves`, publicOrigin: 'http://192.168.1.20:4317' }), { base, browser } = rig;
try {
  const tv = await rig.open(1280, 720), glasses = await rig.open(960, 540), phones = []; for (const name of ['Sam', 'Maya', 'Bo']) phones.push(new Phone(await rig.open(844, 390, true), name));
  const camera = new Map();
  for (const page of rig.pages) {
    const cdp = await rig.cdp(page), state = { cdp, latest: null, madeAt: 0, stamp: 0, waiting: [] }; camera.set(page, state);
    cdp.on('Page.screencastFrame', event => { state.latest = event.data; state.madeAt = (event.metadata?.timestamp ?? 0) * 1000; state.stamp++; void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {}); for (const wake of state.waiting.splice(0)) wake(); });
  }
  /** The picture a page drew for this step: the first screencast frame made after `drewAt`, then the last of its burst. */
  const photograph = async (page, file, drewAt) => {
    const state = camera.get(page), next = ms => Promise.race([new Promise(wake => state.waiting.push(wake)), sleep(ms)]);
    if (drewAt) { for (const deadline = Date.now() + 12000; state.madeAt < drewAt && Date.now() < deadline;) await next(Math.max(1, deadline - Date.now())); if (state.madeAt < drewAt) stale++; }
    for (let seen = -1; seen !== state.stamp;) { seen = state.stamp; await next(drewAt ? 60 : 40); }
    if (!state.latest) state.latest = (await state.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, optimizeForSpeed: true })).data;
    writeFileSync(file, Buffer.from(state.latest, 'base64'));
  };
  // Real time: make the room the ordinary way. The hunt is set to 90 seconds; the hide stays at its 45.
  const code = await hostGame(tv, base, 'teapot-tiptoe'); log('room', code);
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.locator('.tt-settings select').nth(3).selectOption('90'); await click(tv, 'Apply settings'); while (await tv.locator('dialog[open]').count()) { await tv.keyboard.press('Escape'); await sleep(200); }
  await joinSeat(glasses, base, code, 'Glasses'); for (const phone of phones) await joinSeat(phone.page, base, code, phone.name);
  await claimHeadset(glasses, { standIn: true }); for (const phone of phones) await readyPhone(phone.page);
  await tv.getByText('Start game').waitFor(); await sleep(500);
  // A screen that has nothing to animate sends the screencast nothing: a dot in the corner changes with every frame drawn, so every step has its picture.
  for (const page of rig.pages) await page.evaluate(() => { const dot = document.body.appendChild(document.createElement('i')); dot.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;z-index:2147483647;pointer-events:none'; let n = 0; const tick = () => { dot.style.background = n++ & 1 ? '#05071a' : '#06081b'; requestAnimationFrame(tick); }; tick(); });
  await rig.freeze(); log('clocks frozen');

  let shown = [phones[0], phones[1]]; const captions = [], takes = [], labels = [], snaps = [];
  const seeker = new Seeker(glasses, n => frame(n)), actors = [seeker];
  /** One step: every driver moves a little, every clock moves on, the server ticks. Rolling, that is a video frame (1/30 s, every pane drawn and photographed); in a cut it is a tenth of a second with the glasses drawing every step and the rest every third. */
  async function frame(count = 1) {
    for (let i = 0; i < count; i++) {
      await Promise.all(actors.map(actor => actor.tick()));
      if (!recording) { clock += 100; await rig.step(100, rig.pages.filter(page => page === glasses || !(quiet % 3))); quiet++; continue; }
      if (frames >= maxFrames) throw new Error(`The demo ran past --max-seconds ${args['max-seconds']}.`);
      if (stopAt && frames >= stopAt) throw STOP;
      owed += frameMs; if (args.draft && ++skipped % 3) { frames++; continue; }
      const step = Math.round(owed); owed -= step; clock += step; const drew = await rig.step(step);
      const taken = { tv, glasses, phone0: shown[0]?.page, phone1: shown[1]?.page };
      if (args.draft) { if (still >= 0) { await stills(still); still = -1; } frames++; continue; }
      await Promise.all(Object.keys(PANES).map(pane => photograph(taken[pane], `${work}/${pane}/${String(frames).padStart(5, '0')}.jpg`, drew.get(taken[pane]))));
      if (++frames % 150 === 0) { log(`${frames} frames (${(frames / fps).toFixed(0)} s of video)`); const drops = await rig.drops(); if (drops.length) throw new Error(`A seat lost its socket while recording (page, code, reason): ${JSON.stringify(drops)}`); }
    }
  }
  /** A rehearsal's look at every pane as a caption ends. */
  const stills = async n => { for (const [pane, page] of Object.entries({ tv, glasses, phone0: shown[0]?.page, phone1: shown[1]?.page })) await rig.shot(page, `${work}/draft-${String(n).padStart(2, '0')}-${pane}.png`); };
  /** Let game time pass until a test holds, or for so many seconds. */
  const until = async (test, maxSeconds = 40) => { for (const end = clock + maxSeconds * 1000; ;) { const value = await test(); if (value) return value; if (clock > end) throw new Error(`A wait in the demo ran out of time: ${test}`); await frame(); } };
  const hold = async seconds => { for (const end = clock + seconds * 1000; clock < end;) await frame(); };
  const stamp = () => tv.evaluate(() => performance.now());
  /** Start a take with these two phones in the lower panes; `cut` ends it. Between the two nothing is photographed. */
  const roll = async (pair, names = pair.map(phone => `${phone.name}’s phone: a mouse`)) => {
    if (!casting) { casting = true; for (const state of camera.values()) await state.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 }); }
    takes.push({ from: frames, at: await stamp(), clock }); show(pair, names); owed = 0; recording = true;
  };
  /** Put these two phones in the lower panes (inside a take too: the glasses change hands on camera). */
  const show = (pair, names = pair.map(phone => `${phone.name}’s phone: a mouse`)) => { for (const label of labels) if (label.to === Infinity) label.to = frames; shown = pair; for (const [i, text] of names.entries()) labels.push({ pane: `phone${i}`, text, from: frames, to: Infinity }); };
  /** A caption stays up long enough to be read (four words a second) before the next one or a cut: the game goes on meanwhile. */
  const rest = async () => { const last = captions.at(-1); if (recording && last?.to === Infinity) for (const end = last.from + Math.round(Math.max(2.4, last.text.split(' ').length / 4) * fps); frames < end;) await frame(); };
  const cut = async (now = false) => { if (!recording) return; if (!now) await rest(); recording = false; Object.assign(takes.at(-1), { to: frames, until: await stamp() }); for (const label of labels) if (label.to === Infinity) label.to = frames; if (captions.length && captions.at(-1).to === Infinity) { captions.at(-1).to = frames; if (args.draft) await stills(captions.length - 1); } log(`cut at ${(frames / fps).toFixed(1)} s`); };
  const caption = async text => { await rest(); if (captions.length && captions.at(-1).to === Infinity) { captions.at(-1).to = frames; still = captions.length - 1; } captions.push({ text, from: frames, to: Infinity }); log(`caption @${(frames / fps).toFixed(1)}:`, text); };
  /** Mark this frame as one of the eight stills saved beside the video. */
  const STILLS = ['lobby', 'placed', 'hide-phones', 'dust-bunnies', 'freeze', 'catch', 'ghost', 'finale'], snap = name => { if (STILLS.includes(name)) snaps.push({ name, frame: Math.max(0, frames - 1) }); };
  const view = () => seeker.view, person = id => view().cast.find(item => item.id === id);
  /** Turn the seeker's attention to a point of the house: the head leans a little the way it looks, as a seated person's does. */
  const attend = async (x, z, seconds = 0, y = .03) => { seeker.gaze = [x, y, z]; seeker.head = [x * .05, 1.14, z * .05 - .04]; if (seconds) await hold(seconds); };
  let h = HOUSES[0];
  /** How far a mouse runs from one place to another, by the game's own route. */
  const run = (from, to) => { let far = 0, at = [from.x, from.z]; for (const point of route(h, from.x, from.z, to[0], to[1])) { far += Math.hypot(point[0] - at[0], point[1] - at[1]); at = point; } return far; };
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), spotOf = item => [item.x, item.z];
  /** Has the seeker's head a clear line to the whole of something standing here? */
  const eye = () => unpackPose(view().pose).head.p, plain = (x, z, tall = TALL.prop) => !blocked(h, eye(), x, .012, z) && !blocked(h, eye(), x, tall, z);
  const grid = () => { const spots = []; for (let x = -1.9; x <= 1.9; x += .1) for (let z = -1.3; z <= 1.3; z += .1) spots.push([x, z]); return spots; };
  /** Whose turn it is and who hides: the phones are told which house they are in. */
  const cast = async () => { h = HOUSES[view().house]; for (const phone of phones) phone.house = h; const wearer = person(view().wearer).name; return { wearer, hiding: phones.filter(phone => phone.name !== wearer) }; };
  /** A place in the open, in plain sight of the seeker and away from these spots, where a mouse can stand disguised. */
  const nookFor = (phone, away) => grid().filter(([x, z]) => standable(h, x, z, true, .1) && tableOver(h.furniture, x, z) < 0 && plain(x, z) && (phone.seen.props ?? []).every(prop => gap(spotOf(prop), [x, z]) > .22))
    .map(spot => ({ spot, clear: Math.min(1.6, ...away.map(other => gap(other, spot))) })).sort((a, b) => b.clear - a.clear).slice(0, 30).map(item => ({ ...item, far: run(phone.mouse, item.spot) })).filter(item => item.far < 9).sort((a, b) => b.clear - a.clear || a.far - b.far)[0]?.spot ?? [0, 0];
  /** Keep the seeker's eyes moving about a spot until something happens, or for so long. */
  const linger = async (spot, done, seconds) => { for (const from = clock, end = clock + seconds * 1000; clock < end && view()?.sub === 'hunt';) { if (await done()) return true; const t = (clock - from) / 1000; await attend(spot[0] + Math.sin(t * 1.9) * .2, spot[1] + Math.cos(t * 1.3) * .14); await frame(); } return false; };
  /** Somewhere in plain sight to run to, away from where the mouse is. */
  const flee = phone => grid().filter(([x, z]) => standable(h, x, z, false) && plain(x, z, TALL.mouse) && tableOver(h.furniture, x, z) < 0).map(spot => ({ spot, far: gap(spot, spotOf(phone.mouse)) })).filter(item => item.far > .7 && item.far < 1.6).sort((a, b) => a.far - b.far).slice(0, 10).map(item => ({ spot: item.spot, far: run(phone.mouse, item.spot) })).sort((a, b) => a.far - b.far)[0]?.spot ?? [0, 0];
  /** Follow a running mouse with the eyes until it is in the seeker's view, stop it and pinch it. Says whether it was caught. */
  const chase = async (phone, seconds) => {
    let quarry = null; const seen = () => readMice(view().mice).find(mouse => mouse.slot === phone.me?.slot && !mouse.caught);
    for (const end = clock + seconds * 1000; clock < end && view()?.sub === 'hunt' && !quarry;) { if (phone.arrived) phone.go(...flee(phone)); await attend(phone.mouse.x, phone.mouse.z); await frame(); quarry = seen(); }
    if (!quarry) return false; phone.stop(); await hold(.35); quarry = seen() ?? quarry;
    await seeker.poke(quarry, 50); return until(() => phone.me?.caught, 2).then(() => true, () => false);
  };

  // The script. (`--stop-after <seconds>` ends it there, to try the cutting room on a short reel.)
  try {
    // The lobby, then the game.
    await roll(shown, ['Sam’s phone, in the lobby', 'Maya’s phone, in the lobby']);
    await caption('One device is the glasses. Everyone else joins on a phone: up to 32 mice.'); await hold(4.4); snap('lobby'); await cut();
    await tap(tv, 'Start game'); await until(() => view()?.phase === 'handoff' && tv.evaluate(() => !!document.querySelector('.tt-tv')), 120);
    let { wearer, hiding } = await cast(); actors.push(...phones);
    // Every screen has its view before the camera rolls (a phone says "Preparing your view" for a moment as a game starts).
    await until(async () => (await Promise.all(phones.map(phone => phone.page.evaluate(() => !!document.querySelector('.tt-wait, .tt-phone'))))).every(Boolean) && glasses.evaluate(() => !document.body.innerText.includes('Waiting for the other screens')), 60); await hold(.6);

    // Turn 1. Put the house down, then handle it: slide, sizes.
    await roll(hiding); log(`turn 1 in ${h.name}: ${wearer} seeks; ${hiding.map(phone => phone.name).join(' and ')} hide`);
    await caption(`Turn 1, ${h.name}. ${wearer} looks at the floor and pinches: the house lands there.`);
    seeker.gaze = [.3, 0, -1.05]; await hold(1.2); seeker.gaze = [0, 0, -1.25]; await hold(1.2); await seeker.pinch(); await until(() => seeker.seen?.placed, 8); await attend(0, .2, 1.6); snap('placed');
    await caption('Pinch the floor and pull: the house slides like a map. Size is a button on the sign.');
    // The head keeps still while the hand pulls: a gaze fixed on the house would follow it, and the pull back would have nothing left to undo.
    seeker.gaze = null;
    for (const from of [[.55, .02], [-.6, .02], [0, 1]]) { const grip = await glasses.evaluate(point => window.__teapotTiptoe.project(point), [from[0], 0, from[1]]); if (!await seeker.drag(from, [grip[0] - .25, grip[1] - .45], 36)) continue; await hold(.4); await seeker.drag(from, grip, 36); break; }
    for (let i = 0; i < 4; i++) { await seeker.press('size', [0, .2, -1.15]); await hold(.3); }
    await attend(0, 0, .5); await until(() => view().phase === 'ready', 20);
    await caption(`${wearer} pinches Start. Every mouse gets ${view().hides} seconds to hide under a dust sheet.`);
    await seeker.press('start'); await until(() => view().sub === 'hide', 10); await attend(0, 0);

    // The hide. One phone will stand in the open as a prop; the other waits on the crumb with the shortest way home.
    await until(() => hiding.every(phone => phone.mouse && phone.seen.crumbs.length), 8);
    const holes = h.holes.map(hole => doorstep(hole));
    const errand = hiding.flatMap(phone => phone.seen.crumbs.filter(crumb => !crumb.gold).map(crumb => { const home = holes.map(spot => ({ spot, far: run(crumb, spot) })).sort((a, b) => a.far - b.far)[0]; return { phone, crumb: spotOf(crumb), home: home.spot, far: run(phone.mouse, spotOf(crumb)) + home.far * 3 }; })).sort((a, b) => a.far - b.far)[0];
    const runner = errand.phone, prop = hiding.find(phone => phone !== runner), gadget = [...h.gadgets].sort((a, b) => run({ x: errand.home[0], z: errand.home[1] }, spotOf(a)) - run({ x: errand.home[0], z: errand.home[1] }, spotOf(b)))[0];
    const nook = nookFor(prop, [errand.crumb, errand.home, spotOf(gadget)]), room = h.rooms[roomAt(h, ...nook)]?.name.toLowerCase() ?? 'house';
    log(`plan: ${prop.name} to the ${room} ${JSON.stringify(nook.map(n => +n.toFixed(2)))}; ${runner.name} crumb ${JSON.stringify(errand.crumb)} home ${JSON.stringify(errand.home.map(n => +n.toFixed(2)))} then the ${gadget.name}`);
    await caption('Each phone follows its own mouse from above and behind. Drag the picture to swing the camera.');
    prop.go(...nook); runner.go(...errand.crumb); await hold(1.6);
    await prop.swing(170, 26, frame, 30); prop.go(...nook); await hold(.5); await runner.swing(-150, 20, frame, 26); runner.go(...errand.crumb); await hold(1); snap('hide-phones');
    await caption('Meanwhile the wearer practises the pinch on dust bunnies. Three pops earn a second Shake.');
    seeker.head = [0, 1.15, 0];
    for (const end = clock + 9000; clock < end && view().sub === 'hide' && view().popped < 3;) { const drill = view().drill; if (!drill.length) { await frame(3); continue; } await seeker.poke({ id: drill[0], x: drill[1] / 1000, z: drill[2] / 1000, tall: TALL.prop, y: TALL.sheet }, 30); await frame(8); }
    snap('dust-bunnies'); await hold(1.2); await cut();
    const hideCut = clock; await attend(0, 0);
    await until(() => prop.arrived || view().hide < 12000, 45); prop.stop(); await hold(.3); await prop.tap('Disguise'); await hold(.6);
    if (!(prop.me?.kind >= 0)) log('  the disguise did not take:', JSON.stringify(prop.me));
    await until(() => view().hide < 5200 || view().sub !== 'hide', 60);
    await roll(hiding);
    await caption(`(${Math.round((clock - hideCut) / 1000)} seconds of the hide are cut here.) ${prop.name} now stands in the ${room} disguised as a ${KIND_NAMES[prop.me?.kind] ?? 'prop'}.`);
    await until(() => view().sub === 'hunt', 12);

    // The hunt. The far rooms first; then the light crosses the place where a prop is not a prop.
    await caption('The sheet lifts. The TV shows only what the seeker’s head can see, so it gives nothing away.');
    await frame(4);
    const rooms = h.rooms.map(item => [(item.x0 + item.x1) / 2, (item.z0 + item.z1) / 2]).filter(spot => gap(spot, nook) > .5).sort((a, b) => gap(b, errand.crumb) + gap(b, errand.home) - gap(a, errand.crumb) - gap(a, errand.home));
    for (const spot of rooms.slice(0, 2)) await attend(...spot, 1.6);
    snap('hunt');
    await caption(`The gaze lands on ${prop.name}: freeze! Move while watched and a meter fills until you are spotted.`);
    await attend(prop.mouse.x + .3, prop.mouse.z + .1, .9); await attend(prop.mouse.x, prop.mouse.z, 2.4); snap('freeze');
    await caption(`Behind the giant’s back, ${runner.name} carries a crumb home to a mouse hole: ${RULES.points.crumb} points.`);
    const before = runner.me?.points ?? 0; runner.go(...errand.home);
    if (!await linger(spotOf(prop.mouse), () => !runner.me?.carry && (runner.me?.points ?? 0) > before, 10)) log('  the crumb did not get home:', JSON.stringify(runner.me));
    await caption(`Every room has a gadget. ${runner.name} sets off the ${gadget.name}: ${RULES.points.gadget} more points, but the giant hears where.`);
    runner.go(gadget.x, gadget.z); await linger(spotOf(prop.mouse), () => runner.me?.done > 0, 12);
    runner.go(...flee(runner)); await attend(gadget.at[0], gadget.at[2], .9, gadget.at[1]); snap('gadget');
    if (view().sub === 'hunt' && view().shakes > 0) {
      await caption('Shake: one pinch rattles the house. Any mouse still moving when it lands yelps and is unmasked.');
      await seeker.press('shake');
      for (const end = clock + 2200; clock < end && (view().quake || clock < end - 700);) { if (runner.arrived) runner.go(...flee(runner)); await frame(); }
      snap('shake');
    }
    const caught = await chase(runner, 9);
    await caption(caught ? `${runner.name} is seen running, and pinched: ${catchPoints(view().cast.length - 1)} points to the giant. The caught come back as ghosts…` : 'The caught come back as ghosts…');
    await hold(1.2); snap('catch');
    if (caught && view().sub === 'hunt') {
      // The ghost floats to a prop the seeker can see and slides it; the seeker pokes the thing that moved.
      const target = [...(runner.seen.props ?? [])].filter(item => plain(item.x, item.z) && gap(spotOf(item), nook) > .5).sort((a, b) => gap(spotOf(a), spotOf(runner.mouse)) - gap(spotOf(b), spotOf(runner.mouse)))[0];
      if (target) {
        runner.go(target.x, target.z); await attend(...(rooms[0] ?? [0, 0]), .8);
        const ready = await linger(rooms[0] ?? [0, 0], () => runner.me?.haunt >= 0 && !runner.me.rest && runner.arrived, 8);
        if (ready && await runner.tap('Haunt')) {
          await caption(`…${runner.name}’s ghost haunts a prop and slides it. The giant pokes it. Fooled: ${RULES.points.fool} points to the ghost, ${RULES.missMs / 1000} seconds off the clock.`);
          await frame(4); const slide = grid().filter(([x, z]) => standable(h, x, z, true, .1) && gap([x, z], spotOf(target)) > .2 && gap([x, z], spotOf(target)) < .4)[0]; if (slide) runner.go(...slide);
          await attend(target.x, target.z, 1.5); runner.stop(); await hold(.3); snap('ghost');
          const twitch = readProps(view().props).sort((a, b) => gap(spotOf(a), spotOf(runner.mouse)) - gap(spotOf(b), spotOf(runner.mouse)))[0];
          if (twitch) await seeker.poke(twitch, 50); await hold(1.8);
        }
      }
    }
    await cut();
    // The rest of the hunt, off camera: the seeker's eyes wander, the prop keeps still.
    const huntCut = clock;
    for (let i = 0; view()?.sub === 'hunt' && view().left > 3200; i++) await attend(...rooms[i % rooms.length], 1.2);
    await roll(hiding);
    await caption(`(${Math.round((clock - huntCut) / 1000)} seconds later.) Time! Every mouse is shown where it hid. Survivors score ${RULES.points.survive}.`);
    await attend(0, 0); await until(() => view().phase === 'recap', 12); await hold(4.6); snap('recap');

    // Turn 2, in the same take: the glasses go round, and on a tour the house changes.
    await until(() => view()?.turn === 2 && (view().phase === 'handoff' || view().phase === 'ready'), 40);
    ({ wearer, hiding } = await cast()); show(hiding); log(`turn 2 in ${h.name}: ${wearer} seeks; ${hiding.map(phone => phone.name).join(' and ')} hide`);
    await caption(`The glasses go round: ${wearer} next. On a house tour every turn is a new house: ${h.name}.`);
    await attend(0, 0, 3.6); snap('next-house'); await until(() => view().phase === 'ready', 12); await seeker.press('start'); await until(() => view().sub === 'hide', 10); await hold(.8); await cut();
    await until(() => hiding.every(phone => phone.mouse), 8);
    // One phone goes under a table; the other stands disguised well away from it.
    const table = h.rattles.map(item => ({ item, far: Math.min(...hiding.map(phone => run(phone.mouse, spotOf(item)))) })).filter(({ item }) => standable(h, item.x, item.z, false) && Math.abs(item.x) < 1.7 && Math.abs(item.z) < 1.2).sort((a, b) => a.far - b.far)[0]?.item;
    const lurker = table ? [...hiding].sort((a, b) => run(a.mouse, spotOf(table)) - run(b.mouse, spotOf(table)))[0] : hiding[0], other = hiding.find(phone => phone !== lurker), thing = table ? h.furniture[table.id - RATTLE].kind : 'table';
    if (table) lurker.go(table.x, table.z); const corner = nookFor(other, table ? [spotOf(table)] : []); other.go(...corner);
    await until(() => other.arrived || view().hide < 10000, 45); other.stop(); await hold(.3); await other.tap('Disguise');
    await until(() => view().sub === 'hunt', 60); log(`  ${lurker.name} under the ${thing}: ${JSON.stringify(lurker.me?.table)}`);
    await roll(hiding);
    await caption(`(Its hide is cut too.) ${lurker.name} is under the ${thing}. Tables, beds and benches rattle when pinched.`);
    await attend(...corner, 1.6);
    if (table) { await seeker.poke(table, 50); await hold(.5); snap('rattle'); lurker.go(...flee(lurker)); }
    const second = await chase(lurker, 8);
    await caption(second ? `Rattled out, spotted, pinched. An empty table would have cost the giant ${RULES.rattleMs / 1000} seconds.` : `An empty table costs the giant ${RULES.rattleMs / 1000} seconds.`);
    await hold(2.6); await cut();

    // The rest of the evening, off camera, but for a look round the third house once its hide is over: the mice run for it while the seeker's eyes cross the rooms.
    for (let turn = 2; ;) {
      await until(() => !view() || view().phase === 'finale' || view().phase === 'recap' && view().nth === view().of || view().turn > turn && view().phase === 'ready', 400);
      if (!view() || view().phase !== 'ready') break;
      turn = view().turn; ({ wearer, hiding } = await cast()); await seeker.press('start'); await attend(0, 0);
      if (turn !== 3) continue;
      await until(() => view().sub === 'hunt', 100); for (const phone of hiding) if (phone.mouse) phone.go(...flee(phone));
      await roll(hiding);
      await caption(`Turn 3, ${wearer}, in ${h.name}. The host can also put the lights out (the giant gets a torch) or double the crumbs.`);
      const tour = h.rooms.map(item => [(item.x0 + item.x1) / 2, (item.z0 + item.z1) / 2]).sort((a, b) => a[0] - b[0]);
      for (const [i, spot] of [tour[0], tour[tour.length >> 1], tour.at(-1)].entries()) { await attend(...spot, 1.9); if (i === 1) snap('third-house'); }
      await cut();
    }
    // The last recap is nine seconds long: the camera comes back for the end of it.
    if (view()?.phase === 'recap') await hold(7);
    await roll([phones[0], phones[1]], ['Sam’s phone', 'Maya’s phone']);
    await caption('Everyone has worn the glasses: final standings on every screen. Play again keeps the room.');
    await attend(0, 0); await until(() => view()?.phase === 'finale', 12); await hold(3.2); snap('finale'); await hold(3.4); await cut();
  } catch (error) { if (error !== STOP) throw error; await cut(true); }
  log(`done: ${frames} frames, ${(frames / fps).toFixed(1)} s${stale ? `; ${stale} pictures were older than their step` : ''}`);
  for (const state of camera.values()) await state.cdp.send('Page.stopScreencast').catch(() => {});
  for (const item of captions) log(`  ${(item.from / fps).toFixed(1).padStart(6)} – ${(item.to / fps).toFixed(1).padStart(6)}  ${item.text}`);
  if (args.draft) throw new Error('A draft writes no video.');

  // The soundtrack: every effect the TV played, re-synthesized offline. Each take is rendered by itself with a lead-in, so music that was mid-bar when the camera rolled is mid-bar in the video, and nothing rings on across a cut.
  const duration = frames / fps, sound = [];
  for (const take of takes) {
    const length = Math.round((take.to - take.from) / fps * RATE);
    const chunk = await tv.evaluate(async ([from, length, rate, lead]) => {
      const live = window.__partyXrSfx, events = (window.__partyXrSfxLog ?? []).filter(event => event.t >= from - lead * 1000 && event.t < from + length / rate * 1000); if (!live) return null;
      const skip = Math.round(lead * rate), offline = new OfflineAudioContext(2, skip + length, rate), sfx = new live.constructor(live.recipes, offline);
      for (const event of events) { sfx.origin = lead + (event.t - from) / 1000; sfx.recipes[event.name]?.(sfx, { pan: event.pan, gain: event.gain }); }
      const buffer = await offline.startRendering(), left = buffer.getChannelData(0), right = buffer.getChannelData(1), pcm = new Int16Array(length * 2), fade = Math.round(rate * .012);
      for (let i = 0; i < length; i++) { const k = Math.max(0, Math.min(1, i / fade, (length - 1 - i) / fade)); pcm[i * 2] = Math.max(-1, Math.min(1, left[skip + i] * k)) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, right[skip + i] * k)) * 32767; }
      let binary = ''; const bytes = new Uint8Array(pcm.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { base64: btoa(binary), events: events.length };
    }, [take.at, length, RATE, 5]).catch(error => { log('no soundtrack for a take:', error.message.split('\n')[0]); return null; });
    sound.push(chunk ? Buffer.from(chunk.base64, 'base64') : Buffer.alloc(length * 4)); take.events = chunk?.events ?? 0;
  }
  const pcm = Buffer.concat(sound), header = Buffer.alloc(44); header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${work}/audio.wav`, Buffer.concat([header, pcm])); log(`soundtrack: ${takes.map(take => take.events).join(' + ')} sounds in ${takes.length} takes`);

  // The backdrop, the captions and the phones' labels, drawn by the browser so they use the collection's own fonts.
  const sheet = await openPage(browser, { viewport: { width: 1920, height: 1080 } }); await sheet.goto(base); await sheet.waitForLoadState('networkidle').catch(() => {});
  const paint = (boxes, names, note, card) => sheet.evaluate(([panes, names, noteBox, card]) => {
    document.body.innerHTML = ''; Object.assign(document.body.style, { margin: '0', background: '#05071a', overflow: 'hidden' });
    const add = (style, text = '') => { const node = document.createElement('div'); Object.assign(node.style, { position: 'absolute', boxSizing: 'border-box', color: '#fff6e5', fontFamily: 'Nunito, system-ui, sans-serif' }, style); node.textContent = text; document.body.append(node); return node; };
    const px = ([x, y, w, h]) => ({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    if (card) { document.body.style.background = document.documentElement.style.background = 'transparent'; if (card.label) add({ left: '0', top: '0', width: '675px', font: '800 18px/1.2 Nunito, system-ui, sans-serif', letterSpacing: '.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', color: '#28c6e7' }, card.label); else add({ ...px([0, 0, 474, 312]), padding: '20px 24px', borderRadius: '18px', background: '#ffd24a', color: '#05071a', font: `800 ${card.caption.length > 150 ? 25 : 29}px/1.28 Nunito, system-ui, sans-serif`, display: 'flex', alignItems: 'center' }, card.caption); return; }
    add({ ...px([0, 0, 1920, 1080]), background: 'radial-gradient(ellipse at 50% 0%, #1a2a6c 0%, #0b1030 55%, #05071a 100%)' });
    add({ left: '24px', top: '10px', font: '400 44px/1.2 "Lilita One", system-ui, sans-serif', color: '#ffd24a' }, 'Teapot Tiptoe');
    add({ right: '24px', top: '24px', font: '800 20px/1.2 Nunito, system-ui, sans-serif', color: '#a9b3e6', textAlign: 'right' }, 'Scripted demo in a real room · stand-in headset · software rendering');
    for (const [key, [x, y, w, h]] of Object.entries(panes)) { add({ ...px([x - 4, y - 4, w + 8, h + 8]), borderRadius: '12px', background: '#fff6e5' }); add({ ...px([x, y, w, h]), background: '#05071a' }); if (names[key]) add({ left: `${x}px`, top: `${y - 30}px`, width: `${w}px`, font: '800 18px/1.2 Nunito, system-ui, sans-serif', letterSpacing: '.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', color: key === 'tv' ? '#ffd24a' : '#28c6e7' }, names[key]); }
    add({ ...px(noteBox), padding: '14px 20px', borderRadius: '14px', background: 'rgba(255, 246, 229, .07)', font: '700 18px/1.45 Nunito, system-ui, sans-serif', color: '#a9b3e6' }, 'No video is streamed. The glasses send their head pose in the house’s own frame; the server sends the TV and the glasses only what that head has a line of sight to, and each phone its own mouse’s view. Recorded by stepping one clock for the server and every page, so the speed is real though this machine draws WebGL in software. An evening is cut down to this: every cut is said in a caption.');
    add({ ...px([1422, 764, 474, 312]), borderRadius: '18px', background: 'rgba(255, 210, 74, .12)' });
  }, [boxes, names, note, card]);
  await paint(PANES, { tv: 'The TV: the house as the seeker’s head sees it', glasses: 'In the glasses (stand-in headset)' }, NOTE, null);
  await sheet.evaluate(() => document.fonts.ready.then(() => true)); await sleep(300); await sheet.screenshot({ path: `${work}/backdrop.png` });
  for (const [index, item] of captions.entries()) { await paint({}, {}, NOTE, { caption: item.text }); await sheet.screenshot({ path: `${work}/caption${index}.png`, clip: { x: 0, y: 0, width: CAPTION[2], height: CAPTION[3] }, omitBackground: true }); }
  for (const [index, item] of labels.entries()) { await paint({}, {}, NOTE, { label: item.text }); await sheet.screenshot({ path: `${work}/label${index}.png`, clip: { x: 0, y: 0, width: 675, height: 26 }, omitBackground: true }); }
  writeFileSync(`${out.replace(/\.mp4$/, '')}-captions.json`, JSON.stringify({ takes: takes.map(take => ({ from: +(take.from / fps).toFixed(2), to: +(take.to / fps).toFixed(2), gameSeconds: +(take.clock / 1000).toFixed(1) })), captions: captions.map(item => ({ from: +(item.from / fps).toFixed(2), to: +(item.to / fps).toFixed(2), text: item.text })) }, null, 2));

  const inputs = ['-loop', '1', '-framerate', String(fps), '-i', `${work}/backdrop.png`], chain = []; let last = '0:v', count = 1;
  const between = item => `enable='between(t,${(item.from / fps).toFixed(3)},${(item.to / fps - .001).toFixed(3)})'`;
  for (const [pane, [x, y, w, h]] of Object.entries(PANES)) { inputs.push('-framerate', String(fps), '-i', `${work}/${pane}/%05d.jpg`); chain.push(`[${count}:v]scale=${w}:${h}:flags=lanczos[p${count}];[${last}][p${count}]overlay=${x}:${y}:shortest=0[o${count}]`); last = `o${count++}`; }
  for (const [index, item] of captions.entries()) { inputs.push('-loop', '1', '-framerate', String(fps), '-i', `${work}/caption${index}.png`); chain.push(`[${last}][${count}:v]overlay=${CAPTION[0]}:${CAPTION[1]}:${between(item)}[o${count}]`); last = `o${count++}`; }
  for (const [index, item] of labels.entries()) { inputs.push('-loop', '1', '-framerate', String(fps), '-i', `${work}/label${index}.png`); chain.push(`[${last}][${count}:v]overlay=${PANES[item.pane][0]}:${PANES[item.pane][1] - 30}:${between(item)}[o${count}]`); last = `o${count++}`; }
  inputs.push('-i', `${work}/audio.wav`);
  const encode = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${chain.join(';')};[${last}]format=yuv420p[v]`, '-map', '[v]', '-map', `${count}:a`, '-c:a', 'aac', '-b:a', '160k', '-t', duration.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (encode.status !== 0) throw new Error('ffmpeg failed.');
  log(`wrote ${out}: ${(statSync(out).size / 1048576).toFixed(1)} MB, ${duration.toFixed(1)} s`);
  // The stills: the frames the script marked, out of the finished video.
  mkdirSync(args.shots, { recursive: true });
  for (const [index, item] of snaps.entries()) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (Math.min(frames - 1, item.frame) / fps).toFixed(3), '-i', out, '-frames:v', '1', `${args.shots}/${String(index + 1).padStart(2, '0')}-${item.name}.png`], { stdio: 'inherit' });
  log(`stills: ${snaps.map(item => `${item.name}@${(item.frame / fps).toFixed(1)}`).join(', ')}`);
} catch (error) { failed = error; console.error('Recording failed:', error); if (!String(error).includes('A draft writes no video')) for (const page of await rig.diagnose(work)) log('page', page.page, JSON.stringify(page).slice(0, 700)); }
finally { await rig.close(); if (!args['keep-frames'] && !failed) rmSync(work, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
