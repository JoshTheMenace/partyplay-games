/** Sound recipes for both the glasses and the TV. Oscillators and filtered noise through party-xr's XrSfx: no files, no music. */
import type { SfxRecipe } from '../../../party-xr/src/sfx';

export const SOUNDS: Record<string, SfxRecipe> = {
  /** One grain of the pen hum; `gain` carries pen speed (0–1) and bends the pitch. Played about ten times a second while ink flows. */
  ink: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 150 + gain * 190, to: 165 + gain * 230, ms: 150, gain: .035 + gain * .03, pan, attack: .04 }); s.tone({ from: 300 + gain * 380, ms: 120, gain: .012, pan, attack: .04 }); },
  press: (s, { pan }) => { s.tone({ type: 'square', from: 520, to: 780, ms: 70, gain: .07, pan }); },
  wrong: (s, { pan }) => { s.tone({ type: 'triangle', from: 330, to: 250, ms: 110, gain: .09, pan }); },
  close: (s, { pan }) => { s.tone({ from: 587, ms: 110, gain: .12, pan }); s.tone({ from: 740, ms: 160, at: 90, gain: .12, pan }); },
  right: (s, { pan }) => { for (const [index, note] of [659, 880, 1319].entries()) s.tone({ from: note, ms: 260, at: index * 85, gain: .16, pan }); s.noise({ ms: 180, at: 170, from: 6000, gain: .04, filter: 'highpass', pan }); },
  lastcall: s => { for (let beat = 0; beat < 3; beat++) s.tone({ type: 'square', from: 880, ms: 90, at: beat * 150, gain: .07 }); },
  start: s => { s.tone({ from: 392, to: 784, ms: 320, gain: .14 }); s.noise({ ms: 260, from: 900, to: 5000, gain: .05 }); },
  reveal: s => { for (const [index, note] of [523, 659, 784, 1047].entries()) s.tone({ type: 'triangle', from: note, ms: 420, at: index * 110, gain: .15 }); s.noise({ ms: 500, at: 330, from: 5000, to: 9000, gain: .05, filter: 'highpass' }); },
  miss: s => { s.tone({ type: 'triangle', from: 392, to: 196, ms: 520, gain: .14 }); },
};
