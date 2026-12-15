/**
 * Every sound is synthesised at run time from oscillators and filtered noise (party-xr's XrSfx): one for each thing that can
 * happen, one for each gadget in each house, and a quiet tiptoe of a music bed. No files. tools/sound-check.mjs renders
 * them all offline and measures level, clipping and how alike any two are.
 */
import { rotate, sub, type Vec3 } from '../../../party-xr/src/pose';
import type { SfxRecipe, XrSfx } from '../../../party-xr/src/sfx';
import type { House } from './houses';
import type { Fx, Head, View } from './model';

type Voice = Parameters<SfxRecipe>[1];
/** A run of notes (0 is a rest), `gap` milliseconds apart. */
const run = (s: XrSfx, { pan, gain }: Voice, notes: readonly number[], gap: number, ms: number, level: number, type: OscillatorType = 'triangle', at = 0) => notes.forEach((note, i) => { if (note) s.tone({ type, from: note, ms, at: at + i * gap, gain: level * gain, pan }); });

/** The bed's notes: A minor pentatonic. */
const SCALE = [220, 262, 294, 330, 392, 440];
export const RECIPES: Record<string, SfxRecipe> = {
  squeak: (s, { pan, gain }) => { s.tone({ from: 2200, to: 3300, ms: 80, gain: .24 * gain, pan }); s.tone({ from: 2700, to: 3900, ms: 110, at: 120, gain: .22 * gain, pan }); },
  spot: (s, { pan, gain }) => { s.tone({ type: 'square', from: 740, to: 1110, ms: 110, gain: .16 * gain, pan }); s.tone({ type: 'square', from: 1110, to: 1660, ms: 220, at: 100, gain: .16 * gain, pan }); s.noise({ ms: 120, from: 3000, to: 6000, gain: .1 * gain, pan }); },
  catch: (s, v) => { run(s, v, [660, 880, 1100, 1320, 1760], 80, 220, .22); s.noise({ ms: 420, at: 320, from: 5000, to: 9000, filter: 'highpass', gain: .08 * v.gain, pan: v.pan }); },
  miss: (s, { pan, gain }) => { s.tone({ from: 330, to: 95, ms: 380, gain: .3 * gain, pan }); s.tone({ type: 'triangle', from: 180, to: 240, ms: 160, at: 200, gain: .16 * gain, pan }); },
  rattle: (s, { pan, gain }) => { for (let i = 0; i < 4; i++) { s.noise({ ms: 60, at: i * 70, from: 500 + i * 120, to: 300, gain: .9 * gain, pan }); s.tone({ type: 'triangle', from: 260 - i * 20, to: 140, ms: 50, at: i * 70, gain: .2 * gain, pan }); } },
  door: (s, { pan, gain }) => { s.tone({ type: 'sawtooth', from: 420, to: 660, ms: 240, gain: .15 * gain, pan }); s.noise({ ms: 80, at: 240, from: 900, to: 300, gain: .8 * gain, pan }); s.tone({ from: 130, to: 70, ms: 110, at: 240, gain: .3 * gain, pan }); },
  home: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 520, to: 880, ms: 120, gain: .24 * gain, pan }); s.tone({ type: 'triangle', from: 880, to: 1320, ms: 140, at: 110, gain: .2 * gain, pan }); },
  bell: (s, { gain }) => { s.tone({ from: 1568, ms: 900, gain: .22 * gain }); s.tone({ from: 2093, ms: 700, gain: .14 * gain }); s.tone({ from: 3136, ms: 400, gain: .06 * gain }); },
  tick: (s, { gain }) => s.tone({ type: 'square', from: 1050, ms: 40, gain: .18 * gain }),
  over: (s, v) => run(s, v, [784, 659, 523], 160, 300, .2),
  // The warm-up: a dust bunny bursts.
  pop: (s, { pan, gain }) => { s.tone({ from: 420, to: 1500, ms: 70, gain: .34 * gain, pan }); s.noise({ ms: 90, from: 2400, to: 5200, filter: 'highpass', gain: .3 * gain, pan }); },
  // A Shake: the rumble that warns of it, then the thump as it lands.
  quake: (s, { gain }) => { s.tone({ type: 'sawtooth', from: 48, to: 92, ms: 1300, gain: .2 * gain, attack: .5 }); s.noise({ ms: 1300, from: 110, to: 260, filter: 'lowpass', gain: .3 * gain }); for (let i = 0; i < 6; i++) s.noise({ ms: 50, at: 200 + i * 180, from: 700 + i * 90, gain: .07 * gain, pan: i % 2 ? .5 : -.5 }); },
  jolt: (s, { gain }) => { s.tone({ from: 95, to: 38, ms: 420, gain: .42 * gain }); s.noise({ ms: 260, from: 900, to: 200, filter: 'lowpass', gain: .3 * gain }); for (let i = 0; i < 3; i++) s.noise({ ms: 70, at: 120 + i * 90, from: 2400, to: 900, gain: .1 * gain, pan: i - 1 }); },
  yelp: (s, { pan, gain }) => { s.tone({ from: 1700, to: 3600, ms: 70, gain: .22 * gain, pan }); s.tone({ from: 3600, to: 1400, ms: 170, at: 60, gain: .2 * gain, pan }); },
  // A ghost's trick was poked: a raspberry and a spooky laugh.
  fool: (s, { pan, gain }) => { s.tone({ type: 'sawtooth', from: 150, to: 82, ms: 420, gain: .2 * gain, pan }); run(s, { pan, gain }, [520, 440, 520, 392], 110, 200, .13, 'sine', 180); },
  gold: (s, v) => { s.tone({ from: 523, ms: 600, gain: .2 * v.gain, pan: v.pan }); run(s, v, [2637, 3136, 2637, 3136, 2637, 3136, 2637, 3520], 55, 90, .1, 'sine', 40); },
  goldhome: (s, v) => { run(s, v, [784, 1047, 1319, 1568, 2093], 75, 260, .18); run(s, v, [3136, 4186, 3951], 90, 300, .07, 'sine', 380); },
  skip: (s, v) => run(s, v, [660, 494], 150, 220, .2),
  // The dust sheet whisked away, and the house put down on the floor.
  lift: (s, { gain }) => { s.noise({ ms: 480, from: 300, to: 2600, q: .6, gain: .9 * gain }); s.tone({ from: 240, to: 720, ms: 380, gain: .12 * gain, attack: .1 }); },
  place: (s, { gain }) => { s.tone({ from: 170, to: 62, ms: 200, gain: .34 * gain }); s.noise({ ms: 90, from: 520, to: 200, filter: 'lowpass', gain: .2 * gain }); run(s, { pan: 0, gain }, [523, 784], 90, 180, .1, 'triangle', 120); },
  // The room's cues, on the TV: the giant called up for a hunt, the giant sitting down to a house on the floor, a hunt held up and let go again, the evening's standings.
  next: (s, v) => run(s, v, [494, 659, 831, 0, 831, 988], 120, 300, .17),
  giant: (s, { gain }) => { for (const at of [0, 320]) { s.tone({ from: 130, to: 46, ms: 260, at, gain: .38 * gain }); s.noise({ ms: 120, at, from: 420, to: 150, filter: 'lowpass', gain: .24 * gain }); } run(s, { pan: 0, gain }, [392, 587], 110, 360, .1, 'triangle', 640); },
  pause: (s, v) => run(s, v, [587, 0, 587, 0, 587], 130, 110, .2, 'sine'),
  resume: (s, { gain }) => { s.tone({ type: 'triangle', from: 196, to: 392, ms: 320, gain: .24 * gain }); s.tone({ from: 587, ms: 110, at: 340, gain: .2 * gain }); s.tone({ from: 880, ms: 260, at: 470, gain: .2 * gain }); },
  finale: (s, v) => { run(s, v, [523, 659, 784, 1047, 0, 784, 1047], 150, 300, .17); run(s, v, [131, 0, 0, 165, 0, 0, 196], 150, 420, .14, 'sine'); for (const note of [523, 659, 784, 1047]) s.tone({ type: 'triangle', from: note, ms: 1200, at: 1050, gain: .06 * v.gain }); s.noise({ ms: 800, at: 1050, from: 5000, to: 9000, filter: 'highpass', gain: .05 * v.gain }); },
  // The gadgets, by name. A mouse sets one off; everybody hears which.
  kettle: (s, { pan, gain }) => { s.tone({ from: 1350, to: 2900, ms: 900, gain: .15 * gain, pan, attack: .25 }); s.noise({ ms: 700, from: 5200, filter: 'highpass', gain: .05 * gain, pan }); },
  gramophone: (s, v) => { run(s, v, [392, 494, 587, 494, 392], 170, 260, .13); for (let i = 0; i < 7; i++) s.noise({ ms: 18, at: i * 123 + 20, from: 3200, q: 4, gain: .08 * v.gain, pan: v.pan }); },
  'alarm clock': (s, v) => run(s, v, [1976, 2349, 1976, 2349, 1976, 2349, 1976, 2349, 1976, 2349], 62, 55, .1, 'square'),
  'cuckoo clock': (s, v) => { run(s, v, [784, 622], 210, 190, .2, 'sine'); run(s, v, [784, 622], 210, 190, .2, 'sine', 560); },
  tap: (s, { pan, gain }) => { s.noise({ ms: 560, from: 3200, filter: 'highpass', gain: .5 * gain, pan }); s.tone({ from: 1300, to: 480, ms: 80, at: 660, gain: .24 * gain, pan }); s.tone({ from: 1500, to: 560, ms: 80, at: 840, gain: .2 * gain, pan }); },
  'jack-in-the-box': (s, { pan, gain }) => { s.tone({ from: 170, to: 760, ms: 230, gain: .24 * gain, pan }); s.tone({ type: 'triangle', from: 760, to: 520, ms: 90, at: 230, gain: .16 * gain, pan }); s.tone({ type: 'triangle', from: 640, to: 560, ms: 90, at: 330, gain: .11 * gain, pan }); s.noise({ ms: 50, from: 2000, gain: .14 * gain, pan }); },
  birdbath: (s, { pan, gain }) => { s.noise({ ms: 320, from: 1900, to: 480, gain: .6 * gain, pan }); s.tone({ from: 2600, to: 3300, ms: 60, at: 300, gain: .2 * gain, pan }); s.tone({ from: 2900, to: 3600, ms: 60, at: 400, gain: .2 * gain, pan }); },
  cauldron: (s, { pan, gain }) => { [210, 330, 260, 420, 300, 470].forEach((note, i) => s.tone({ from: note, to: note * 1.7, ms: 75, at: i * 105, gain: .2 * gain, pan })); s.noise({ ms: 640, from: 320, filter: 'lowpass', gain: .1 * gain, pan }); },
  gong: (s, { pan, gain }) => { s.tone({ from: 110, ms: 1600, gain: .3 * gain, pan }); s.tone({ from: 163, to: 158, ms: 1200, gain: .16 * gain, pan }); s.tone({ from: 221, ms: 800, gain: .1 * gain, pan }); s.noise({ ms: 110, from: 420, filter: 'lowpass', gain: .2 * gain, pan }); },
  anvil: (s, { pan, gain }) => { for (const at of [0, 260]) { s.tone({ type: 'square', from: 830, ms: 40, at, gain: .16 * gain, pan }); s.tone({ from: 1245, ms: 240, at, gain: .2 * gain, pan }); s.tone({ from: 1660, ms: 160, at, gain: .1 * gain, pan }); s.noise({ ms: 30, at, from: 5000, filter: 'highpass', gain: .14 * gain, pan }); } },
  toll: (s, { pan, gain }) => { for (const at of [0, 620]) { s.tone({ from: 392, ms: 950, at, gain: .22 * gain, pan }); s.tone({ from: 786, to: 780, ms: 700, at, gain: .12 * gain, pan }); s.tone({ from: 1180, ms: 380, at, gain: .06 * gain, pan }); } },
  well: (s, { pan, gain }) => { s.tone({ from: 1100, to: 300, ms: 400, gain: .16 * gain, pan }); s.noise({ ms: 160, at: 430, from: 1500, to: 700, gain: .5 * gain, pan }); [0, 170, 340].forEach((at, i) => s.tone({ from: 320, to: 960, ms: 70, at: 430 + at, gain: .26 * gain / (i + 1), pan })); },
  harp: (s, v) => run(s, v, [523, 587, 659, 784, 880, 1047, 1175, 1319], 55, 520, .12),
  chains: (s, { pan, gain }) => [0, 70, 170, 230, 350, 400, 520].forEach((at, i) => { s.noise({ ms: 40, at, from: 4200 + i % 3 * 900, filter: 'highpass', gain: .1 * gain, pan }); s.tone({ type: 'square', from: 2100 + i % 2 * 500, ms: 30, at, gain: .09 * gain, pan }); }),
  portcullis: (s, { pan, gain }) => { for (let i = 0; i < 5; i++) { s.tone({ type: 'square', from: 150 - i * 12, to: 95, ms: 75, at: i * 115, gain: .16 * gain, pan }); s.noise({ ms: 55, at: i * 115, from: 1500, gain: .16 * gain, pan }); } s.tone({ from: 70, to: 40, ms: 260, at: 575, gain: .34 * gain, pan }); },
  treasure: (s, { pan, gain }) => [3100, 4200, 3600, 4700, 3300, 4400, 3900, 5000, 3500].forEach((note, i) => s.tone({ from: note, ms: 70, at: i * 58 + i % 2 * 14, gain: .1 * gain, pan })),
  robot: (s, { pan, gain }) => { s.tone({ type: 'square', from: 220, to: 880, ms: 150, gain: .11 * gain, pan }); s.tone({ type: 'square', from: 880, to: 440, ms: 150, at: 170, gain: .11 * gain, pan }); s.tone({ type: 'square', from: 660, ms: 110, at: 360, gain: .11 * gain, pan }); s.tone({ type: 'square', from: 330, ms: 160, at: 500, gain: .11 * gain, pan }); },
  telephone: (s, { pan, gain }) => { for (const ring of [0, 520]) for (let i = 0; i < 8; i++) { s.tone({ from: 1480, ms: 34, at: ring + i * 42, gain: .12 * gain, pan }); s.tone({ from: 1760, ms: 34, at: ring + i * 42, gain: .1 * gain, pan }); } },
  'music box': (s, v) => run(s, v, [1319, 1568, 2093, 1568, 1760, 2093], 135, 420, .12, 'sine'),
  drum: (s, { pan, gain }) => [0, 85, 170, 330, 415, 500].forEach(at => { s.noise({ ms: 60, at, from: 240, q: 2, gain: .3 * gain, pan }); s.tone({ from: 170, to: 90, ms: 80, at, gain: .26 * gain, pan }); }),
  train: (s, { pan, gain }) => { for (const at of [0, 330]) { s.tone({ type: 'square', from: 440, ms: 250, at, gain: .14 * gain, pan }); s.tone({ type: 'square', from: 554, ms: 250, at, gain: .12 * gain, pan }); } for (let i = 0; i < 4; i++) s.noise({ ms: 70, at: 640 + i * 110, from: 1000, to: 600, gain: .4 * gain, pan }); },
  till: (s, { pan, gain }) => { s.tone({ type: 'square', from: 220, to: 110, ms: 80, gain: .2 * gain, pan }); s.noise({ ms: 110, from: 420, filter: 'lowpass', gain: .5 * gain, pan }); s.tone({ from: 1319, ms: 300, at: 150, gain: .2 * gain, pan }); s.tone({ from: 1976, ms: 480, at: 430, gain: .18 * gain, pan }); },
  // The music bed, a bar at a time: plucked tiptoe steps while the mice hide, a walking bass under the hunt, and the same in a hurry for the last seconds.
  ...Object.fromEntries([[0, 2, 3, 2], [0, 3, 4, 3], [5, 4, 3, 2], [2, 0, 2, 3]].flatMap((steps, bar) => [
    [`bed:hide:${bar}`, ((s, v) => { run(s, v, [110, 0, 98, 0].map(note => bar === 2 ? note * .75 : note), 600, 320, .08, 'sine'); run(s, v, steps.map(step => SCALE[step]), 600, 150, .045, 'triangle', 300); run(s, v, [steps[3], steps[1]].map(step => SCALE[step] * 2), 1200, 110, .024, 'triangle', 900); }) as SfxRecipe],
    [`bed:hunt:${bar}`, ((s, v) => { run(s, v, [110, 131, 147, 131].map(note => bar === 3 ? note * 1.122 : note), 500, 260, .07, 'sine'); run(s, v, [0, SCALE[steps[0]], 0, SCALE[steps[2]]], 500, 120, .034, 'triangle', 0); for (let i = 0; i < 4; i++) s.noise({ ms: 22, at: i * 500 + 250, from: 6500, filter: 'highpass', gain: .015 * v.gain }); }) as SfxRecipe],
    [`bed:rush:${bar}`, ((s, v) => { run(s, v, [147, 147, 175, 147, 165, 165, 196, 165], 250, 150, .075, 'sine'); run(s, v, steps.flatMap(step => [SCALE[step] * 2, 0]), 250, 90, .034, 'triangle', 125); for (let i = 0; i < 8; i++) s.noise({ ms: 20, at: i * 250, from: 7000, filter: 'highpass', gain: .017 * v.gain }); }) as SfxRecipe],
  ])),
};
/** Seconds in a bar of each bed. */
export const BARS = { hide: 2.4, hunt: 2, rush: 2 };
/**
 * Keeps the music going: call every frame with what should be playing (null: nothing). Each bar is queued a moment before
 * the last one ends, on the audio clock, so a slow frame does not make it stumble.
 */
export function bed(sfx: XrSfx, track: { at: number; bar: number }, mode: keyof typeof BARS | null) {
  const context = sfx.context; if (!context || context.state === 'suspended' || !mode) { track.at = 0; return; }
  // A recorder steps the page's clock and writes the soundtrack from its log afterwards: there the bars keep the page's time, and are logged when they sound, not when they are queued.
  const log = window.__partyXrSfxLog, now = log ? performance.now() / 1000 : context.currentTime; if (track.at < now - .3) track.at = now + .06;
  if (track.at - now > .25) return;
  const name = `bed:${mode}:${track.bar++ % 4}`; log?.push({ name, t: track.at * 1000, pan: 0, gain: 1 });
  sfx.origin = track.at - now; sfx.recipes[name]?.(sfx, { pan: 0, gain: 1 }); sfx.origin = 0; track.at += BARS[mode];
}

const NAMES: Partial<Record<Fx['t'], string>> = { squeak: 'squeak', spot: 'spot', catch: 'catch', miss: 'miss', rattle: 'rattle', door: 'door', home: 'home', hunt: 'bell', over: 'over', pop: 'pop', yelp: 'yelp', fool: 'fool', gold: 'gold', skip: 'skip' };
/** The room's cue for a turn coming to each of these phases (the TV's alone, like the music). */
export const CUES: Partial<Record<View['phase'], string>> = { handoff: 'next', ready: 'giant', paused: 'pause', finale: 'finale' };
/** What the wearer hears in the glasses when they ask for their own sounds only: what their own hands did, and the clock. */
export const OWN: ReadonlySet<string> = new Set(['catch', 'miss', 'fool', 'rattle', 'pop', 'bell', 'over', 'tick', 'lift', 'place', 'quake', 'jolt', 'spot']);
/** The recipe for an event and where it is, left to right, for a listener with this head. */
export function cue(fx: Fx, head: Head | null, house: House): { name: string; pan: number } | null {
  // The chapel bell is not the bell that opens the hunt.
  const gadget = fx.t === 'prank' ? house.gadgets[fx.kind ?? 0]?.name : undefined;
  const name = fx.t === 'prank' ? gadget === 'bell' ? 'toll' : gadget && RECIPES[gadget] ? gadget : 'home' : fx.t === 'quake' ? fx.tier ? 'jolt' : 'quake' : fx.t === 'home' && fx.tier === 2 ? 'goldhome' : NAMES[fx.t];
  if (!name) return null;
  if (!head || ['hunt', 'over', 'quake', 'gold', 'skip'].includes(fx.t)) return { name, pan: 0 };
  const to = sub([fx.x, 0, fx.z], head.p), right = rotate(head.q, [1, 0, 0] as Vec3), flat = Math.hypot(to[0], to[2]) || 1;
  return { name, pan: Math.max(-1, Math.min(1, (to[0] * right[0] + to[2] * right[2]) / flat)) };
}
