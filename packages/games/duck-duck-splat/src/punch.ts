import { yawOf, type Vec3, type XrPose } from '../../../party-xr/src/pose';

/** Two hands thrust ahead of the stand-in's face, including when leaning or looking sideways. */
export function punchHands(head: XrPose['head'], elapsedMs: number) {
  if (elapsedMs < 0 || elapsedMs >= 320) return null;
  const [x, y, z] = head.p, a = yawOf(head.q), s = Math.sin(a), c = Math.cos(a);
  const reach = .2 + .45 * Math.sin(elapsedMs * Math.PI / 320);
  const hand = (side: number): Vec3 => [x - s * reach + c * side, y - .12, z - c * reach - s * side];
  return { left: hand(-.14), right: hand(.14) };
}
