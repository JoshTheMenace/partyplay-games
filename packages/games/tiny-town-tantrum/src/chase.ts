import type { PerspectiveCamera, Vector3 } from 'three';
import { D, PITCH, W } from './model';
/** Controls load before the scene. The projected position is for checking actual clearance around the driver's car. */
export const chase = { yaw: 0, x: .5, y: .5, inward: 0, aspect: 1 };
/** Clockwise in screen space, relative to the chase camera. */
export function bearing(dx: number, dz: number, yaw: number) {
  return Math.atan2(Math.cos(yaw) * dx - Math.sin(yaw) * dz, -Math.sin(yaw) * dx - Math.cos(yaw) * dz);
}
const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const across = (p: number, last: number) => p - (p < 0 ? -1 : 1) * (Math.min(last, Math.floor(Math.abs(p) / PITCH)) + .5) * PITCH;
/** Follow a driver down a street, but look into town when they approach the curb. Driving toward the lens
 * in the middle keeps the camera steady. At a dead end up on the stick takes the driver back into town. */
export function roadYaw(yaw: number, heading: number, x: number, z: number, dt: number, quiet = false) {
  const edge = Math.max(0, Math.min(1, (Math.max(Math.abs(x) / .48, Math.abs(z) / .29) - .52) / .36));
  // Point toward a crossing instead of the blank wall opposite a mid-block spawn.
  const eastWest = Math.abs(x) > W / 2 - .09, northSouth = Math.abs(z) > D / 2 - .09;
  const home = Math.atan2(x, z);
  const street = eastWest ? Math.atan2(Math.sign(x) * .082, northSouth ? Math.sign(z) * .045 : across(z, 0))
    : northSouth ? Math.atan2(across(x, 1), Math.sign(z) * .082) : home;
  const aim = home + Math.max(-1.14, Math.min(1.14, turn(street + .38 * Math.sin(heading - street) - home)));
  const off = turn(heading - yaw), follow = quiet ? 0 : off * (.5 + .5 * Math.cos(off)) ** 2;
  const inside = turn(aim - yaw), keep = quiet && Math.abs(inside) < .24 ? 0 : inside;
  const change = follow * (1 - edge) * (1 - Math.exp(-dt / .68)) + keep * edge * (1 - Math.exp(-dt / .34));
  const limit = dt * (quiet ? 1.08 : 2.45);
  return yaw + Math.min(limit, Math.max(-limit, change));
}

/** Place the car in the thumb-free area, including during a lift or throw. Looking at the actual car
 * instead of a lagged location prevents a warp, boost or sharp corner from throwing it off screen. */
export function frameDriver(camera: PerspectiveCamera, at: Vector3, yaw: number, height: number, lift: number, wide: number) {
  const landscape = camera.aspect >= 1, anchor = landscape ? .515 : Math.max(.415, Math.min(.56, .455 + (height - 490) / 1800));
  const back = (landscape ? .185 : .245) + .13 * lift + .24 * wide;
  const rise = (landscape ? .127 : .173) * (1 - lift * .45) + .24 * wide;
  camera.position.set(at.x + Math.sin(yaw) * back, Math.max(.045, at.y + rise), at.z + Math.cos(yaw) * back);
  camera.lookAt(at.x, at.y + .012, at.z);
  camera.rotateX(Math.atan((2 * anchor - 1) * Math.tan(camera.fov * Math.PI / 360)));
}
