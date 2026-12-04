/**
 * What a hand did, read from stamped samples of its palm and fingertip. Pure, so the rules and the tests share it.
 * A gesture needs motion: a hand that rests, hovers or drifts slowly produces nothing, wherever it is.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { HAND } from './model';

export type HandSample = { t: number; palm: Vec3; tip: Vec3; open: boolean; pinch: boolean };
export type HandTrack = HandSample & {
  /** Smoothed palm velocity, metres a second. */
  vel: Vec3;
  /** The hand has lifted since its last slam. */
  armed: boolean;
  /** Fastest fall of the descent in progress, and whether the hand was open during it. */
  peak: number; peakOpen: boolean;
  /** Lowest point since the last slam: the hand re-arms `HAND.rearm` above it. */
  low: number;
  busyUntil: number;
};
export type Gesture =
  | { kind: 'slam'; x: number; z: number; power: number }
  /** One step of a sideways sweep, from a to b, with the palm's velocity. */
  | { kind: 'swat'; ax: number; az: number; bx: number; bz: number; vx: number; vz: number }
  | { kind: 'pinch'; at: Vec3 }
  | { kind: 'release'; at: Vec3; vel: Vec3 };

const fresh = (sample: HandSample): HandTrack => ({ ...sample, vel: [0, 0, 0], armed: sample.palm[1] > HAND.reach, peak: 0, peakOpen: false, low: sample.palm[1], busyUntil: 0 });

/** Feed one sample; returns the new track and what the hand did between the two samples. */
export function stepHand(track: HandTrack | null, sample: HandSample): { track: HandTrack; gestures: Gesture[] } {
  const gestures: Gesture[] = [];
  if (track && sample.t <= track.t) return { track, gestures };
  if (sample.pinch && !track?.pinch) gestures.push({ kind: 'pinch', at: sample.tip });
  if (!sample.pinch && track?.pinch) gestures.push({ kind: 'release', at: sample.tip, vel: track.vel });
  if (!track || sample.t - track.t > HAND.gapMs) return { track: fresh(sample), gestures };
  const dt = (sample.t - track.t) / 1000, raw: Vec3 = [(sample.palm[0] - track.palm[0]) / dt, (sample.palm[1] - track.palm[1]) / dt, (sample.palm[2] - track.palm[2]) / dt];
  // A jump no arm makes is the tracker finding the hand again somewhere else.
  if (Math.hypot(...raw) > HAND.glitch) return { track: { ...fresh(sample), armed: false }, gestures };
  // The follow-through of a throw is not a swat.
  const next: HandTrack = { ...sample, vel: [track.vel[0] * .4 + raw[0] * .6, track.vel[1] * .4 + raw[1] * .6, track.vel[2] * .4 + raw[2] * .6], armed: track.armed, peak: track.peak, peakOpen: track.peakOpen, low: track.low, busyUntil: track.pinch && !sample.pinch ? sample.t + 400 : track.busyUntil };
  const y = sample.palm[1], down = -raw[1], lower = y < track.palm[1] ? sample : track;
  if (!next.armed) { next.low = Math.min(next.low, y); if (y >= next.low + HAND.rearm) next.armed = true; }
  if (down >= .25) { next.peak = Math.max(next.peak, down); next.peakOpen ||= sample.open; }
  // The fall ends by passing the floor, or by stopping or turning back while low.
  const landed = y <= HAND.floor || down < .15 && lower.palm[1] <= HAND.reach, hard = next.peak >= HAND.hardSpeed || next.peak >= HAND.slamSpeed && next.peakOpen;
  if (next.armed && hard && landed && !sample.pinch && sample.t >= next.busyUntil) {
    gestures.push({ kind: 'slam', x: lower.palm[0], z: lower.palm[2], power: next.peak });
    next.armed = false; next.low = lower.palm[1]; next.busyUntil = sample.t + 200;
  }
  if (down < .15 || !next.armed) { next.peak = 0; next.peakOpen = false; }
  const side = Math.hypot(raw[0], raw[2]);
  if (!sample.pinch && sample.t >= next.busyUntil && lower.palm[1] <= HAND.swatHeight && (side >= HAND.swatHard || side >= HAND.swatSpeed && sample.open))
    gestures.push({ kind: 'swat', ax: track.palm[0], az: track.palm[2], bx: sample.palm[0], bz: sample.palm[2], vx: raw[0], vz: raw[2] });
  return { track: next, gestures };
}
/** Distance from a point to a segment on the ground plane. */
export function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, span = dx * dx + dz * dz, t = span ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / span)) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
