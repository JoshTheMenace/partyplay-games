import { mixPose, unpackPose } from '../../../party-xr/src/pose';
import { KINDS, type Clip, type Shot, type View } from './model';
import { splat } from './visor';

/** A clip as a view the world can draw at instant `t` of it: the wearer as they were, what was in the air, and the chefs who threw it. */
export function clipFrame(view: View, clip: Clip, t: number, slot: number) {
  const done = (shot: Shot) => { const result = clip.results.find(item => item.id === shot.id); return !!result && result.at <= t; }, results = clip.results.filter(result => result.at > t - 1500 && result.at < t + 3000), poses = clip.poses, at = t - clip.t0;
  let i = poses.findIndex(item => item[0] >= at); if (i < 0) i = poses.length - 1;
  const next = poses[i], prev = poses[Math.max(0, i - 1)], pose = !next ? null : next[0] > prev[0] ? mixPose(unpackPose(prev.slice(1)), unpackPose(next.slice(1)), Math.max(0, Math.min(1, (at - prev[0]) / (next[0] - prev[0])))) : unpackPose(next.slice(1));
  const struck = clip.results.filter(result => result.at <= t && !result.l && (result.verdict === 'hit' || result.verdict === 'soak' || result.verdict === 'land')).flatMap(result => splat(result.kind, result.p, result.id * 8, result.id)), gadget = clip.replay.verdict === 'creamed' && (clip.replay.kind === 'can' || clip.replay.kind === 'bell') ? KINDS.indexOf(clip.replay.kind) : -1;
  return {
    pose, cream: struck.slice(-6), replay: { tape: clip.shots, coming: clip.shots.filter(shot => shot.t0 > t && shot.t0 < t + 1500), until: (t - clip.live) / 100 },
    view: { ...view, base: { ...view.base, wearer: clip.wearer, kitchen: clip.kitchen, line: clip.line, throwers: clip.line, next: [] }, turn: -1 - slot - clip.turn * 8, phase: 'live', stage: clip.replay.kind === 'cake' ? 'cake' : 'frenzy', stand: clip.stand, th: [], kt: [], shots: clip.shots.filter(shot => shot.t0 <= t && !done(shot)), results, cream: [], fire: 0, marks: clip.marks, volleyAt: 0, shiftAt: 0, gadget: [gadget, gadget < 0 ? 0 : t + 1e6, -1, 0], stuck: [0, 0], cake: [0, 1, 0], lesson: null, calib: null } satisfies View,
  };
}

/** A local replay can never hold up the room or replace a new turn. */
export function clipsOf(view: View) {
  return view.phase === 'recap' && view.base.clip ? [view.base.clip] : view.phase === 'finale' ? view.base.show?.clips ?? [] : [];
}
export type Playback = { phaseAt: number; index: number; angle: number; offset: number; playingAt: number | null };
export function playhead(clip: Clip, playback: Playback, now: number) {
  const ms = playback.playingAt === null ? 0 : (now - playback.playingAt) * .55;
  const length = Math.max(1, clip.t1 - clip.t0);
  return clip.t0 + (playback.playingAt === null ? playback.offset : (playback.offset + ms) % length);
}
