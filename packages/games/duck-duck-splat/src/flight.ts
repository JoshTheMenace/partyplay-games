/** Trajectories and contact. Pure and shared: the server decides with these and every screen draws with these, from the same launch record. */
import type { Vec3 } from '../../../party-xr/src/pose';
import { AMMO, ARENA, RING, WEARER, cakeRadius, type Shot } from './model';

/**
 * Something swatted back flies flatter and harder than it came. Anything slowed down (a gentle turn, flight time turned up for
 * real glasses) keeps the arc it has at full speed: at the same gravity a slower lob would climb to the ceiling and drop on the
 * head from above, out of a narrow display and out of reach of a hand the cameras can see. A practice lob (the lesson's, the
 * measuring pies) floats in almost flat, to be met in front of the face.
 */
const gravityOf = (shot: Shot) => { const ammo = AMMO[shot.kind], slow = Math.max(1, shot.ms / (ammo.flight * 1000)); return shot.by === WEARER ? 1.2 : shot.l ? Math.min(.5, ammo.gravity) : ammo.gravity / (slow * slow); };
const lift = (shot: Shot) => { const s = shot.ms / 1000; return (shot.to[1] - shot.from[1] + gravityOf(shot) * s * s / 2) / s; };
/**
 * Where a flight is at server time `tMs`. Before launch it sits in the hand. The lob passes through its aim point exactly
 * `ms` after launch. A prawn hooks: out to one side and back in through its aim point; which side comes from its id, so every
 * screen and the server agree.
 */
export function shotAt(shot: Shot, tMs: number): Vec3 {
  const s = Math.max(0, (tMs - shot.t0) / 1000), k = s * 1000 / shot.ms, [fx, fy, fz] = shot.from, dx = shot.to[0] - fx, dz = shot.to[2] - fz, far = Math.hypot(dx, dz) || 1;
  const hook = shot.by === WEARER ? 0 : (AMMO[shot.kind].curve ?? 0) * Math.sin(Math.PI * Math.min(k, 1.25)) * (shot.id % 2 ? 1 : -1);
  return [fx + dx * k - dz / far * hook, fy + lift(shot) * s - gravityOf(shot) * s * s / 2, fz + dz * k + dx / far * hook];
}
/** Seconds after launch at which a flight is over: past its aim point by the tail, or on the floor. Something swatted back, the big one and anything that bursts stop where they are going. */
export function shotEnds(shot: Shot): number {
  if (shot.by === WEARER || shot.kind === 'cake' || AMMO[shot.kind].splash) return shot.ms / 1000;
  const gravity = gravityOf(shot), vy = lift(shot), floor = (vy + Math.sqrt(vy * vy + 2 * gravity * shot.from[1])) / gravity;
  return Math.min(shot.ms / 1000 + ARENA.tail, floor);
}
/** Half extents of a flight: across and up. */
export const extents = (shot: Pick<Shot, 'kind' | 'tiers'>): [number, number] => shot.kind === 'cake' ? [cakeRadius(shot.tiers ?? 1), cakeRadius(shot.tiers ?? 1)] : [AMMO[shot.kind].rx, AMMO[shot.kind].ry];
/**
 * How far a ball of radius `pad` at `point` is from touching a flight at `at`: negative is contact. A ball for round things;
 * a flat disc has to be ducked and an upright stick leaned around; a ring is a band with a hole a head fits through.
 */
export function clearance(shot: Pick<Shot, 'kind' | 'tiers' | 'from' | 'to'>, at: Vec3, point: Vec3, pad: number): number {
  const [rx, ry] = extents(shot), dx = point[0] - at[0], dy = point[1] - at[1], dz = point[2] - at[2], shape = AMMO[shot.kind].shape;
  if (shape === 'ball') return Math.hypot(dx, dy, dz) - rx - pad;
  if (shape !== 'ring') return Math.max(Math.hypot(dx, dz) - rx - pad, Math.abs(dy) - ry - pad);
  const fx = shot.to[0] - shot.from[0], fz = shot.to[2] - shot.from[2], far = Math.hypot(fx, fz) || 1, along = (dx * fx + dz * fz) / far, across = (dz * fx - dx * fz) / far;
  return Math.max(Math.abs(Math.hypot(across, dy) - (rx - RING.pellet)) - RING.pellet - pad, Math.abs(along) - RING.pellet - pad);
}
/** The head's pad: its radius less the wearer's grace. A hand's pad is its radius plus the tuned swat grace, because a swat is the wearer's best moment. */
export const HEAD_PAD = ARENA.headRadius - ARENA.grace;
/**
 * A lob is coming down as it arrives: once its centre has gone a little past the middle of a head it is over, and cannot clip
 * the back of one that ducked under it. Something flat has missed as soon as its middle is over yours.
 */
export function goneBy(shot: Pick<Shot, 'kind' | 'from' | 'to'>, at: Vec3, point: Vec3): boolean {
  const dx = shot.to[0] - shot.from[0], dz = shot.to[2] - shot.from[2];
  return ((at[0] - point[0]) * dx + (at[2] - point[2]) * dz) / (Math.hypot(dx, dz) || 1) > (AMMO[shot.kind].shape === 'disc' ? 0 : ARENA.past);
}
/** Closest a flight comes to touching a head that stays at `point`, until it has gone by. Used for "would it have hit a head that stood still". */
export function closestPass(shot: Shot, point: Vec3, stepMs = 8): number {
  let best = Infinity;
  for (let t = shot.t0, end = shot.t0 + shotEnds(shot) * 1000; t <= end; t += stepMs) { const at = shotAt(shot, t); best = Math.min(best, clearance(shot, at, point, HEAD_PAD)); if (goneBy(shot, at, point)) break; }
  return best;
}
