/**
 * Records the demo video: the TV, the glasses' own view and two hiding phones in every frame, with captions.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> nice -n 10 node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs \
 *     --build <isolated-run> [--port 4428] [--out output/xr-prototypes/teapot-tiptoe/demo.mp4] [--max-seconds 125] [--keep-frames] [--draft]
 *
 * Run from the platform root on a build made with `npm run build:isolated -- <run>`. The room runs on the stepped clock of
 * tools/rig.mjs: each video frame moves the server and every page on by 1/30 s, lets every page draw and takes its picture
 * from the DevTools screencast. This game has its own recorder (the shared one is packages/party-xr/tools/record-demo.mjs)
 * because its phones are the point: they are shown large and in landscape, three phones join so that two are always hiding,
 * and the frame carries captions.
 * The script is a choreography, not a test: it reads the hiders' own phones to know where to turn the seeker's head.
 * `--draft` rehearses it three times faster (the pages draw every third frame) and writes no video: it leaves a still of
 * each pane as each caption ends, and at a few named moments in between, in `<out>.frames/`, and logs how the house is held and
 * what the hiders score.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { claimHeadset, click, hostGame, joinSeat, openPage, readyPhone, sleep, standIn } from '../../../party-xr/tools/room.mjs';
import { unpackPose } from '../../../party-xr/src/pose.ts';
import { route } from '../src/bot.ts';
import { GADGETS, HOLES, KIND_NAMES, RATTLES, ROOMS, RULES, TALL, inSight, roomAt, standable, underTable } from '../src/model.ts';
import { Phone, Seeker, readMice, readProps, tap } from './driver.mjs';
import { openRig } from './rig.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string' }, port: { type: 'string', default: '4428' }, out: { type: 'string', default: 'output/xr-prototypes/teapot-tiptoe/demo.mp4' }, 'max-seconds': { type: 'string', default: '125' }, 'keep-frames': { type: 'boolean', default: false }, draft: { type: 'boolean', default: false } } });
if (!args.build) throw new Error('Usage: node --import tsx packages/games/teapot-tiptoe/tools/demo.mjs --build <run> [--port 4428] [--out <file.mp4>]');
const fps = 30, frameMs = 1000 / fps, maxFrames = Number(args['max-seconds']) * fps, out = resolve(args.out), work = `${out}.frames`;
/** The frame, 1920×1080: each pane's box, and how often it is photographed (the phones' third-person view is the point, so every frame). */
const PANES = { tv: [24, 96, 1120, 630, 1], glasses: [1168, 96, 728, 410, 1], phone0: [24, 764, 675, 312, 1], phone1: [723, 764, 675, 312, 1] }, CAPTION = [1422, 764, 474, 312], NOTE = [1168, 532, 728, 194];
rmSync(work, { recursive: true, force: true }); for (const pane of Object.keys(PANES)) mkdirSync(`${work}/${pane}`, { recursive: true });
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

let frames = 0, owed = 0, skipped = 0, recording = false, stale = 0, failed = null, still = -1;
const rig = await openRig({ build: args.build, port: args.port, saveRoot: `${work}/saves` }), { base, browser } = rig;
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
  // Real time: make the room the ordinary way, with quick turns picked on the TV.
  const code = await hostGame(tv, base, 'teapot-tiptoe'); log('room', code);
  await click(tv, 'Settings'); await click(tv, 'Game rules'); await tv.getByLabel('Turn length').selectOption('45'); await click(tv, 'Apply settings'); while (await tv.locator('dialog[open]').count()) { await tv.keyboard.press('Escape'); await sleep(200); }
  await joinSeat(glasses, base, code, 'Glasses'); for (const phone of phones) await joinSeat(phone.page, base, code, phone.name);
  await claimHeadset(glasses, { standIn: true }); for (const phone of phones) await readyPhone(phone.page);
  await tv.getByText('Everyone is ready').waitFor();
  await rig.freeze(); log('clocks frozen');

  let shown = [], captions = [];
  const seeker = new Seeker(glasses, n => frame(n)), actors = [seeker];
  /** One video frame: every driver moves a little, every clock moves on by 1/30 s, the server ticks, the pages draw, and the panes are photographed. */
  async function frame(count = 1) {
    for (let i = 0; i < count; i++) {
      if (frames >= maxFrames) throw new Error(`The demo ran past --max-seconds ${args['max-seconds']}.`);
      await Promise.all(actors.map(actor => actor.tick()));
      owed += frameMs; if (args.draft && ++skipped % 3) { frames++; continue; }
      const step = Math.round(owed); owed -= step; const drew = await rig.step(step);
      const taken = { tv, glasses, phone0: shown[0]?.page, phone1: shown[1]?.page };
      if (args.draft && still >= 0 && recording) { const n = String(still).padStart(2, '0'); still = -1; for (const [pane, page] of Object.entries(taken)) await rig.shot(page, `${work}/draft-${n}-${pane}.png`); log('  hold', JSON.stringify(seeker.seen?.hold), shown.map(phone => `${phone.name} ${phone.me?.points ?? '-'}${phone.me?.caught ? ' caught' : ''}`).join(', ')); }
      if (!recording || args.draft) { frames += +recording; if (recording && frames % 150 === 0) { const drops = await rig.drops(); if (drops.length) log('  dropped sockets (page, code, reason):', JSON.stringify(drops)); } continue; }
      await Promise.all(Object.entries(PANES).map(([pane, [, , , , every]]) => frames % every ? null : photograph(taken[pane], `${work}/${pane}/${String(Math.floor(frames / every)).padStart(5, '0')}.jpg`, every === 1 ? drew.get(taken[pane]) : 0)));
      if (++frames % 150 === 0) { log(`${frames} frames (${(frames / fps).toFixed(0)} s of video)`); const drops = await rig.drops(); if (drops.length) throw new Error(`A seat lost its socket while recording (page, code, reason): ${JSON.stringify(drops)}`); }
    }
  }
  const until = async (test, maxSeconds = 40) => { for (let i = 0; i < maxSeconds * fps; i++) { const value = await test(); if (value) return value; await frame(); } throw new Error(`A wait in the demo ran out of time: ${test}`); };
  const caption = text => { if (captions.length) { captions.at(-1).to = frames; still = captions.length - 1; } captions.push({ text, from: frames, to: Infinity }); log('caption:', text); };
  /** Turn the seeker's attention to a point of the house: the head leans a little the way it looks, as a seated person's does. */
  const attend = async (x, z, count = 0, y = .03) => { seeker.gaze = [x, y, z]; seeker.head = [x * .05, 1.14, z * .05 - .04]; if (count) await frame(count); };
  /** A rehearsal's look at a moment that no caption ends on. */
  const peek = async tag => { if (args.draft) for (const [pane, page] of Object.entries({ tv, glasses, phone0: shown[0]?.page, phone1: shown[1]?.page })) await rig.shot(page, `${work}/peek-${tag}-${pane}.png`); };
  const view = () => seeker.view, sweep = async (spots, each = 36) => { for (const [x, z] of spots) if (view()?.sub === 'hunt') await attend(x, z, each); };

  await tap(tv, 'Start game'); await until(() => view()?.phase === 'handoff' && tv.evaluate(() => !!document.querySelector('.tt-tv')), 90);
  const person = id => view().cast.find(item => item.id === id), wearer = person(view().wearer).name; shown = phones.filter(phone => phone.name !== wearer); actors.push(...shown); await frame(20);
  const audioStart = await tv.evaluate(() => performance.now());
  for (const state of camera.values()) await state.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1 });
  recording = true; log(`recording: ${wearer} seeks; ${shown.map(phone => phone.name).join(' and ')} hide`);

  // Put the house down, then handle it: slide, sizes.
  caption(`Turn 1: ${wearer} sits down in the glasses and looks at the floor. A pinch puts the dollhouse there.`);
  seeker.gaze = [.25, 0, -1.1]; await frame(40); seeker.gaze = [0, 0, -1.25]; await frame(40); await seeker.pinch(); await until(() => seeker.seen?.placed); await attend(0, .2, 45);
  caption('Seven rooms, two metres across, searched from a chair. Pinch the floor and pull: the house slides past like a map.');
  // The head keeps still while the hand pulls: a gaze fixed on the house would follow it, and the pull back would have nothing left to undo.
  seeker.gaze = null;
  for (const from of [[.55, .02], [-.6, .02], [0, 1]]) { const grip = await glasses.evaluate(point => window.__teapotTiptoe.project(point), [from[0], 0, from[1]]); if (!await seeker.drag(from, [grip[0] - .2, grip[1] - .5], 40)) continue; await frame(12); await peek('slid'); await seeker.drag(from, grip, 40); break; }
  await attend(0, 0, 10);
  caption('Turn and Size are big pinch buttons on the sign. Two hands on the house turn and resize it too.');
  // The head settles where the far rooms and the sign share the view, then keeps still while the hand works the buttons (a gaze fixed on the house would follow it round).
  seeker.gaze = [0, .5, -1.1]; await frame(26); seeker.gaze = null;
  for (const name of ['turn', 'turn', 'turn', 'turn', 'size', 'size', 'size', 'size']) { seeker.hand = name; await frame(10); await standIn(glasses, 'tap'); await frame(name === 'turn' ? 13 : 16); if (seeker.seen?.hold.scale > .8) await peek('large'); }
  seeker.hand = null; await attend(0, 0, 16);
  await until(() => view().phase === 'ready', 20);
  caption(`${wearer} pinches Start. The mice get ${RULES.hideMs / 1000} seconds under a dust sheet.`);
  await seeker.press('start'); await until(() => view().sub === 'hide', 10); await attend(0, 0); await frame(4);

  // Hide. The phone nearer a good spot in a far room becomes a prop there; the other fetches a crumb.
  const eye = unpackPose(view().pose).head.p, far = (a, b) => route(a.x, a.z, b[0], b[1]).length;
  const spots = []; for (let x = -1.9; x <= 1.9; x += .1) for (let z = -1.3; z <= -.5; z += .1) if (standable(x, z, true, .1) && !underTable(x, z) && inSight(eye, x, z, TALL.prop) && inSight(eye, x, z, .012)) spots.push([x, z]);
  await until(() => shown.every(phone => phone.mouse), 5); const plans = shown.map(phone => spots.map(spot => ({ phone, spot, far: far(phone.mouse, spot) })).sort((a, b) => a.far - b.far)[0]).sort((a, b) => a.far - b.far);
  const prop = plans[0].phone, runner = shown.find(phone => phone !== prop), nook = plans[0].spot, room = ROOMS[roomAt(...nook)].name.toLowerCase();
  caption('Each phone follows its own mouse from behind. The stick is relative to the camera; drag the picture to turn it.');
  const crumb = [...runner.seen.crumbs].sort((a, b) => far(runner.mouse, [a.x, a.z]) - far(runner.mouse, [b.x, b.z]))[0];
  prop.go(...nook); runner.go(crumb.x, crumb.z); await frame(50);
  await prop.swing(170, 26, frame, 30); prop.go(...nook); await frame(20); await runner.swing(-150, 20, frame, 26); runner.go(crumb.x, crumb.z);
  await until(() => prop.arrived, 14); await prop.tap('Disguise'); await frame(8);
  caption(`${prop.name} reaches the ${room} and puts on a disguise: ${KIND_NAMES[prop.me?.kind] ?? 'a prop'}. ${runner.name} waits by a crumb: crumbs only count once the hunt is on.`);
  await until(() => runner.arrived, 12);
  await until(() => view().sub === 'hunt', RULES.hideMs / 1000 + 5);
  const hole = [...HOLES].sort((a, b) => far(runner.mouse, [a.x, a.z]) - far(runner.mouse, [b.x, b.z]))[0]; runner.go(hole.x + hole.nx * .06, hole.z + hole.nz * .06);

  // The hunt. The near rooms first; then the light crosses the far room where a prop is not a prop.
  caption('The sheet lifts. The glasses and the TV are sent only what the seeker’s head can see: behind walls and under tables stays blank.');
  await sweep([[1.3, .9], [-.25, .9], [-1.5, .9]], 30);
  caption(`The light lands on ${prop.name}: FREEZE. The phone’s camera drops and looks up at the giant.`);
  prop.stop(); await attend(prop.mouse.x + .3, prop.mouse.z + .1, 30); await attend(prop.mouse.x, prop.mouse.z, 90); await peek('freeze'); await frame(40);
  // The runner, meanwhile: home with the crumb. It tilts its camera low and round to the giant, who is searching rooms away from the gadget it means to set off.
  if (!runner.arrived) await until(() => runner.arrived || view().sub !== 'hunt', 6);
  const gadget = [...GADGETS].sort((a, b) => far(runner.mouse, [a.x, a.z]) - far(runner.mouse, [b.x, b.z]))[0], elsewhere = gadget.z > .25 ? [[-1.4, -.9], [1.4, -.9]] : [[-.25, .9], [1.3, .9]];
  caption(`${runner.name} drops the crumb in a mouse hole: two points. Drag the picture down and the camera looks up over the walls at the giant.`);
  const giant = unpackPose(view().pose).head.p, facing = Math.atan2(runner.mouse.x - giant[0], runner.mouse.z - giant[2]) - runner.seen.yaw;
  await attend(...elsewhere[0]); await runner.swing(-Math.atan2(Math.sin(facing), Math.cos(facing)) / .008, -150, frame, 36); await frame(50); await peek('tilt'); await attend(...elsewhere[1], 40); await runner.swing(0, 100, frame, 20);
  caption(`Every room has a gadget to set off. ${runner.name} heads for the ${gadget.name}.`);
  runner.go(gadget.x, gadget.z); await until(() => runner.arrived || view().sub !== 'hunt', 12);
  caption(`The ${gadget.name} goes off: two more points, and a lead. Running flat out leaves dust and swinging doors.`);
  // Bolt for the room next door; the seeker turns to the noise and follows the dust.
  const away = [...ROOMS].map(item => [(item.x0 + item.x1) / 2, (item.z0 + item.z1) / 2]).filter(spot => roomAt(...spot) !== roomAt(runner.mouse.x, runner.mouse.z) && standable(...spot, false)).sort((a, b) => far(runner.mouse, a) - far(runner.mouse, b))[0];
  runner.go(...away); await attend(gadget.at[0], gadget.at[2], 24, gadget.at[1]);
  for (let i = 0; i < 240 && view().sub === 'hunt' && !(runner.me?.exposed > 0) && !runner.mouse?.caught; i++) { await attend(runner.mouse.x, runner.mouse.z, 1); if (runner.arrived) runner.go(gadget.x, gadget.z + .3); }
  const quarry = readMice(view().mice).find(mouse => mouse.slot === runner.me?.slot);
  if (quarry && view().sub === 'hunt') { caption(runner.me?.exposed > 0 ? `Stared at while moving, ${runner.name} is spotted. A pinch on the ringed mouse is a catch: five points.` : `${runner.name} is seen in the open. A pinch on the ringed mouse is a catch: five points.`); runner.stop(); await seeker.poke(quarry, 50); await frame(50); }
  // A squeak from inside the light, and the wrong thing poked for it.
  if (view().sub === 'hunt') {
    await attend(prop.mouse.x, prop.mouse.z, 40); await prop.tap('Squeak'); await frame(20);
    const wrong = readProps(view().props).filter(item => !prop.seen.mice.some(mouse => Math.hypot(item.x - mouse.x, item.z - mouse.z) < .05)).sort((a, b) => Math.hypot(a.x - prop.mouse.x, a.z - prop.mouse.z) - Math.hypot(b.x - prop.mouse.x, b.z - prop.mouse.z))[0];
    caption(`${prop.name} squeaks from inside the light for three points. ${wearer} pokes the wrong thing: eight seconds gone.`);
    if (wrong) await seeker.poke(wrong, 50); await frame(60);
  }
  if (view().sub === 'hunt') {
    const table = [...RATTLES].filter(item => inSight(eye, item.x, item.z, item.tall)).sort((a, b) => Math.hypot(a.x, a.z - 1) - Math.hypot(b.x, b.z - 1))[0];
    caption('Tables, beds and benches rattle: whoever is under one is spotted. An empty one costs four seconds.');
    if (table) await seeker.poke(table, 50); await frame(50);
  }
  for (let i = 0; view().sub === 'hunt'; i++) await sweep([[1.3, .9], [1.4, -.9], [0, -.9], [-1.4, -.9], [-1.5, .9], [-.25, .9]].slice(i % 6, i % 6 + 1), 34);
  caption('Time. Every mouse is shown where it hid. Survivors score three; the seeker scores five a catch.');
  await attend(0, 0); await until(() => view().phase !== 'recap' && view().phase !== 'live', 20);
  const next = view().wearer && person(view().wearer)?.name;
  caption(`${next ? `${next} seeks next` : 'Then the results'}: the glasses go round until everyone has worn them. Computer mice fill a small party.`);
  await frame(140);
  recording = false; captions.at(-1).to = frames; log(`done: ${frames} frames, ${(frames / fps).toFixed(1)} s${stale ? `; ${stale} pictures were older than their step` : ''}`);
  for (const state of camera.values()) await state.cdp.send('Page.stopScreencast').catch(() => {});
  if (args.draft) throw new Error('A draft writes no video.');
  // Captions start on events, and some events come a second apart: hold each long enough to read, and the next one waits its turn.
  for (const [index, item] of captions.entries()) { item.from = Math.max(item.from, captions[index - 1]?.to ?? 0); item.to = Math.min(frames, Math.max(item.to, item.from + Math.round(Math.max(2.6, item.text.split(' ').length / 5.5) * fps))); }

  // The soundtrack: every effect the TV played, re-synthesized offline at the frame it happened.
  const duration = frames / fps;
  const wav = await tv.evaluate(async ([start, seconds]) => {
    const live = window.__partyXrSfx, events = (window.__partyXrSfxLog ?? []).filter(event => event.t >= start && event.t < start + seconds * 1000); if (!live || !events.length) return null;
    const rate = 22050, offline = new OfflineAudioContext(2, Math.ceil(rate * (seconds + 1)), rate), sfx = new live.constructor(live.recipes, offline);
    for (const event of events) { sfx.origin = (event.t - start) / 1000; sfx.recipes[event.name]?.(sfx, { pan: event.pan, gain: event.gain }); }
    const buffer = await offline.startRendering(), length = buffer.length, data = new DataView(new ArrayBuffer(44 + length * 4)), text = (at, value) => { for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i)); };
    text(0, 'RIFF'); data.setUint32(4, 36 + length * 4, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, length * 4, true);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1); for (let i = 0; i < length; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true); data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true); }
    let binary = ''; const bytes = new Uint8Array(data.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { base64: btoa(binary), events: events.length };
  }, [audioStart, duration]).catch(error => { log('no soundtrack:', error.message.split('\n')[0]); return null; });
  if (wav) { writeFileSync(`${work}/audio.wav`, Buffer.from(wav.base64, 'base64')); log(`soundtrack: ${wav.events} effects`); }

  // The backdrop and the captions, drawn by the browser so they use the collection's own fonts.
  const sheet = await openPage(browser, { viewport: { width: 1920, height: 1080 } }); await sheet.goto(base); await sheet.waitForLoadState('networkidle').catch(() => {});
  const paint = (boxes, labels, note, card) => sheet.evaluate(([panes, names, noteBox, captionBox]) => {
    document.body.innerHTML = ''; Object.assign(document.body.style, { margin: '0', background: '#05071a', overflow: 'hidden' });
    const add = (style, text = '') => { const node = document.createElement('div'); Object.assign(node.style, { position: 'absolute', boxSizing: 'border-box', color: '#fff6e5', fontFamily: 'Nunito, system-ui, sans-serif' }, style); node.textContent = text; document.body.append(node); return node; };
    const px = ([x, y, w, h]) => ({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    if (typeof captionBox === 'string') { document.body.style.background = document.documentElement.style.background = 'transparent'; add({ ...px([0, 0, 474, 312]), padding: '22px 26px', borderRadius: '18px', background: '#ffd24a', color: '#05071a', font: '800 30px/1.3 Nunito, system-ui, sans-serif', display: 'flex', alignItems: 'center' }, captionBox); return; }
    add({ ...px([0, 0, 1920, 1080]), background: 'radial-gradient(ellipse at 50% 0%, #1a2a6c 0%, #0b1030 55%, #05071a 100%)' });
    add({ left: '24px', top: '10px', font: '400 44px/1.2 "Lilita One", system-ui, sans-serif', color: '#ffd24a' }, 'Teapot Tiptoe');
    add({ right: '24px', top: '24px', font: '800 20px/1.2 Nunito, system-ui, sans-serif', color: '#a9b3e6', textAlign: 'right' }, 'Scripted demo in a real room · stand-in headset · software rendering');
    for (const [key, [x, y, w, h]] of Object.entries(panes)) { add({ ...px([x - 4, y - 4, w + 8, h + 8]), borderRadius: '12px', background: '#fff6e5' }); add({ ...px([x, y, w, h]), background: '#05071a' }); add({ left: `${x}px`, top: `${y - 30}px`, width: `${w}px`, font: '800 18px/1.2 Nunito, system-ui, sans-serif', letterSpacing: '.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', color: key === 'tv' ? '#ffd24a' : '#28c6e7' }, names[key]); }
    add({ ...px(noteBox), padding: '16px 20px', borderRadius: '14px', background: 'rgba(255, 246, 229, .07)', font: '700 19px/1.5 Nunito, system-ui, sans-serif', color: '#a9b3e6' }, 'No video is streamed. The glasses send their head pose in the dollhouse’s own frame; the server sends the TV and the glasses only what that head has a line of sight to, and each phone its own mouse’s view. Recorded by stepping one clock for the server and every page, so the speed is real though this machine draws WebGL in software.');
    add({ ...px(captionBox), borderRadius: '18px', background: 'rgba(255, 210, 74, .12)' });
  }, [boxes, labels, note, card]);
  await paint(Object.fromEntries(Object.entries(PANES).map(([key, box]) => [key, box.slice(0, 4)])), { tv: 'The TV: the house as the seeker’s head sees it', glasses: 'In the glasses (stand-in headset)', phone0: `${shown[0].name}’s phone`, phone1: `${shown[1].name}’s phone` }, NOTE, CAPTION);
  await sheet.evaluate(() => document.fonts.ready.then(() => true)); await sleep(300); await sheet.screenshot({ path: `${work}/backdrop.png` });
  for (const [index, item] of captions.entries()) { await paint({}, {}, NOTE, item.text); await sheet.screenshot({ path: `${work}/caption${index}.png`, clip: { x: 0, y: 0, width: CAPTION[2], height: CAPTION[3] }, omitBackground: true }); }
  writeFileSync(`${out.replace(/\.mp4$/, '')}-captions.json`, JSON.stringify(captions.map(item => ({ from: +(item.from / fps).toFixed(2), to: +(item.to / fps).toFixed(2), text: item.text })), null, 2));

  const inputs = ['-loop', '1', '-framerate', String(fps), '-i', `${work}/backdrop.png`], chain = []; let last = '0:v', count = 1;
  for (const [pane, [x, y, w, h, every]] of Object.entries(PANES)) { inputs.push('-framerate', String(fps / every), '-i', `${work}/${pane}/%05d.jpg`); chain.push(`[${count}:v]scale=${w}:${h}:flags=lanczos${every > 1 ? `,fps=${fps}` : ''}[p${count}];[${last}][p${count}]overlay=${x}:${y}:shortest=0[o${count}]`); last = `o${count++}`; }
  for (const [index, item] of captions.entries()) { inputs.push('-loop', '1', '-framerate', String(fps), '-i', `${work}/caption${index}.png`); chain.push(`[${last}][${count}:v]overlay=${CAPTION[0]}:${CAPTION[1]}:enable='between(t,${(item.from / fps).toFixed(3)},${(item.to / fps - .001).toFixed(3)})'[o${count}]`); last = `o${count++}`; }
  if (wav) inputs.push('-i', `${work}/audio.wav`);
  const encode = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${chain.join(';')};[${last}]format=yuv420p[v]`, '-map', '[v]', ...(wav ? ['-map', `${count}:a`, '-c:a', 'aac', '-b:a', '128k'] : []), '-t', duration.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (encode.status !== 0) throw new Error('ffmpeg failed.');
  log(`wrote ${out}: ${(statSync(out).size / 1048576).toFixed(1)} MB, ${duration.toFixed(1)} s`);
} catch (error) { failed = error; console.error('Recording failed:', error); if (!String(error).includes('A draft writes no video')) for (const page of await rig.diagnose(work)) log('page', page.page, JSON.stringify(page).slice(0, 700)); }
finally { await rig.close(); if (!args['keep-frames'] && !failed) rmSync(work, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
