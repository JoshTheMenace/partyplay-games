/** Trajectories and contact. Pure and shared: the server decides with these and every screen draws with these, from the same launch record. */
import type { Vec3 } from '../../../party-xr/src/pose';
import { AMMO, ARENA, WEARER, cakeRadius, type Shot } from './model';

/** Something swatted back flies flatter and harder than it came. */
const gravityOf = (shot: Shot) => shot.by === WEARER ? 1.2 : AMMO[shot.kind].gravity;
const lift = (shot: Shot) => { const s = shot.ms / 1000; return (shot.to[1] - shot.from[1] + gravityOf(shot) * s * s / 2) / s; };
/** Where a flight is at server time `tMs`. Before launch it sits in the hand. The lob passes through its aim point exactly `ms` after launch. */
export function shotAt(shot: Shot, tMs: number): Vec3 {
  const s = Math.max(0, (tMs - shot.t0) / 1000), k = s * 1000 / shot.ms, [fx, fy, fz] = shot.from, [tx, , tz] = shot.to;
  return [fx + (tx - fx) * k, fy + lift(shot) * s - gravityOf(shot) * s * s / 2, fz + (tz - fz) * k];
}
/** Seconds after launch at which a flight is over: past its aim point by the tail, or on the floor. Something swatted back, and the cake, stop where they are going. */
export function shotEnds(shot: Shot): number {
  if (shot.by === WEARER || shot.kind === 'cake' || shot.kind === 'balloon') return shot.ms / 1000;
  const gravity = gravityOf(shot), vy = lift(shot), floor = (vy + Math.sqrt(vy * vy + 2 * gravity * shot.from[1])) / gravity;
  return Math.min(shot.ms / 1000 + ARENA.tail, floor);
}
/** Half extents of a flight: across and up. */
export const extents = (shot: Pick<Shot, 'kind' | 'tiers'>): [number, number] => shot.kind === 'cake' ? [cakeRadius(shot.tiers ?? 1), cakeRadius(shot.tiers ?? 1)] : [AMMO[shot.kind].rx, AMMO[shot.kind].ry];
/**
 * How far a ball of radius `pad` at `point` is from touching a flight at `at`: negative is contact. A ball for round things;
 * a pizza is a flat disc and a baguette an upright stick, so one has to be ducked and the other leaned around.
 */
export function clearance(shot: Pick<Shot, 'kind' | 'tiers'>, at: Vec3, point: Vec3, pad: number): number {
  const [rx, ry] = extents(shot), dx = point[0] - at[0], dy = point[1] - at[1], dz = point[2] - at[2];
  return rx === ry ? Math.hypot(dx, dy, dz) - rx - pad : Math.max(Math.hypot(dx, dz) - rx - pad, Math.abs(dy) - ry - pad);
}
/** The head's pad: its radius less the wearer's grace. The hand's: its radius plus the same grace, because a swat is the wearer's best moment. */
export const HEAD_PAD = ARENA.headRadius - ARENA.grace, HAND_PAD = ARENA.handRadius + ARENA.grace;
/** Closest a flight comes to touching a head that stays at `point`, over its whole life. Used for "would it have hit a head that stood still". */
export function closestPass(shot: Shot, point: Vec3, stepMs = 8): number {
  let best = Infinity;
  for (let t = shot.t0, end = shot.t0 + shotEnds(shot) * 1000; t <= end; t += stepMs) best = Math.min(best, clearance(shot, shotAt(shot, t), point, HEAD_PAD));
  return best;
}
