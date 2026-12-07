/**
 * Renders every sound cue offline, exactly as the game's player would (party-xr's XrSfx with the recipes in src/audio.ts,
 * through its limiter), and measures them: peak, loudness, length, pitch centre, and how alike any two cues are. Also
 * measures the music bed at the two levels the TV plays it. Fails if a cue clips, is silent, or could be mistaken for another.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/thin-air/tools/sound-check.mjs [--out output/xr-prototypes/thin-air/sound]
 *
 * Writes one WAV per cue, `all-cues.wav` (every cue in turn, one a second and a half), and `report.md`.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch } from '../../../party-xr/tools/room.mjs';

const { values: args } = parseArgs({ options: { out: { type: 'string', default: 'output/xr-prototypes/thin-air/sound' } } });
const out = resolve(args.out), RATE = 44100, SECONDS = 2.2, require = createRequire(import.meta.url), here = new URL('.', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
// The game's own code, bundled for a blank page.
const bundle = require('esbuild').buildSync({ stdin: { contents: `export { MUSIC_LEVEL, SOUNDS } from './src/audio'; export { XrSfx } from '../../party-xr/src/sfx';`, resolveDir: resolve(here, '..'), loader: 'ts' }, bundle: true, format: 'iife', globalName: 'TA', write: false }).outputFiles[0].text;
// Cues whose recipe reads `gain` are rendered at both ends of it.
const VARIANTS = { ink: [['ink (slow hand)', .15], ['ink (fast hand)', 1]], color: [['color (first)', 0], ['color (last)', 1]], tick: [['tick', 1], ['tick (last three)', 1.5]], tile: [['tile (first letter)', 0], ['tile (last letter)', 1]] };
const browser = await launch(), page = await browser.newPage(); await page.addScriptTag({ content: bundle });
const names = await page.evaluate(() => Object.keys(TA.SOUNDS)), levels = await page.evaluate(() => TA.MUSIC_LEVEL);
const render = (plays, seconds = SECONDS) => page.evaluate(async ([list, length, rate]) => {
  const offline = new OfflineAudioContext(2, Math.ceil(length * rate), rate), sfx = new TA.XrSfx(TA.SOUNDS, offline);
  for (const [name, gain, at] of list) { sfx.origin = at; TA.SOUNDS[name](sfx, { pan: 0, gain }); }
  const buffer = await offline.startRendering(), left = buffer.getChannelData(0), right = buffer.getChannelData(1), mono = new Float32Array(left.length);
  // The live player's output gain (.9) sits before the limiter, as here; a real page adds nothing after it.
  for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) / 2;
  let binary = ''; const bytes = new Uint8Array(mono.buffer); for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(binary);
}, [plays, seconds, RATE]).then(base64 => new Float32Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer));
const cues = [];
for (const name of names) for (const [label, gain] of VARIANTS[name] ?? [[name, 1]]) cues.push({ name, label, gain, samples: await render([[name, gain, .05]]) });
// The loudest moment the game can make: the first right guess lands on the reveal while the pen hums and the clock ticks.
const stack = await render([['first', 1, .05], ['reveal', 1, .05], ['right', 1, .1], ['ink', 1, .05], ['tick', 1.5, .05], ['lastcall', 1, .05]]);
await browser.close();

const db = value => value > 0 ? 20 * Math.log10(value) : -Infinity, fixed = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '−∞';
function wav(samples, file) {
  const data = Buffer.alloc(44 + samples.length * 2); data.write('RIFF', 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  writeFileSync(file, data);
}
/** In-place radix-2 FFT; returns magnitudes of the first half. */
function spectrum(frame) {
  const n = frame.length, re = Float64Array.from(frame), im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let size = 2; size <= n; size <<= 1) { const angle = -2 * Math.PI / size; for (let start = 0; start < n; start += size) for (let k = 0; k < size / 2; k++) {
    const cos = Math.cos(angle * k), sin = Math.sin(angle * k), a = start + k, b = a + size / 2, xr = re[b] * cos - im[b] * sin, xi = re[b] * sin + im[b] * cos;
    re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
  return Float64Array.from({ length: n / 2 }, (_, i) => Math.hypot(re[i], im[i]));
}
const FRAME = 1024, HOP = 512, BANDS = 30, SLOTS = 48, RANGE = 36, window = Float64Array.from({ length: FRAME }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / FRAME));
/**
 * What a listener goes by: when the sound has energy and at what pitch. A grid of 48 slots of 25 ms by 30 bands from 100 Hz
 * to 10 kHz, each cell on a decibel scale reaching 36 dB below the cue's loudest cell, so the tail and the rhythm count as
 * well as the attack.
 */
function print(samples, from) {
  const grid = new Float64Array(SLOTS * BANDS); let weight = 0, centre = 0;
  for (let at = from, hop = 0; at + FRAME <= samples.length; at += HOP, hop++) {
    const slot = Math.floor(hop * HOP / RATE / .025); if (slot >= SLOTS) break;
    const frame = new Float64Array(FRAME); for (let i = 0; i < FRAME; i++) frame[i] = samples[at + i] * window[i];
    const mags = spectrum(frame);
    for (let bin = 1; bin < mags.length; bin++) {
      const hz = bin * RATE / FRAME, energy = mags[bin] * mags[bin]; if (hz < 100 || hz > 10000) continue;
      grid[slot * BANDS + Math.min(BANDS - 1, Math.floor(Math.log(hz / 100) / Math.log(100) * BANDS))] += energy; weight += energy; centre += energy * Math.log(hz);
    }
  }
  const top = Math.max(...grid) || 1;
  for (let i = 0; i < grid.length; i++) grid[i] = Math.max(0, 1 + 10 * Math.log10(Math.max(grid[i], 1e-30) / top) / RANGE);
  const size = Math.hypot(...grid) || 1; return { grid: grid.map(value => value / size), centre: weight ? Math.exp(centre / weight) : 0 };
}
const rows = cues.map(cue => {
  const { samples } = cue; let peak = 0, first = -1, last = 0, clipped = 0;
  for (let i = 0; i < samples.length; i++) { const value = Math.abs(samples[i]); if (value > peak) peak = value; if (value >= .999) clipped++; if (value > .003) { if (first < 0) first = i; last = i; } }
  let square = 0; for (let i = Math.max(0, first); i <= last; i++) square += samples[i] * samples[i];
  const length = first < 0 ? 0 : (last - first) / RATE, loud = first < 0 ? 0 : Math.sqrt(square / Math.max(1, last - first)), shape = print(samples, Math.max(0, first));
  wav(samples.subarray(0, Math.min(samples.length, last + RATE / 5)), `${out}/${cue.label.replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '')}.wav`);
  return { ...cue, peak, clipped, length, loud, ...shape };
});
// How alike two cues are, 0 (nothing in common) to 1 (the same sound): the overlap of their time-and-pitch prints.
const pairs = [];
for (let a = 0; a < rows.length; a++) for (let b = a + 1; b < rows.length; b++) if (rows[a].name !== rows[b].name) pairs.push({ a: rows[a].label, b: rows[b].label, alike: rows[a].grid.reduce((sum, value, i) => sum + value * rows[b].grid[i], 0) });
pairs.sort((x, y) => y.alike - x.alike);
const sheet = new Float32Array(Math.ceil(rows.length * 1.5 * RATE)); rows.forEach((row, index) => sheet.set(row.samples.subarray(0, Math.floor(1.5 * RATE)), Math.floor(index * 1.5 * RATE))); wav(sheet, `${out}/all-cues.wav`);
wav(stack, `${out}/loudest-moment.wav`);
const stackPeak = stack.reduce((top, value) => Math.max(top, Math.abs(value)), 0);
// The music bed, measured from the file and scaled by the two levels the TV plays it at.
const music = resolve('public/games/thin-air/music/lantern-lounge.mp3'), probe = spawnSync('ffmpeg', ['-hide_banner', '-i', music, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? '';
const mean = Number(/mean_volume: ([-\d.]+) dB/.exec(probe)?.[1]), top = Number(/max_volume: ([-\d.]+) dB/.exec(probe)?.[1]);
const check = spawnSync('ffmpeg', ['-hide_banner', '-i', `${out}/all-cues.wav`, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? '', sheetPeak = Number(/max_volume: ([-\d.]+) dB/.exec(check)?.[1]);
const loudness = rows.map(row => db(row.loud)).sort((a, b) => a - b), median = loudness[Math.floor(loudness.length / 2)];
const LIMIT = .8, problems = [
  ...rows.filter(row => row.clipped || row.peak >= .98).map(row => `${row.label} clips (peak ${fixed(db(row.peak))} dBFS)`),
  ...rows.filter(row => row.peak < .02).map(row => `${row.label} is close to silent (peak ${fixed(db(row.peak))} dBFS)`),
  ...pairs.filter(pair => pair.alike > LIMIT).map(pair => `${pair.a} and ${pair.b} sound alike (${pair.alike.toFixed(2)})`),
  ...(stackPeak >= .98 ? [`the loudest moment clips (peak ${fixed(db(stackPeak))} dBFS)`] : []),
];
const report = [`# Thin Air sound check`, '', `Rendered offline at ${RATE} Hz through the game's own player and limiter. ${rows.length} renders of ${names.length} cues.`, '',
  '| Cue | Peak dBFS | Loudness dBFS (RMS while sounding) | Length s | Pitch centre Hz |', '|---|---|---|---|---|',
  ...rows.map(row => `| ${row.label} | ${fixed(db(row.peak))} | ${fixed(db(row.loud))} | ${row.length.toFixed(2)} | ${Math.round(row.centre)} |`), '',
  `Loudest cue peak: ${fixed(Math.max(...rows.map(row => db(row.peak))))} dBFS. Quietest: ${fixed(Math.min(...rows.map(row => db(row.peak))))} dBFS. Median loudness: ${fixed(median)} dBFS. ffmpeg volumedetect on all-cues.wav agrees on the peak: ${fixed(sheetPeak)} dB.`,
  `Loudest moment the game can make (first right guess on the reveal, with the pen, the clock and last call): peak ${fixed(db(stackPeak))} dBFS.`, '',
  `## How alike the cues are`, '', `1.00 would be the same sound. The check fails above ${LIMIT}. The ten closest pairs:`, '', ...pairs.slice(0, 10).map(pair => `- ${pair.alike.toFixed(2)}  ${pair.a} / ${pair.b}`), '',
  `## Music bed`, '', `lantern-lounge.mp3 measures ${fixed(mean)} dB mean, ${fixed(top)} dB peak. The TV plays it at ${levels.idle} between turns (${fixed(mean + db(levels.idle))} dB mean, ${fixed(top + db(levels.idle))} dB peak) and at ${levels.drawing} while somebody draws (${fixed(mean + db(levels.drawing))} dB mean).`,
  `While drawing the bed sits ${fixed(median - (mean + db(levels.drawing)))} dB under the median cue; the bed's peak plus the loudest moment sums to at most ${fixed(db(stackPeak + 10 ** ((top + db(levels.idle)) / 20)))} dBFS.`, '',
  problems.length ? `## Problems\n\n${problems.map(line => `- ${line}`).join('\n')}` : 'No cue clips, none is silent, and no two are alike.', ''].join('\n');
writeFileSync(`${out}/report.md`, report); console.log(report);
if (problems.length) process.exit(1);
