/**
 * Composes the demo video from what packages/party-xr/tools/record-demo.mjs leaves behind with --keep-frames: the four
 * panes' pictures, the soundtrack and the captions the scenario wrote. One 1920x1080 frame holds the TV at its native
 * size, the glasses' view, both phones, and a caption line that changes as the game is explained. Also cuts stills.
 * Run from the platform root:
 *
 *   node packages/games/bad-advice/tools/compose.mjs [--frames output/xr-prototypes/bad-advice/raw.mp4.frames]
 *     [--captions output/xr-prototypes/bad-advice/captions.json] [--out output/xr-prototypes/bad-advice/demo.mp4]
 *     [--phone-every 2] [--stills 3:ready,17:advice,28.5:custard]     seconds, each with an optional name
 *
 * Text is drawn by ffmpeg with the collection's display font (public/fonts/LilitaOne-Regular.ttf).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const DIR = 'output/xr-prototypes/bad-advice';
const { values: args } = parseArgs({ options: { frames: { type: 'string', default: `${DIR}/raw.mp4.frames` }, captions: { type: 'string', default: `${DIR}/captions.json` }, out: { type: 'string', default: `${DIR}/demo.mp4` }, 'phone-every': { type: 'string', default: '2' }, stills: { type: 'string', default: '' }, fps: { type: 'string', default: '30' } } });
const fps = Number(args.fps), every = Number(args['phone-every']), work = resolve(args.frames), text = `${work}/text`, font = resolve('public/fonts/LilitaOne-Regular.ttf').replace(/:/g, '\\:');
const count = pane => existsSync(`${work}/${pane}`) ? readdirSync(`${work}/${pane}`).filter(name => name.endsWith('.jpg')).length : 0, frames = count('tv');
if (!frames) throw new Error(`No TV frames in ${work}. Record with --keep-frames first.`);
const captions = existsSync(args.captions) ? JSON.parse(readFileSync(args.captions, 'utf8')) : [], phones = [0, 1].filter(index => count(`phone${index}`)), audio = existsSync(`${work}/audio.wav`);
// Captions start on events, and some events come a second or two apart: hold each long enough to read, and the next one waits its turn.
for (const [index, caption] of captions.entries()) { const before = captions[index - 1]; if (before) caption.frame = Math.max(caption.frame, before.frame + Math.round(Math.max(2.6, before.text.split(' ').length / 5.5) * fps)); }
rmSync(text, { recursive: true, force: true }); mkdirSync(text, { recursive: true });

// The layout, in pixels of a 1920x1080 frame.
const TV = [24, 92, 1280, 720], GLASSES = [1328, 92, 568, 320], PHONE = [[1328, 456, 280, 606], [1616, 456, 280, 606]], CAPTION = [24, 836, 1280, 226];
const INK = '0x0b1030', CREAM = '0xfff6e5', SUN = '0xffd24a', SKY = '0x28c6e7';
const file = (name, value) => { writeFileSync(`${text}/${name}.txt`, value); return `${text}/${name}.txt`.replace(/:/g, '\\:'); };
const label = (name, value, x, y, color, size = 22) => `drawtext=fontfile=${font}:textfile=${file(name, value)}:x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}`;
const frame = ([x, y, w, h]) => `drawbox=x=${x - 4}:y=${y - 4}:w=${w + 8}:h=${h + 8}:color=${CREAM}:t=fill,drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=black:t=fill`;
/** Break a caption into lines that fit the caption box. */
const wrap = (value, width = 54) => { const lines = ['']; for (const word of value.split(' ')) { if ((lines.at(-1) + ' ' + word).trim().length > width) lines.push(word); else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim(); } return lines; };

const backdrop = [
  frame(TV), frame(GLASSES), ...phones.map(index => frame(PHONE[index])),
  `drawbox=x=${CAPTION[0]}:y=${CAPTION[1]}:w=${CAPTION[2]}:h=${CAPTION[3]}:color=0x141b4d:t=fill`, `drawbox=x=${CAPTION[0]}:y=${CAPTION[1]}:w=10:h=${CAPTION[3]}:color=${SUN}:t=fill`,
  label('title', 'Bad Advice', 24, 14, SUN, 46), label('sub', 'XR prototype  ·  one player in the glasses, everyone else shouting advice from their phones. One of them is lying.', 290, 32, '0xa9b3e6', 24),
  label('tv', 'THE TV: A CAMERA IN THE WORKSHOP, WITH THE WEARER’S OWN VIEW INSET', TV[0], TV[1] - 30, SUN), label('glasses', 'IN THE GLASSES (STAND-IN HEADSET)', GLASSES[0], GLASSES[1] - 30, SKY),
  ...phones.map(index => label(`phone${index}`, ['SAM’S PHONE', 'BO’S PHONE'][index], PHONE[index][0], PHONE[index][1] - 30, SKY)),
].join(',');
// Captions: each stays until the next one, fading in over a third of a second.
const lines = captions.flatMap((caption, index) => { const until = captions[index + 1]?.frame ?? frames, rows = wrap(caption.text), top = CAPTION[1] + (CAPTION[3] - rows.length * 58) / 2 + 4;
  return rows.map((row, line) => `drawtext=fontfile=${font}:textfile=${file(`c${index}-${line}`, row)}:x=${CAPTION[0] + 36}:y=${top + line * 58}:fontsize=44:fontcolor=${CREAM}:alpha='min(1,(n-${caption.frame})/10)':enable='between(n,${caption.frame},${until - 1})'`); });

const inputs = ['-f', 'lavfi', '-i', `color=c=${INK}:s=1920x1080:r=${fps}`, '-framerate', String(fps), '-i', `${work}/tv/%05d.jpg`, '-framerate', String(fps), '-i', `${work}/wearer/%05d.jpg`];
for (const index of phones) inputs.push('-framerate', String(fps / every), '-i', `${work}/phone${index}/%05d.jpg`); if (audio) inputs.push('-i', `${work}/audio.wav`);
const place = (input, box, from, to, phone = false) => `[${input}:v]scale=${box[2]}:${box[3]}:flags=lanczos${phone ? `,fps=${fps}` : ''}[s${input}];[${from}][s${input}]overlay=${box[0]}:${box[1]}:shortest=0[${to}]`;
const chain = [`[0:v]${backdrop}[bg]`, place(1, TV, 'bg', 'a'), place(2, GLASSES, 'a', 'b'), ...phones.map((index, order) => place(3 + order, PHONE[index], order ? 'c0' : 'b', `c${order}`, true)), `[${phones.length ? `c${phones.length - 1}` : 'b'}]${[...lines, 'format=yuv420p'].join(',')}[v]`];
writeFileSync(`${text}/graph.txt`, chain.join(';\n'));
const seconds = frames / fps, out = resolve(args.out);
const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex_script', `${text}/graph.txt`, '-map', '[v]', ...(audio ? ['-map', `${3 + phones.length}:a`, '-c:a', 'aac', '-b:a', '128k'] : []), '-t', seconds.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', out], { stdio: 'inherit' });
if (run.status !== 0) throw new Error('ffmpeg failed.');
console.log(`wrote ${out}: ${seconds.toFixed(1)} s, ${frames} frames, ${captions.length} captions, ${phones.length} phones${audio ? ', with sound' : ', silent'}`);
if (args.stills) { const shots = resolve(args.out, '..', 'shots'); mkdirSync(shots, { recursive: true }); args.stills.split(',').forEach((spec, index) => { const [at, name = `at-${at.replace('.', '_')}s`] = spec.split(':'); spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', at, '-i', out, '-frames:v', '1', `${shots}/${String(index + 1).padStart(2, '0')}-${name}.png`], { stdio: 'inherit' }); }); console.log(`stills: ${args.stills} -> ${shots}`); }
