/**
 * Sound recipes for the glasses, the TV and the phones: one cue for every event, each short and different in pitch, shape
 * or rhythm so the room can tell them apart without looking. Oscillators and filtered noise through party-xr's XrSfx: no
 * files. tools/sound-check.mjs renders every cue offline and measures its level, clipping and how unlike the others it is.
 */
import type { SfxRecipe } from '../../../party-xr/src/sfx';

/** How loud the TV plays the music bed: up in the lobby and between turns, well under the pen and the guesses while somebody draws. */
export const MUSIC_LEVEL = { idle: .26, drawing: .09 } as const;

export const SOUNDS: Record<string, SfxRecipe> = {
  // XrSfx fades every tone out exponentially, so only about the first third of `ms` is heard: a cue gets its character
  // from its register, its timbre and above all its rhythm (separate notes), not from a slow sweep.
  // The pen.
  /** One grain of the pen hum; `gain` carries pen speed (0–1) and bends the pitch. Played about ten times a second while ink flows. */
  ink: (s, { pan, gain }) => { s.tone({ type: 'triangle', from: 150 + gain * 190, to: 165 + gain * 230, ms: 260, gain: .09 + gain * .07, pan, attack: .04 }); s.tone({ from: 300 + gain * 380, ms: 200, gain: .03, pan, attack: .04 }); },
  /** A stroke lands: one soft low pluck. */
  dab: (s, { pan }) => { s.tone({ type: 'triangle', from: 247, to: 196, ms: 260, gain: .3, pan }); },
  /** A colour is chosen; `gain` is the colour's place in the palette (0–1) and sets the note. A note and its fifth. */
  color: (s, { gain }) => { const note = 440 * 2 ** (Math.round(gain * 5) * 2 / 12); s.tone({ from: note, ms: 240, gain: .26 }); s.tone({ from: note * 1.5, ms: 420, at: 110, gain: .24 }); },
  /** Undo: a zip downwards, four quick falling steps. */
  undo: s => { for (const [index, note] of [1175, 880, 659, 440].entries()) s.tone({ type: 'sawtooth', from: note, ms: 110, at: index * 38, gain: .11 }); },
  /** Clear: a long sweep of air, no pitch at all. */
  clear: s => { s.noise({ ms: 1300, from: 7000, to: 250, gain: .5, q: .8 }); },
  /** A button takes a pinch: a dry click with no pitch. */
  press: (s, { pan }) => { s.noise({ ms: 50, from: 1900, gain: .5, q: 3, pan }); },
  /** A lesson step done: ding ding, the same high note twice. */
  lesson: s => { for (let beat = 0; beat < 2; beat++) s.tone({ from: 1319, ms: 320, at: beat * 130, gain: .22 }); },
  // The guesses.
  /** A wrong guess (there are many): one short low buzz. */
  wrong: (s, { pan }) => { s.tone({ type: 'sawtooth', from: 233, to: 175, ms: 240, gain: .13, pan }); s.tone({ type: 'square', from: 117, ms: 200, gain: .06, pan }); },
  /** So close: up and back down again. */
  close: (s, { pan }) => { for (const [index, note] of [622, 831, 622].entries()) s.tone({ from: note, ms: 300, at: index * 120, gain: .27, pan }); },
  /** Got it: three bright rising notes and a sparkle. */
  right: (s, { pan }) => { for (const [index, note] of [659, 880, 1319].entries()) s.tone({ from: note, ms: 420, at: index * 85, gain: .14, pan }); s.noise({ ms: 300, at: 170, from: 6000, gain: .05, filter: 'highpass', pan }); },
  /** The first right guess of a turn: a low drum, the same rise taken a note further, and a long shimmer. */
  first: s => { s.tone({ from: 131, to: 82, ms: 420, gain: .4 }); for (const [index, note] of [659, 880, 1319, 1760].entries()) s.tone({ from: note, ms: 520, at: 90 + index * 80, gain: .13 }); s.noise({ ms: 900, at: 330, from: 7000, gain: .07, filter: 'highpass' }); },
  /** A hint appears on every screen: one small glass bell, the highest sound in the game. */
  hint: s => { s.tone({ from: 2093, ms: 1100, gain: .2 }); s.tone({ from: 3136, ms: 700, at: 30, gain: .08 }); },
  // The clock.
  /** The drawing starts: a square-wave run up a scale. */
  start: s => { for (const [index, note] of [392, 494, 587, 784].entries()) s.tone({ type: 'square', from: note, ms: index === 3 ? 520 : 110, at: index * 55, gain: .09 }); },
  /** One of the last ten seconds; `gain` above 1 marks the last three, which tick higher. */
  tick: (s, { gain }) => { s.tone({ type: 'square', from: gain > 1 ? 1109 : 740, ms: 80, gain: .14 }); s.noise({ ms: 30, from: 2500, gain: .1, filter: 'highpass' }); },
  /** Last call: three even beeps. */
  lastcall: s => { for (let beat = 0; beat < 3; beat++) s.tone({ type: 'square', from: 880, ms: 200, at: beat * 160, gain: .12 }); },
  /** Paused: two slow notes down. Resumed: the same two back up. */
  pause: s => { s.tone({ from: 440, ms: 500, gain: .26 }); s.tone({ from: 311, ms: 700, at: 220, gain: .26 }); },
  resume: s => { s.tone({ from: 311, ms: 500, gain: .26 }); s.tone({ from: 440, ms: 700, at: 220, gain: .26 }); },
  // The reveal.
  /** The word is out and somebody had it: a thump and one big bright chord. */
  reveal: s => { s.tone({ from: 110, to: 55, ms: 500, gain: .4 }); for (const note of [523, 659, 784, 1047]) s.tone({ type: 'triangle', from: note, ms: 1500, gain: .1 }); s.noise({ ms: 1200, at: 20, from: 5000, to: 9000, gain: .08, filter: 'highpass' }); },
  /** Nobody had it: three sad steps down. */
  miss: s => { for (const [index, note] of [392, 311, 233].entries()) s.tone({ type: 'triangle', from: note, to: note * .94, ms: index === 2 ? 1100 : 480, at: index * 260, gain: .3 }); },
  /** A letter tile turns over; `gain` (0–1) is how far along the word it is, and climbs the scale. */
  tile: (s, { gain }) => { s.tone({ from: 1245 + gain * 1245, ms: 130, gain: .17 }); },
  /** Somebody laughed at a wrong guess: four quick "ha"s, rough and falling. */
  laugh: s => { for (const [index, note] of [520, 470, 430, 380].entries()) { s.tone({ type: 'sawtooth', from: note * 1.15, to: note, ms: 140, at: index * 105, gain: .13 }); s.noise({ ms: 50, at: index * 105, from: 1400, gain: .1, q: 2 }); } },
  /** The crowd favourite is named: da-da-DAA. */
  fave: s => { for (const [index, note] of [523, 523, 784].entries()) s.tone({ type: 'triangle', from: note, ms: index === 2 ? 900 : 180, at: index * 130, gain: .26 }); s.noise({ ms: 500, at: 260, from: 8000, gain: .05, filter: 'highpass' }); },
  // Between turns.
  /** The glasses change heads: a slow doorbell. */
  handoff: s => { s.tone({ from: 784, ms: 900, gain: .24 }); s.tone({ from: 622, ms: 1300, at: 330, gain: .24 }); },
  /** A twist is dealt: a rough wobble between two notes. */
  twist: s => { for (let step = 0; step < 6; step++) s.tone({ type: 'sawtooth', from: step % 2 ? 311 : 466, ms: 150, at: step * 75, gain: .12 }); s.noise({ ms: 700, from: 400, to: 3000, gain: .14, q: 6 }); },
  /** A word drops into the hat: one water drop. */
  hat: s => { s.tone({ from: 330, to: 2600, ms: 300, gain: .38, attack: .004 }); s.tone({ from: 660, to: 5200, ms: 240, at: 95, gain: .16, attack: .004 }); },
  /** The room has waited long enough: knock, knock. */
  nudge: s => { for (let beat = 0; beat < 2; beat++) { s.tone({ type: 'triangle', from: 294, to: 247, ms: 200, at: beat * 210, gain: .32 }); s.noise({ ms: 40, at: beat * 210, from: 900, gain: .14, filter: 'lowpass' }); } },
  // The end of the evening.
  /** A run up the scale and two long chords. */
  finale: s => { for (const [index, note] of [392, 523, 659, 784, 1047].entries()) s.tone({ type: 'triangle', from: note, ms: 300, at: index * 115, gain: .2 }); for (const note of [349, 440, 523, 698]) s.tone({ from: note, ms: 1300, at: 620, gain: .07 }); for (const note of [392, 523, 659, 784, 1047]) s.tone({ from: note, ms: 2400, at: 1080, gain: .07 }); s.noise({ ms: 1600, at: 1080, from: 6000, to: 11000, gain: .07, filter: 'highpass' }); },
  /** A drawing goes up in the gallery: a page turning. */
  gallery: s => { s.noise({ ms: 700, from: 600, to: 5000, gain: .3, q: 1.4 }); s.tone({ from: 1047, ms: 500, at: 230, gain: .1 }); },
  /** An award is handed out: three quick high chimes over a low note. */
  award: s => { for (const [index, note] of [1568, 1976, 2637].entries()) s.tone({ from: note, ms: 500, at: index * 70, gain: .13 }); s.tone({ type: 'triangle', from: 392, ms: 500, gain: .16 }); },
  // Phones.
  /** "You are up": three square steps, played on the wearer's own phone with a buzz. */
  you: s => { for (const [index, note] of [523, 659, 880].entries()) s.tone({ type: 'square', from: note, ms: 300, at: index * 150, gain: .13 }); },
};
