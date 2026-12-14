/**
 * Renders every sound of the game offline and measures it. From the platform root:
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/duck-duck-splat/tools/sound-check.mjs [--out output/xr-prototypes/duck-duck-splat/sound]
 * The recipes (src/audio.ts) and the player (party-xr's XrSfx, with its limiter) are bundled as they ship and run in headless
 * Chromium through an OfflineAudioContext at 48 kHz. For each sound: how long it is, its peak and its level (RMS while it
 * sounds), samples at full scale (clipping) and where its energy sits (spectral centroid). Then:
 *   - how alike any two event sounds are (one minus the cosine between their shapes in time and pitch: loudness, as the
 *     square root of energy, in twenty-four twentieths of a second by twenty-seven third-octave bands, about the ear's own
 *     resolution), and the same among the whistles alone, since those are what the wearer dodges by;
 *   - left from right: every whistle as the glasses play it for a chef 8, 16 and 24 degrees off straight ahead on each side
 *     (the stretch is `EAR` in src/audio.ts), and how many dB apart the two ears are;
 *   - the loudest moment of a busy second (rush-hour music, a volley's worth of whistles, splats, a swat, a cheer, the roll);
 *   - a WAV of every sound in turn, then each whistle left, right, left, to listen to.
 * Foods that are dodged the same way share a voice across kitchens on purpose (a pie, a bun and a scoop all fall in pitch),
 * so whistles are compared only with what can be in the air beside them: their own kitchen's menu, its gadget and its big one.
 * It fails (exit 1) on clipping, on an event sound more than 12 dB from the middle of the pack, on a music bar less than
 * 6 dB under that middle, on two cues closer than 0.1 (two whistles of one kitchen: 0.15), or on a whistle whose ears are
 * less than 6 dB apart for the chef nearest the middle, or louder in the wrong ear.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { launch } from '../../../party-xr/tools/room.mjs';

const at = process.argv.indexOf('--out'), out = at < 0 ? 'output/xr-prototypes/duck-duck-splat/sound' : process.argv[at + 1];
const bundle = (await build({ stdin: { contents: `export { RECIPES, EAR, earOf } from './packages/games/duck-duck-splat/src/audio.ts'; export { KITCHENS, KITCHEN_IDS, foodsOf } from './packages/games/duck-duck-splat/src/model.ts'; export { XrSfx } from './packages/party-xr/src/sfx.ts';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'iife', globalName: 'SplatSound', write: false })).outputFiles[0].text;
const browser = await launch();
try {
  const page = await (await browser.newContext()).newPage(); await page.addScriptTag({ content: bundle });
  const found = await page.evaluate(async () => {
    const { RECIPES, XrSfx, earOf, KITCHENS, KITCHEN_IDS, foodsOf } = window.SplatSound, rate = 48000, db = value => value > 0 ? Math.round(200 * Math.log10(value)) / 10 : -120;
    /** Render recipes at their times (seconds) through the player's own output chain. */
    const render = async (plays, seconds) => { const context = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate), sfx = new XrSfx(RECIPES, context); for (const [name, when = 0, pan = 0, gain = 1] of plays) { sfx.origin = when; RECIPES[name](sfx, { pan, gain }); } const buffer = await context.startRendering(); return [buffer.getChannelData(0), buffer.getChannelData(1)]; };
    const measure = ([left, right]) => {
      let peak = 0, last = 0, clipped = 0; for (let i = 0; i < left.length; i++) { const level = Math.max(Math.abs(left[i]), Math.abs(right[i])); if (level > peak) peak = level; if (level > .001) last = i; if (level >= .999) clipped++; }
      let sum = 0, l = 0, r = 0; for (let i = 0; i <= last; i++) { l += left[i] * left[i]; r += right[i] * right[i]; } sum = (l + r) / 2;
      return { ms: Math.round(last / rate * 1000), peak: db(peak), rms: db(Math.sqrt(sum / Math.max(1, last + 1))), clipped, ears: Math.round(100 * Math.log10((r || 1e-12) / (l || 1e-12))) / 10 };
    };
    /** Loudness in twenty-seven bands (a third of an octave each, from 62 Hz) over twenty-four twentieths of a second, and the centroid of the whole sound. */
    const shape = ([left, right]) => {
      const size = 2048, hop = 1024, bands = 27, slices = 24, grid = new Float64Array(bands * slices), cos = new Float64Array(size / 2), sin = new Float64Array(size / 2); for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / size); sin[i] = Math.sin(2 * Math.PI * i / size); }
      let weighted = 0, total = 0;
      for (let step = 0; step * hop + size <= left.length; step++) {
        const slice = Math.floor(step * hop / 2400), re = new Float64Array(size), im = new Float64Array(size); for (let i = 0; i < size; i++) re[i] = (left[step * hop + i] + right[step * hop + i]) / 2 * (.5 - .5 * Math.cos(2 * Math.PI * i / size));
        for (let i = 0, j = 0; i < size; i++) { if (i < j) { const keep = re[i]; re[i] = re[j]; re[j] = keep; } let bit = size >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; }
        for (let span = 2; span <= size; span <<= 1) for (let start = 0; start < size; start += span) for (let k = 0; k < span / 2; k++) { const turn = k * size / span, a = start + k, b = a + span / 2, x = re[b] * cos[turn] + im[b] * sin[turn], y = im[b] * cos[turn] - re[b] * sin[turn]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
        for (let bin = 3; bin < size / 2; bin++) { const hz = bin * rate / size, power = re[bin] * re[bin] + im[bin] * im[bin], band = Math.max(0, Math.min(bands - 1, Math.floor(3 * Math.log2(hz / 62.5)))); weighted += hz * power; total += power; if (slice < slices) grid[slice * bands + band] += power; }
      }
      for (let i = 0; i < grid.length; i++) grid[i] = Math.sqrt(grid[i]); const long = Math.hypot(...grid) || 1; return { centroid: Math.round(total ? weighted / total : 0), grid: Array.from(grid, value => value / long) };
    };
    const names = Object.keys(RECIPES), sounds = {}, shapes = {}, sheet = [];
    for (const name of names) { const audio = await render([[name]], 5), form = shape(audio); sounds[name] = { ...measure(audio), centroid: form.centroid }; shapes[name] = form.grid; sheet.push([name, sheet.length ? sheet.at(-1)[1] + sounds[names[sheet.length - 1]].ms / 1000 + .35 : .2]); }
    // How alike: one minus the cosine between two shapes. Beds are music, not signals: left out.
    const events = names.filter(name => !name.startsWith('bed:')), pairs = [];
    for (let i = 0; i < events.length; i++) for (let j = i + 1; j < events.length; j++) { let dot = 0; for (let k = 0; k < shapes[events[i]].length; k++) dot += shapes[events[i]][k] * shapes[events[j]][k]; pairs.push([events[i], events[j], Math.round((1 - dot) * 1000) / 1000]); }
    pairs.sort((a, b) => a[2] - b[2]);
    const menus = KITCHEN_IDS.map(id => [...foodsOf(id), KITCHENS[id].gadget, 'cake'].map(kind => `fly-${kind}`)), together = (a, b) => menus.some(menu => menu.includes(a) && menu.includes(b)), whistle = name => name.startsWith('fly-');
    // Left from right, as the glasses play a whistle for a chef this many degrees off the middle. The big one and the house's lobs come down the middle.
    const sided = events.filter(name => name.startsWith('fly-') && !['fly-cake', 'fly-can', 'fly-wok', 'fly-bell'].includes(name)), ears = {};
    for (const name of sided) { ears[name] = {}; for (const degrees of [8, 16, 24]) { const pan = earOf(Math.sin(degrees * Math.PI / 180)); ears[name][degrees] = [measure(await render([[name, 0, -pan]], 5)).ears, measure(await render([[name, 0, pan]], 5)).ears]; } }
    const busy = measure(await render([['bed:bakery:rush:0'], ['roll', 0], ['fly-pie', .1, -.8], ['fly-pizza', .1, 0], ['fly-baguette', .12, .8], ['fly-tomato', .3, .4], ['throw', .1, -.8], ['throw', .1, 0], ['throw', .12, .8], ['splat', .9, 0], ['swat', .95, .3], ['cheer', 1], ['whoosh', 1.1, -.5], ['tick', 1], ['wind', .5, .4]], 5));
    for (const name of sided) for (const pan of [-1, 1, -1]) sheet.push([name, sheet.at(-1)[1] + 2.4, pan * earOf(Math.sin(16 * Math.PI / 180))]);
    const all = await render(sheet, sheet.at(-1)[1] + 4), length = all[0].length, data = new DataView(new ArrayBuffer(44 + length * 4)), text = (at, value) => { for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i)); };
    text(0, 'RIFF'); data.setUint32(4, 36 + length * 4, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, length * 4, true);
    for (let i = 0; i < length; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, all[0][i])) * 32767, true); data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, all[1][i])) * 32767, true); }
    let binary = ''; const bytes = new Uint8Array(data.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { sounds, closest: pairs.filter(([a, b]) => !(whistle(a) && whistle(b))).slice(0, 10), whistles: pairs.filter(([a, b]) => whistle(a) && whistle(b) && together(a, b)).slice(0, 8), ears, busy, sheet: sheet.map(([name, when, pan = 0]) => [name, Math.round(when * 100) / 100, Math.round(pan * 100) / 100]), wav: btoa(binary) };
  });
  const { wav, ...report } = found, names = Object.keys(report.sounds), events = names.filter(name => !name.startsWith('bed:')), beds = names.filter(name => name.startsWith('bed:'));
  const levels = events.map(name => report.sounds[name].rms).sort((a, b) => a - b), middle = levels[levels.length >> 1], problems = [];
  for (const name of names) if (report.sounds[name].clipped) problems.push(`${name} clips (${report.sounds[name].clipped} samples)`);
  for (const name of events) if (Math.abs(report.sounds[name].rms - middle) > 12) problems.push(`${name} is ${report.sounds[name].rms} dB, more than 12 dB from the middle of the pack (${middle} dB)`);
  for (const name of beds) if (report.sounds[name].rms > middle - 6) problems.push(`${name} at ${report.sounds[name].rms} dB is not 6 dB under the middle event sound (${middle} dB)`);
  for (const [a, b, far] of report.closest) if (far < .1) problems.push(`${a} and ${b} are alike (${far})`);
  for (const [a, b, far] of report.whistles) if (far < .15) problems.push(`the whistles ${a} and ${b} fly in the same kitchen and are alike (${far})`);
  for (const [name, sides] of Object.entries(report.ears)) for (const [degrees, [left, right]] of Object.entries(sides)) if (left > -6 || right < 6) problems.push(`${name} at ${degrees} degrees: the ears are only ${left} dB (left) and ${right} dB (right) apart`);
  if (report.busy.clipped) problems.push(`a busy second clips (${report.busy.clipped} samples)`);
  Object.assign(report, { middle, problems });
  mkdirSync(out, { recursive: true }); writeFileSync(`${out}/sounds.wav`, Buffer.from(wav, 'base64')); writeFileSync(`${out}/sound-report.json`, JSON.stringify(report, null, 2));
  console.log('sound'.padEnd(22), 'ms'.padStart(5), 'peak dB'.padStart(8), 'rms dB'.padStart(7), 'centroid Hz'.padStart(12), 'clipped'.padStart(8));
  for (const name of names) { const s = report.sounds[name]; console.log(name.padEnd(22), String(s.ms).padStart(5), String(s.peak).padStart(8), String(s.rms).padStart(7), String(s.centroid).padStart(12), String(s.clipped).padStart(8)); }
  console.log(`\n${events.length} event sounds, ${beds.length} music bars. Middle event level ${middle} dB RMS; range ${levels[0]} to ${levels.at(-1)} dB.`);
  console.log('Closest pairs (0 the same, 1 nothing in common):', report.closest.map(([a, b, far]) => `${a}/${b} ${far}`).join(', '));
  console.log('Closest whistles of one kitchen:', report.whistles.map(([a, b, far]) => `${a}/${b} ${far}`).join(', '));
  console.log('Left from right, dB between the ears (right minus left) for a chef 8 / 16 / 24 degrees to the left, then to the right:');
  for (const [name, sides] of Object.entries(report.ears)) console.log(' ', name.padEnd(16), [8, 16, 24].map(d => String(sides[d][0]).padStart(6)).join(' '), '  |', [8, 16, 24].map(d => String(sides[d][1]).padStart(6)).join(' '));
  console.log(`A busy second: peak ${report.busy.peak} dB, ${report.busy.clipped} clipped samples.`);
  console.log(problems.length ? `PROBLEMS:\n- ${problems.join('\n- ')}` : 'No problems.', `\nWrote ${out}/sounds.wav and sound-report.json`);
  if (problems.length) process.exitCode = 1;
} finally { await Promise.race([browser.close(), new Promise(done => setTimeout(done, 5000))]); process.exit(process.exitCode ?? 0); }
