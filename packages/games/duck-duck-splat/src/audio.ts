/**
 * Every sound is synthesised at run time from oscillators and filtered noise (party-xr's XrSfx): a whistle for everything
 * that flies, a cue for everything that can happen, a sting for each kitchen and a music bed that speeds up with the turn.
 * No files. tools/sound-check.mjs renders them all offline and measures level, clipping, how alike any two are, and that a
 * whistle from the left can be told from one on the right.
 */
import type { SfxRecipe, XrSfx } from '../../../party-xr/src/sfx';
import { AMMO, KINDS, KITCHEN_IDS, type Kind, type KitchenId, type Result, type Stage, type Verdict } from './model';

type Voice = Parameters<SfxRecipe>[1];
/**
 * Where a sound sits between the wearer's ears, from the sine of its bearing off straight ahead. The chefs stand close
 * together (8 to 40 degrees off the middle), so the truth is stretched: a chef 16 degrees off is nearly all in one ear, and
 * even the two middle chefs of an even counter (8 degrees) are 6 dB apart. tools/sound-check.mjs measures it.
 */
export const EAR = 3, earOf = (sine: number) => Math.max(-1, Math.min(1, sine * EAR));
/** A run of notes (0 is a rest), `gap` milliseconds apart. */
const run = (s: XrSfx, { pan, gain }: Voice, notes: readonly number[], gap: number, ms: number, level: number, type: OscillatorType = 'triangle', at = 0) => notes.forEach((note, i) => { if (note) s.tone({ type, from: note, ms, at: at + i * gap, gain: level * gain, pan }); });

/**
 * What is coming, for ears: it lasts the flight, so the wearer hears how long they have, and each way of dodging has its own
 * voice. Round things fall in pitch, flat things chop, tall things knock, the ring sparkles, the jelly wobbles, the chili
 * sizzles, the prawn swoops out and back, and the small fast ones are a short high zip.
 */
const whistle = (kind: Kind): SfxRecipe => (s, { pan, gain }) => {
  const ammo = AMMO[kind], ms = ammo.flight * 1000, high = 1 + (KINDS.indexOf(kind) % 5) * .06;
  if (kind === 'cake') { s.tone({ type: 'sawtooth', from: 70, to: 150, ms, gain: .2 * gain, attack: .3 }); s.noise({ ms, filter: 'lowpass', from: 200, to: 900, gain: .16 * gain }); }
  else if (kind === 'can' || kind === 'wok' || kind === 'bell') run(s, { pan, gain }, kind === 'can' ? [1320, 1760, 1568, 2093, 1760, 2349] : kind === 'wok' ? [880, 1320, 880, 1320, 1109, 1661] : [2093, 2637, 2093, 2637, 3136, 2637], 380, 240, .08);
  else if (ammo.pay) { s.tone({ type: 'triangle', from: 2300 * high, to: 950, ms, gain: .12 * gain, pan, attack: .02 }); if (ammo.fire) s.noise({ ms, filter: 'highpass', from: 5200, to: 3200, gain: .07 * gain, pan }); }
  else if (ammo.shape === 'disc') for (let i = 0; i < 7; i++) s.noise({ ms: 110, at: i * ms / 7.2, from: (820 + i * 60) * high, q: 4, gain: .7 * gain, pan });
  else if (ammo.shape === 'stick') for (let i = 0; i < 5; i++) s.tone({ type: 'square', from: (300 - i * 20) * high, to: 180, ms: 130, at: i * ms / 5.2, gain: .06 * gain, pan });
  else if (ammo.shape === 'ring') run(s, { pan, gain }, [1568, 2093, 2637, 3136, 2637, 2093, 1568, 2093, 2637, 3136], ms / 10.5, 140, .05, 'sine');
  else if (ammo.sticky) for (let i = 0; i < 6; i++) s.tone({ from: i % 2 ? 250 : 330, to: i % 2 ? 330 : 250, ms: ms / 6, at: i * ms / 6, gain: .11 * gain, pan, attack: .05 });
  else if (ammo.splash) { s.tone({ from: 700, to: 300, ms, gain: .1 * gain, pan, attack: .08 }); s.tone({ from: 707, to: 296, ms, gain: .06 * gain, pan, attack: .08 }); }
  else if (ammo.curve) { s.tone({ type: 'triangle', from: 900, to: 1700, ms: ms / 2, gain: .1 * gain, pan, attack: .05 }); s.tone({ type: 'triangle', from: 1700, to: 600, ms: ms / 2, at: ms / 2, gain: .11 * gain, pan, attack: .02 }); }
  else s.tone({ type: 'triangle', from: 1500 * high, to: 520, ms, gain: .12 * gain, pan, attack: .05 });
};
/** Each kitchen's notes and how fast it plays: a bouncy bakery, a neon noodle bar, an ice-cream van. */
const TUNES: Record<KitchenId, { scale: number[]; bass: number[]; type: OscillatorType; beat: number }> = {
  bakery: { scale: [523, 587, 659, 784, 880, 1047], bass: [131, 165, 196, 165], type: 'triangle', beat: 250 },
  noodle: { scale: [659, 784, 880, 988, 1175, 1319], bass: [165, 165, 196, 147], type: 'square', beat: 230 },
  parlour: { scale: [698, 784, 880, 1047, 1175, 1397], bass: [175, 220, 262, 220], type: 'sine', beat: 270 },
};
const RIFFS = [[0, 2, 4, 2, 3, 5, 4, 2], [0, 0, 3, 2, 4, 2, 1, 0], [2, 4, 5, 4, 3, 1, 2, 0], [5, 4, 2, 4, 3, 2, 1, 2]];
export type BedMode = 'warm' | 'frenzy' | 'rush' | 'charge' | 'show';
/** Milliseconds in a bar of each bed: the frenzy plays the same tune faster, and its last seconds faster again. */
export const BAR_MS: Record<BedMode, number> = { warm: 2000, frenzy: 1600, rush: 1280, charge: 1600, show: 2000 };
function bar(kitchen: KitchenId, mode: BedMode, index: number): SfxRecipe {
  return (s, v) => {
    const { scale, bass, type, beat } = TUNES[kitchen], step = BAR_MS[mode] / 8, riff = RIFFS[index], low = bass[index];
    if (mode === 'charge') {
      // The big one is coming: one note that climbs a bar at a time over a drum that never lets up.
      for (let i = 0; i < 8; i++) { s.tone({ type: 'sawtooth', from: low * (1 + index * .12 + i * .015), ms: step * .8, at: i * step, gain: .034 * v.gain }); s.noise({ ms: 40, at: i * step, filter: 'lowpass', from: 300, gain: .16 * v.gain }); }
      return;
    }
    // The frenzy is busier, so each voice is quieter: the bed stays 6 dB under the cues it plays beneath (tools/sound-check.mjs).
    const busy = mode === 'frenzy' || mode === 'rush', level = mode === 'warm' ? .028 : busy ? .024 : .034;
    run(s, v, riff.map((note, i) => mode === 'warm' && i % 2 ? 0 : scale[note]), step, step * .7, level, type);
    run(s, v, [low, 0, low * 1.5, 0, low, 0, low * (index === 3 ? 1.335 : 1.5), 0].map((note, i) => busy || i % 4 === 0 ? note : 0), step, step * 1.5, busy ? .042 : .06, 'sine');
    if (busy) for (let i = 0; i < 8; i++) s.noise({ ms: 22, at: i * step + (mode === 'rush' ? 0 : step / 2), from: 7000, filter: 'highpass', gain: .02 * v.gain });
    if (mode === 'rush') for (let i = 0; i < 4; i++) s.noise({ ms: 60, at: i * step * 2, filter: 'lowpass', from: 220, gain: .1 * v.gain });
    if (mode === 'show') run(s, v, [scale[riff[0]] * 2, 0, 0, 0, scale[riff[4]] * 2, 0, 0, 0], step, beat * 2, .018, 'sine');
  };
}
const beds = Object.fromEntries(KITCHEN_IDS.flatMap(kitchen => (Object.keys(BAR_MS) as BedMode[]).filter(mode => mode !== 'show' || kitchen === 'bakery').flatMap(mode => [0, 1, 2, 3].map(index => [`bed:${mode === 'show' ? 'show' : `${kitchen}:${mode}`}:${index}`, bar(kitchen, mode, index)] as const))));

export const RECIPES: Record<string, SfxRecipe> = {
  ...Object.fromEntries(KINDS.map(kind => [`fly-${kind}`, whistle(kind)])),
  /** A chef winding up: the tell, for ears. */
  wind: (s, { pan, gain }) => s.tone({ type: 'triangle', from: 260, to: 520, ms: 190, gain: .14 * gain, pan, attack: .04 }),
  throw: (s, { pan, gain }) => s.noise({ ms: 150, from: 700, to: 2600, q: 2, gain: 1.1 * gain, pan }),
  splat: (s, { pan, gain }) => { s.noise({ ms: 320, filter: 'lowpass', from: 1800, to: 180, gain: .5 * gain, pan }); s.tone({ from: 150, to: 48, ms: 240, gain: .4 * gain, pan }); s.noise({ ms: 600, at: 120, filter: 'bandpass', from: 500, to: 220, q: 3, gain: .5 * gain, pan }); },
  soak: (s, { pan, gain }) => { s.noise({ ms: 420, from: 1300, to: 420, q: 1.2, gain: .9 * gain, pan }); s.tone({ from: 190, to: 560, ms: 150, at: 90, gain: .22 * gain, pan, attack: .02 }); },
  swat: (s, { pan, gain }) => { s.noise({ ms: 90, filter: 'highpass', from: 2400, gain: .45 * gain, pan }); s.tone({ type: 'square', from: 300, to: 110, ms: 110, gain: .22 * gain, pan }); s.tone({ type: 'triangle', from: 500, to: 1500, ms: 300, at: 60, gain: .1 * gain, pan }); },
  pop: (s, { pan, gain }) => { s.noise({ ms: 60, filter: 'highpass', from: 3000, gain: .5 * gain, pan }); s.noise({ ms: 300, at: 40, filter: 'highpass', from: 1800, to: 4200, gain: .16 * gain, pan }); },
  /** A near miss passing the ear, and a ring threaded. */
  whoosh: (s, { pan, gain }) => s.noise({ ms: 260, from: 500, to: 2600, q: 2.5, gain: 1.3 * gain, pan }),
  thread: (s, v) => { run(s, v, [2093, 2637, 3136, 4186], 55, 200, .1, 'sine'); s.noise({ ms: 200, from: 1200, to: 3000, q: 2, gain: .6 * v.gain, pan: v.pan }); },
  /** A jelly on the hand, a chili on the face, the fire fanned out, and the fire left to burn. */
  squelch: (s, { pan, gain }) => { for (let i = 0; i < 3; i++) s.tone({ from: 190 - i * 30, to: 420 - i * 40, ms: 120, at: i * 95, gain: .26 * gain, pan, attack: .03 }); s.noise({ ms: 260, filter: 'lowpass', from: 700, to: 250, gain: .3 * gain, pan }); },
  sizzle: (s, { gain }) => { s.noise({ ms: 900, filter: 'highpass', from: 4200, to: 7000, gain: .16 * gain }); s.tone({ type: 'sawtooth', from: 620, to: 930, ms: 500, gain: .07 * gain, attack: .1 }); },
  fanned: (s, { gain }) => { s.noise({ ms: 420, filter: 'highpass', from: 6000, to: 1500, gain: .2 * gain }); s.tone({ from: 880, to: 1320, ms: 200, at: 200, gain: .12 * gain }); },
  burn: (s, { gain }) => { for (let i = 0; i < 3; i++) s.tone({ type: 'sawtooth', from: 233, to: 185, ms: 150, at: i * 170, gain: .13 * gain }); s.noise({ ms: 520, filter: 'highpass', from: 3600, gain: .1 * gain }); },
  catch: (s, v) => run(s, v, [1047, 1319, 1568, 2093], 70, 300, .2),
  spray: (s, { gain }) => s.noise({ ms: 460, from: 3400, to: 900, q: 1.2, gain: .8 * gain }),
  clang: (s, { pan, gain }) => { for (const [note, level] of [[412, .2], [1117, .14], [1790, .1], [2634, .06]]) s.tone({ type: 'square', from: note, to: note * .985, ms: 520, gain: level * gain * .5, pan }); s.noise({ ms: 50, filter: 'highpass', from: 3000, gain: .4 * gain, pan }); },
  ding: (s, { gain }) => { for (const at of [0, 190]) { s.tone({ from: 2637, ms: 600, at, gain: .2 * gain }); s.tone({ from: 5274, ms: 300, at, gain: .08 * gain }); } },
  wipe: (s, { gain }) => { for (const [at, from] of [[0, 2200], [95, 2700]]) s.tone({ from, to: from * 1.45, ms: 70, at, gain: .13 * gain, attack: .02 }); },
  /** The room when a throw lands, and when the wearer makes the chefs look silly. */
  cheer: (s, { gain }) => { for (let i = 0; i < 5; i++) s.noise({ ms: 700, at: i * 45, from: 700 + i * 210, to: 1100 + i * 260, q: 5, gain: .55 * gain, pan: (i - 2) * .4 }); },
  aww: (s, { gain }) => { for (let i = 0; i < 4; i++) s.tone({ type: 'sawtooth', from: 330 + i * 45, to: 210 + i * 30, ms: 520, at: i * 30, gain: .05 * gain, pan: (i - 1.5) * .5, attack: .08 }); },
  start: (s, { gain }) => { s.tone({ type: 'square', from: 660, ms: 120, gain: .16 * gain }); s.tone({ type: 'square', from: 990, ms: 300, at: 150, gain: .18 * gain }); },
  frenzy: (s, v) => run(s, v, [523, 659, 784, 1047, 1319], 80, 130, .13, 'square'),
  tick: (s, { gain }) => s.tone({ type: 'square', from: 880, ms: 60, gain: .16 * gain }),
  go: (s, { gain }) => { for (const note of [523, 784, 1047]) s.tone({ type: 'sawtooth', from: note, ms: 420, gain: .1 * gain }); },
  /** A volley is called: a drum roll under the count. */
  roll: (s, { gain }) => { for (let i = 0; i < 12; i++) s.noise({ ms: 45, at: i * 55, filter: 'lowpass', from: 500 + i * 30, gain: (.14 + i * .016) * gain }); },
  alarm: (s, { gain }) => { for (let i = 0; i < 3; i++) s.tone({ type: 'sawtooth', from: 440, to: 880, ms: 260, at: i * 280, gain: .12 * gain }); },
  /** A tap on the big one: a thump that climbs as it fills (`gain` is how full, 0 to 1). */
  pump: (s, { gain }) => { s.noise({ ms: 45, filter: 'lowpass', from: 500 + gain * 900, gain: .4 }); s.tone({ type: 'square', from: 110 + gain * 150, ms: 70, gain: .1 }); },
  launch: (s, { gain }) => { s.noise({ ms: 700, filter: 'lowpass', from: 300, to: 2400, gain: .25 * gain }); s.tone({ type: 'sawtooth', from: 90, to: 360, ms: 600, gain: .12 * gain }); s.tone({ type: 'triangle', from: 330, to: 1320, ms: 650, gain: .18 * gain, attack: .1 }); },
  punch: (s, v) => { s.noise({ ms: 160, filter: 'lowpass', from: 2600, to: 300, gain: .7 * v.gain }); s.tone({ from: 220, to: 50, ms: 380, gain: .5 * v.gain }); run(s, v, [784, 1047, 1319, 1568], 70, 380, .16, 'triangle', 160); },
  bury: (s, { gain }) => { s.noise({ ms: 900, filter: 'lowpass', from: 2200, to: 120, gain: .7 * gain }); s.tone({ from: 130, to: 36, ms: 700, gain: .5 * gain }); s.tone({ type: 'sawtooth', from: 392, to: 196, ms: 700, at: 300, gain: .08 * gain }); },
  end: (s, v) => run(s, v, [523, 392, 262], 180, 380, .16, 'sawtooth'),
  /** The counter changes hands, an order goes on the pass, and an order pays. */
  shift: (s, { gain }) => { s.tone({ from: 1760, ms: 500, gain: .2 * gain }); s.tone({ from: 1319, ms: 600, at: 260, gain: .2 * gain }); },
  order: (s, { gain }) => { s.noise({ ms: 70, filter: 'highpass', from: 2000, gain: .3 * gain }); s.tone({ type: 'triangle', from: 1175, ms: 120, at: 60, gain: .16 * gain }); },
  assist: (s, v) => run(s, v, [1568, 2349], 90, 260, .16, 'sine'),
  special: (s, v) => run(s, v, [523, 659, 784, 1047, 1319, 1568], 55, 160, .12, 'square'),
  gold: (s, v) => run(s, v, [2093, 2637, 3136, 3951, 4186], 60, 320, .08, 'sine'),
  swap: (s, { gain }) => { s.tone({ type: 'triangle', from: 330, to: 220, ms: 70, gain: .22 * gain }); s.tone({ type: 'triangle', from: 220, to: 440, ms: 90, at: 70, gain: .22 * gain }); },
  /** Learning: a move learnt, a swat measured, and feet off the spot. */
  learnt: (s, v) => run(s, v, [784, 1175], 110, 240, .18),
  measured: (s, { gain }) => { for (const note of [660, 990]) s.tone({ from: note, ms: 520, gain: .13 * gain, attack: .05 }); },
  out: (s, { gain }) => { for (const [at, note] of [[0, 233], [200, 156]]) s.tone({ type: 'square', from: note, ms: 180, at, gain: .16 * gain }); },
  /** Between turns and at the end of the evening. */
  next: (s, v) => run(s, v, [659, 784, 988], 120, 220, .15),
  pause: (s, v) => run(s, v, [494, 370], 200, 320, .14, 'sine'),
  clip: (s, { gain }) => { s.noise({ ms: 380, from: 400, to: 3200, q: 1.5, gain: .9 * gain }); s.tone({ type: 'triangle', from: 440, to: 880, ms: 300, gain: .08 * gain }); },
  award: (s, v) => { run(s, v, [784, 988, 1175, 1568], 90, 300, .15, 'triangle'); s.noise({ ms: 500, at: 300, filter: 'highpass', from: 5000, to: 9000, gain: .07 * v.gain }); },
  finale: (s, v) => { run(s, v, [523, 523, 523, 659, 784, 1047], 150, 320, .15, 'sawtooth'); run(s, v, [262, 0, 0, 330, 392, 523], 150, 380, .12, 'sine'); },
  'kitchen-bakery': (s, v) => run(s, v, [523, 659, 784, 1047, 784, 1047], 110, 260, .14, 'triangle'),
  'kitchen-noodle': (s, v) => run(s, v, [659, 880, 988, 880, 1319, 1175], 100, 200, .1, 'square'),
  'kitchen-parlour': (s, v) => run(s, v, [1397, 1175, 1047, 1175, 1397, 1760], 140, 420, .13, 'sine'),
  ...beds,
};
/** What a decided flight sounds like, and whether the room reacts. */
export const verdictSound = (result: Pick<Result, 'verdict' | 'kind' | 'by'>): string[] => {
  const table: Partial<Record<Verdict, string[]>> = {
    hit: AMMO[result.kind].fire ? ['splat', 'sizzle', 'cheer'] : ['splat', 'cheer'], soak: ['soak'], out: ['out'], shave: [AMMO[result.kind].shape === 'ring' ? 'thread' : 'whoosh'], back: ['swat'], pop: ['pop'], stuck: ['squelch'],
    creamed: result.kind === 'bell' ? ['ding', 'splat', 'aww'] : ['splat', 'aww'], caught: ['catch'], punch: ['punch', 'aww'], land: ['bury', 'cheer'], burn: ['burn'],
  };
  return table[result.verdict] ?? [];
};
/** What the wearer hears in the glasses: what is coming at them and what their own body did. The room's reactions and the music are the TV's. */
export const OWN: ReadonlySet<string> = new Set([...KINDS.map(kind => `fly-${kind}`), 'wind', 'splat', 'soak', 'swat', 'pop', 'whoosh', 'thread', 'squelch', 'sizzle', 'fanned', 'burn', 'catch', 'spray', 'clang', 'ding', 'wipe', 'start', 'tick', 'go', 'roll', 'alarm', 'launch', 'punch', 'bury', 'end', 'learnt', 'measured', 'out', 'shift']);
/** What a phone plays: what its own thumb did and what happened to its own chef. */
export const MINE: ReadonlySet<string> = new Set(['throw', 'pump', 'wipe', 'order', 'assist', 'special', 'gold', 'swap', 'splat', 'go']);
/** Which bed belongs to this moment of a turn (null: silence). */
export const bedFor = (kitchen: KitchenId, phase: string, stage: Stage, leftMs: number): string | null =>
  phase === 'finale' ? 'show' : phase !== 'live' || stage === 'lesson' || stage === 'cake' || stage === 'over' ? null : `${kitchen}:${stage === 'frenzy' && leftMs < 8000 ? 'rush' : stage}`;
/**
 * Keeps the music going: call every frame with what should be playing (null: nothing). Each bar is queued a moment before
 * the last one ends, on the audio clock, so a slow frame does not make it stumble.
 */
export function bed(sfx: XrSfx, track: { at: number; bar: number }, name: string | null) {
  const context = sfx.context; if (!context || context.state === 'suspended' || !name) { track.at = 0; return; }
  // A recorder steps the page's clock and writes the soundtrack from its log afterwards: there the bars keep the page's time, and are logged when they sound, not when they are queued.
  const log = window.__partyXrSfxLog, now = log ? performance.now() / 1000 : context.currentTime; if (track.at < now - .3) track.at = now + .06;
  if (track.at - now > .25) return;
  const key = `bed:${name}:${track.bar++ % 4}`; log?.push({ name: key, t: track.at * 1000, pan: 0, gain: 1 });
  sfx.origin = track.at - now; sfx.recipes[key]?.(sfx, { pan: 0, gain: 1 }); sfx.origin = 0; track.at += BAR_MS[name.split(':').at(-1) as BedMode] / 1000;
}
