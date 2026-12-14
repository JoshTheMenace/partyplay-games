import { score, type Section } from '../../../party-xr/src/score';
import type { View } from './model';

/** Music box in three. The second pass answers the tune one octave down. */
const chords = [[45, 52, 60], [48, 55, 64], [41, 52, 57], [40, 50, 56]];
const tune = [[76, 72, 71], [67, 71, 72], [69, 72, 76], [75, 76, 71],
  [72, 64, 69], [67, 64, 60], [65, 69, 71], [68, 62, 59]];
function clockwork(chase: boolean): Section {
  return {
    bpm: chase ? 124 : 96, beats: 3, bars: 8,
    play({ note, drum }, bar) {
      const [bass, third, fifth] = chords[bar % 4];
      note(0, bass, 2.8, .064, 'triangle');
      for (const beat of [1, 2]) {
        note(beat, third, .9, .029, 'sine', -.27);
        note(beat + .03, fifth, .8, .021, 'triangle', -.08);
      }
      tune[bar].forEach((pitch, i) => {
        const at = [0, 1.5, 2][i];
        note(at, pitch, 1.55, .028, 'sine', .19);
        note(at, pitch + 12, .48, .009, 'sine', .28);
      });
      if (chase) for (let beat = .5; beat < 3; beat++) {
        drum(beat, 'hat', .013);
        note(beat, bass + 12, .4, .024, 'triangle', -.2);
      }
    },
  };
}
export const MUSIC = score({ waltz: clockwork(false), chase: clockwork(true) });
// Go quiet at lights out so the audience can hear a rattle. Never branch on a private choice.
export const passage = (v: View) => v.phase !== 'live' || v.stage === 'dark' ? null : v.stage === 'hunt' ? 'chase' : 'waltz';
