/**
 * Render the three TV scores, every effect, and a busy mix using the live synth.
 * PLAYWRIGHT_CORE=... node packages/party-xr/tools/check-score.mjs --out output/my-run/sound
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { buildSync } from 'esbuild';
import { launch } from './room.mjs';

const { values } = parseArgs({ options: { out: { type: 'string' } } });
if (!values.out) throw Error('Give the sound report a new folder with --out.');
const root = dirname(fileURLToPath(import.meta.url)), out = resolve(values.out);
mkdirSync(out, { recursive: true });

async function check() {
  const { SOUNDS, MUSIC, XrSfx } = window.audio;
  const rate = 44100, recipes = { ...SOUNDS, ...MUSIC.recipes };
  const db = value => Math.round(200 * Math.log10(Math.max(.0000001, value))) / 10;
  const measure = async (ms, play, keep = false) => {
    const ctx = new OfflineAudioContext(2, Math.ceil(ms * rate / 1000), rate), sfx = new XrSfx(recipes, ctx);
    play(sfx);
    const rendered = await ctx.startRendering(), pcm = keep && new Int16Array(rendered.length * 2);
    let peak = 0, power = 0, jump = 0;
    for (let channel = 0; channel < 2; channel++) {
      const data = rendered.getChannelData(channel);
      for (let i = 0; i < data.length; i++) {
        const sample = data[i];
        peak = Math.max(peak, Math.abs(sample)); power += sample * sample;
        if (i) jump = Math.max(jump, Math.abs(sample - data[i-1]));
        if (pcm) pcm[2 * i + channel] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      }
    }
    if (pcm) {
      let raw = '';
      const bytes = new Uint8Array(pcm.buffer);
      for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
      window.pcm = btoa(raw);
    }
    // The music never approaches full scale. A sharp single-sample jump can be audible well below clipping.
    return { peakDb: db(peak), rmsDb: db(Math.sqrt(power / rendered.length / 2)), jump, ok: peak > .001 && peak < 1 && (!keep || jump < .25) };
  };
  const cues = {}, notes = [], names = Object.keys(SOUNDS);
  for (const name of names) cues[name] = await measure(2200, sfx => sfx.play(name));
  let total = 0;
  for (const [section, { bpm, beats, bars }] of Object.entries(MUSIC.sections)) {
    const duration = beats * 60000 / bpm;
    for (let bar = 0; bar < bars; bar++) {
      const name = `music/${section}/${bar}`;
      cues[name] = await measure(duration + 400, sfx => sfx.play(name));
      notes.push([name, total]); total += duration;
    }
  }
  const score = sfx => { for (const [name, delayMs] of notes) sfx.play(name, { delayMs }); };
  const track = await measure(total + 600, score, true);
  const mix = await measure(total + 2000, sfx => {
    score(sfx);
    for (let i = 0; i < total / 235; i++) {
      sfx.play(names[i % names.length], { delayMs: i * 235 });
      if (i % 5 === 0) sfx.play(names[(i + 1) % names.length], { delayMs: i * 235, pan: .6 });
    }
  });
  return { rate, effects: names.length, bars: notes.length, track, mix, cues };
}

const browser = await launch();
try {
  for (const game of ['somethings-off', 'bad-advice', 'tiny-town-tantrum']) {
    const page = await browser.newPage();
    const content = buildSync({
      bundle: true, globalName: 'audio', write: false,
      stdin: { resolveDir: resolve(root, '../../games', game), contents:
        "export { SOUNDS } from './src/audio'; export { MUSIC } from './src/music'; export { XrSfx } from '../../party-xr/src/sfx';" },
    }).outputFiles[0].text;
    await page.addScriptTag({ content });
    const report = await page.evaluate(check);
    const pcm = Buffer.from(await page.evaluate(() => window.pcm), 'base64');
    await page.close();
    writeFileSync(resolve(out, game + '.json'), JSON.stringify(report, null, 2));
    const file = resolve(out, game + '.m4a');
    const music = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(report.rate), '-ac', '2', '-i', '-', '-c:a', 'aac', '-b:a', '192k', file], { input: pcm });
    if (music.status) throw Error(music.stderr.toString());
    const { cues, ...summary } = report;
    const errors = Object.entries({ ...cues, track: report.track, mix: report.mix }).filter(([, item]) => !item.ok);
    console.log(game, summary, errors);
    if (errors.length) process.exitCode = 1;
  }
} finally { await browser.close(); }
