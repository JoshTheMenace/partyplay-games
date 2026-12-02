/** Every sound is synthesized: whistles, splats, a swat, the crowd of throwers. Recipes for party-xr's XrSfx; no audio files, no music. */
import type { SfxRecipe } from '../../../party-xr/src/sfx';
import { AMMO, type Kind, type Result, type Verdict } from './model';

/** A falling whistle that lasts the flight, so the wearer hears how long they have. The chicken squawks, the balloon wobbles. */
const whistle = (kind: Kind): SfxRecipe => (s, { pan, gain }) => {
  const ms = AMMO[kind].flight * 1000;
  if (kind === 'tomato') s.tone({ type: 'triangle', from: 2100, to: 900, ms, gain: .11 * gain, pan, attack: .03 });
  else if (kind === 'chicken') for (let i = 0; i < 4; i++) s.tone({ type: 'square', from: 520 + i * 40, to: 330, ms: 150, at: i * ms / 4.4, gain: .07 * gain, pan });
  else if (kind === 'balloon') { s.tone({ from: 700, to: 300, ms, gain: .1 * gain, pan, attack: .08 }); s.tone({ from: 707, to: 296, ms, gain: .06 * gain, pan, attack: .08 }); }
  else if (kind === 'gold') for (let i = 0; i < 5; i++) s.tone({ type: 'triangle', from: [1320, 1760, 1568, 2093, 1760][i], ms: 260, at: i * 420, gain: .08 * gain, pan });
  else s.tone({ type: 'triangle', from: 1500, to: 520, ms, gain: .12 * gain, pan, attack: .05 });
};
export const RECIPES: Record<string, SfxRecipe> = {
  'fly-pie': whistle('pie'), 'fly-tomato': whistle('tomato'), 'fly-chicken': whistle('chicken'), 'fly-balloon': whistle('balloon'), 'fly-gold': whistle('gold'),
  /** A slingshot letting go. */
  twang: (s, { pan, gain }) => { s.tone({ type: 'sawtooth', from: 240, to: 90, ms: 150, gain: .16 * gain, pan }); s.noise({ ms: 70, from: 3200, to: 900, gain: .12 * gain, pan }); },
  splat: (s, { pan, gain }) => { s.noise({ ms: 320, filter: 'lowpass', from: 1800, to: 180, gain: .5 * gain, pan }); s.tone({ from: 150, to: 48, ms: 240, gain: .4 * gain, pan }); s.noise({ ms: 600, at: 120, filter: 'bandpass', from: 500, to: 220, q: 3, gain: .12 * gain, pan }); },
  splash: (s, { pan, gain }) => { s.noise({ ms: 420, filter: 'highpass', from: 1400, to: 3800, gain: .3 * gain, pan }); s.tone({ from: 420, to: 180, ms: 160, gain: .2 * gain, pan }); },
  swat: (s, { pan, gain }) => { s.noise({ ms: 90, filter: 'highpass', from: 2400, gain: .45 * gain, pan }); s.tone({ type: 'square', from: 300, to: 110, ms: 110, gain: .22 * gain, pan }); },
  /** A near miss passing the ear. */
  whoosh: (s, { pan, gain }) => s.noise({ ms: 260, from: 500, to: 2600, q: 2.5, gain: .28 * gain, pan }),
  gold: (s, { gain }) => { for (const [i, note] of [1047, 1319, 1568, 2093].entries()) s.tone({ type: 'triangle', from: note, ms: 300, at: i * 70, gain: .2 * gain }); },
  /** The throwers when one of them lands a hit, and when the wearer makes them look silly. */
  cheer: (s, { gain }) => { for (let i = 0; i < 5; i++) s.noise({ ms: 700, at: i * 45, from: 700 + i * 210, to: 1100 + i * 260, q: 5, gain: .09 * gain, pan: (i - 2) * .4 }); },
  aww: (s, { gain }) => { for (let i = 0; i < 4; i++) s.tone({ type: 'sawtooth', from: 330 + i * 45, to: 210 + i * 30, ms: 520, at: i * 30, gain: .035 * gain, pan: (i - 1.5) * .5, attack: .08 }); },
  start: (s, { gain }) => { s.tone({ type: 'square', from: 660, ms: 120, gain: .16 * gain }); s.tone({ type: 'square', from: 990, ms: 300, at: 150, gain: .18 * gain }); },
  tick: (s, { gain }) => s.tone({ type: 'square', from: 880, ms: 60, gain: .1 * gain }),
  end: (s, { gain }) => { for (const [i, note] of [523, 392, 262].entries()) s.tone({ type: 'sawtooth', from: note, ms: 380, at: i * 180, gain: .16 * gain }); },
};
/** What a decided flight sounds like, and whether the crowd reacts. */
export const verdictSound = (result: Pick<Result, 'verdict' | 'kind'>): string[] => {
  const table: Partial<Record<Verdict, string[]>> = { hit: [result.kind === 'balloon' ? 'splash' : 'splat', 'cheer'], splash: ['splash'], shave: ['whoosh'], swat: ['swat', 'aww'], gold: ['gold'] };
  return table[result.verdict] ?? [];
};
