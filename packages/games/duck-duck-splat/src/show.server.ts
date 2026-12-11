/**
 * What the evening remembers: a rolling tape of the turn in play, the clip cut from it around the turn's best moment, each
 * person's numbers, and the show the finale makes of them (the best splats again, then awards). Server only.
 */
import { shotEnds } from './flight';
import { AWARD_IDS, type AwardId, type Clip, type Replay, type Result, type Shot, type Show } from './model';

/** Poses as `[server ms, ...packed]`, what was launched and how it ended: the last few seconds only. */
export type Tape = { poses: number[][]; shots: Shot[]; results: Result[] };
export const newTape = (): Tape => ({ poses: [], shots: [], results: [] });
/** A clip runs from `before` ms ahead of its moment to `after` ms past it; the tape keeps `keep` ms at one pose every `every`. */
export const CLIP = { before: 2600, after: 1400, keep: 9000, every: 60 } as const;
export function tapePose(tape: Tape, t: number, packed: readonly number[]) {
  const last = tape.poses.at(-1); if (last && t - last[0] < CLIP.every) return;
  tape.poses.push([Math.round(t), ...packed]);
  while (t - tape.poses[0][0] > CLIP.keep) tape.poses.shift();
  while (tape.shots.length && tape.shots[0].t0 + shotEnds(tape.shots[0]) * 1000 < t - CLIP.keep) tape.shots.shift();
  while (tape.results.length && tape.results[0].at < t - CLIP.keep) tape.results.shift();
}
export function cutClip(tape: Tape, replay: Replay, rest: Omit<Clip, 'replay' | 't0' | 't1' | 'poses' | 'shots' | 'results'>): Clip {
  const t0 = replay.at - CLIP.before, t1 = replay.at + CLIP.after;
  return {
    ...rest, replay: { ...replay }, t0, t1,
    poses: tape.poses.filter(([t]) => t >= t0 - 150 && t <= t1 + 150).map(([t, ...packed]) => [t - t0, ...packed]),
    shots: tape.shots.filter(shot => shot.t0 <= t1 && shot.t0 + shotEnds(shot) * 1000 >= t0).map(shot => ({ ...shot })),
    results: tape.results.filter(result => result.at >= t0 && result.at <= t1).map(result => ({ ...result })),
  };
}

/** One person's evening. `taken` is splats worn per turn in the glasses. */
export type Stat = { throws: number; hits: number; wides: number; own: number; taps: number; assists: number; backs: number; taken: number[] };
export const newStat = (): Stat => ({ throws: 0, hits: 0, wides: 0, own: 0, taps: 0, assists: 0, backs: 0, taken: [] });
const EARNED: Record<AwardId, { of(stat: Stat): number | null; min: number; least?: true }> = {
  chef: { of: stat => stat.hits, min: 1 },
  sharp: { of: stat => stat.throws >= 5 ? Math.round(100 * stat.hits / stat.throws) : null, min: 1 },
  spotless: { of: stat => stat.taken.length ? Math.min(...stat.taken) : null, min: 0, least: true },
  magnet: { of: stat => stat.taken.length ? Math.max(...stat.taken) : null, min: 3 },
  slugger: { of: stat => stat.backs, min: 1 },
  medicine: { of: stat => stat.own, min: 2 },
  boss: { of: stat => stat.taps, min: 1 },
  sous: { of: stat => stat.assists, min: 1 },
  butter: { of: stat => stat.wides, min: 3 },
};
/** At most five awards, nobody twice: bragging rights, not points. `stats` are the people, in roster order. */
export function awardsOf(stats: readonly Stat[]): Show['awards'] {
  const out: Show['awards'] = [], has = new Set<number>();
  for (const id of AWARD_IDS) {
    const rule = EARNED[id]; let who = -1, count = 0;
    stats.forEach((stat, index) => { const value = rule.of(stat); if (value === null || has.has(index) || !rule.least && value < rule.min) return; if (who < 0 || (rule.least ? value < count : value > count)) { who = index; count = value; } });
    if (who >= 0 && out.length < 5) { out.push({ id, who, count }); has.add(who); }
  }
  return out;
}
const median = (values: readonly number[]) => { const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };
/**
 * When only some people wore the glasses, what evens it out: the middle wearer's pot, less what a chef makes in a turn (whoever
 * never wore threw in one turn more). Positive, it is credited to everyone who never wore them; negative, wearing cost points
 * and its size goes to everyone who did. `pots` are the wearers' turn scores, `shares` the mean of the people throwing in each turn.
 */
export const houseCredit = (pots: readonly number[], shares: readonly number[]) => pots.length ? Math.round(median(pots) - shares.reduce((sum, share) => sum + share, 0) / Math.max(1, shares.length)) || 0 : 0;
/** The evening's three clips: the two best splats and swats, then the best big one. A short evening fills up with whatever it has. */
export function bestClips(clips: readonly (Clip & { rate: number })[]): Clip[] {
  const sorted = [...clips].sort((a, b) => b.rate - a.rate), big = sorted.find(clip => clip.replay.kind === 'cake'), rest = sorted.filter(clip => clip !== big), small = rest.filter(clip => clip.replay.kind !== 'cake');
  const picked = [...small.slice(0, 2), ...rest.filter(clip => clip.replay.kind === 'cake')].slice(0, big ? 2 : 3).sort((a, b) => a.rate - b.rate);
  return [...picked, ...(big ? [big] : [])].map(({ rate: _rate, ...clip }) => clip);
}
export { median };
