/**
 * A real Wall Gremlins room on a clock the script owns. The party server runs in this process; a TV page, a stand-in
 * headset page and one page per phone join it the ordinary way; then every clock (the server's, and each page's Date,
 * performance.now, timers and requestAnimationFrame) is frozen and moved on together, one step at a time.
 *
 * Why: this box draws WebGL in software and is shared, so in real time a page manages a frame or two a second and the
 * room server drops it. Stepped, nothing can time out, a step takes as long as it takes, and what the pages show is exactly
 * what a fast machine would show at that instant. The QA flow steps coarsely and looks; the demo steps one video frame at
 * a time and films. The technique is the shared recorder's (packages/party-xr/tools/record-demo.mjs); this one adds
 * timed captions, stills, a 1920x1080 layout, more than two phones and unfilmed fast-forward.
 *
 * Run from the platform root on a build made with `npm run build:isolated -- wall-gremlins` that is not being served.
 */
import { MUSIC, MUSIC_LEVEL, musicMood } from '../src/audio.ts';
import { frameCamera } from '../../../party-xr/tools/frame-camera.mjs';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { claimHeadset, click, freezeRoom, hostGame, joinSeat, launch, openPage, readyPhone, rect, sleep } from '../../../party-xr/tools/room.mjs';

// Animation frames belong to the stage: callbacks queue up and `__partyDemoFrame()` runs one batch. Until the freeze a timer
// runs the batches so the lobby behaves normally. Sound effects are logged for the soundtrack.
const INIT = `window.__partyXrSfxLog = []; (() => { let next = 1, queue = new Map();
  const raf = callback => { const id = next++; queue.set(id, callback); return id; }, cancel = id => { queue.delete(id); };
  // CSS animations and transitions run on the compositor's real clock. Frozen, they are held and moved by the page's own
  // (stepped) clock instead, so a pulse or a slide plays at its true speed in the film and nothing repaints between steps.
  const born = new WeakMap(), sync = () => { if (!window.__partyDemoFrozen) return; const now = performance.now(); for (const animation of document.getAnimations()) { try { let start = born.get(animation); if (start === undefined) { start = now; born.set(animation, now); animation.pause(); } const end = animation.effect?.getComputedTiming().endTime ?? Infinity; if (now - start >= end) animation.finish(); else animation.currentTime = now - start; } catch {} } };
  window.__partyDemoFrame = () => { sync(); const batch = queue; queue = new Map(); const now = performance.now(); for (const callback of batch.values()) { try { callback(now); } catch (error) { console.error(error); } } sync(); return batch.size; };
  Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, get: () => raf, set() {} }); Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, get: () => cancel, set() {} });
  const idle = setInterval(() => { if (window.__partyDemoFrozen) clearInterval(idle); else window.__partyDemoFrame(); }, 33); })();`;
/** Where the panes go in the 1920x1080 film. */
const LAYOUT = { tv: [24, 100, 1216, 684], wearer: [1340, 100, 480, 270], phone0: [1270, 412, 302, 654], phone1: [1594, 412, 302, 654], caption: [24, 806, 1216, 250] };
const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts);

/**
 * Open a room and freeze it at "everyone is ready" in the lobby.
 *   people   names of the people on phones, in joining order; the first is in the room and Ready before the glasses join
 *   film     a directory to film into, or null to only play; `shown` names the two phones that get a pane
 *   lobby    async (ctx) => {} run in real time before the freeze, to change settings through the real UI
 */
export async function openStage({ build = 'wall-gremlins', port, people = ['Sam', 'Bo'], fps = 30, film = null, shown = people.slice(0, 2), lobby, phoneSize = () => ({ width: 390, height: 844 }), quality = process.env.XR_QUALITY ?? 'low' }) {
  const buildRoot = resolve('output/builds', build), meta = JSON.parse(readFileSync(resolve(buildRoot, 'build.json'), 'utf8')), work = film ?? resolve(buildRoot, `../.wall-gremlins-stage-${port}`);
  if (film) { rmSync(film, { recursive: true, force: true }); for (const pane of ['tv', 'wearer', 'phone0', 'phone1']) mkdirSync(`${film}/${pane}`, { recursive: true }); }
  process.env.PARTY_QA = meta.qa ? '1' : '0';
  const { createPartyApp } = await import(pathToFileURL(resolve('apps/party-server/src/app.ts')).href);
  let frozenAt = null, virtualNow = 0;
  // `qa: true` also fixes the room's seed, so the house is the same every run.
  const app = createPartyApp({ port: Number(port), assetRoot: resolve(buildRoot, 'client'), saveRoot: `${work}/saves`, qa: true, stepped: true, now: () => frozenAt === null ? Date.now() : virtualNow });
  await new Promise((done, fail) => { app.server.once('error', fail); app.server.listen(Number(port), '127.0.0.1', done); });
  const base = `http://127.0.0.1:${port}`, browser = await launch(), frameMs = 1000 / fps;
  const page = async (viewport, mobile = false) => { const opened = await openPage(browser, { viewport, mobile, init: INIT, quality }); await opened.clock.install(); return opened; };
  const tv = await page({ width: 1280, height: 720 }), headset = await page({ width: 960, height: 540 }), phones = [];
  for (const [index, name] of people.entries()) phones.push({ name, page: await page(phoneSize(index), true) });
  const pages = [tv, headset, ...phones.map(phone => phone.page)], named = name => phones.find(phone => phone.name === name)?.page;
  const panes = film ? [['tv', tv, 1], ['wearer', headset, 1], ...shown.map((name, index) => [`phone${index}`, named(name), 2])].filter(pane => pane[1]) : [];
  // Pictures come from the DevTools screencast: the compositor hands over each frame it has already drawn. Each carries the
  // real time it was made, so after a page has drawn a step the stage waits for a frame made after that moment.
  const sessions = new Map(), session = async item => { if (!sessions.has(item)) sessions.set(item, await item.context().newCDPSession(item)); return sessions.get(item); }, camera = frameCamera();
  for (const [, page] of panes) camera.add(page, await session(page));
  let frames = 0, owed = 0, recording = false, steps = 0; const spent = { step: 0, photo: 0 };
  const captions = [], marks = [], music = [];
  let failed = null;
  const close = async () => { await browser.close().catch(() => {}); await app.close().catch(() => {}); if (!film) rmSync(work, { recursive: true, force: true }); };
  try {
    const code = await hostGame(tv, base, 'wall-gremlins'); log('room', code);
    // A phone first, then the glasses: who joined first must never decide who wears them.
    for (const phone of phones) await joinSeat(phone.page, base, code, phone.name); if (phones[0]) await readyPhone(phones[0].page);
    await joinSeat(headset, base, code, 'Glasses'); await claimHeadset(headset, { standIn: true }); for (const phone of phones.slice(1)) await readyPhone(phone.page);
    await tv.getByText('Everyone is ready').waitFor();
    const ctx = { tv, headset, phones, code, base, fps, click, sleep, readyPhone, named };
    if (lobby) { await lobby(ctx); await tv.getByText('Everyone is ready').waitFor(); }
    await freezeRoom(pages, instant => { virtualNow = frozenAt = instant; });
    log('clocks frozen');
    /** Every clock moves on by `ms`; the pages in `draw` (default: all) then run one batch of animation frames. */
    const step = async (ms, draw = pages) => {
      virtualNow += ms; steps++; await sleep(28);
      const drew = new Map();
      await Promise.all(pages.map(async item => {
        await item.clock.runFor(ms);
        if (!draw.includes(item)) return;
        const track = recording && item === tv;
        const [ran, view] = await item.evaluate(track => {
          const ran = window.__partyDemoFrame(), view = track && window.__wallGremlins?.view;
          return [ran, view ? { awake: view.awake, turn: view.turn } : null];
        }, track);
        if (track) {
          const mood = musicMood(view);
          if (mood !== music.at(-1)?.mood) music.push({ mood, at: frames / fps });
        }
        drew.set(item, ran ? Date.now() : 0);
      }));
      return drew;
    };
    /** One film frame (1/fps), photographed if the camera is rolling. */
    const frame = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        owed += frameMs; const ms = Math.round(owed); owed -= ms; const began = Date.now(), drew = await step(ms); spent.step += Date.now() - began;
        if (!recording) continue;
        const shot = Date.now(); await Promise.all(panes.map(([pane, item, every]) => frames % every ? null : camera.capture(item, `${film}/${pane}/${String(Math.floor(frames / every)).padStart(5, '0')}.jpg`, every === 1 ? drew.get(item) : 0))); spent.photo += Date.now() - shot;
        if (++frames % 50 === 0) { log(`${frames} frames (${(frames / fps).toFixed(1)} s of film); last 50: ${(spent.step / 50).toFixed(0)} ms stepping, ${(spent.photo / 50).toFixed(0)} ms photographing each`); spent.step = spent.photo = 0; }
      }
    };
    Object.assign(ctx, {
      frame, rect, pages,
      /** The room's clock, in milliseconds. */
      now: () => virtualNow,
      /** Load a page again under the frozen clock, as a phone that slept or a TV that was refreshed does, and step until `selector` is back. */
      async reload(item, selector, maxSeconds = 60) {
        await item.reload({ waitUntil: 'commit' });
        for (let i = 0; i < maxSeconds * 10; i++) { const back = await item.evaluate(wanted => { window.__partyDemoFrozen = true; return !!document.querySelector(wanted); }, selector).catch(() => false); if (back) return true; await step(100); }
        return false;
      },
      /** Glasses off (or a phone locked): the page stops being visible; `false` puts it back. */
      hidden: (item, off) => item.evaluate(gone => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => gone ? 'hidden' : 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => gone }); document.dispatchEvent(new Event('visibilitychange')); }, off),
      seconds: s => frame(Math.round(s * fps)),
      /** Unfilmed fast-forward: `ms` at a time; the headset draws every step (its frame loop is the wearer's hands), the rest every `every`th. */
      async skip(seconds, { ms = 100, every = 4, test } = {}) { for (let i = 0; i < seconds * 1000 / ms; i++) { await step(ms, steps % every ? [headset] : pages); if (test && i % 2 === 0) { const value = await test(); if (value) return value; } } return null; },
      /** Advance film frames until `test()` (async) is truthy; returns its value. */
      async until(test, maxSeconds = 30) { for (let i = 0; i < maxSeconds * fps; i++) { const value = await test(); if (value) return value; await frame(); } throw new Error('A wait in the script ran out of time.'); },
      standIn: (method, ...values) => headset.evaluate(([name, list]) => window.__partyXrStandIn?.[name](...list), [method, values]),
      /** Press a button by its text, or anything by selector, with a real pointer event and no waiting on animation frames. */
      async tap(item, target) { const box = await rect(item, target); if (!box) throw new Error(`Nothing to tap: ${JSON.stringify(target)}`); await item.mouse.click(box.x, box.y); },
      tapAt: (item, x, y) => item.mouse.click(x, y),
      /** A PNG of one page as it stands (time is frozen, so this can be slow without hurting anything). */
      async snap(item, file) { mkdirSync(dirname(file), { recursive: true }); const cdp = await session(item); writeFileSync(file, Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
      /** The line under the TV from this frame on (null clears it). */
      caption(text) { const last = captions.at(-1); if (last && last.to === null) last.to = frames; if (text) captions.push({ from: frames, to: null, text }); },
      /** Keep this frame as a still. */
      mark(name) { marks.push({ name, frame: frames }); },
      errors: () => Object.fromEntries([['tv', tv], ['glasses', headset], ...phones.map(phone => [phone.name, phone.page])].map(([name, item]) => [name, item.errors]).filter(([, list]) => list.length)),
      async roll() { await camera.start(); ctx.audioStart = await tv.evaluate(() => performance.now()); recording = true; log('rolling'); },
      /** Stop filming and write the film: panes, labels, captions, soundtrack; then the stills. */
      async cut({ out, title, subtitle, labels = {}, shots }) {
        recording = false; const duration = frames / fps; ctx.caption(null); log(`cut: ${frames} frames, ${duration.toFixed(1)} s${camera.direct ? `; ${camera.direct} pictures captured directly` : ''}`);
        await camera.stop();
        // The soundtrack: every effect the TV played, re-synthesized offline at the frame it happened.
        const wav = await tv.evaluate(async ([start, seconds, cues, urls, levels]) => {
          const live = window.__partyXrSfx, events = (window.__partyXrSfxLog ?? []).filter(event => event.t >= start && event.t < start + seconds * 1000); if (!live || !events.length) return null;
          const rate = 44100, offline = new OfflineAudioContext(2, Math.ceil(rate * (seconds + 1)), rate), sfx = new live.constructor(live.recipes, offline);
          for (const event of events) { sfx.origin = (event.t - start) / 1000; sfx.recipes[event.name]?.(sfx, { pan: event.pan, gain: event.gain }); }
          // Match the TV's music changes on the film clock, even when the browser renders slowly.
          const loop = async (url, at) => {
            const response = await fetch(url);
            const player = offline.createBufferSource(), gain = offline.createGain();
            player.buffer = await offline.decodeAudioData(await response.arrayBuffer());
            player.loop = true; gain.gain.value = 0; player.connect(gain); gain.connect(offline.destination); player.start(at);
            return { level: gain.gain, rate: player.playbackRate };
          };
          const dread = await loop(urls.dread, 0);
          let comedy;
          for (const { mood, at } of cues) {
            const between = mood === 'between';
            if (between) comedy = await loop(urls.comedy, at);
            dread.level.setTargetAtTime(between ? 0 : levels[mood], at, between ? .1 : .5);
            dread.rate.setTargetAtTime(mood === 'awake' ? 1.07 : 1, at, 1);
            comedy?.level.setTargetAtTime(between ? levels.between : 0, at, .1);
          }
          const buffer = await offline.startRendering(), length = buffer.length, data = new DataView(new ArrayBuffer(44 + length * 4)), text = (at, value) => { for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i)); };
          text(0, 'RIFF'); data.setUint32(4, 36 + length * 4, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, length * 4, true);
          const left = buffer.getChannelData(0), right = buffer.getChannelData(1); for (let i = 0; i < length; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true); data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true); }
          let binary = ''; const bytes = new Uint8Array(data.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { base64: btoa(binary), events: events.length };
        }, [ctx.audioStart, duration, music, MUSIC, MUSIC_LEVEL]).catch(error => { log('no soundtrack:', error.message.split('\n')[0]); return null; });
        if (wav) { writeFileSync(`${film}/audio.wav`, Buffer.from(wav.base64, 'base64')); log(`soundtrack: ${wav.events} effects`, music); }
        // The backdrop and the captions are drawn by the browser, so they use the collection's own fonts.
        const board = await openPage(browser, { viewport: { width: 1920, height: 1080 } }); await board.goto(base); await board.waitForLoadState('networkidle').catch(() => {});
        const paint = (kind, payload) => board.evaluate(([what, data, boxes]) => {
          document.body.innerHTML = ''; Object.assign(document.body.style, { margin: '0', background: what === 'backdrop' ? '#05071a' : 'transparent', overflow: 'hidden' }); document.documentElement.style.background = 'transparent';
          const add = (style, text = '') => { const node = document.createElement('div'); Object.assign(node.style, { position: 'absolute', boxSizing: 'border-box', color: '#fff6e5', fontFamily: 'Nunito, system-ui, sans-serif' }, style); node.textContent = text; document.body.append(node); return node; };
          if (what === 'caption') { add({ left: '0', top: '0', width: `${boxes.caption[2]}px`, height: `${boxes.caption[3]}px`, padding: '26px 34px', borderRadius: '18px', borderLeft: '10px solid #ffd24a', background: 'rgba(20,28,74,.92)', font: '800 39px/1.32 Nunito, system-ui, sans-serif', display: 'flex', alignItems: 'center' }, data); return; }
          add({ left: '0', top: '0', width: '1920px', height: '1080px', background: 'radial-gradient(ellipse at 40% 0%, #1b2b70 0%, #0b1030 55%, #05071a 100%)' });
          add({ left: '26px', top: '12px', font: '400 46px/1.2 "Lilita One", system-ui, sans-serif', color: '#ffd24a' }, data.title);
          add({ right: '26px', top: '30px', font: '800 19px/1.2 Nunito, system-ui, sans-serif', color: '#a9b3e6', textAlign: 'right' }, data.subtitle);
          for (const [key, [x, y, w, h]] of Object.entries(boxes)) { if (key === 'caption') continue; add({ left: `${x - 4}px`, top: `${y - 4}px`, width: `${w + 8}px`, height: `${h + 8}px`, borderRadius: '12px', background: '#fff6e5' }); add({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, background: '#05071a' }); add({ left: `${x}px`, top: `${y - 30}px`, width: `${w}px`, font: '800 17px/1.2 Nunito, system-ui, sans-serif', letterSpacing: '.07em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: key === 'tv' ? '#ffd24a' : '#28c6e7' }, data.labels[key]); }
        }, [kind, payload, LAYOUT]);
        await paint('backdrop', { title, subtitle, labels: { tv: 'The TV', wearer: 'In the glasses (stand-in headset)', phone0: `${shown[0] ?? 'Phone'}’s phone`, phone1: `${shown[1] ?? 'Phone'}’s phone`, ...labels } });
        await board.evaluate(() => document.fonts.ready.then(() => true)); await sleep(300); await board.screenshot({ path: `${film}/backdrop.png` });
        for (const [index, caption] of captions.entries()) { await paint('caption', caption.text); await board.screenshot({ path: `${film}/caption${index}.png`, omitBackground: true, clip: { x: 0, y: 0, width: LAYOUT.caption[2], height: LAYOUT.caption[3] } }); }
        await board.context().close();
        const inputs = ['-loop', '1', '-framerate', String(fps), '-i', `${film}/backdrop.png`, '-framerate', String(fps), '-i', `${film}/tv/%05d.jpg`, '-framerate', String(fps), '-i', `${film}/wearer/%05d.jpg`];
        const filmed = panes.filter(pane => pane[0].startsWith('phone')).map(pane => pane[0]); for (const pane of filmed) inputs.push('-framerate', String(fps / 2), '-i', `${film}/${pane}/%05d.jpg`);
        for (const index of captions.keys()) inputs.push('-loop', '1', '-framerate', String(fps), '-i', `${film}/caption${index}.png`);
        if (wav) inputs.push('-i', `${film}/audio.wav`);
        const chain = []; let last = '0:v', tag = 0;
        const place = (key, input) => { const [x, y, w, h] = LAYOUT[key], next = `v${++tag}`; chain.push(`[${input}:v]scale=${w}:${h}:flags=lanczos${key.startsWith('phone') ? `,fps=${fps}` : ''}[s${tag}];[${last}][s${tag}]overlay=${x}:${y}:shortest=0:eof_action=repeat[${next}]`); last = next; };
        place('tv', 1); place('wearer', 2); filmed.forEach((pane, order) => place(pane, 3 + order));
        captions.forEach((caption, order) => { const next = `v${++tag}`; chain.push(`[${last}][${3 + filmed.length + order}:v]overlay=${LAYOUT.caption[0]}:${LAYOUT.caption[1]}:enable='gte(t,${((caption.from - .5) / fps).toFixed(4)})*lt(t,${(((caption.to ?? frames) - .5) / fps).toFixed(4)})'[${next}]`); last = next; });
        mkdirSync(dirname(out), { recursive: true });
        const encode = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', `${chain.join(';')};[${last}]format=yuv420p[v]`, '-map', '[v]', ...(wav ? ['-map', `${3 + filmed.length + captions.length}:a`, '-c:a', 'aac', '-b:a', '128k'] : []), '-t', duration.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', out], { stdio: 'inherit' });
        if (encode.status !== 0) throw new Error('ffmpeg failed.');
        log(`wrote ${out}: ${(statSync(out).size / 1048576).toFixed(1)} MB, ${duration.toFixed(1)} s`);
        if (shots) { mkdirSync(shots, { recursive: true }); for (const [index, mark] of marks.entries()) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (Math.min(frames - 1, mark.frame) / fps).toFixed(3), '-i', out, '-frames:v', '1', `${shots}/${String(index + 1).padStart(2, '0')}-${mark.name}.png`], { stdio: 'inherit' }); log(`stills: ${marks.map(mark => mark.name).join(', ')}`); }
        writeFileSync(`${film}/captions.json`, JSON.stringify({ fps, frames, captions, marks, music }, null, 2));
      },
      close,
    });
    Object.defineProperties(ctx, { frames: { get: () => frames }, filmSeconds: { get: () => frames / fps }, steps: { get: () => steps } });
    return ctx;
  } catch (error) { failed = error; await close(); throw failed; }
}
