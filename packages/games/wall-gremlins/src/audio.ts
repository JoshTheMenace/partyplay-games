/** Every sound in the game, synthesized at run time (no audio files, no music). The headset, the TV and the phones each play them. */
import type { SfxRecipe } from '../../../party-xr/src/client';
import type { GameEvent } from './model';

export const SOUNDS: Record<string, SfxRecipe> = {
  // The wearer's own two hands.
  hop: (s, { pan, gain }) => { s.noise({ ms: 170, from: 500, to: 2600, q: .8, gain: .16 * gain, pan }); s.tone({ from: 300, to: 620, ms: 130, gain: .1 * gain, pan }); },
  glove: (s, { gain }) => { s.tone({ type: 'triangle', from: 190, to: 720, ms: 140, gain: .2 * gain }); s.tone({ type: 'triangle', from: 720, to: 260, ms: 260, at: 140, gain: .12 * gain }); s.noise({ ms: 90, from: 1200, to: 3200, q: 2, gain: .1 * gain }); },
  bonk: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 190, to: 70, ms: 170, gain: .5 * gain, pan }); s.noise({ ms: 60, from: 800, filter: 'lowpass', gain: .3 * gain, pan }); [1320, 1760, 1480].forEach((from, index) => s.tone({ from, ms: 90, at: 120 + index * 80, gain: .09 * gain, pan })); },
  pop: (s, { pan, gain }) => { s.tone({ from: 700, to: 150, ms: 150, gain: .34 * gain, pan }); s.noise({ ms: 90, from: 3000, gain: .26 * gain, pan }); s.tone({ type: 'triangle', from: 500, to: 900, ms: 120, at: 110, gain: .14 * gain, pan }); },
  // Things the wearer runs into.
  squelch: (s, { pan, gain }) => { s.noise({ ms: 330, from: 900, to: 200, q: 4, gain: .4 * gain, pan }); s.tone({ from: 180, to: 60, ms: 300, gain: .22 * gain, pan }); s.noise({ ms: 120, at: 220, from: 400, to: 1200, q: 6, gain: .24 * gain, pan }); },
  buzz: (s, { gain }) => { s.tone({ type: 'sawtooth', from: 320, to: 300, ms: 260, gain: .26 * gain }); s.tone({ type: 'sawtooth', from: 240, to: 150, ms: 520, at: 240, gain: .28 * gain }); },
  tangle: (s, { gain }) => { for (let i = 0; i < 6; i++) s.tone({ type: 'square', from: 500 + (i % 2) * 260, ms: 45, at: i * 55, gain: .12 * gain }); s.tone({ type: 'triangle', from: 400, to: 120, ms: 300, at: 330, gain: .24 * gain }); },
  cog: (s, { gain }) => { [660, 880, 1320].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 260, at: index * 90, gain: .24 * gain })); s.tone({ from: 2640, ms: 500, at: 270, gain: .07 * gain }); },
  awake: (s, { gain }) => { s.noise({ ms: 1500, from: 60, to: 180, filter: 'lowpass', gain: .5 * gain }); for (let i = 0; i < 3; i++) s.tone({ type: 'sawtooth', from: 330, to: 520, ms: 330, at: 200 + i * 400, gain: .16 * gain, attack: .05 }); s.tone({ type: 'triangle', from: 98, ms: 1400, gain: .22 * gain, attack: .2 }); },
  locked: (s, { gain }) => { s.tone({ type: 'square', from: 190, ms: 110, gain: .16 * gain }); s.tone({ type: 'square', from: 150, ms: 180, at: 140, gain: .16 * gain }); },
  door: (s, { gain }) => { s.noise({ ms: 2600, from: 90, to: 220, filter: 'lowpass', gain: .55 * gain }); s.tone({ type: 'sawtooth', from: 55, to: 82, ms: 2500, gain: .14 * gain, attack: .2 }); for (let i = 0; i < 7; i++) s.tone({ type: 'square', from: 900 + i * 40, ms: 30, at: i * 330, gain: .06 * gain }); s.tone({ type: 'triangle', from: 130, to: 80, ms: 260, at: 2550, gain: .36 * gain }); },
  win: (s, { gain }) => { [523, 659, 784, 1046].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 300, at: index * 110, gain: .28 * gain })); s.noise({ ms: 600, at: 440, from: 5000, filter: 'highpass', gain: .1 * gain }); },
  lose: (s, { gain }) => { [392, 330, 262].forEach((from, index) => s.tone({ type: 'triangle', from, to: from * .94, ms: 380, at: index * 260, gain: .26 * gain })); },
  tick: (s, { gain }) => { s.tone({ type: 'square', from: 1100, ms: 40, gain: .09 * gain }); },
  go: (s, { gain }) => { s.tone({ type: 'triangle', from: 660, ms: 120, gain: .22 * gain }); s.tone({ type: 'triangle', from: 990, ms: 260, at: 130, gain: .24 * gain }); },
  // The four machines: each a second and a half of something heavy moving.
  bookcase: (s, { pan, gain }) => { s.noise({ ms: 1300, from: 160, to: 320, q: 1.5, gain: .5 * gain, pan }); s.tone({ type: 'sawtooth', from: 70, to: 58, ms: 1250, gain: .12 * gain, pan }); s.tone({ type: 'triangle', from: 150, to: 80, ms: 200, at: 1300, gain: .36 * gain, pan }); },
  bridge: (s, { pan, gain }) => { for (let i = 0; i < 12; i++) s.tone({ type: 'square', from: 700 + (i % 3) * 180, ms: 35, at: i * 105, gain: .1 * gain, pan }); s.noise({ ms: 1250, from: 220, to: 120, filter: 'lowpass', gain: .3 * gain, pan }); s.tone({ type: 'triangle', from: 120, to: 60, ms: 260, at: 1320, gain: .42 * gain, pan }); },
  drum: (s, { pan, gain }) => { s.noise({ ms: 1400, from: 70, to: 150, filter: 'lowpass', gain: .6 * gain, pan }); s.tone({ type: 'sawtooth', from: 48, to: 62, ms: 1350, gain: .16 * gain, pan }); for (let i = 0; i < 5; i++) s.tone({ type: 'square', from: 420, ms: 30, at: 150 + i * 260, gain: .07 * gain, pan }); s.tone({ type: 'triangle', from: 130, to: 90, ms: 180, at: 1400, gain: .3 * gain, pan }); },
  trap: (s, { pan, gain }) => { s.tone({ type: 'square', from: 900, ms: 40, gain: .14 * gain, pan }); s.noise({ ms: 500, at: 80, from: 1800, to: 200, filter: 'lowpass', gain: .4 * gain, pan }); s.tone({ type: 'triangle', from: 140, to: 50, ms: 320, at: 480, gain: .46 * gain, pan }); s.tone({ type: 'triangle', from: 110, to: 50, ms: 240, at: 760, gain: .2 * gain, pan }); },
  dark: (s, { gain }) => { s.tone({ type: 'sawtooth', from: 520, to: 50, ms: 700, gain: .22 * gain }); s.noise({ ms: 500, from: 3000, to: 200, filter: 'lowpass', gain: .14 * gain }); },
  light: (s, { gain }) => { s.tone({ from: 220, to: 880, ms: 350, gain: .16 * gain }); },
  // The scares. Each starts with the same quarter second of rattle, so a jumpy wearer learns to dread it.
  creak: (s, { pan, gain }) => { for (let i = 0; i < 5; i++) s.noise({ ms: 35, at: i * 48, from: 1400 + (i % 2) * 900, q: 3, gain: .3 * gain, pan }); },
  crate: (s, { pan, gain }) => { s.noise({ ms: 60, from: 2500, gain: .5 * gain, pan }); for (let i = 0; i < 5; i++) s.tone({ type: 'triangle', from: 220 + i * 40, to: 720 - i * 60, ms: 150, at: i * 120, gain: (.5 - i * .07) * gain, pan }); s.tone({ type: 'square', from: 1046, ms: 90, at: 20, gain: .2 * gain, pan }); },
  sheet: (s, { pan, gain }) => { s.noise({ ms: 70, from: 1800, gain: .4 * gain, pan }); for (let i = 0; i < 4; i++) s.tone({ from: i % 2 ? 330 : 250, to: i % 2 ? 250 : 340, ms: 340, at: i * 320, gain: .4 * gain, pan, attack: .06 }); s.tone({ from: 660, to: 500, ms: 1300, gain: .12 * gain, pan, attack: .1 }); },
  spider: (s, { pan, gain }) => { s.tone({ from: 1500, to: 240, ms: 420, gain: .4 * gain, pan }); s.noise({ ms: 60, at: 400, from: 2200, gain: .4 * gain, pan }); for (let i = 0; i < 8; i++) s.tone({ type: 'square', from: 1700 + (i % 2) * 500, ms: 28, at: 470 + i * 60, gain: .1 * gain, pan }); s.tone({ type: 'triangle', from: 240, to: 420, ms: 180, at: 420, gain: .3 * gain, pan }); },
  pounce: (s, { pan, gain }) => { s.noise({ ms: 80, from: 900, filter: 'lowpass', gain: .5 * gain, pan }); s.tone({ type: 'sawtooth', from: 180, to: 520, ms: 130, gain: .44 * gain, pan }); s.tone({ type: 'sawtooth', from: 520, to: 300, ms: 520, at: 130, gain: .4 * gain, pan }); for (let i = 0; i < 6; i++) s.noise({ ms: 40, at: 200 + i * 70, from: 300, to: 700, q: 6, gain: .22 * gain, pan }); },
  bug: (s, { pan, gain }) => { for (let i = 0; i < 12; i++) s.tone({ type: 'square', from: 1300 + (i % 3) * 400, ms: 22, at: i * 38, gain: .2 * gain, pan }); s.tone({ type: 'sawtooth', from: 300, to: 900, ms: 300, at: 60, gain: .26 * gain, pan }); },
  // The walls: gremlins on the move and up to something.
  scurry: (s, { pan, gain }) => { for (let i = 0; i < 7; i++) s.noise({ ms: 26, at: i * 62, from: 2400 + (i % 2) * 700, q: 5, gain: .13 * gain, pan }); },
  rattle: (s, { pan, gain }) => { for (let i = 0; i < 4; i++) s.tone({ type: 'square', from: 2100 + (i % 2) * 330, ms: 24, at: i * 46, gain: .07 * gain, pan }); },
  giggle: (s, { pan, gain }) => { [880, 1040, 880, 1170].forEach((from, index) => s.tone({ from, ms: 70, at: index * 75, gain: .1 * gain, pan })); },
  windup: (s, { pan, gain }) => { for (let i = 0; i < 9; i++) s.tone({ type: 'square', from: 300 + i * 70, ms: 30, at: i * 70, gain: .1 * gain, pan }); },
  // For the room: the flinch result, and two gremlins landing something together.
  roll: (s, { gain }) => { s.tone({ from: 170, to: 60, ms: 220, gain: .5 * gain }); s.noise({ ms: 160, from: 4500, filter: 'highpass', gain: .26 * gain, at: 200 }); s.noise({ ms: 420, from: 7000, filter: 'highpass', gain: .2 * gain, at: 380 }); },
  combo: (s, { gain }) => { [784, 988, 1175, 1568].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 160, at: index * 70, gain: .2 * gain })); },
  whiff: (s, { pan, gain }) => { s.noise({ ms: 160, from: 700, to: 2400, q: 1.2, gain: .12 * gain, pan }); },
};
/** The sound an event makes. */
export function soundFor(event: GameEvent): string | null {
  switch (event.kind) {
    case 'placed': return 'giggle'; case 'sprung': return event.scare ?? 'crate'; case 'flinch': return 'roll'; case 'goo': return 'squelch'; case 'decoy': return 'buzz'; case 'lever': return event.machine ?? 'drum';
    case 'dark': return 'dark'; case 'bugout': return 'windup'; case 'caught': return 'tangle'; case 'bonk': return event.hit === 'nothing' ? 'whiff' : event.hit === 'decoy' ? 'pop' : 'bonk';
    case 'cog': return 'cog'; case 'awake': return 'awake'; case 'locked': return 'locked'; case 'open': return 'door'; case 'escape': return 'win'; case 'timeup': return 'lose'; case 'combo': return 'combo';
  }
}
/** Left-right placement of something at (x, z), heard by a head at (hx, hz) facing `yaw`: −1 left … 1 right. */
export function panTo(hx: number, hz: number, yaw: number, x: number, z: number): number {
  const dx = x - hx, dz = z - hz, distance = Math.hypot(dx, dz); if (distance < .6) return 0;
  // Right of a head with heading yaw is (cos yaw, −sin yaw) in (x, z).
  return Math.max(-1, Math.min(1, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / distance));
}
/** How far off the wearer's nose something is, in radians: positive is to their left. */
export function bearing(hx: number, hz: number, yaw: number, x: number, z: number) {
  let turn = Math.atan2(-(x - hx), -(z - hz)) - yaw; while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI; return turn;
}
