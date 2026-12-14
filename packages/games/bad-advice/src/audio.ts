/** Sound recipes for the glasses, the TV and (for its own taps) a phone. Oscillators and filtered noise through party-xr's XrSfx. The TV score lives in music.ts. */
import type { SfxRecipe } from '../../../party-xr/src/sfx';

export const SOUNDS: Record<string, SfxRecipe> = {
  press: s => { s.tone({ type: 'triangle', from: 520, to: 780, ms: 70, gain: .08 }); },
  // A contraption comes up out of the bench: a clunk and a hiss.
  rise: s => { s.tone({ type: 'square', from: 90, to: 60, ms: 120, gain: .16 }); s.noise({ ms: 420, at: 60, from: 5200, to: 1800, gain: .07, filter: 'highpass' }); s.tone({ type: 'triangle', from: 220, to: 440, ms: 260, at: 120, gain: .08 }); },
  tick: s => { s.tone({ type: 'square', from: 1000, ms: 30, gain: .05 }); },
  creak: (s, { pan }) => { s.tone({ type: 'sawtooth', from: 140, to: 190, ms: 220, gain: .06, pan }); s.noise({ ms: 160, from: 900, to: 1600, gain: .04, q: 6, pan }); },
  stamp: s => { s.noise({ ms: 90, from: 600, to: 110, gain: .16 }); s.tone({ type: 'triangle', from: 215, to: 98, ms: 110, gain: .1 }); s.tone({ from: 994, ms: 200, at: 90, gain: .08 }); },
  scan: s => { for (let i = 0; i < 4; i++) s.tone({ type: 'triangle', from: 360 + 150 * i, to: 440 + i * 165, ms: 145, gain: .092, at: i * 83 }); },
  bells: (s, { pan }) => { for (const harmonic of [1, 2.01, 2.96, 4.3]) s.tone({ from: 784 * harmonic, gain: .13 / harmonic, ms: 1150, pan }); },
  hives: (s, { pan }) => { s.noise({ ms: 110, from: 230, to: 670, gain: .15, pan }); s.tone({ type: 'triangle', from: 162, to: 420, ms: 310, gain: .08, pan }); },
  keys: (s, { pan }) => { for (let i = 0; i < 6; i++) s.noise({ ms: 34, from: i % 2 ? 380 : 910, q: 5, at: i * 52, gain: .13, pan }); },
  cakes: (s, { pan }) => { s.tone({ type: 'triangle', from: 290, to: 63, ms: 195, gain: .2, pan }); s.noise({ ms: 160, from: 990, to: 220, gain: .12, pan }); },
  swarm: s => { for (let i = 0; i < 6; i++) s.tone({ type: 'sawtooth', from: 135 + i * 8, to: 410 - i * 13, ms: 490, at: i * 120, gain: .035, pan: i % 2 ? -.65 : .65 }); },
  spring: s => { for (let i = 0; i < 6; i++) s.tone({ type: 'triangle', from: 565 - i * 45, to: 121, ms: 150, at: i * 107, gain: .13 }); },
  chimes: s => { for (let i = 0; i < 7; i++) s.tone({ from: 580 + i * 120, at: i * 105, ms: 520, gain: .105, pan: i % 2 ? -.5 : .5 }); },
  // A distinct sound for each deed.
  levers: (s, { pan }) => { s.tone({ type: 'square', from: 180, to: 70, ms: 110, gain: .2, pan }); s.noise({ ms: 70, from: 1800, gain: .16, pan }); s.tone({ type: 'triangle', from: 320, ms: 60, at: 120, gain: .1, pan }); },
  ropes: (s, { pan }) => { s.noise({ ms: 50, from: 4200, gain: .2, filter: 'highpass', pan }); s.tone({ from: 900, to: 240, ms: 240, at: 40, gain: .12, pan }); s.noise({ ms: 200, at: 60, from: 600, to: 2400, gain: .08, q: 2, pan }); },
  bottles: (s, { pan }) => { for (let glug = 0; glug < 5; glug++) s.tone({ from: 260 + glug * 40, to: 420 + glug * 50, ms: 90, at: 200 + glug * 150, gain: .13, pan }); s.tone({ type: 'triangle', from: 700, ms: 50, gain: .08, pan }); },
  plants: (s, { pan }) => { s.noise({ ms: 60, from: 1400, gain: .22, pan }); s.tone({ type: 'square', from: 240, to: 120, ms: 90, gain: .14, pan }); s.tone({ from: 300, to: 180, ms: 160, at: 260, gain: .1, pan }); },
  right: s => { [523, 659, 784, 1047].forEach((note, index) => s.tone({ type: 'triangle', from: note, ms: index === 3 ? 480 : 130, at: index * 110, gain: .15 })); s.tone({ from: 1568, ms: 380, at: 440, gain: .06 }); },
  wrong: s => { s.tone({ type: 'sawtooth', from: 160, to: 105, ms: 520, gain: .16 }); s.tone({ type: 'square', from: 119, to: 78, ms: 520, gain: .09 }); },
  alarm: s => { for (let hoot = 0; hoot < 3; hoot++) s.tone({ type: 'square', from: 620, to: 470, ms: 150, at: hoot * 190, gain: .08 }); },
  // What the contraptions do about it.
  cannon: s => { s.tone({ type: 'sawtooth', from: 200, to: 620, ms: 420, gain: .08 }); s.noise({ ms: 260, at: 470, from: 260, to: 70, gain: .5, filter: 'lowpass' }); s.tone({ from: 110, to: 40, ms: 300, at: 470, gain: .34 }); },
  splat: s => { s.noise({ ms: 160, from: 1300, to: 240, gain: .34, filter: 'lowpass' }); s.tone({ from: 240, to: 70, ms: 200, gain: .16 }); s.noise({ ms: 420, at: 150, from: 700, to: 260, gain: .07, q: 1 }); },
  trapdoor: s => { s.tone({ type: 'square', from: 110, to: 55, ms: 120, gain: .24 }); s.noise({ ms: 90, from: 900, gain: .2 }); s.tone({ from: 1300, to: 190, ms: 780, at: 300, gain: .13 }); s.noise({ ms: 200, at: 1100, from: 300, to: 90, gain: .3, filter: 'lowpass' }); },
  kaboom: s => { s.noise({ ms: 700, from: 900, to: 60, gain: .55, filter: 'lowpass' }); s.tone({ from: 130, to: 32, ms: 620, gain: .36 }); s.noise({ ms: 900, at: 300, from: 3000, to: 400, gain: .08, filter: 'highpass' }); },
  fizz: s => { s.noise({ ms: 600, from: 2400, to: 6400, gain: .09, filter: 'highpass' }); for (let pip = 0; pip < 6; pip++) s.tone({ from: 500 + pip * 110, to: 800 + pip * 130, ms: 60, at: pip * 95, gain: .07 }); },
  swell: s => { s.tone({ type: 'sawtooth', from: 110, to: 330, ms: 600, gain: .12 }); s.tone({ type: 'triangle', from: 220, to: 660, ms: 600, gain: .07 }); },
  spit: s => { s.noise({ ms: 110, from: 2600, to: 700, gain: .28, q: 2 }); s.tone({ from: 620, to: 180, ms: 130, gain: .12 }); },
  hmph: s => { s.tone({ type: 'sawtooth', from: 170, to: 120, ms: 150, gain: .13 }); s.tone({ type: 'sawtooth', from: 150, to: 95, ms: 240, at: 190, gain: .13 }); },
  // The room joins in.
  nudge: s => { s.tone({ type: 'triangle', from: 880, to: 1320, ms: 90, gain: .1 }); },
  say: s => { s.tone({ type: 'square', from: 420, ms: 50, gain: .06 }); s.tone({ type: 'square', from: 560, ms: 50, at: 70, gain: .06 }); s.tone({ type: 'square', from: 470, ms: 70, at: 140, gain: .06 }); },
  cards: s => { s.noise({ ms: 320, from: 500, to: 3200, gain: .1, q: 1.5 }); s.tone({ type: 'triangle', from: 330, to: 660, ms: 260, at: 60, gain: .08 }); },
  drum: s => { for (let hit = 0; hit < 22; hit++) s.noise({ ms: 46, at: hit * 82, from: 240 + (hit % 2) * 60, gain: .08 + hit * .006, filter: 'lowpass' }); },
  liar: s => { s.tone({ type: 'sawtooth', from: 311, ms: 160, gain: .14 }); s.tone({ type: 'sawtooth', from: 233, ms: 160, at: 170, gain: .14 }); s.tone({ type: 'sawtooth', from: 156, ms: 520, at: 340, gain: .16 }); s.noise({ ms: 90, from: 2000, gain: .14 }); },
  honest: s => { s.tone({ type: 'triangle', from: 660, ms: 130, gain: .13 }); s.tone({ type: 'triangle', from: 990, ms: 300, at: 130, gain: .13 }); },
  sums: s => { s.tone({ type: 'triangle', from: 1320, ms: 60, gain: .1 }); s.tone({ type: 'triangle', from: 1760, ms: 220, at: 70, gain: .1 }); },
  fanfare: s => { [392, 523, 659, 784, 1047].forEach((note, index) => s.tone({ type: 'triangle', from: note, ms: index === 4 ? 620 : 150, at: index * 140, gain: .15 })); s.tone({ from: 1568, ms: 460, at: 700, gain: .06 }); },
};
