/** Sound recipes for the glasses, the TV and (for its own taps) a phone. Oscillators and filtered noise through party-xr's XrSfx. The TV score lives in music.ts. */
import type { SfxRecipe } from '../../../party-xr/src/sfx';

export const SOUNDS: Record<string, SfxRecipe> = {
  press: s => { s.tone({ type: 'triangle', from: 520, to: 780, ms: 70, gain: .08 }); },
  // One noise per kind of mischief, so the wearer in the dark can tell what was done, never where.
  prank: s => { s.tone({ from: 300, to: 1300, ms: 260, gain: .12 }); s.tone({ type: 'square', from: 180, to: 90, ms: 90, at: 270, gain: .1 }); s.noise({ ms: 60, at: 270, from: 2400, gain: .16 }); },
  flip: s => { s.noise({ ms: 180, from: 400, to: 2600, gain: .12, q: 2 }); s.tone({ type: 'triangle', from: 190, to: 110, ms: 120, at: 190, gain: .2 }); s.noise({ ms: 50, at: 190, from: 700, gain: .14, filter: 'lowpass' }); },
  grow: s => { s.tone({ type: 'triangle', from: 160, to: 640, ms: 420, gain: .14 }); s.tone({ from: 320, to: 1280, ms: 420, gain: .05 }); },
  shrink: s => { s.tone({ type: 'triangle', from: 900, to: 1700, ms: 90, gain: .1 }); s.tone({ type: 'triangle', from: 1500, to: 380, ms: 330, at: 80, gain: .12 }); },
  face: s => { s.tone({ from: 660, ms: 90, gain: .14 }); s.tone({ from: 880, ms: 110, at: 140, gain: .14 }); },
  paint: s => { s.noise({ ms: 260, from: 3200, to: 300, gain: .22, filter: 'lowpass' }); s.tone({ from: 220, to: 80, ms: 200, gain: .12 }); s.noise({ ms: 90, at: 230, from: 1400, gain: .08 }); },
  swap: s => { s.noise({ ms: 170, from: 500, to: 2200, gain: .1, q: 3 }); s.noise({ ms: 170, at: 190, from: 2200, to: 500, gain: .1, q: 3 }); s.tone({ type: 'triangle', from: 300, ms: 50, at: 370, gain: .1 }); },
  halo: s => { [1047, 1319, 1568, 2093].forEach((from, i) => s.tone({ from, ms: 460, at: i * 70, gain: .09 })); },
  wings: s => { for (let i = 0; i < 4; i++) s.noise({ ms: 92, from: 650, to: 3800, filter: 'lowpass', at: i * 145, gain: .11 }); },
  seal: s => { s.tone({ type: 'triangle', from: 810, to: 1120, ms: 110, gain: .08 }); s.tone({ from: 1160, ms: 180, at: 90, gain: .055 }); },
  scan: s => { [392, 587, 784, 1175].forEach((from, i) => s.tone({ from, to: from * 1.04, ms: 225, at: i * 78, gain: .095 })); },
  // A thing knocking on its shelf: `pan` is where it is, as the wearer faces.
  rattle: (s, { pan }) => { for (let knock = 0; knock < 7; knock++) { s.noise({ ms: 34, at: knock * 95 + (knock % 2) * 18, from: 900 + knock % 3 * 260, gain: .2 - knock * .015, q: 4, pan }); s.tone({ type: 'triangle', from: 210 + knock % 2 * 40, to: 150, ms: 40, at: knock * 95, gain: .1, pan }); } },
  found: (s, { pan }) => { s.tone({ type: 'triangle', from: 660, ms: 110, gain: .16, pan }); s.tone({ type: 'triangle', from: 880, ms: 110, at: 100, gain: .16, pan }); s.tone({ type: 'triangle', from: 1320, ms: 260, at: 200, gain: .16, pan }); },
  wrong: (s, { pan }) => { s.tone({ type: 'sawtooth', from: 150, to: 110, ms: 340, gain: .14, pan }); s.tone({ type: 'square', from: 113, to: 83, ms: 340, gain: .08, pan }); },
  lightsOut: s => { s.tone({ type: 'sawtooth', from: 520, to: 45, ms: 900, gain: .1 }); s.noise({ ms: 500, from: 2000, to: 150, gain: .1, filter: 'lowpass' }); },
  lightsOn: s => { s.tone({ type: 'triangle', from: 90, to: 700, ms: 380, gain: .12 }); s.tone({ from: 1050, ms: 300, at: 360, gain: .1 }); s.tone({ from: 1400, ms: 380, at: 480, gain: .08 }); },
  tick: s => { s.tone({ type: 'square', from: 1000, ms: 30, gain: .05 }); },
  poof: (s, { pan }) => { s.noise({ ms: 220, from: 600, to: 3000, gain: .14, q: 1.5, pan }); s.tone({ from: 500, to: 950, ms: 160, gain: .07, pan }); },
  survived: s => { s.tone({ type: 'triangle', from: 392, ms: 120, gain: .13 }); s.tone({ type: 'triangle', from: 523, ms: 120, at: 110, gain: .13 }); s.tone({ type: 'triangle', from: 784, ms: 320, at: 220, gain: .15 }); },
  caught: s => { s.tone({ type: 'triangle', from: 520, to: 260, ms: 260, gain: .13 }); },
  fanfare: s => { [523, 659, 784, 1047].forEach((note, index) => s.tone({ type: 'triangle', from: note, ms: index === 3 ? 520 : 150, at: index * 140, gain: .15 })); s.tone({ from: 1568, ms: 400, at: 560, gain: .06 }); },
};
