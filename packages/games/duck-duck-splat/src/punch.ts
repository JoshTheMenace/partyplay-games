import { yawOf, type Vec3, type XrPose } from '../../../party-xr/src/pose';

/** Consume menu presses before the held-input channel can merge them with a later frame off the button. */
export function playPinches() {
  let selects = 0, hold = false;
  return (pose: XrPose, pressed: boolean, busy: boolean): XrPose => {
    if (pressed) {
      hold = pose.worn && !busy;
      if (hold) selects = selects + 1 & 255;
    }
    hold &&= pose.worn && pose.select;
    return selects === pose.selects && hold === pose.select ? pose : { ...pose, selects, select: hold };
  };
}

/** Two hands thrust ahead of the stand-in's face, including when leaning or looking sideways. */
export function punchHands(head: XrPose['head'], elapsedMs: number) {
  if (elapsedMs < 0 || elapsedMs >= 320) return null;
  const [x, y, z] = head.p, a = yawOf(head.q), s = Math.sin(a), c = Math.cos(a);
  const reach = .2 + .45 * Math.sin(elapsedMs * Math.PI / 320);
  const hand = (side: number): Vec3 => [x - s * reach + c * side, y - .12, z - c * reach - s * side];
  return { left: hand(-.14), right: hand(.14) };
}
