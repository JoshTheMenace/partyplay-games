/** What the screens work out from the public view in the same way: the standings, and the running order of the end-of-evening show. Pure. */
import type { PublicView } from './types';

/** Voting has its own deadline, even when the artist finishes the drawing early. */
export const voteSeconds = (view: Pick<PublicView, 'endsAt'>, nowMs: number) => Math.max(0, Math.ceil((view.endsAt - nowMs) / 1000));

/** People by score, then the computer guessers. `place` is shared by equal scores. */
export function standings(view: Pick<PublicView, 'roster' | 'scores' | 'gains'>) {
  const rows = view.roster.map((seat, index) => ({ ...seat, index, score: view.scores[index], gain: view.gains?.[index] ?? 0, place: 0 })).sort((a, b) => Number(a.bot) - Number(b.bot) || b.score - a.score || a.index - b.index);
  rows.forEach((row, at) => { row.place = at && rows[at - 1].score === row.score && rows[at - 1].bot === row.bot ? rows[at - 1].place : at + 1; });
  return rows;
}
/** The team in front (0 or 1), or null for a tie or a room without teams. */
export const leader = (teams: readonly [number, number] | undefined): 0 | 1 | null => !teams || teams[0] === teams[1] ? null : teams[0] > teams[1] ? 0 : 1;
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const nameOf = (view: Pick<PublicView, 'roster'>, index: number | undefined) => index === undefined ? '' : view.roster[index]?.name ?? 'Someone';

/** The reveal turns the word's letter tiles over one after another, this far apart. The sound and the animation share it. */
export const TILE_MS = 70;
/** Milliseconds: the opening card, one gallery drawing (when there are four), the whole gallery, one award, and all the awards. */
export const FINALE = { intro: 2500, item: 6500, gallery: 26000, award: 1500, awards: 11000 } as const;
/**
 * Where the finale has got to, `sinceMs` after it began: the gallery replays the evening's best drawings one at a time
 * (`item`, with `at` milliseconds into it and `each` for its length), then the awards arrive one by one (`item` are
 * showing), then the final scores stay up.
 */
export function finaleBeat(view: Pick<PublicView, 'gallery' | 'awards'>, sinceMs: number) {
  const items = view.gallery.length, each = items ? Math.min(FINALE.item, FINALE.gallery / items) : 0, awards = view.awards?.length ?? 0, awardMs = awards ? Math.min(FINALE.awards, awards * FINALE.award + 2500) : 0;
  let t = sinceMs - FINALE.intro;
  if (t < 0) return { part: 'intro' as const, item: 0, at: Math.max(0, sinceMs), each };
  if (t < items * each) return { part: 'gallery' as const, item: Math.floor(t / each), at: t % each, each };
  t -= items * each;
  if (t < awardMs) return { part: 'awards' as const, item: Math.min(awards, Math.floor(t / FINALE.award) + 1), at: t, each };
  return { part: 'scores' as const, item: 0, at: t - awardMs, each };
}
export type FinaleBeat = ReturnType<typeof finaleBeat>;
/** Draw the strokes in the first half, then hold the complete sketch. */
export const galleryProgress = (beat: FinaleBeat) => beat.part === 'gallery' ? Math.min(1, beat.at * 2 / beat.each) : 1;
