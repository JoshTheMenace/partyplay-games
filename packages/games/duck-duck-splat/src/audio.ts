/** Every sound is synthesized: whistles, splats, swats, the pump of the big cake. Recipes for party-xr's XrSfx; no audio files, no music. */
import type { SfxRecipe } from '../../../party-xr/src/sfx';
import { AMMO, type Kind, type Result, type Verdict } from './model';

/** A falling whistle that lasts the flight, so the wearer hears how long they have. Each kind has its own voice. */
const whistle = (kind: Kind): SfxRecipe => (s, { pan, gain }) => {
  const ms = AMMO[kind].flight * 1000;
  if (kind === 'tomato') s.tone({ type: 'triangle', from: 2100, to: 900, ms, gain: .11 * gain, pan, attack: .03 });
  else if (kind === 'pizza') for (let i = 0; i < 7; i++) s.noise({ ms: 110, at: i * ms / 7.2, from: 900 + i * 60, q: 4, gain: .1 * gain, pan });
  else if (kind === 'baguette') for (let i = 0; i < 5; i++) s.tone({ type: 'square', from: 300 - i * 20, to: 180, ms: 130, at: i * ms / 5.2, gain: .06 * gain, pan });
  else if (kind === 'balloon') { s.tone({ from: 700, to: 300, ms, gain: .1 * gain, pan, attack: .08 }); s.tone({ from: 707, to: 296, ms, gain: .06 * gain, pan, attack: .08 }); }
  else if (kind === 'can') for (let i = 0; i < 6; i++) s.tone({ type: 'triangle', from: [1320, 1760, 1568, 2093, 1760, 2349][i], ms: 240, at: i * 380, gain: .08 * gain, pan });
  else if (kind === 'cake') { s.tone({ type: 'sawtooth', from: 70, to: 150, ms, gain: .2 * gain, attack: .3 }); s.noise({ ms, filter: 'lowpass', from: 200, to: 900, gain: .16 * gain }); }
  else s.tone({ type: 'triangle', from: 1500, to: 520, ms, gain: .12 * gain, pan, attack: .05 });
};
export const RECIPES: Record<string, SfxRecipe> = {
  'fly-pie': whistle('pie'), 'fly-tomato': whistle('tomato'), 'fly-pizza': whistle('pizza'), 'fly-baguette': whistle('baguette'), 'fly-balloon': whistle('balloon'), 'fly-can': whistle('can'), 'fly-cake': whistle('cake'),
  /** A chef winding up: the tell, for ears. */
  wind: (s, { pan, gain }) => s.tone({ type: 'triangle', from: 260, to: 520, ms: 190, gain: .1 * gain, pan, attack: .04 }),
  throw: (s, { pan, gain }) => s.noise({ ms: 150, from: 700, to: 2600, q: 2, gain: .2 * gain, pan }),
  splat: (s, { pan, gain }) => { s.noise({ ms: 320, filter: 'lowpass', from: 1800, to: 180, gain: .5 * gain, pan }); s.tone({ from: 150, to: 48, ms: 240, gain: .4 * gain, pan }); s.noise({ ms: 600, at: 120, filter: 'bandpass', from: 500, to: 220, q: 3, gain: .12 * gain, pan }); },
  soak: (s, { pan, gain }) => { s.noise({ ms: 420, filter: 'highpass', from: 1400, to: 3800, gain: .3 * gain, pan }); s.tone({ from: 420, to: 180, ms: 160, gain: .2 * gain, pan }); },
  swat: (s, { pan, gain }) => { s.noise({ ms: 90, filter: 'highpass', from: 2400, gain: .45 * gain, pan }); s.tone({ type: 'square', from: 300, to: 110, ms: 110, gain: .22 * gain, pan }); s.tone({ type: 'triangle', from: 500, to: 1500, ms: 300, at: 60, gain: .1 * gain, pan }); },
  pop: (s, { pan, gain }) => { s.noise({ ms: 60, filter: 'highpass', from: 3000, gain: .5 * gain, pan }); s.noise({ ms: 300, at: 40, filter: 'highpass', from: 1800, to: 4200, gain: .16 * gain, pan }); },
  /** A near miss passing the ear. */
  whoosh: (s, { pan, gain }) => s.noise({ ms: 260, from: 500, to: 2600, q: 2.5, gain: .28 * gain, pan }),
  catch: (s, { gain }) => { for (const [i, note] of [1047, 1319, 1568, 2093].entries()) s.tone({ type: 'triangle', from: note, ms: 300, at: i * 70, gain: .2 * gain }); },
  spray: (s, { gain }) => s.noise({ ms: 200, filter: 'highpass', from: 2600, to: 5200, gain: .22 * gain }),
  wipe: (s, { gain }) => s.tone({ from: 900, to: 1500, ms: 110, gain: .06 * gain, attack: .03 }),
  /** The throwers when one of them lands a hit, and when the wearer makes them look silly. */
  cheer: (s, { gain }) => { for (let i = 0; i < 5; i++) s.noise({ ms: 700, at: i * 45, from: 700 + i * 210, to: 1100 + i * 260, q: 5, gain: .09 * gain, pan: (i - 2) * .4 }); },
  aww: (s, { gain }) => { for (let i = 0; i < 4; i++) s.tone({ type: 'sawtooth', from: 330 + i * 45, to: 210 + i * 30, ms: 520, at: i * 30, gain: .035 * gain, pan: (i - 1.5) * .5, attack: .08 }); },
  start: (s, { gain }) => { s.tone({ type: 'square', from: 660, ms: 120, gain: .16 * gain }); s.tone({ type: 'square', from: 990, ms: 300, at: 150, gain: .18 * gain }); },
  frenzy: (s, { gain }) => { for (const [i, note] of [523, 659, 784, 1047, 1319].entries()) s.tone({ type: 'square', from: note, ms: 130, at: i * 80, gain: .13 * gain }); },
  tick: (s, { gain }) => s.tone({ type: 'square', from: 880, ms: 60, gain: .1 * gain }),
  go: (s, { gain }) => { for (const note of [523, 784, 1047]) s.tone({ type: 'sawtooth', from: note, ms: 420, gain: .1 * gain }); },
  alarm: (s, { gain }) => { for (let i = 0; i < 3; i++) s.tone({ type: 'sawtooth', from: 440, to: 880, ms: 260, at: i * 280, gain: .12 * gain }); },
  /** One tap on the cake: the more it is charged, the higher it squeaks. */
  pump: (s, { gain }) => s.tone({ type: 'triangle', from: 180 + gain * 240, to: 260 + gain * 420, ms: 90, gain: .12 }),
  launch: (s, { gain }) => { s.noise({ ms: 700, filter: 'lowpass', from: 300, to: 2400, gain: .4 * gain }); s.tone({ type: 'sawtooth', from: 90, to: 360, ms: 600, gain: .2 * gain }); },
  punch: (s, { gain }) => { s.noise({ ms: 160, filter: 'lowpass', from: 2600, to: 300, gain: .7 * gain }); s.tone({ from: 220, to: 50, ms: 380, gain: .5 * gain }); for (const [i, note] of [784, 1047, 1319, 1568].entries()) s.tone({ type: 'triangle', from: note, ms: 380, at: 160 + i * 70, gain: .16 * gain }); },
  bury: (s, { gain }) => { s.noise({ ms: 900, filter: 'lowpass', from: 2200, to: 120, gain: .7 * gain }); s.tone({ from: 130, to: 36, ms: 700, gain: .5 * gain }); s.tone({ type: 'sawtooth', from: 392, to: 196, ms: 700, at: 300, gain: .08 * gain }); },
  end: (s, { gain }) => { for (const [i, note] of [523, 392, 262].entries()) s.tone({ type: 'sawtooth', from: note, ms: 380, at: i * 180, gain: .16 * gain }); },
};
/** What a decided flight sounds like, and whether the crowd reacts. */
export const verdictSound = (result: Pick<Result, 'verdict' | 'kind'>): string[] => {
  const table: Partial<Record<Verdict, string[]>> = { hit: ['splat', 'cheer'], soak: ['soak'], shave: ['whoosh'], back: ['swat'], pop: ['pop'], creamed: ['splat', 'aww'], caught: ['catch'], punch: ['punch', 'aww'], land: ['bury', 'cheer'] };
  return table[result.verdict] ?? [];
};
