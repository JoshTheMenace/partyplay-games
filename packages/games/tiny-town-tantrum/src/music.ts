import { score, type Section } from '../../../party-xr/src/score';
import type { View } from './model';

/** A brass-like triangle riff over a bouncing bass, with a double-time fill for the final run. */
const street = [[41, 65, 69], [41, 67, 72], [43, 67, 70], [46, 65, 74],
  [38, 65, 69], [38, 69, 72], [46, 65, 70], [36, 64, 67]];
function traffic(rush: boolean): Section {
  return {
    bpm: rush ? 150 : 120, beats: 4, bars: street.length,
    play({ note, drum }, bar) {
      const [root, a, b] = street[bar];
      for (const beat of [0, 2]) {
        drum(beat, 'kick', .073);
        drum(beat + 1, 'brush', .05);
        note(beat, root, 1.6, .079, 'triangle');
        note(beat + .75, root + 12, .63, .036, 'triangle');
        note(beat + 1.5, root + 7, .66, .036, 'triangle');
        for (const hat of rush ? [.25, .5, 1.25, 1.5] : [.5, 1.5]) drum(beat + hat, 'hat', .018);
      }
      const riff = bar % 2 ? [b, a, b, street[(bar + 1) % 8][1]] : [a, b, a + 12, b];
      riff.forEach((pitch, i) => {
        const at = [.5, 1.25, 2.5, 3.5][i];
        note(at, pitch, i === 1 ? 1.2 : .74, .034, 'triangle', .22);
        note(at + .03, pitch - 12, .8, .025, 'sine', -.22);
      });
    },
  };
}
export const MUSIC = score({ ride: traffic(false), sprint: traffic(true) });
export const passage = (v: View) => v.phase !== 'live' ? null : v.remainingMs <= 10000 ? 'sprint' : 'ride';
