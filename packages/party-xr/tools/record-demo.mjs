/**
 * Demo recorder for XR games: one MP4 of a scripted session, with the TV mirror large and the wearer's own view and
 * two phones beside it, each labelled.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node --import tsx packages/party-xr/tools/record-demo.mjs \
 *     --build <isolated-run> --scenario packages/games/<id>/tools/demo.mjs [--port 4412] [--out output/xr-prototypes/<id>/demo.mp4]
 *     [--fps 30] [--max-seconds 120] [--keep-frames] [--frames-only]
 *
 * Use --frames-only with a game's custom composer to keep its panes, timeline and audio in <out>.frames and skip the generic MP4.
 *
 * Run it from the platform root, on a build made with `npm run build:isolated -- <run>` (never one that is being served).
 *
 * How it stays smooth on a machine that renders WebGL in software: nothing runs in real time. The recorder starts the party
 * server in this process with a clock it owns, and freezes every page's clock (Date, performance.now, timers and
 * requestAnimationFrame) with Playwright. Each video frame it moves all the clocks on by exactly 1/fps, lets the server
 * tick, lets every page run that slice of time, and takes a screenshot. A frame may take a second to produce; the video
 * plays at 30 fps. ffmpeg composes the panes; the soundtrack is the game's own synthesized effects, replayed offline at the
 * moments the TV played them.
 *
 * A scenario module's default export:
 *   { game, title, viaPicker?, phones: ['Sam', 'Bo'], subtitle?, headsetViewport?,
 *     phoneEvery?   photograph the phones every Nth video frame (default 3: ten pictures a second); 1 for games whose phones show fast 3D
 *     lobby?(ctx)   real time, before the clocks freeze: change settings through the real UI (ctx.tv is in the lobby)
 *     play(ctx)     frozen time: drive the session. ctx = { tv, headset, phones: [{ name, page }], frame(n), seconds(s),
 *                   until(test, maxSeconds), standIn(method, ...args), tap(page, text | { selector }), tapAt(page, x, y) } }
 * In `play`, advance time only with ctx.frame / ctx.seconds / ctx.until, and press things with ctx.tap or ctx.standIn:
 * Playwright's own click waits for animation frames that a frozen page does not have.
 */
import { frameCamera } from './frame-camera.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { claimHeadset, click, freezeRoom, hostGame, joinSeat, launch, openPage, readyPhone, rect, sleep } from './room.mjs';

const { values: args } = parseArgs({ options: { build: { type: 'string' }, scenario: { type: 'string' }, port: { type: 'string', default: '4412' }, out: { type: 'string' }, fps: { type: 'string', default: '30' }, 'max-seconds': { type: 'string', default: '120' }, 'keep-frames': { type: 'boolean', default: false }, 'frames-only': { type: 'boolean', default: false } } });
if (!args.build || !args.scenario) throw new Error('Usage: node --import tsx packages/party-xr/tools/record-demo.mjs --build <run> --scenario <module> [--port 4412] [--out <file.mp4>]');
const scenario = (await import(pathToFileURL(resolve(args.scenario)).href)).default, fps = Number(args.fps), frameMs = 1000 / fps, maxFrames = Number(args['max-seconds']) * fps;
const buildRoot = resolve('output/builds', args.build), build = JSON.parse(readFileSync(resolve(buildRoot, 'build.json'), 'utf8')), out = resolve(args.out ?? `output/xr-prototypes/${scenario.game}/demo.mp4`), work = `${out}.frames`;
rmSync(work, { recursive: true, force: true }); for (const pane of ['tv', 'wearer', 'phone0', 'phone1']) mkdirSync(`${work}/${pane}`, { recursive: true });
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

// The party server, in this process, on a clock this script owns. Real time until the freeze, then stepped.
process.env.PARTY_QA = build.qa ? '1' : '0';
const { createPartyApp } = await import(pathToFileURL(resolve('apps/party-server/src/app.ts')).href);
let frozenAt = null, virtualNow = 0;
const app = createPartyApp({ port: Number(args.port), assetRoot: resolve(buildRoot, 'client'), saveRoot: `${work}/saves`, qa: true, qaSeed: scenario.seed, stepped: true, now: () => frozenAt === null ? Date.now() : virtualNow });
await new Promise((done, fail) => { app.server.once('error', fail); app.server.listen(Number(args.port), '127.0.0.1', done); });
const base = `http://127.0.0.1:${args.port}`, browser = await launch();
let frames = 0, owed = 0, recording = false, failed = null;
try {
  // Pages log their sound effects for the soundtrack, and their animation frames belong to the recorder: callbacks queue up
  // and `__partyDemoFrame()` runs one batch, once per video frame. (Left to the frozen clock they would come every 16 ms,
  // drawing every scene twice per kept frame.) Until the freeze a timer runs the batches so the lobby behaves normally.
  const init = `window.__partyXrSfxLog = []; (() => { let next = 1, queue = new Map();
    const raf = callback => { const id = next++; queue.set(id, callback); return id; }, cancel = id => { queue.delete(id); };
    window.__partyDemoFrame = () => { const batch = queue; queue = new Map(); const now = performance.now(); for (const callback of batch.values()) { try { callback(now); } catch (error) { console.error(error); } } return batch.size; };
    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, get: () => raf, set() {} }); Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, get: () => cancel, set() {} });
    const idle = setInterval(() => { if (window.__partyDemoFrozen) clearInterval(idle); else window.__partyDemoFrame(); }, 33); })();`;
  const page = async (viewport, mobile = false) => { const opened = await openPage(browser, { viewport, mobile, init, quality: process.env.XR_QUALITY ?? 'balanced' }); await opened.clock.install(); return opened; };
  const tv = await page({ width: 1280, height: 720 }), headset = await page(scenario.headsetViewport ?? { width: 960, height: 540 }), names = (scenario.phones ?? ['Sam', 'Bo']).slice(0, 2), phones = [];
  for (const name of names) phones.push({ name, page: await page({ width: 390, height: 844 }, true) });
  const pages = [tv, headset, ...phones.map(phone => phone.page)], panes = [['tv', tv, 1], ['wearer', headset, 1], ...phones.map((phone, index) => [`phone${index}`, phone.page, scenario.phoneEvery ?? 3])];
  const camera = frameCamera();
  for (const page of pages) camera.add(page, await page.context().newCDPSession(page));
  // Real time: make the room the ordinary way.
  const code = await hostGame(tv, base, scenario.game, { viaPicker: scenario.viaPicker }); log('room', code);
  await joinSeat(headset, base, code, 'Glasses'); for (const phone of phones) await joinSeat(phone.page, base, code, phone.name);
  await claimHeadset(headset, { standIn: true }); for (const phone of phones) await readyPhone(phone.page);
  await tv.getByText('Everyone is ready').waitFor();
  const ctxBase = { tv, headset, phones, code, base, click, sleep, readyPhone };
  if (scenario.lobby) { await scenario.lobby(ctxBase); await tv.getByText('Everyone is ready').waitFor(); }

  await freezeRoom(pages, instant => { virtualNow = frozenAt = instant; });
  log('clocks frozen');
  const audioStart = await tv.evaluate(() => performance.now()), takes = [];
  const record = on => {
    if (on === recording) return;
    recording = on;
    const time = audioStart + virtualNow - frozenAt;
    if (on) takes.push({ start: time, offset: frames / fps, end: time });
    else takes.at(-1).end = time;
  };
  /** One video frame: move every clock on by 1/fps, let the server tick and the pages run it, and photograph the panes. */
  const frame = async (count = 1) => {
    for (let i = 0; i < count; i++) {
      if (frames >= maxFrames) throw new Error(`The scenario ran past --max-seconds ${args['max-seconds']}.`);
      // Whole milliseconds, with the remainder carried, so the server's clock and every page's clock stay locked for the whole video.
      owed += frameMs; const step = Math.round(owed); owed -= step;
      virtualNow += step; await sleep(28);
      // Each page runs its slice of time, then one batch of animation frames; `drew` is the real time its drawing was submitted.
      const drew = new Map(); await Promise.all(pages.map(async item => { await item.clock.runFor(step); const began = Date.now(), ran = await item.evaluate(() => window.__partyDemoFrame()); drew.set(item, ran ? began : 0); }));
      if (!recording) continue;
      await Promise.all(panes.map(([pane, item, every]) => frames % every ? null : camera.capture(item, `${work}/${pane}/${String(Math.floor(frames / every)).padStart(5, '0')}.jpg`, every === 1 ? drew.get(item) : 0)));
      if (++frames % 150 === 0) log(`${frames} frames (${(frames / fps).toFixed(0)} s of video)`);
    }
  };
  const ctx = {
    ...ctxBase, frame, rect, fps,
    seconds: s => frame(Math.round(s * fps)),
    /** Advance until `test()` (async, usually reading a page) is truthy; returns its value. */
    async until(test, maxSeconds = 30) { for (let i = 0; i < maxSeconds * fps; i++) { const value = await test(); if (value) return value; await frame(); } throw new Error('A scenario wait ran out of time.'); },
    standIn: (method, ...values) => headset.evaluate(([name, list]) => window.__partyXrStandIn?.[name](...list), [method, values]),
    /** Press a button by its text, or anything by selector, with a real pointer event and no waiting on animation frames. */
    async tap(item, target) { const box = await rect(item, target); if (!box) throw new Error(`Nothing to tap: ${JSON.stringify(target)}`); await item.mouse.click(box.x, box.y); },
    tapAt: (item, x, y) => item.mouse.click(x, y),
    record,
  };
  await camera.start();
  record(true); log('recording');
  await scenario.play(ctx);
  record(false); log(`scenario done: ${frames} frames, ${(frames / fps).toFixed(1)} s${camera.direct ? `; ${camera.direct} pictures captured directly` : ''}`);
  await camera.stop();

  // The soundtrack: every effect the TV played, re-synthesized offline at the frame it happened.
  const duration = frames / fps;
  writeFileSync(`${work}/timeline.json`, JSON.stringify({ fps, frames, takes, direct: camera.direct, seed: scenario.seed ?? 20260908, build: args.build, code, screens: pages.map(page => page.errors), disconnects: pages.map(page => page.drops) }, null, 2));
  const wav = await tv.evaluate(async ([takes, seconds]) => {
    const live = window.__partyXrSfx, events = [];
    // A cut removes a span of game time. Keep effects at the frame they played on, including after the last cut.
    for (const event of window.__partyXrSfxLog ?? []) {
      const take = takes.find(span => event.t >= span.start && event.t < span.end);
      if (take) events.push({ ...event, at: take.offset + (event.t - take.start) / 1000 });
    }
    if (!live || !events.length) return null;
    const rate = 44100, offline = new OfflineAudioContext(2, Math.ceil(rate * (seconds + 1)), rate), sfx = new live.constructor(live.recipes, offline);
    for (const event of events) { sfx.origin = event.at; sfx.recipes[event.name]?.(sfx, { pan: event.pan, gain: event.gain }); }
    const buffer = await offline.startRendering(), length = buffer.length, data = new DataView(new ArrayBuffer(44 + length * 4)), text = (at, value) => { for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i)); };
    text(0, 'RIFF'); data.setUint32(4, 36 + length * 4, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, length * 4, true);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1); for (let i = 0; i < length; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true); data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true); }
    let binary = ''; const bytes = new Uint8Array(data.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { base64: btoa(binary), events: events.length };
  }, [takes, duration]).catch(error => { log('no soundtrack:', error.message.split('\n')[0]); return null; });
  if (wav) { writeFileSync(`${work}/audio.wav`, Buffer.from(wav.base64, 'base64')); log(`soundtrack: ${wav.events} effects`); }

  if (args['frames-only']) log(`wrote ${frames} frames to ${work}`);
  else {
    // The backdrop: title, pane frames and labels, drawn by the browser so it uses the collection's own fonts.
    const layout = { tv: [16, 76, 880, 495], wearer: [912, 76, 352, 198], phone0: [912, 318, 170, 368], phone1: [1094, 318, 170, 368] };
    const backdrop = await openPage(browser, { viewport: { width: 1280, height: 720 } }); await backdrop.goto(base); await backdrop.waitForLoadState('networkidle').catch(() => {});
    await backdrop.evaluate(([title, subtitle, boxes, labels]) => {
      document.body.innerHTML = ''; Object.assign(document.body.style, { margin: '0', background: '#05071a', overflow: 'hidden' });
      const add = (style, text = '') => { const node = document.createElement('div'); Object.assign(node.style, { position: 'absolute', boxSizing: 'border-box', color: '#fff6e5', fontFamily: 'Nunito, system-ui, sans-serif' }, style); node.textContent = text; document.body.append(node); return node; };
      add({ left: '0', top: '0', width: '1280px', height: '720px', background: 'radial-gradient(ellipse at 50% 0%, #1a2a6c 0%, #0b1030 55%, #05071a 100%)' });
      add({ left: '18px', top: '8px', font: '400 30px/1.2 "Lilita One", system-ui, sans-serif', color: '#ffd24a' }, title);
      add({ right: '18px', top: '16px', font: '800 15px/1.2 Nunito, system-ui, sans-serif', color: '#a9b3e6', textAlign: 'right' }, subtitle);
      for (const [key, [x, y, w, h]] of Object.entries(boxes)) { add({ left: `${x - 3}px`, top: `${y - 3}px`, width: `${w + 6}px`, height: `${h + 6}px`, borderRadius: '10px', background: '#fff6e5' }); add({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, background: '#05071a' }); add({ left: `${x}px`, top: `${y - 25}px`, width: `${w}px`, font: '800 14px/1.2 Nunito, system-ui, sans-serif', letterSpacing: '.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: key === 'tv' ? '#ffd24a' : '#28c6e7' }, labels[key]); }
      add({ left: '16px', top: '582px', width: '880px', font: '700 17px/1.45 Nunito, system-ui, sans-serif', color: '#a9b3e6' }, labels.note);
    }, [scenario.title, scenario.subtitle ?? 'Scripted demo · stand-in headset · software rendering', layout, { tv: 'The TV: what the wearer sees, mirrored from their head pose', wearer: 'In the glasses (stand-in headset)', phone0: `${names[0] ?? 'Phone'}’s phone`, phone1: `${names[1] ?? 'Phone'}’s phone`, note: scenario.note ?? 'No video is streamed: the glasses send their pose, and the TV draws the same scene from it. Recorded by stepping a virtual clock, so playback speed is real even though this machine renders WebGL in software.' }]);
    await backdrop.evaluate(() => document.fonts.ready.then(() => true)); await sleep(300); await backdrop.screenshot({ path: `${work}/backdrop.png` });

    const inputs = ['-loop', '1', '-framerate', String(fps), '-i', `${work}/backdrop.png`, '-framerate', String(fps), '-i', `${work}/tv/%05d.jpg`, '-framerate', String(fps), '-i', `${work}/wearer/%05d.jpg`];
    const present = phones.map((_, index) => index).filter(index => existsSync(`${work}/phone${index}/00000.jpg`)); for (const index of present) inputs.push('-framerate', String(fps / (scenario.phoneEvery ?? 3)), '-i', `${work}/phone${index}/%05d.jpg`);
    if (wav) inputs.push('-i', `${work}/audio.wav`);
    const place = (key, input, tag, from, to) => `[${input}:v]scale=${layout[key][2]}:${layout[key][3]}:flags=lanczos${key.startsWith('phone') ? `,fps=${fps}` : ''}[${tag}];[${from}][${tag}]overlay=${layout[key][0]}:${layout[key][1]}:shortest=0[${to}]`;
    const chain = [place('tv', 1, 'tv', '0:v', 'a'), place('wearer', 2, 'we', 'a', 'b'), ...present.map((index, order) => place(`phone${index}`, 3 + order, `p${index}`, order ? `c${order - 1}` : 'b', `c${order}`))];
    const last = present.length ? `c${present.length - 1}` : 'b';
    const encode = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${chain.join(';')};[${last}]format=yuv420p[v]`, '-map', '[v]', ...(wav ? ['-map', `${3 + present.length}:a`, '-c:a', 'aac', '-b:a', '128k'] : []), '-t', duration.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', out], { stdio: 'inherit' });
    if (encode.status !== 0) throw new Error('ffmpeg failed.');
    log(`wrote ${out}: ${(statSync(out).size / 1048576).toFixed(1)} MB, ${duration.toFixed(1)} s`);
  }
} catch (error) { failed = error; console.error('Recording failed:', error); }
finally { await browser.close(); await app.close(); if (!args['keep-frames'] && !args['frames-only'] && !failed) rmSync(work, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
