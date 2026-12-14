/**
 * Composes the demo video from what packages/party-xr/tools/record-demo.mjs leaves behind with --keep-frames (the four
 * panes' pictures and the effects it re-rendered) and what tools/demo.mjs wrote beside them (captions.json). One 1920x1080
 * frame holds the TV, the glasses' own view, both phones and a caption that changes as the game is explained. The music bed
 * is the game's own track at the game's own levels (src/audio.ts): up between turns, down while a drawing is on. Also cuts
 * the stills. From the platform root:
 *
 *   node packages/games/thin-air/tools/compose.mjs [--frames <dir>] [--captions <file>] [--out <file.mp4>] [--shots <dir>]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const DIR = process.env.XR_OUT ?? 'output/xr-prototypes/thin-air', MUSIC = 'public/games/thin-air/music/lantern-lounge.mp3', LEVEL = { idle: .26, drawing: .09 };
const { values: args } = parseArgs({ options: { frames: { type: 'string', default: `${DIR}/raw.mp4.frames` }, captions: { type: 'string', default: `${DIR}/captions.json` }, out: { type: 'string', default: `${DIR}/demo.mp4` }, shots: { type: 'string', default: `${DIR}/shots` } } });
const work = resolve(args.frames), plan = JSON.parse(readFileSync(args.captions, 'utf8')), { fps, frames, captions, quiet = [] } = plan, text = mkdtempSync(resolve(tmpdir(), 'thin-air-compose-'));
if (!existsSync(`${work}/tv/00000.jpg`)) throw new Error(`No frames in ${work}: record with --keep-frames first.`);
const TITLE = resolve('public/fonts/LilitaOne-Regular.ttf'), INK = '0x05071a', NAVY = '0x0b1030', CREAM = '0xfff6e5', SUN = '0xffd24a', SKY = '0x28c6e7', MUTED = '0xa9b3e6';
// The panes: x, y, width, height, label.
const PANES = { tv: [24, 84, 1248, 702, 'The TV: the same ink, redrawn from the wearer’s head pose'], wearer: [1296, 84, 600, 338, 'In the glasses (a stand-in headset here)'], phone0: [1296, 462, 290, 594, 'Sam’s phone'], phone1: [1606, 462, 290, 594, 'Bo’s phone'] }, CAPTION = [24, 828, 1248, 228];
const file = (name, value) => { const path = `${text}/${name}.txt`; writeFileSync(path, value); return path; };
const label = (name, value, x, y, color, size) => `drawtext=fontfile=${TITLE}:textfile=${file(name, value)}:x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}`;
/** Break a caption into lines that fit the caption box. */
const wrap = (value, width = 52) => value.split(' ').reduce((lines, word) => { if ((lines.at(-1) + ' ' + word).trim().length > width) lines.push(word); else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim(); return lines; }, ['']);
const boxes = [`drawbox=x=0:y=0:w=1920:h=1080:color=${INK}:t=fill`, `drawbox=x=${CAPTION[0]}:y=${CAPTION[1]}:w=${CAPTION[2]}:h=${CAPTION[3]}:color=${NAVY}:t=fill`, `drawbox=x=${CAPTION[0]}:y=${CAPTION[1]}:w=8:h=${CAPTION[3]}:color=${SUN}:t=fill`,
  ...Object.values(PANES).map(([x, y, w, h]) => `drawbox=x=${x - 3}:y=${y - 3}:w=${w + 6}:h=${h + 6}:color=${CREAM}:t=fill`),
  label('title', 'Thin Air', 24, 10, SUN, 40), label('sub', 'A real room on a stepped clock: stand-in headset, emulated phones, software rendering', 200, 24, MUTED, 22),
  ...Object.entries(PANES).map(([key, [x, y, , , value]]) => label(key, value, x, y - 31, key === 'tv' ? SUN : SKY, 22))];
const lines = captions.flatMap((caption, index) => { const until = captions[index + 1]?.frame ?? frames, rows = wrap(caption.text), size = rows.length > 3 ? 38 : 44, gap = size + 10, top = CAPTION[1] + (CAPTION[3] - rows.length * gap) / 2 + 2;
  return rows.map((row, line) => `drawtext=fontfile=${TITLE}:textfile=${file(`c${index}-${line}`, row)}:x=${CAPTION[0] + 40}:y=${top + line * gap}:fontsize=${size}:fontcolor=${CREAM}:alpha='min(1,(n-${caption.frame})/8)':enable='between(n,${caption.frame},${until - 1})'`); });
const inputs = ['-f', 'lavfi', '-i', `color=c=black:s=1920x1080:r=${fps}`], order = ['tv', 'wearer', 'phone0', 'phone1'].filter(key => existsSync(`${work}/${key}/00000.jpg`));
for (const key of order) inputs.push('-framerate', String(fps), '-i', `${work}/${key}/%05d.jpg`);
// A phone pane is cropped to the game's stage (the shell's header is cut off the top) so the picture is as large as it can be.
const fit = key => key.startsWith('phone') ? `crop=iw:iw*${PANES[key][3]}/${PANES[key][2]}:0:ih-iw*${PANES[key][3]}/${PANES[key][2]},scale=${PANES[key][2]}:${PANES[key][3]}:flags=lanczos` : `scale=${PANES[key][2]}:${PANES[key][3]}:flags=lanczos`;
const chain = [`[0:v]${boxes.join(',')}[bg]`, ...order.map((key, i) => `[${i + 1}:v]${fit(key)}[${key}];[${i ? `v${i - 1}` : 'bg'}][${key}]overlay=${PANES[key][0]}:${PANES[key][1]}[v${i}]`), `[v${order.length - 1}]${lines.join(',') || 'null'},format=yuv420p[v]`];
// Legacy frames have uncut audio. Current recordings already line up with the video.
const skipped = !existsSync(`${work}/timeline.json`) && plan.skipped;
const seconds = frames / fps, effects = existsSync(`${work}/audio.wav`), cut = skipped ? skipped.atFrame / fps : 0, hole = skipped ? skipped.ms / 1000 : 0;
// The music: the level the TV would play it at, sliding down as a drawing starts and back up after its reveal.
const duck = quiet.map(([from, to]) => `clip((t-${(from / fps).toFixed(2)})/0.5,0,1)*clip((${(to / fps).toFixed(2)}-t)/2,0,1)`).join('+') || '0';
inputs.push('-stream_loop', '-1', '-i', resolve(MUSIC)); const m = order.length + 1;
chain.push(`[${m}:a]atrim=0:${seconds.toFixed(3)},aresample=44100,volume=eval=frame:volume='${LEVEL.idle}-${(LEVEL.idle - LEVEL.drawing).toFixed(2)}*min(1,${duck})',afade=t=in:d=1.5[music]`);
if (effects) { inputs.push('-i', `${work}/audio.wav`); const a = m + 1; chain.push(skipped ? `[${a}:a]atrim=0:${cut.toFixed(3)},asetpts=PTS-STARTPTS[a0];[${a}:a]atrim=start=${(cut + hole).toFixed(3)},asetpts=PTS-STARTPTS[a1];[a0][a1]concat=n=2:v=0:a=1,aresample=44100[fx]` : `[${a}:a]aresample=44100[fx]`, '[music][fx]amix=inputs=2:normalize=0:duration=first[mix]'); }
chain.push(`[${effects ? 'mix' : 'music'}]alimiter=limit=0.95,afade=t=out:st=${(seconds - 1.2).toFixed(2)}:d=1.2[a]`);
const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex_script', file('filter', chain.join(';\n')), '-map', '[v]', '-map', '[a]', '-c:a', 'aac', '-b:a', '160k', '-t', seconds.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', resolve(args.out)], { stdio: 'inherit' });
if (run.status !== 0) throw new Error('ffmpeg failed.');
// Stills: whole frames of the finished video, so each shows every screen at that moment.
rmSync(resolve(args.shots), { recursive: true, force: true }); mkdirSync(resolve(args.shots), { recursive: true });
for (const [index, still] of (plan.stills ?? []).entries()) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (Math.max(0, Math.min(frames - 1, still.frame)) / fps).toFixed(3), '-i', resolve(args.out), '-frames:v', '1', `${resolve(args.shots)}/${String(index + 1).padStart(2, '0')}-${still.name}.png`], { stdio: 'inherit' });
rmSync(text, { recursive: true, force: true });
console.log(`wrote ${args.out}: ${seconds.toFixed(1)} s, ${frames} frames, ${captions.length} captions, ${readdirSync(resolve(args.shots)).length} stills, music${effects ? ' and effects' : ' only'}`);
