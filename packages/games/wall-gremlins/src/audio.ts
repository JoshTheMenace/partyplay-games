/** Every sound in the game, synthesized at run time (no audio files, no music). The headset and the TV each play them. */
import type { SfxRecipe } from '../../../party-xr/src/client';
import type { GameEvent } from './model';

export const SOUNDS: Record<string, SfxRecipe> = {
  hop: (s, { pan, gain }) => { s.noise({ ms: 170, from: 500, to: 2600, q: .8, gain: .16 * gain, pan }); s.tone({ from: 300, to: 620, ms: 130, gain: .1 * gain, pan }); },
  bonk: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 170, to: 80, ms: 150, gain: .34 * gain, pan }); s.noise({ ms: 50, from: 700, filter: 'lowpass', gain: .2 * gain, pan }); },
  pop: (s, { pan, gain }) => { s.tone({ from: 700, to: 150, ms: 150, gain: .34 * gain, pan }); s.noise({ ms: 90, from: 3000, gain: .26 * gain, pan }); s.tone({ type: 'triangle', from: 500, to: 900, ms: 120, at: 110, gain: .14 * gain, pan }); },
  squelch: (s, { pan, gain }) => { s.noise({ ms: 330, from: 900, to: 200, q: 4, gain: .4 * gain, pan }); s.tone({ from: 180, to: 60, ms: 300, gain: .22 * gain, pan }); s.noise({ ms: 120, at: 220, from: 400, to: 1200, q: 6, gain: .24 * gain, pan }); },
  rumble: (s, { pan, gain }) => { s.noise({ ms: 1150, from: 70, to: 140, filter: 'lowpass', gain: .6 * gain, pan }); s.tone({ type: 'sawtooth', from: 48, to: 62, ms: 1100, gain: .16 * gain, pan }); s.tone({ type: 'triangle', from: 130, to: 90, ms: 180, at: 1050, gain: .3 * gain, pan }); },
  dark: (s, { gain }) => { s.tone({ type: 'sawtooth', from: 520, to: 50, ms: 700, gain: .22 * gain }); s.noise({ ms: 500, from: 3000, to: 200, filter: 'lowpass', gain: .14 * gain }); },
  light: (s, { gain }) => { s.tone({ from: 220, to: 880, ms: 350, gain: .16 * gain }); },
  key: (s, { gain }) => { [660, 880, 1320].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 260, at: index * 90, gain: .24 * gain })); s.tone({ from: 2640, ms: 500, at: 270, gain: .07 * gain }); },
  locked: (s, { gain }) => { s.tone({ type: 'square', from: 190, ms: 110, gain: .16 * gain }); s.tone({ type: 'square', from: 150, ms: 180, at: 140, gain: .16 * gain }); },
  wrong: (s, { gain }) => { s.tone({ type: 'sawtooth', from: 320, to: 300, ms: 260, gain: .26 * gain }); s.tone({ type: 'sawtooth', from: 240, to: 150, ms: 520, at: 240, gain: .28 * gain }); },
  // The three scares: a spring, a squawk and a wobbly moan. Loud and sudden, and silly.
  jack: (s, { pan, gain }) => { s.noise({ ms: 60, from: 2500, gain: .5 * gain, pan }); for (let i = 0; i < 5; i++) s.tone({ type: 'triangle', from: 220 + i * 40, to: 720 - i * 60, ms: 150, at: i * 120, gain: (.5 - i * .07) * gain, pan }); s.tone({ type: 'square', from: 1046, ms: 90, at: 20, gain: .2 * gain, pan }); },
  chicken: (s, { pan, gain }) => { s.tone({ type: 'sawtooth', from: 620, to: 1500, ms: 150, gain: .5 * gain, pan }); s.tone({ type: 'sawtooth', from: 1500, to: 380, ms: 520, at: 140, gain: .5 * gain, pan }); s.noise({ ms: 620, from: 1900, q: 5, gain: .3 * gain, pan }); s.tone({ type: 'sawtooth', from: 700, to: 500, ms: 120, at: 760, gain: .34 * gain, pan }); },
  ghost: (s, { pan, gain }) => { s.noise({ ms: 70, from: 1800, gain: .4 * gain, pan }); for (let i = 0; i < 4; i++) s.tone({ from: i % 2 ? 330 : 250, to: i % 2 ? 250 : 340, ms: 340, at: i * 320, gain: .4 * gain, pan, attack: .06 }); s.tone({ from: 660, to: 500, ms: 1300, gain: .12 * gain, pan, attack: .1 }); },
  tick: (s, { gain }) => { s.tone({ type: 'square', from: 1100, ms: 40, gain: .09 * gain }); },
  win: (s, { gain }) => { [523, 659, 784, 1046].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 300, at: index * 110, gain: .28 * gain })); s.noise({ ms: 600, at: 440, from: 5000, filter: 'highpass', gain: .1 * gain }); },
  lose: (s, { gain }) => { [392, 330, 262].forEach((from, index) => s.tone({ type: 'triangle', from, to: from * .94, ms: 380, at: index * 260, gain: .26 * gain })); },
  // Room-side cues: a gremlin did something, and the flinch result.
  giggle: (s, { gain }) => { [880, 1040, 880, 1170].forEach((from, index) => s.tone({ from, ms: 70, at: index * 75, gain: .1 * gain })); },
  drum: (s, { gain }) => { s.tone({ from: 170, to: 60, ms: 220, gain: .5 * gain }); s.noise({ ms: 160, from: 4500, filter: 'highpass', gain: .26 * gain, at: 200 }); s.noise({ ms: 420, from: 7000, filter: 'highpass', gain: .2 * gain, at: 380 }); },
  go: (s, { gain }) => { s.tone({ type: 'triangle', from: 660, ms: 120, gain: .22 * gain }); s.tone({ type: 'triangle', from: 990, ms: 260, at: 130, gain: .24 * gain }); },
};
/** The sound an event makes, for a listener at `ear` (the wearer's cell and heading) so that it comes from its direction. */
export function soundFor(event: GameEvent): string | null {
  switch (event.kind) {
    case 'placed': return 'giggle'; case 'pop': return 'pop'; case 'slimed': return 'squelch'; case 'scare': return event.scare ?? 'jack'; case 'flinch': return 'drum';
    case 'decoy': return 'wrong'; case 'twist': return 'rumble'; case 'dark': return 'dark'; case 'key': return 'key'; case 'locked': return 'locked'; case 'escape': return 'win'; case 'timeup': return 'lose'; case 'bonk': return 'bonk';
  }
}
/** Left-right placement of something at a cell, heard from a listener at a cell facing `yaw`: −1 left … 1 right. */
export function panOf(listener: { cx: number; cy: number; yaw: number }, cx: number | undefined, cy: number | undefined): number {
  if (cx === undefined || cy === undefined) return 0;
  const dx = cx - listener.cx, dz = cy - listener.cy, distance = Math.hypot(dx, dz); if (distance < .5) return 0;
  // Right of a head with heading yaw is (cos yaw, −sin yaw) in (x, z).
  return Math.max(-1, Math.min(1, (dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw)) / distance));
}
