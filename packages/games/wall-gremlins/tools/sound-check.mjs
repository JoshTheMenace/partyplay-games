/**
 * Every sound cue rendered offline exactly as the game plays it (party-xr's XrSfx with the recipes in src/audio.ts, through
 * its limiter), then measured: peak, loudness while sounding, length, how fast it starts, where its pitch sits, how much of
 * it is harsh treble, and how alike any two cues are. The scares are held to a narrower rule than the rest: they must start
 * within 30 ms and stand above the ordinary cues (startling), and stay under −4 dBFS with little above 4 kHz (not painful on
 * TV speakers). The two music tracks are measured from their files at every level the TV plays them.
 *
 *   PLAYWRIGHT_CORE=<dir with playwright-core> node packages/games/wall-gremlins/tools/sound-check.mjs [--out output/xr-prototypes/wall-gremlins/sound]
 *
 * Writes one WAV per cue, `all-cues.wav` (each cue in turn), `loudest-moment.wav` and `report.md`. Fails (exit 1) if a cue
 * clips, is nearly silent, could be mistaken for another, or a scare breaks its rule.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch } from '../../../party-xr/tools/room.mjs';

const { values: args } = parseArgs({ options: { out: { type: 'string', default: 'output/xr-prototypes/wall-gremlins/sound' } } });
const out = resolve(args.out), RATE = 44100, require = createRequire(import.meta.url), root = new URL('..', import.meta.url).pathname; mkdirSync(out, { recursive: true });
const bundle = require('esbuild').buildSync({ stdin: { contents: `export { MUSIC, MUSIC_LEVEL, SOUNDS } from './src/audio'; export { XrSfx } from '../../party-xr/src/sfx';`, resolveDir: root, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'WG', write: false }).outputFiles[0].text;
/** The scares: what jumps out, and the calibration's cue. */
const SCARES = ['crate', 'sheet', 'spider', 'pounce', 'bug', 'boo'];
/** Cues whose recipe reads `gain` as something other than loudness are rendered at both ends. */
const VARIANTS = { wind: [['wind (nobody winding)', 0], ['wind (everybody winding)', 1]] };
const browser = await launch(), page = await browser.newPage(); await page.addScriptTag({ content: bundle });
const names = await page.evaluate(() => Object.keys(WG.SOUNDS)), levels = await page.evaluate(() => WG.MUSIC_LEVEL), tracks = await page.evaluate(() => WG.MUSIC);
const render = (plays, seconds = 3.4) => page.evaluate(async ([list, length, rate]) => {
  const offline = new OfflineAudioContext(2, Math.ceil(length * rate), rate), sfx = new WG.XrSfx(WG.SOUNDS, offline);
  for (const [name, gain, at] of list) { sfx.origin = at; WG.SOUNDS[name](sfx, { pan: 0, gain }); }
  const buffer = await offline.startRendering(), left = buffer.getChannelData(0), right = buffer.getChannelData(1), mono = new Float32Array(left.length); for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) / 2;
  let text = ''; const bytes = new Uint8Array(mono.buffer); for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(text);
}, [plays, seconds, RATE]).then(base64 => new Float32Array(new Uint8Array(Buffer.from(base64, 'base64')).buffer));
const cues = []; for (const name of names) for (const [label, gain] of VARIANTS[name] ?? [[name, 1]]) cues.push({ name, label, samples: await render([[name, gain, .05]]) });
// The loudest moment the game can make: a pounce lands in the dark as the last cog wakes the house, with the heart, the clock and a gremlin rattling.
const stack = await render([['pounce', 1, .05], ['awake', 1, .05], ['cog', 1, .05], ['heart', 1, .05], ['tick', 1, .05], ['shake', 1, .1], ['roll', 1, .3]]);
await browser.close();

const db = value => value > 0 ? 20 * Math.log10(value) : -Infinity, fixed = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '−∞';
function wav(samples, file) {
  const data = Buffer.alloc(44 + samples.length * 2); data.write('RIFF', 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  writeFileSync(file, data);
}
/** Power spectrum of one windowed frame (radix-2 FFT, first half). */
const SIZE = 2048, hann = Float64Array.from({ length: SIZE }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / SIZE));
function power(samples, from) {
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE); for (let i = 0; i < SIZE; i++) re[i] = (from + i < 0 ? 0 : samples[from + i] ?? 0) * hann[i];
  for (let i = 1, j = 0; i < SIZE; i++) { let bit = SIZE >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const keep = re[i]; re[i] = re[j]; re[j] = keep; } }
  for (let span = 2; span <= SIZE; span *= 2) for (let start = 0; start < SIZE; start += span) for (let k = 0; k < span / 2; k++) {
    const angle = -2 * Math.PI * k / span, cos = Math.cos(angle), sin = Math.sin(angle), a = start + k, b = a + span / 2, x = re[b] * cos - im[b] * sin, y = re[b] * sin + im[b] * cos;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
  return Float64Array.from({ length: SIZE / 2 }, (_, i) => re[i] * re[i] + im[i] * im[i]);
}
/**
 * What an ear goes by to tell two cues apart: when there is energy and at what pitch. 60 slots of 20 ms by 24 bands a third
 * of an octave wide from 50 Hz to 12.8 kHz, each on a decibel scale that reaches 40 dB under the cue's loudest cell.
 */
const SLOTS = 60, SLOT = .02, BANDS = 24, band = hz => Math.floor(Math.log2(hz / 50) * 3);
function measure(samples) {
  let peak = 0, first = -1, last = 0, clipped = 0; for (let i = 0; i < samples.length; i++) { const value = Math.abs(samples[i]); if (value > peak) peak = value; if (value >= .999) clipped++; if (value > .004) { if (first < 0) first = i; last = i; } }
  if (first < 0) return { peak: 0, clipped: 0, length: 0, loud: 0, attack: 0, centre: 0, treble: 0, grid: new Float64Array(SLOTS * BANDS), first: 0, last: 0 };
  let square = 0; for (let i = first; i <= last; i++) square += samples[i] * samples[i];
  // How fast it starts: from first sound to the first moment at half its peak.
  let attack = 0; for (let i = first; i <= last; i++) if (Math.abs(samples[i]) >= peak * .5) { attack = (i - first) / RATE; break; }
  const grid = new Float64Array(SLOTS * BANDS); let all = 0, high = 0, weight = 0;
  for (let slot = 0; slot < SLOTS; slot++) { const at = first + Math.floor(slot * SLOT * RATE) - SIZE / 2; if (at > last) break; const bins = power(samples, at); for (let bin = 2; bin < bins.length; bin++) { const hz = bin * RATE / SIZE, cell = band(hz); if (hz < 50 || cell >= BANDS) continue; grid[slot * BANDS + cell] += bins[bin]; all += bins[bin]; weight += bins[bin] * Math.log(hz); if (hz >= 4000) high += bins[bin]; } }
  const top = Math.max(...grid) || 1; for (let i = 0; i < grid.length; i++) grid[i] = Math.max(0, 1 + 10 * Math.log10(Math.max(grid[i], 1e-30) / top) / 40);
  const size = Math.hypot(...grid) || 1; for (let i = 0; i < grid.length; i++) grid[i] /= size;
  return { peak, clipped, length: (last - first) / RATE, loud: Math.sqrt(square / Math.max(1, last - first)), attack, centre: all ? Math.exp(weight / all) : 0, treble: all ? high / all : 0, grid, first, last };
}
const rows = cues.map(cue => { const found = measure(cue.samples); wav(cue.samples.subarray(0, Math.min(cue.samples.length, found.last + RATE / 5)), `${out}/${cue.label.replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '')}.wav`); return { ...cue, ...found }; });
const pairs = []; for (let a = 0; a < rows.length; a++) for (let b = a + 1; b < rows.length; b++) if (rows[a].name !== rows[b].name) pairs.push({ a: rows[a].label, b: rows[b].label, alike: rows[a].grid.reduce((sum, value, i) => sum + value * rows[b].grid[i], 0) });
pairs.sort((x, y) => y.alike - x.alike);
const sheet = new Float32Array(Math.ceil(rows.length * 3 * RATE)); rows.forEach((row, index) => sheet.set(row.samples.subarray(0, Math.floor(3 * RATE)), Math.floor(index * 3 * RATE))); wav(sheet, `${out}/all-cues.wav`); wav(stack, `${out}/loudest-moment.wav`);
const stackPeak = stack.reduce((top, value) => Math.max(top, Math.abs(value)), 0), detect = file => { const text = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? ''; return { mean: Number(/mean_volume: ([-\d.]+) dB/.exec(text)?.[1]), peak: Number(/max_volume: ([-\d.]+) dB/.exec(text)?.[1]) }; };
const sheetPeak = detect(`${out}/all-cues.wav`).peak, music = Object.fromEntries(Object.entries(tracks).map(([name, path]) => [name, detect(resolve('public', path.replace(/^\//, '')))]));
const ordinary = rows.filter(row => !SCARES.includes(row.name)).map(row => db(row.loud)).sort((a, b) => a - b), median = ordinary[Math.floor(ordinary.length / 2)], scares = rows.filter(row => SCARES.includes(row.name));
const ALIKE = .8, problems = [
  ...rows.filter(row => row.clipped || row.peak >= .98).map(row => `${row.label} clips (peak ${fixed(db(row.peak))} dBFS)`),
  ...rows.filter(row => row.peak < .02).map(row => `${row.label} is close to silent (peak ${fixed(db(row.peak))} dBFS)`),
  ...pairs.filter(pair => pair.alike > ALIKE).map(pair => `${pair.a} and ${pair.b} sound alike (${pair.alike.toFixed(2)})`),
  ...scares.filter(row => row.attack > .03).map(row => `the ${row.label} scare starts too slowly to startle (${Math.round(row.attack * 1000)} ms to half its peak)`),
  ...scares.filter(row => db(row.loud) < median + 3).map(row => `the ${row.label} scare does not stand above the ordinary cues (${fixed(db(row.loud))} against a median of ${fixed(median)} dBFS)`),
  ...scares.filter(row => db(row.peak) > -4).map(row => `the ${row.label} scare is too hot for TV speakers (peak ${fixed(db(row.peak))} dBFS)`),
  ...scares.filter(row => row.treble > .25).map(row => `the ${row.label} scare is harsh (${Math.round(row.treble * 100)}% of its energy above 4 kHz)`),
  ...(stackPeak >= .98 ? [`the loudest moment clips (peak ${fixed(db(stackPeak))} dBFS)`] : []),
  ...Object.entries(music).filter(([, track]) => !Number.isFinite(track.mean)).map(([name]) => `the ${name} track could not be measured`),
];
const bed = (track, level) => `${fixed(music[track].mean + db(level))} dB mean, ${fixed(music[track].peak + db(level))} dB peak`;
writeFileSync(`${out}/report.md`, [`# Wall Gremlins sound check`, '', `Rendered offline at ${RATE} Hz through the game's own player and limiter: ${rows.length} renders of ${names.length} cues.`, '',
  '| Cue | Peak dBFS | Loudness dBFS (RMS while sounding) | Length s | Starts in ms | Pitch centre Hz | Above 4 kHz |', '|---|---|---|---|---|---|---|',
  ...rows.map(row => `| ${SCARES.includes(row.name) ? `**${row.label}** (scare)` : row.label} | ${fixed(db(row.peak))} | ${fixed(db(row.loud))} | ${row.length.toFixed(2)} | ${Math.round(row.attack * 1000)} | ${Math.round(row.centre)} | ${Math.round(row.treble * 100)}% |`), '',
  `Loudest cue peak ${fixed(Math.max(...rows.map(row => db(row.peak))))} dBFS; quietest ${fixed(Math.min(...rows.map(row => db(row.peak))))} dBFS; median loudness of the ordinary cues ${fixed(median)} dBFS. ffmpeg volumedetect on all-cues.wav agrees on the peak: ${fixed(sheetPeak)} dB.`,
  `The loudest moment the game can make (a pounce as the last cog wakes the house, with the heartbeat, the clock, a rattling grille and a flinch drum roll): peak ${fixed(db(stackPeak))} dBFS.`, '',
  `## The scares`, '', `A scare must start within 30 ms, be at least 3 dB louder than the median ordinary cue, peak under −4 dBFS and keep under a quarter of its energy above 4 kHz.`, '',
  ...scares.map(row => `- ${row.label}: starts in ${Math.round(row.attack * 1000)} ms, ${fixed(db(row.loud) - median)} dB over the median, peak ${fixed(db(row.peak))} dBFS, ${Math.round(row.treble * 100)}% above 4 kHz`), '',
  `## How alike the cues are`, '', `1.00 would be the same sound; the check fails above ${ALIKE}. The twelve closest pairs:`, '', ...pairs.slice(0, 12).map(pair => `- ${pair.alike.toFixed(2)}  ${pair.a} / ${pair.b}`), '',
  `## Music bed`, '', `Two tracks that were already in this repository (made for Hijinks), copied; nothing new was made or downloaded.`, '',
  `- dread (spooky.mp3) measures ${fixed(music.dread.mean)} dB mean, ${fixed(music.dread.peak)} dB peak. The TV plays it at ${levels.lobby} in the lobby (${bed('dread', levels.lobby)}), ${levels.turn} during a turn (${bed('dread', levels.turn)}) and ${levels.awake}, a little faster, once the house is awake (${bed('dread', levels.awake)}).`,
  `- comedy (podium.mp3) measures ${fixed(music.comedy.mean)} dB mean, ${fixed(music.comedy.peak)} dB peak. The TV plays it at ${levels.between} for each recap and the finale (${bed('comedy', levels.between)}).`,
  `- During a turn the bed sits ${fixed(median - (music.dread.mean + db(levels.turn)))} dB under the median cue. The bed's loudest peak plus the loudest moment sums to at most ${fixed(db(stackPeak + 10 ** ((music.dread.peak + db(levels.awake)) / 20)))} dBFS before the TV's own output.`, '',
  problems.length ? `## Problems\n\n${problems.map(line => `- ${line}`).join('\n')}` : `## Result\n\nNo cue clips or is close to silent, no two cues are alike beyond ${ALIKE}, and every scare keeps its rule.`, ''].join('\n'));
console.log(`${rows.length} renders of ${names.length} cues. Median ${fixed(median)} dBFS; loudest moment ${fixed(db(stackPeak))} dBFS; closest pair ${pairs[0].alike.toFixed(2)} (${pairs[0].a} / ${pairs[0].b}).`);
for (const line of problems) console.log('PROBLEM', line);
console.log(`Report: ${out}/report.md`); process.exit(problems.length ? 1 : 0);
