/** Trajectories. Pure and shared: the server decides with these and every screen draws with these, from the same launch record. */
import type { Vec3 } from '../../../party-xr/src/pose';
import { AMMO, ARENA, type Shot } from './model';

const WEAVE = { amplitude: .32, turns: 2 };
/** Where a flight is at server time `tMs`. Before launch it sits in the pouch. `weave: false` gives the honest line a thrower aims along. */
export function shotAt(shot: Shot, tMs: number, weave = true): Vec3 {
  const { flight, gravity } = AMMO[shot.kind], s = Math.max(0, (tMs - shot.t0) / 1000), [fx, fy, fz] = shot.from, [tx, ty, tz] = shot.to;
  // Solve the lob so it passes through the aim point exactly `flight` seconds after launch.
  const vx = (tx - fx) / flight, vz = (tz - fz) / flight, vy = (ty - fy + gravity * flight * flight / 2) / flight;
  const point: Vec3 = [fx + vx * s, fy + vy * s - gravity * s * s / 2, fz + vz * s];
  if (weave && shot.kind === 'chicken' && s < flight) {
    // Sideways weave that is zero, and straight, at both ends: the aim point is honest but the path is hard to read.
    const u = s / flight, side = WEAVE.amplitude * Math.sin(Math.PI * u) ** 2 * Math.sin(Math.PI * 2 * WEAVE.turns * u + shot.wobble), length = Math.hypot(vx, vz) || 1;
    point[0] += -vz / length * side; point[2] += vx / length * side;
  }
  return point;
}
/** Seconds after launch at which a flight is over: past its aim point by the tail, or on the floor. */
export function shotEnds(shot: Shot): number {
  const { flight, gravity } = AMMO[shot.kind], vy = (shot.to[1] - shot.from[1] + gravity * flight * flight / 2) / flight;
  const floor = (vy + Math.sqrt(vy * vy + 2 * gravity * shot.from[1])) / gravity;
  return Math.min(flight + ARENA.tail, floor);
}
/** Closest a flight comes to a fixed point over its whole life, sampled every `stepMs`. Used for "would it have hit a head that stood still". */
export function closestPass(shot: Shot, point: Vec3, stepMs = 8): number {
  let best = Infinity;
  for (let t = shot.t0, end = shot.t0 + shotEnds(shot) * 1000; t <= end; t += stepMs) { const p = shotAt(shot, t); best = Math.min(best, Math.hypot(p[0] - point[0], p[1] - point[1], p[2] - point[2])); }
  return best;
}
/** Centre-to-centre distance at which this kind touches a head, less the wearer's grace. */
export const hitRadius = (kind: Shot['kind']) => ARENA.headRadius + AMMO[kind].radius - ARENA.grace;
/** Centre-to-fingertip distance at which a moving hand swats this kind. Generous: a swat is the wearer's best moment. */
export const swatRadius = (kind: Shot['kind']) => ARENA.handRadius + AMMO[kind].radius + ARENA.grace;
