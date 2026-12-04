/** Sound recipes for the glasses, the TV and (for what happens to your own vehicle) a phone. Oscillators and filtered noise through party-xr's XrSfx: no files, no music. */
import type { SfxRecipe } from '../../../party-xr/src/sfx';

export const SOUNDS: Record<string, SfxRecipe> = {
  /** `gain` carries the slam's power. */
  slam: (s, { pan, gain }) => { s.tone({ from: 150, to: 38, ms: 320, gain: .32 * gain, pan }); s.noise({ ms: 240, from: 900, to: 120, gain: .26 * gain, filter: 'lowpass', pan }); },
  squash: (s, { pan }) => { s.tone({ type: 'square', from: 620, to: 90, ms: 190, gain: .1, pan }); s.tone({ from: 240, to: 520, ms: 90, at: 190, gain: .08, pan }); },
  bump: (s, { pan }) => { s.tone({ type: 'triangle', from: 180, to: 420, ms: 150, gain: .12, pan }); },
  swat: (s, { pan }) => { s.noise({ ms: 200, from: 500, to: 4200, gain: .18, pan, q: 2 }); s.tone({ type: 'triangle', from: 300, to: 1100, ms: 260, at: 40, gain: .1, pan }); },
  grab: (s, { pan }) => { s.tone({ type: 'triangle', from: 420, to: 880, ms: 120, gain: .12, pan }); s.tone({ from: 1320, ms: 70, at: 100, gain: .06, pan }); },
  toss: (s, { pan }) => { s.tone({ from: 500, to: 1500, ms: 420, gain: .1, pan }); s.noise({ ms: 300, from: 900, to: 3000, gain: .06, pan }); },
  free: (s, { pan }) => { s.tone({ type: 'square', from: 300, to: 900, ms: 110, gain: .07, pan }); },
  over: (s, { pan }) => { s.tone({ from: 1500, to: 300, ms: 620, gain: .09, pan }); },
  land: (s, { pan }) => { s.tone({ from: 190, to: 70, ms: 130, gain: .14, pan }); s.noise({ ms: 90, from: 500, gain: .06, filter: 'lowpass', pan }); },
  back: (s, { pan }) => { s.tone({ type: 'triangle', from: 440, to: 880, ms: 130, gain: .09, pan }); },
  pickup: (s, { pan }) => { s.tone({ from: 880, ms: 90, gain: .1, pan }); s.tone({ from: 1320, ms: 150, at: 80, gain: .1, pan }); },
  deliver: (s, { pan }) => { for (const [index, note] of [523, 784, 1047].entries()) s.tone({ type: 'triangle', from: note, ms: 190, at: index * 70, gain: .13, pan }); },
  zap: s => { s.tone({ type: 'sawtooth', from: 1800, to: 160, ms: 520, gain: .14 }); s.noise({ ms: 600, from: 3000, to: 8000, gain: .08, filter: 'highpass' }); for (let ha = 0; ha < 5; ha++) s.tone({ type: 'triangle', from: 520 + (ha % 2) * 130, to: 380, ms: 130, at: 520 + ha * 150, gain: .12 }); },
  flat: (s, { pan }) => { s.tone({ type: 'triangle', from: 380, to: 70, ms: 260, gain: .14, pan }); s.noise({ ms: 200, from: 1600, to: 300, gain: .1, pan }); },
  pop: (s, { pan }) => { s.tone({ from: 220, to: 900, ms: 110, gain: .14, pan }); s.noise({ ms: 60, at: 90, from: 5000, gain: .07, filter: 'highpass', pan }); },
  sting: (s, { pan }) => { for (let buzz = 0; buzz < 3; buzz++) s.tone({ type: 'sawtooth', from: 190, to: 140, ms: 70, at: buzz * 80, gain: .1, pan }); },
  press: s => { s.tone({ type: 'square', from: 520, to: 780, ms: 70, gain: .07 }); },
  start: s => { for (const [index, note] of [196, 196, 262].entries()) s.tone({ type: 'sawtooth', from: note, to: note * .97, ms: index === 2 ? 600 : 220, at: index * 240, gain: .12 }); s.noise({ ms: 500, at: 480, from: 300, to: 2400, gain: .07 }); },
  tick: s => { s.tone({ type: 'square', from: 880, ms: 60, gain: .05 }); },
  town: s => { for (const [index, note] of [523, 659, 784, 1047, 1319].entries()) s.tone({ type: 'triangle', from: note, ms: 380, at: index * 110, gain: .15 }); },
  giant: s => { for (const [index, note] of [330, 262, 196, 131].entries()) s.tone({ type: 'sawtooth', from: note, ms: 380, at: index * 170, gain: .11 }); s.noise({ ms: 700, at: 510, from: 400, to: 90, gain: .14, filter: 'lowpass' }); },
};
