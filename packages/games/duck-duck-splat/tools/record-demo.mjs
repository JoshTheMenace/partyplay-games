/**
 * Records the demo video: the TV mirror large, the wearer's own view and two phone screens beside it, each labelled.
 *
 * Software WebGL on the dev box cannot draw this in real time, so nothing is captured in real time. Four pages of the dev
 * sandbox (dev/sandbox.tsx ?demo=1) each run the real rules with the same seed and the same scripted session (dev/demo.ts);
 * the recorder installs a fake clock in every page, steps it one video frame at a time and takes a screenshot, so the video
 * is exact at 30 fps however long a frame takes to draw. The soundtrack is rendered offline from the TV page's log of sound
 * effects with the game's own WebAudio recipes. ffmpeg lays the pieces out and encodes H.264.
 *
 * From the platform root. Record from a static build of the sandbox, not its dev server: a dev server reloads the pages
 * whenever anybody saves a file they import, which restarts the scripted game in the middle of a capture.
 *   DDS_PUBLIC=<a folder holding public/fonts> npx vite build --config packages/games/duck-duck-splat/dev/vite.config.mjs --outDir <scratch>/sandbox --emptyOutDir
 *   npx vite preview --config packages/games/duck-duck-splat/dev/vite.config.mjs --outDir <scratch>/sandbox --host 127.0.0.1 --port 4438
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/duck-duck-splat/tools/record-demo.mjs \
 *     --sandbox http://127.0.0.1:4438 --out output/xr-prototypes/duck-duck-splat --seconds 78
 * About a second of capture per video frame on a loaded box without a GPU.
 * --frames <dir> keeps the captured frames there; --compose-only reuses them.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GL_ARGS, openPage, playwright } from './room.mjs';

const arg = (name, fallback) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? fallback : process.argv[at + 1]; }, flag = name => process.argv.includes(`--${name}`);
const sandbox = arg('sandbox', 'http://127.0.0.1:4439'), out = resolve(arg('out', 'output/xr-prototypes/duck-duck-splat')), seconds = Number(arg('seconds', '78')), FPS = 30, frames = Math.round(seconds * FPS);
const work = resolve(arg('frames', `${out}/demo-frames`)), query = 'demo=1&people=3&turn=60&seed=7&names=Mia,Sam,Jo';
/** `every`: capture one frame in this many video frames. The TV is full rate; the small panels are half rate. */
const PANELS = [
  { id: 'tv', url: `${sandbox}/?role=tv&fps=30&${query}`, viewport: { width: 1280, height: 720 }, every: 1 },
  { id: 'glasses', url: `${sandbox}/?role=headset&fps=15&${query}`, viewport: { width: 960, height: 540 }, every: 2 },
  { id: 'phone-a', url: `${sandbox}/?role=phone&seat=0&fps=15&${query}`, viewport: { width: 390, height: 844 }, mobile: true, every: 2 },
  { id: 'phone-b', url: `${sandbox}/?role=phone&seat=1&fps=15&${query}`, viewport: { width: 390, height: 844 }, mobile: true, every: 2 },
];
mkdirSync(out, { recursive: true });

if (!flag('compose-only')) {
  rmSync(work, { recursive: true, force: true }); for (const panel of PANELS) mkdirSync(`${work}/${panel.id}`, { recursive: true });
  const browser = await playwright().chromium.launch({ headless: true, args: GL_ARGS });
  try {
    const pages = [];
    for (const panel of PANELS) {
      const page = await openPage(browser, { viewport: panel.viewport, mobile: panel.mobile, init: panel.id === 'tv' ? () => { window.__partyXrSfxLog = []; } : undefined });
      await page.clock.install({ time: new Date('2026-12-01T20:00:00Z') }); await page.goto(panel.url); await page.clock.pauseAt(new Date('2026-12-01T20:10:00Z'));
      // From the pause on, the page's timers and animation frames run only when the clock is stepped: step it until the scene has drawn.
      for (let i = 0; i < 400 && !await page.locator('[data-ready]').count(); i++) await page.clock.runFor(50);
      if (!await page.locator('[data-ready]').count()) throw new Error(`${panel.id} never became ready: ${page.errors.slice(0, 3).join(' | ')}`);
      await page.clock.runFor(500);
      pages.push({ ...panel, page }); console.log('ready', panel.id);
    }
    // From here every page plays the same game: its clock starts now and moves only when this loop moves it.
    for (const { page } of pages) await page.evaluate(() => { window.__demoStartAt = Date.now(); window.__demoPerf = performance.now(); });
    const began = Date.now();
    for (let frame = 0; frame < frames; frame++) {
      await Promise.all(pages.map(async ({ id, page, every }) => {
        if (frame % every) return;
        await page.clock.runFor(1000 / FPS * every);
        // The game only moves when the clock is stepped, so a screenshot that times out on a busy machine is simply taken again.
        for (let attempt = 0; ; attempt++) { try { await page.screenshot({ path: `${work}/${id}/${String(frame / every).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92, timeout: 120000 }); break; } catch (error) { if (attempt >= 5) throw error; } }
      }));
      if (frame % 150 === 0) console.log(`frame ${frame}/${frames}`, `${Math.round((Date.now() - began) / 1000)} s`, await pages[0].page.evaluate(() => document.querySelector('canvas[data-phase]')?.dataset.phase));
    }
    // The soundtrack: every effect the TV played, at the instant it played it, through the game's own recipes.
    const wav = await pages[0].page.evaluate(async seconds => {
      const { RECIPES, XrSfx } = window.__demoAudio, rate = 44100, context = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), sfx = new XrSfx(RECIPES, context);
      for (const entry of window.__partyXrSfxLog) { const at = (entry.t - window.__demoPerf) / 1000; if (at < 0 || at > seconds) continue; sfx.origin = at; RECIPES[entry.name]?.(sfx, { pan: entry.pan, gain: entry.gain }); }
      const buffer = await context.startRendering(), left = buffer.getChannelData(0), right = buffer.getChannelData(1), bytes = new Uint8Array(44 + left.length * 4), view = new DataView(bytes.buffer);
      const text = (at, value) => { for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i); };
      text(0, 'RIFF'); view.setUint32(4, 36 + left.length * 4, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, left.length * 4, true);
      for (let i = 0; i < left.length; i++) { view.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true); view.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true); }
      let binary = ''; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { base64: btoa(binary), effects: window.__partyXrSfxLog.length };
    }, seconds);
    writeFileSync(`${work}/sound.wav`, Buffer.from(wav.base64, 'base64')); console.log('sound effects', wav.effects);
    for (const { id, page } of pages) if (page.errors.length) console.log('errors', id, page.errors.slice(0, 4));
  } finally { await browser.close(); }
}

// Layout, 1920×1080: the TV at its own size on the left, the wearer's view and the two phones in a column on the right.
const FONT = resolve('public/fonts/LilitaOne-Regular.ttf'), BODY = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const label = (text, x, y, size = 30, color = '0xfff6e5') => `drawtext=fontfile=${existsSync(FONT) ? FONT : BODY}:text='${text}':x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}`;
const caption = (text, from, to) => `drawtext=fontfile=${existsSync(FONT) ? FONT : BODY}:text='${text}':x=40+(1280-text_w)/2:y=958:fontsize=46:fontcolor=0xffd24a:enable='between(t,${from},${to})'`;
// What to look for, timed against the script in dev/demo.ts (the turn goes live 4.3 s in; run the script in Node to see its timeline).
const CAPTIONS = [['One wears the glasses. Everyone else gets a slingshot.', .3, 4.2], ['A phone pulls back and lets fly…', 5.7, 7.6], ['…and the wearer leans out of the way. Dodge +1', 7.7, 10.2], ['A close shave scores more. +2', 10.6, 13.4],
  ['Caught flat-footed. A hit is +3 to the thrower', 14.2, 16.2], ['The golden doughnut. Lean in and catch it for +5', 16.4, 20.4], ['Swat one out of the air with a hand. +3', 21.4, 24.6], ['The rubber chicken weaves', 25.6, 28.6],
  ['A water balloon soaks you if it lands close', 29.8, 33.4], ['Sixty seconds, then the turn is scored', 63.4, 67.4], ['The next person wears the glasses. People win, not the device.', 67.8, 77.6]];
const filter = [
  `color=c=0x05071a:s=1920x1080:r=${FPS}[bg]`,
  `[0:v]scale=1280:720,setsar=1[tv]`, `[1:v]scale=544:306,setsar=1[hs]`, `[2:v]scale=264:572,setsar=1[pa]`, `[3:v]scale=264:572,setsar=1[pb]`,
  `[bg][tv]overlay=40:150:shortest=1[a]`, `[a][hs]overlay=1344:150[b]`, `[b][pa]overlay=1344:498[c]`, `[c][pb]overlay=1624:498[d]`,
  `[d]${[label('DUCK DUCK SPLAT', 40, 34, 64, '0xffd24a'), label('XR prototype · scripted demo · stand-in headset, no glasses · software rendering', 600, 62, 24, '0xa9b3e6'), label('THE TV  ·  mirrors what the wearer sees', 40, 112), label('IN THE GLASSES', 1344, 112), label('PHONE · MIA', 1344, 464, 26), label('PHONE · SAM', 1624, 464, 26), ...CAPTIONS.map(([text, from, to]) => caption(text, from, to))].join(',')}[v]`,
].join(';');
const input = (id, rate) => ['-framerate', String(rate), '-i', `${work}/${id}/%05d.jpg`], sound = existsSync(`${work}/sound.wav`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input('tv', FPS), ...input('glasses', FPS / 2), ...input('phone-a', FPS / 2), ...input('phone-b', FPS / 2), ...(sound ? ['-i', `${work}/sound.wav`] : []),
  '-filter_complex', filter, '-map', '[v]', ...(sound ? ['-map', '4:a', '-c:a', 'aac', '-b:a', '128k'] : []), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', String(seconds), `${out}/demo.mp4`], { stdio: 'inherit' });
console.log(`${out}/demo.mp4`);
if (!flag('keep') && !flag('compose-only') && !process.argv.includes('--frames')) rmSync(work, { recursive: true, force: true });
