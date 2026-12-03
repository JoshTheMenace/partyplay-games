/**
 * Records the demo video from the dev sandbox: the real rules, the real TV scene, the real stand-in headset and two real
 * phone screens in one page (no room server), driven by a script. Software WebGL cannot hold a frame rate, so the page's
 * clock is stepped: performance.now() and requestAnimationFrame are replaced, every frame advances time by 1/30 s, and a
 * screenshot is taken after each step. The sound log is replayed offline for the soundtrack. Run from the platform root:
 *
 *   npx vite --config packages/games/thin-air/dev/vite.config.mjs --host 127.0.0.1 --port 4440 &
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/thin-air/tools/record-demo.mjs --port 4440
 *
 * Writes output/xr-prototypes/thin-air/demo.mp4 (1920×1080, 30 fps, H.264 yuv420p) and keeps the frames with --keep.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { launch } from '../../../party-xr/tools/room.mjs';
import { draw, pinch } from './drive.mjs';
import { GUESSES, SHAPES } from './shapes.mjs';

const { values: args } = parseArgs({ options: { port: { type: 'string', default: '4400' }, out: { type: 'string', default: 'output/xr-prototypes/thin-air' }, seed: { type: 'string', default: '71' }, keep: { type: 'boolean', default: false }, limit: { type: 'string' } } });
const frames = `${args.out}/demo-frames`, STEP = 1000 / 30; rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
const browser = await launch(), context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
// A clock the recorder owns: nothing on the page moves unless a frame is stepped.
await context.addInitScript(() => {
  let now = 0, handle = 0; const queue = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = callback => { queue.set(++handle, callback); return handle; };
  window.cancelAnimationFrame = id => { queue.delete(id); };
  window.__step = ms => { now += ms; const due = [...queue.values()]; queue.clear(); for (const callback of due) callback(now); };
  window.__partyXrSfxLog = [];
});
const page = await context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
await page.goto(`http://127.0.0.1:${args.port}/?people=2&seconds=70&seed=${args.seed}`, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);

let recording = false, count = 0, clock = 0;
const view = () => page.evaluate(() => window.__thinAir.view());
/** Advance the page by `ms` of its own time, one video frame at a time. */
async function wait(ms) {
  for (let left = Math.max(1, Math.round(ms / STEP)); left > 0; left--) {
    await page.evaluate(step => window.__step(step), STEP); await page.evaluate(() => new Promise(done => setTimeout(done, 0))); clock += STEP;
    if (recording) await page.screenshot({ path: `${frames}/f${String(++count).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 93 });
  }
}
const caption = text => page.evaluate(value => { document.getElementById('sb-caption').textContent = value; }, text);
const until = async (check, what) => { for (let tries = 0; tries < 900; tries++) { if (await check()) return; await wait(STEP); } throw new Error(`Timed out: ${what}`); };
/** Type into a phone pane a few characters at a time, then send. */
async function type(pane, text) {
  const field = page.locator(`.sb-phone-${pane}`).getByPlaceholder('Type a guess');
  for (let end = 2; end < text.length + 2; end += 2) { await field.fill(text.slice(0, end)); await wait(90); }
  await wait(250); await page.locator(`.sb-phone-${pane}`).getByRole('button', { name: 'Guess', exact: true }).click(); await wait(150);
}

// Warm up off camera: shaders compile, fonts load, the first turn reaches "ready".
await until(async () => (await view()).phase === 'ready', 'the first turn');
await wait(600);
const { wearer, roster } = await view(), name = id => roster.find(seat => seat.id === id).name, guesser = wearer === 'p1' ? 1 : 0;
recording = true; const started = clock;
await caption('One person wears the XR glasses. Everyone else holds a phone. The TV shows it all.'); await wait(3600);
await caption(`The glasses ask who is wearing them, so the last artist cannot peek at the next word.`); await wait(900);
await pinch(page, 'unlock', undefined, wait); await wait(900);
await caption(`Only ${name(wearer)} sees the three secret words. They never reach the TV or the phones.`); await wait(4200);
// The hardest of the three cards that has a scripted drawing.
const cards = (await page.evaluate(() => window.__thinAir.secret())).choices.map(card => card.word), pick = cards.findLastIndex(card => SHAPES[card]);
if (pick < 0) throw new Error(`No scripted drawing for ${cards.join(', ')}: pick another --seed.`);
await pinch(page, 'cards', pick, wait); await until(async () => (await view()).phase === 'live', 'the turn');
const word = cards[pick], shape = SHAPES[word], [wrong, near] = GUESSES[word] ?? ['a tent with a hat', 'lighthouse'];
await caption('Pinch and hold to draw in mid-air. The TV shows the drawing grow, from the artist’s side and from the side.');
const pen = { wait, step: STEP, speed: .9 };
await draw(page, shape.slice(0, 2), pen);
await caption('Phones type guesses. Wrong ones go up on the TV, and float past in the glasses.');
await type(guesser, wrong); await draw(page, shape.slice(2, 3), pen);
await caption('A glance down finds the palette: six bright colours, undo, clear, done.');
await draw(page, shape.slice(3, 5), pen);
await caption('A near miss tells only that player. The room just sees that someone is close.');
await type(guesser, near); await wait(1300); await draw(page, shape.slice(5, 6), pen);
await caption('Got it! Faster guesses score more, and the artist scores for everyone who gets there.');
await type(guesser, word); await wait(700); await draw(page, shape.slice(6), pen);
await until(async () => (await view()).phase === 'recap', 'the reveal');
await caption('The reveal: the word, the points, the best wrong guesses, and one slow turn around the drawing.'); await wait(8800);
await until(async () => ['handoff', 'ready'].includes((await view()).phase), 'the next turn');
await caption('Then the next person wears the glasses. Scores belong to people, not to the headset.'); await wait(4200);
recording = false;
const seconds = (clock - started) / 1000, limit = Number(args.limit ?? 0);
console.log(`${count} frames, ${seconds.toFixed(1)} s`, errors.length ? errors : '');

// The soundtrack: every sound the TV and the glasses asked for, replayed offline at its logged time.
const log = await page.evaluate(start => window.__partyXrSfxLog.map(item => ({ ...item, t: item.t - start })).filter(item => item.t >= 0), started);
writeFileSync(`${args.out}/demo-audio.wav`, Buffer.from(await page.evaluate(([items, length]) => window.__thinAir.renderAudio(items, length), [log, seconds]), 'base64'));
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${frames}/f%05d.jpg`, '-i', `${args.out}/demo-audio.wav`, ...(limit ? ['-t', String(limit)] : []),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', `${args.out}/demo.mp4`], { stdio: 'inherit' });
if (!args.keep) { rmSync(frames, { recursive: true, force: true }); rmSync(`${args.out}/demo-audio.wav`, { force: true }); }
console.log(`${args.out}/demo.mp4`, `${log.length} sounds`);
