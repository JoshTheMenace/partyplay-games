/**
 * Composes the demo video from what packages/party-xr/tools/record-demo.mjs leaves behind with --keep-frames (the four
 * panes' pictures) and what tools/demo.mjs wrote beside them (captions.json and demo-sound.wav). One 1920x1080 frame holds
 * the TV, the glasses' own view, both phones and a caption that changes as the game is explained. Frames photographed while
 * the camera was off are dropped. Also cuts the stills.
 *
 *   node packages/games/duck-duck-splat/tools/compose.mjs [--frames <dir>] [--captions <file>] [--sound <file.wav>] [--out <file.mp4>]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const DIR = process.env.DDS_OUT ?? 'output/xr-prototypes/duck-duck-splat';
const { values: args } = parseArgs({ options: { frames: { type: 'string', default: `${DIR}/raw.mp4.frames` }, captions: { type: 'string', default: `${DIR}/captions.json` }, sound: { type: 'string', default: `${DIR}/demo-sound.wav` }, out: { type: 'string', default: `${DIR}/demo.mp4` }, shots: { type: 'string', default: `${DIR}/shots` } } });
const work = resolve(args.frames), plan = JSON.parse(readFileSync(args.captions, 'utf8')), { fps, frames, captions, drops = [], phones = ['Sam', 'Bo'] } = plan, text = mkdtempSync(resolve(tmpdir(), 'dds-compose-'));
if (!existsSync(`${work}/tv/00000.jpg`)) throw new Error(`No frames in ${work}: record with --keep-frames first.`);
const TITLE = resolve('public/fonts/LilitaOne-Regular.ttf'), INK = '0x05071a', NAVY = '0x0b1030', CREAM = '0xfff6e5', SUN = '0xffd24a', SKY = '0x28c6e7', MUTED = '0xa9b3e6';
// The panes: x, y, width, height, label.
const PANES = { tv: [24, 84, 1248, 702, 'The TV: the wearer as an avatar, with their own view inset'], wearer: [1296, 84, 600, 338, 'In the glasses (a stand-in headset here)'], phone0: [1296, 462, 290, 594, `${phones[0]}’s phone`], phone1: [1606, 462, 290, 594, `${phones[1]}’s phone`] }, CAPTION = [24, 828, 1248, 228];
const file = (name, value) => { const path = `${text}/${name}.txt`; writeFileSync(path, value); return path; };
const label = (name, value, x, y, color, size) => `drawtext=fontfile=${TITLE}:textfile=${file(name, value)}:x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}`;
/** Break a caption into lines that fit the caption box. */
const wrap = (value, width = 60) => value.split(' ').reduce((lines, word) => { if ((lines.at(-1) + ' ' + word).trim().length > width) lines.push(word); else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim(); return lines; }, ['']);
const boxes = [`drawbox=x=0:y=0:w=1920:h=1080:color=${INK}:t=fill`, `drawbox=x=${CAPTION[0]}:y=${CAPTION[1]}:w=${CAPTION[2]}:h=${CAPTION[3]}:color=${NAVY}:t=fill`, `drawbox=x=${CAPTION[0]}:y=${CAPTION[1]}:w=8:h=${CAPTION[3]}:color=${SUN}:t=fill`,
  ...Object.values(PANES).map(([x, y, w, h]) => `drawbox=x=${x - 3}:y=${y - 3}:w=${w + 6}:h=${h + 6}:color=${CREAM}:t=fill`),
  label('title', 'Duck Duck Splat', 24, 10, SUN, 40), label('sub', 'A real room on a stepped clock: stand-in headset, software rendering', 330, 24, MUTED, 22),
  ...Object.entries(PANES).map(([key, [x, y, , , value]]) => label(key, value, x, y - 31, key === 'tv' ? SUN : SKY, 22))];
const lines = captions.flatMap((caption, index) => { const until = captions[index + 1]?.frame ?? frames, rows = wrap(caption.text), top = CAPTION[1] + (CAPTION[3] - rows.length * 54) / 2 + 2;
  return rows.map((row, line) => `drawtext=fontfile=${TITLE}:textfile=${file(`c${index}-${line}`, row)}:x=${CAPTION[0] + 40}:y=${top + line * 54}:fontsize=44:fontcolor=${CREAM}:alpha='min(1,(n-${caption.frame})/8)':enable='between(n,${caption.frame},${until - 1})'`); });
const inputs = ['-f', 'lavfi', '-i', `color=c=black:s=1920x1080:r=${fps}`], order = ['tv', 'wearer', 'phone0', 'phone1'].filter(key => existsSync(`${work}/${key}/00000.jpg`));
for (const key of order) inputs.push('-framerate', String(fps), '-i', `${work}/${key}/%05d.jpg`);
// A phone pane is cropped to the game's stage (the shell's header is cut off the top) so the picture is as large as it can be.
// What the recorder photographed off camera (it has to photograph some, to keep pace with the pages' drawing) is not in the film.
const gone = drops.filter(([from, to]) => to > from).map(([from, to]) => `between(n,${from},${to - 1})`), kept = gone.length ? `select='not(${gone.join('+')})',setpts=N/${fps}/TB,` : '';
const fit = key => kept + (key.startsWith('phone') ? `crop=iw:iw*${PANES[key][3]}/${PANES[key][2]}:0:ih-iw*${PANES[key][3]}/${PANES[key][2]},scale=${PANES[key][2]}:${PANES[key][3]}:flags=lanczos` : `scale=${PANES[key][2]}:${PANES[key][3]}:flags=lanczos`);
const chain = [`[0:v]${boxes.join(',')}[bg]`, ...order.map((key, i) => `[${i + 1}:v]${fit(key)}[${key}];[${i ? `v${i - 1}` : 'bg'}][${key}]overlay=${PANES[key][0]}:${PANES[key][1]}[v${i}]`), `[v${order.length - 1}]${lines.join(',') || 'null'},format=yuv420p[v]`];
// The soundtrack was synthesised by the scenario against video time, cuts and all.
const audio = existsSync(resolve(args.sound));
if (audio) { inputs.push('-i', resolve(args.sound)); chain.push(`[${order.length + 1}:a]anull[a]`); }
const seconds = frames / fps, script = file('filter', chain.join(';\n'));
const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex_script', script, '-map', '[v]', ...(audio ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '128k'] : []), '-t', seconds.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', resolve(args.out)], { stdio: 'inherit' });
if (run.status !== 0) throw new Error('ffmpeg failed.');
// Stills: whole frames of the finished video, so each shows every screen at that moment.
rmSync(resolve(args.shots), { recursive: true, force: true }); mkdirSync(resolve(args.shots), { recursive: true });
for (const [index, still] of (plan.stills ?? []).entries()) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (Math.max(0, Math.min(frames - 1, still.frame)) / fps).toFixed(3), '-i', resolve(args.out), '-frames:v', '1', `${resolve(args.shots)}/${String(index + 1).padStart(2, '0')}-${still.name}.png`], { stdio: 'inherit' });
rmSync(text, { recursive: true, force: true });
console.log(`wrote ${args.out}: ${seconds.toFixed(1)} s, ${frames} frames, ${captions.length} captions, ${readdirSync(resolve(args.shots)).length} stills${audio ? ', with sound' : ', silent'}`);
