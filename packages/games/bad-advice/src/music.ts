import { score, type Section } from '../../../party-xr/src/score';
import type { View } from './model';

/** A lopsided workshop march. Leave room around the offbeats for the spoken clues. */
const bass = [38, 45, 43, 41, 38, 46, 45, 45];
const pivots = [65, 64, 67, 69, 72, 70, 67, 64];
function march(accuse: boolean): Section {
  return {
    bpm: accuse ? 138 : 108, beats: 4, bars: 8,
    play({ note, drum }, bar) {
      const root = bass[bar], lead = pivots[bar];
      for (const beat of [0, 2]) {
        note(beat, root + (beat ? 7 : 0), 1.4, .072, 'triangle');
        drum(beat, 'kick', .044);
        note(beat + .67, lead - 12, .55, .026, 'triangle', -.2);
        note(beat + .69, root + 12, .54, .02, 'sine', .3);
        drum(beat + 1, 'brush', .026);
        if (accuse) {
          drum(beat + 1.5, 'hat', .022);
          note(beat + 1.5, root + 24, .33, .02, 'triangle', .12);
        }
      }
      note(1, lead, .7, .024, 'sine', -.31);
      note(1.67, lead + (bar % 2 ? -2 : 3), .4, .016, 'sine', -.31);
      if (bar % 2) note(3.35, pivots[(bar + 1) % 8] - 12, .6, .024, 'triangle', .24);
    },
  };
}
export const MUSIC = score({ workshop: march(false), suspicion: march(true) });
export const passage = (v: View) => v.phase !== 'live' ? null : v.stage === 'accuse' ? 'suspicion' : v.stage === 'advice' ? 'workshop' : null;
