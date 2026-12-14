/**
 * Every sound effect in the game, synthesized at run time through party-xr's XrSfx: one cue per event, each different in
 * register, timbre or rhythm so the room can tell them apart without looking. The headset, the TV and the phones each play
 * them. `tools/sound-check.mjs` renders every cue offline and measures level, clipping and how unlike the others it is.
 */
import type { SfxRecipe } from '../../../party-xr/src/sfx';
import type { MachineKind } from './house';
import type { GameEvent, View } from './model';

/** The music bed (two tracks already in this repository, made for Hijinks) and how loud the TV plays it. */
export const MUSIC = { dread: '/games/wall-gremlins/music/spooky.mp3', comedy: '/games/wall-gremlins/music/podium.mp3' } as const;
export const MUSIC_LEVEL = { lobby: .22, turn: .1, awake: .2, between: .24 } as const;

export function musicMood(view?: Pick<View, 'turn' | 'awake'> | null): keyof typeof MUSIC_LEVEL {
  const phase = view?.turn.phase;
  if (phase === 'recap' || phase === 'finale' || phase === 'done') return 'between';
  if (!view || phase !== 'live') return 'lobby';
  return view.awake || view.turn.remainingMs < 30000 ? 'awake' : 'turn';
}

export const SOUNDS: Record<string, SfxRecipe> = {
  // The wearer's own two hands.
  hop: (s, { pan, gain }) => { s.noise({ ms: 190, from: 500, to: 2600, q: .8, gain: .26 * gain, pan }); s.tone({ from: 300, to: 620, ms: 150, gain: .16 * gain, pan }); },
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
  door: (s, { gain }) => { s.noise({ ms: 2600, from: 90, to: 220, filter: 'lowpass', gain: .55 * gain }); s.tone({ type: 'sawtooth', from: 55, to: 82, ms: 2500, gain: .14 * gain, attack: .2 }); for (let i = 0; i < 7; i++) s.tone({ type: 'square', from: 900 + i * 40, ms: 30, at: i * 330, gain: .06 * gain }); [196, 262, 330, 392].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 700, at: 300 + index * 520, gain: .16 * gain, attack: .08 })); s.tone({ type: 'triangle', from: 130, to: 80, ms: 260, at: 2550, gain: .36 * gain }); },
  win: (s, { gain }) => { [523, 659, 784, 1046].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 300, at: index * 110, gain: .28 * gain })); s.noise({ ms: 600, at: 440, from: 5000, filter: 'highpass', gain: .1 * gain }); },
  lose: (s, { gain }) => { [392, 330, 262].forEach((from, index) => s.tone({ type: 'triangle', from, to: from * .94, ms: 380, at: index * 260, gain: .26 * gain })); },
  tick: (s, { gain }) => { s.tone({ type: 'square', from: 1100, ms: 40, gain: .09 * gain }); },
  go: (s, { gain }) => { s.tone({ type: 'triangle', from: 660, ms: 120, gain: .22 * gain }); s.tone({ type: 'triangle', from: 990, ms: 260, at: 130, gain: .24 * gain }); },
  // The machines: each a second and a half of something heavy moving.
  swing: (s, { pan, gain }) => { for (let i = 0; i < 3; i++) { s.tone({ type: 'sawtooth', from: 360 + i * 90, to: 620 + i * 120, ms: 380, at: i * 420, gain: .16 * gain, pan, attack: .06 }); s.tone({ type: 'square', from: 366 + i * 90, to: 632 + i * 120, ms: 380, at: i * 420 + 15, gain: .05 * gain, pan, attack: .06 }); } s.tone({ type: 'triangle', from: 150, to: 80, ms: 200, at: 1300, gain: .36 * gain, pan }); },
  bridge: (s, { pan, gain }) => { for (let i = 0; i < 12; i++) s.tone({ type: 'square', from: 700 + (i % 3) * 180, ms: 35, at: i * 105, gain: .1 * gain, pan }); s.noise({ ms: 1250, from: 220, to: 120, filter: 'lowpass', gain: .3 * gain, pan }); s.tone({ type: 'triangle', from: 120, to: 60, ms: 260, at: 1320, gain: .42 * gain, pan }); },
  drum: (s, { pan, gain }) => { s.noise({ ms: 1400, from: 70, to: 150, filter: 'lowpass', gain: .6 * gain, pan }); s.tone({ type: 'sawtooth', from: 48, to: 62, ms: 1350, gain: .16 * gain, pan }); for (let i = 0; i < 5; i++) s.tone({ type: 'square', from: 420, ms: 30, at: 150 + i * 260, gain: .07 * gain, pan }); s.tone({ type: 'triangle', from: 130, to: 90, ms: 180, at: 1400, gain: .3 * gain, pan }); },
  hatch: (s, { pan, gain }) => { s.tone({ type: 'square', from: 900, ms: 40, gain: .14 * gain, pan }); s.noise({ ms: 500, at: 80, from: 1800, to: 200, filter: 'lowpass', gain: .4 * gain, pan }); s.tone({ type: 'triangle', from: 140, to: 50, ms: 320, at: 480, gain: .46 * gain, pan }); s.tone({ type: 'triangle', from: 110, to: 50, ms: 240, at: 760, gain: .2 * gain, pan }); },
  rise: (s, { pan, gain }) => { for (let i = 0; i < 14; i++) s.tone({ type: 'square', from: 260 + i * 34, ms: 30, at: i * 95, gain: .12 * gain, pan }); s.noise({ ms: 1350, from: 300, to: 900, q: 1.2, gain: .34 * gain, pan }); s.tone({ type: 'triangle', from: 95, to: 70, ms: 240, at: 1350, gain: .4 * gain, pan }); },
  turntable: (s, { pan, gain }) => { s.noise({ ms: 1450, from: 110, to: 90, filter: 'lowpass', gain: .5 * gain, pan }); for (let i = 0; i < 4; i++) s.tone({ type: 'sawtooth', from: 150 + (i % 2) * 40, to: 240 + (i % 2) * 40, ms: 300, at: i * 340, gain: .12 * gain, pan, attack: .08 }); [988, 1319].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 200, at: 1380 + index * 110, gain: .14 * gain, pan })); },
  sluice: (s, { pan, gain }) => { s.noise({ ms: 1400, from: 600, to: 2400, q: .7, gain: .4 * gain, pan }); s.tone({ type: 'triangle', from: 120, to: 60, ms: 300, at: 1300, gain: .3 * gain, pan }); },
  dark: (s, { gain }) => { s.tone({ type: 'sawtooth', from: 520, to: 50, ms: 700, gain: .22 * gain }); s.noise({ ms: 500, from: 3000, to: 200, filter: 'lowpass', gain: .14 * gain }); },
  light: (s, { gain }) => { s.tone({ from: 220, to: 880, ms: 350, gain: .16 * gain }); },
  // The scares. Each starts with the same quarter second of rattle, so a jumpy wearer learns to dread it.
  creak: (s, { pan, gain }) => { for (let i = 0; i < 5; i++) s.noise({ ms: 35, at: i * 48, from: 1400 + (i % 2) * 900, q: 3, gain: .3 * gain, pan }); },
  crate: (s, { pan, gain }) => { s.noise({ ms: 60, from: 2500, gain: .5 * gain, pan }); for (let i = 0; i < 5; i++) s.tone({ type: 'triangle', from: 220 + i * 40, to: 720 - i * 60, ms: 150, at: i * 120, gain: (.5 - i * .07) * gain, pan }); s.tone({ type: 'square', from: 1046, ms: 90, at: 20, gain: .2 * gain, pan }); },
  sheet: (s, { pan, gain }) => { s.noise({ ms: 90, from: 1800, gain: .7 * gain, pan }); s.tone({ type: 'triangle', from: 520, to: 260, ms: 110, gain: .4 * gain, pan }); for (let i = 0; i < 4; i++) s.tone({ from: i % 2 ? 330 : 250, to: i % 2 ? 250 : 340, ms: 340, at: 40 + i * 320, gain: .36 * gain, pan, attack: .06 }); s.tone({ from: 660, to: 500, ms: 1300, gain: .12 * gain, pan, attack: .1 }); },
  spider: (s, { pan, gain }) => { s.tone({ from: 1500, to: 240, ms: 420, gain: .52 * gain, pan }); s.noise({ ms: 70, at: 400, from: 2200, gain: .5 * gain, pan }); for (let i = 0; i < 8; i++) s.tone({ type: 'square', from: 1700 + (i % 2) * 500, ms: 28, at: 470 + i * 60, gain: .13 * gain, pan }); s.tone({ type: 'triangle', from: 240, to: 420, ms: 180, at: 420, gain: .4 * gain, pan }); },
  pounce: (s, { pan, gain }) => { s.noise({ ms: 80, from: 900, filter: 'lowpass', gain: .6 * gain, pan }); s.tone({ type: 'sawtooth', from: 180, to: 520, ms: 130, gain: .56 * gain, pan }); s.tone({ type: 'sawtooth', from: 520, to: 300, ms: 520, at: 130, gain: .52 * gain, pan }); for (let i = 0; i < 6; i++) s.noise({ ms: 40, at: 200 + i * 70, from: 300, to: 700, q: 6, gain: .22 * gain, pan }); },
  bug: (s, { pan, gain }) => { s.noise({ ms: 60, from: 1500, gain: .5 * gain, pan }); for (let i = 0; i < 12; i++) s.tone({ type: 'square', from: 1300 + (i % 3) * 400, ms: 22, at: i * 38, gain: .2 * gain, pan }); s.tone({ type: 'sawtooth', from: 300, to: 900, ms: 300, at: 60, gain: .26 * gain, pan }); },
  // The walls: gremlins on the move and up to something.
  scurry: (s, { pan, gain }) => { for (let i = 0; i < 7; i++) s.noise({ ms: 30, at: i * 62, from: 2400 + (i % 2) * 700, q: 5, gain: .34 * gain, pan }); },
  rattle: (s, { pan, gain }) => { for (let i = 0; i < 4; i++) s.tone({ type: 'square', from: 2100 + (i % 2) * 330, ms: 24, at: i * 46, gain: .07 * gain, pan }); },
  // A gremlin shaking its grille on purpose: louder and longer than an arrival, so the wearer turns to look.
  shake: (s, { pan, gain }) => { for (let i = 0; i < 9; i++) { s.tone({ type: 'square', from: 1500 + (i % 3) * 420, ms: 34, at: i * 58, gain: .2 * gain, pan }); s.noise({ ms: 30, at: i * 58 + 20, from: 3200, q: 4, gain: .16 * gain, pan }); } },
  // A paw going for a pocket (a sly slide down), getting away with a cog (yoink, and the cog rolling off), or being caught at it.
  reach: (s, { pan, gain }) => { s.tone({ from: 1250, to: 420, ms: 620, gain: .16 * gain, pan, attack: .05 }); s.tone({ from: 1260, to: 426, ms: 620, at: 30, gain: .1 * gain, pan, attack: .05 }); },
  snatched: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 300, to: 1500, ms: 150, gain: .36 * gain, pan }); [1568, 1175, 880, 660, 494].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 110, at: 190 + index * 105, gain: (.24 - index * .03) * gain, pan })); s.noise({ ms: 70, from: 4200, gain: .2 * gain, pan }); },
  spotted: (s, { pan, gain }) => { s.tone({ type: 'square', from: 1400, to: 700, ms: 110, gain: .2 * gain, pan }); s.tone({ type: 'square', from: 1700, to: 500, ms: 200, at: 120, gain: .2 * gain, pan }); s.tone({ type: 'triangle', from: 220, to: 90, ms: 200, at: 330, gain: .34 * gain, pan }); },
  giggle: (s, { pan, gain }) => { [880, 1040, 880, 1170].forEach((from, index) => s.tone({ from, ms: 70, at: index * 75, gain: .1 * gain, pan })); },
  windup: (s, { pan, gain }) => { for (let i = 0; i < 9; i++) s.tone({ type: 'square', from: 300 + i * 70, ms: 30, at: i * 70, gain: .1 * gain, pan }); },
  // For the room: the flinch result, and two gremlins landing something together.
  roll: (s, { gain }) => { s.tone({ from: 170, to: 60, ms: 220, gain: .5 * gain }); s.noise({ ms: 160, from: 4500, filter: 'highpass', gain: .26 * gain, at: 200 }); s.noise({ ms: 420, from: 7000, filter: 'highpass', gain: .2 * gain, at: 380 }); },
  combo: (s, { gain }) => { [784, 988, 1175, 1568].forEach((from, index) => s.tone({ type: 'triangle', from, ms: 160, at: index * 70, gain: .2 * gain })); },
  whiff: (s, { pan, gain }) => { s.noise({ ms: 240, from: 2600, to: 420, q: 1.6, gain: .3 * gain, pan }); s.tone({ type: 'triangle', from: 210, to: 120, ms: 260, at: 120, gain: .2 * gain, pan }); s.tone({ type: 'triangle', from: 150, to: 190, ms: 120, at: 330, gain: .12 * gain, pan }); },
  // The last half minute, and the house awake: a heartbeat that the TV plays faster as the clock runs down.
  heart: (s, { gain }) => { s.tone({ from: 62, to: 44, ms: 200, gain: .5 * gain }); s.tone({ from: 58, to: 40, ms: 240, at: 190, gain: .36 * gain }); },
  // Before the clock: a lesson step done, a charm taken, and the calibration's cue to jump.
  lesson: (s, { gain }) => { s.tone({ type: 'triangle', from: 784, ms: 110, gain: .2 * gain }); s.tone({ type: 'triangle', from: 1175, ms: 220, at: 100, gain: .22 * gain }); },
  charm: (s, { gain }) => { [523, 784, 1046, 1568].forEach((from, index) => s.tone({ from, ms: 420, at: index * 55, gain: .13 * gain })); s.noise({ ms: 300, from: 6000, filter: 'highpass', gain: .06 * gain }); },
  boo: (s, { gain }) => { s.noise({ ms: 80, from: 1400, gain: .5 * gain }); s.tone({ type: 'square', from: 311, ms: 380, gain: .26 * gain }); s.tone({ type: 'sawtooth', from: 440, ms: 380, gain: .3 * gain }); s.tone({ type: 'square', from: 622, ms: 200, at: 30, gain: .1 * gain }); },
  // A phone's own: the paw arrives, and the spring being wound.
  paw: (s, { gain }) => { s.tone({ type: 'triangle', from: 440, ms: 90, gain: .2 * gain }); s.tone({ type: 'triangle', from: 660, ms: 90, at: 90, gain: .2 * gain }); s.tone({ type: 'triangle', from: 880, ms: 200, at: 180, gain: .22 * gain }); },
  wind: (s, { gain }) => { for (let i = 0; i < 2; i++) { s.tone({ type: 'sawtooth', from: 170 + gain * 150, to: 120 + gain * 150, ms: 45, at: i * 55, gain: .2 }); s.noise({ ms: 30, at: i * 55, from: 700 + gain * 500, q: 3, gain: .16 }); } },
};
/** The sound an event makes; a lever sounds like the machine it works. */
export function soundFor(event: GameEvent, machine?: MachineKind): string | null {
  switch (event.kind) {
    case 'placed': return 'giggle'; case 'sprung': return event.scare ?? 'crate'; case 'flinch': return 'roll'; case 'goo': return 'squelch'; case 'decoy': return 'buzz'; case 'lever': return machine ?? 'drum';
    case 'dark': return 'dark'; case 'bugout': return 'windup'; case 'caught': return 'tangle'; case 'bonk': return event.hit === 'nothing' ? 'whiff' : event.hit === 'decoy' ? 'pop' : 'bonk';
    case 'cog': return 'cog'; case 'awake': return 'awake'; case 'locked': return 'locked'; case 'open': return 'door'; case 'escape': return 'win'; case 'timeup': return 'lose'; case 'combo': return 'combo';
    case 'rattle': return 'shake'; case 'reach': return 'reach'; case 'snatched': return 'snatched'; case 'spotted': return 'spotted'; case 'lesson': return 'lesson'; case 'boo': return 'boo';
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
