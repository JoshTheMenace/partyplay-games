/**
 * Renders every sound of the game offline and measures it. From the platform root:
 *   PLAYWRIGHT_CORE=~/.local/opt/pw/node_modules node packages/games/teapot-tiptoe/tools/sound-check.mjs [--out output/xr-prototypes/teapot-tiptoe/sound]
 * The recipes (src/audio.ts) and the player (party-xr's XrSfx, with its limiter) are bundled as they ship and run in headless
 * Chromium through an OfflineAudioContext at 48 kHz. For each sound: how long it is, its peak and its level (RMS while it
 * sounds), samples at full scale (clipping), and where its energy sits (spectral centroid). Then how alike any two event
 * sounds are (the distance between their shapes in time and pitch: twelve tenths of a second by nine octave bands), the loudest moment of a
 * busy second (music, a catch, a squeak, a door, a gadget and a Shake together), and a WAV of every sound in turn to listen to.
 * It fails (exit 1) on clipping, on an event sound more than 12 dB from the middle of the pack, on a music bar less than
 * 6 dB under that middle, or on two event sounds closer than 0.1.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { launch } from '../../../party-xr/tools/room.mjs';

const at = process.argv.indexOf('--out'), out = at < 0 ? 'output/xr-prototypes/teapot-tiptoe/sound' : process.argv[at + 1];
const bundle = (await build({ stdin: { contents: `export { RECIPES } from './packages/games/teapot-tiptoe/src/audio.ts'; export { XrSfx } from './packages/party-xr/src/sfx.ts';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'iife', globalName: 'TeapotSound', write: false })).outputFiles[0].text;
const browser = await launch();
try {
  const page = await (await browser.newContext()).newPage(); await page.addScriptTag({ content: bundle });
  const found = await page.evaluate(async () => {
    const { RECIPES, XrSfx } = window.TeapotSound, rate = 48000, db = value => value > 0 ? Math.round(200 * Math.log10(value)) / 10 : -120;
    /** Render recipes at their times (seconds) through the player's own output chain. */
    const render = async (plays, seconds) => { const context = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate), sfx = new XrSfx(RECIPES, context); for (const [name, when = 0, pan = 0] of plays) { sfx.origin = when; RECIPES[name](sfx, { pan, gain: 1 }); } const buffer = await context.startRendering(); return [buffer.getChannelData(0), buffer.getChannelData(1)]; };
    const measure = ([left, right]) => {
      let peak = 0, last = 0, clipped = 0; for (let i = 0; i < left.length; i++) { const level = Math.max(Math.abs(left[i]), Math.abs(right[i])); if (level > peak) peak = level; if (level > .001) last = i; if (level >= .999) clipped++; }
      let sum = 0; for (let i = 0; i <= last; i++) sum += (left[i] * left[i] + right[i] * right[i]) / 2;
      return { ms: Math.round(last / rate * 1000), peak: db(peak), rms: db(Math.sqrt(sum / Math.max(1, last + 1))), clipped };
    };
    /** Energy in nine bands (an octave each, from 62 Hz) over twelve tenths of a second, and the centroid of the whole sound. */
    const shape = ([left, right]) => {
      const size = 2048, hop = 1024, bands = 9, slices = 12, grid = new Float64Array(bands * slices), cos = new Float64Array(size / 2), sin = new Float64Array(size / 2); for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / size); sin[i] = Math.sin(2 * Math.PI * i / size); }
      let weighted = 0, total = 0;
      for (let step = 0; step * hop + size <= left.length; step++) {
        const slice = Math.floor(step * hop / 4800), re = new Float64Array(size), im = new Float64Array(size); for (let i = 0; i < size; i++) re[i] = (left[step * hop + i] + right[step * hop + i]) / 2 * (.5 - .5 * Math.cos(2 * Math.PI * i / size));
        for (let i = 0, j = 0; i < size; i++) { if (i < j) { const keep = re[i]; re[i] = re[j]; re[j] = keep; } let bit = size >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; }
        for (let span = 2; span <= size; span <<= 1) for (let start = 0; start < size; start += span) for (let k = 0; k < span / 2; k++) { const turn = k * size / span, a = start + k, b = a + span / 2, x = re[b] * cos[turn] + im[b] * sin[turn], y = im[b] * cos[turn] - re[b] * sin[turn]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
        for (let bin = 3; bin < size / 2; bin++) { const hz = bin * rate / size, power = re[bin] * re[bin] + im[bin] * im[bin], band = Math.max(0, Math.min(bands - 1, Math.floor(Math.log2(hz / 62.5)))); weighted += hz * power; total += power; if (slice < slices) grid[slice * bands + band] += power; }
      }
      const long = Math.hypot(...grid) || 1; return { centroid: Math.round(total ? weighted / total : 0), grid: Array.from(grid, value => value / long) };
    };
    const names = Object.keys(RECIPES), sounds = {}, shapes = {}, sheet = [];
    for (const name of names) { const audio = await render([[name]], 4); sounds[name] = { ...measure(audio), centroid: shape(audio).centroid }; shapes[name] = shape(audio).grid; sheet.push([name, sheet.length ? sheet.at(-1)[1] + sounds[names[sheet.length - 1]].ms / 1000 + .35 : .2]); }
    // How alike: one minus the cosine between two shapes. Beds are music, not signals: left out.
    const events = names.filter(name => !name.startsWith('bed:')), pairs = [];
    for (let i = 0; i < events.length; i++) for (let j = i + 1; j < events.length; j++) { let dot = 0; for (let k = 0; k < shapes[events[i]].length; k++) dot += shapes[events[i]][k] * shapes[events[j]][k]; pairs.push([events[i], events[j], Math.round((1 - dot) * 1000) / 1000]); }
    pairs.sort((a, b) => a[2] - b[2]);
    const busy = measure(await render([['bed:hunt:0'], ['catch', .1, -.5], ['squeak', .1, .6], ['door', .15, .2], ['kettle', .1, -.2], ['quake', 0], ['jolt', 1.3], ['bell', .2], ['spot', .12, .3]], 4));
    const all = await render(sheet, sheet.at(-1)[1] + 4), length = all[0].length, data = new DataView(new ArrayBuffer(44 + length * 4)), text = (at, value) => { for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i)); };
    text(0, 'RIFF'); data.setUint32(4, 36 + length * 4, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, length * 4, true);
    for (let i = 0; i < length; i++) { data.setInt16(44 + i * 4, Math.max(-1, Math.min(1, all[0][i])) * 32767, true); data.setInt16(46 + i * 4, Math.max(-1, Math.min(1, all[1][i])) * 32767, true); }
    let binary = ''; const bytes = new Uint8Array(data.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { sounds, closest: pairs.slice(0, 8), busy, sheet: sheet.map(([name, when]) => [name, Math.round(when * 100) / 100]), wav: btoa(binary) };
  });
  const { wav, ...report } = found, names = Object.keys(report.sounds), events = names.filter(name => !name.startsWith('bed:')), beds = names.filter(name => name.startsWith('bed:'));
  const levels = events.map(name => report.sounds[name].rms).sort((a, b) => a - b), middle = levels[levels.length >> 1], problems = [];
  for (const name of names) if (report.sounds[name].clipped) problems.push(`${name} clips (${report.sounds[name].clipped} samples)`);
  for (const name of events) if (Math.abs(report.sounds[name].rms - middle) > 12) problems.push(`${name} is ${report.sounds[name].rms} dB, more than 12 dB from the middle of the pack (${middle} dB)`);
  for (const name of beds) if (report.sounds[name].rms > middle - 6) problems.push(`${name} at ${report.sounds[name].rms} dB is not 6 dB under the middle event sound (${middle} dB)`);
  for (const [a, b, far] of report.closest) if (far < .1) problems.push(`${a} and ${b} are alike (${far})`);
  if (report.busy.clipped) problems.push(`a busy second clips (${report.busy.clipped} samples)`);
  Object.assign(report, { middle, problems });
  mkdirSync(out, { recursive: true }); writeFileSync(`${out}/sounds.wav`, Buffer.from(wav, 'base64')); writeFileSync(`${out}/sound-report.json`, JSON.stringify(report, null, 2));
  console.log('sound'.padEnd(18), 'ms'.padStart(5), 'peak dB'.padStart(8), 'rms dB'.padStart(7), 'centroid Hz'.padStart(12), 'clipped'.padStart(8));
  for (const name of names) { const s = report.sounds[name]; console.log(name.padEnd(18), String(s.ms).padStart(5), String(s.peak).padStart(8), String(s.rms).padStart(7), String(s.centroid).padStart(12), String(s.clipped).padStart(8)); }
  console.log(`\n${events.length} event sounds, ${beds.length} music bars. Middle event level ${middle} dB RMS; range ${levels[0]} to ${levels.at(-1)} dB.`);
  console.log('Closest pairs (0 the same, 1 nothing in common):', report.closest.map(([a, b, far]) => `${a}/${b} ${far}`).join(', '));
  console.log(`A busy second: peak ${report.busy.peak} dB, ${report.busy.clipped} clipped samples.`);
  console.log(problems.length ? `PROBLEMS:\n- ${problems.join('\n- ')}` : 'No problems.', `\nWrote ${out}/sounds.wav and sound-report.json`);
  if (problems.length) process.exitCode = 1;
} finally { await browser.close(); }
