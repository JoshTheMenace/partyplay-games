import { Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../../../party-xr/src/pose';

type Side = 'left' | 'right';
const bound = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * An oversized toy needs more clearance than a real hand. Fit the wrists in the lower corners of the
 * camera that actually draws them, including the mirror's delayed camera. Leave the input ray alone.
 */
export function heldToys() {
  const inverse = new Quaternion(), tools = { leftGlove: false, hand: new Vector3(), lamp: new Vector3(), aim: new Vector3() };
  let right = true;
  return (eye: Vector3, view: Quaternion, ray: Vec3, select: Side | null | undefined, leftPalm?: Vec3, rightPalm?: Vec3) => {
    if (select) right = select === 'right';
    inverse.copy(view).invert();
    const fit = (out: Vector3, palm: Vec3 | undefined, side: number, down: number) => {
      if (palm) out.set(...palm).sub(eye).applyQuaternion(inverse);
      else out.set(.38 * side, -down * .68, -.68);
      const depth = bound(-out.z, .54, .82);
      out.set(side * bound(side * out.x, .41 * depth, .78 * depth), -bound(-out.y, (down - .09) * depth, (down + .17) * depth), -depth);
      out.applyQuaternion(view).add(eye);
    };
    fit(tools.hand, right ? rightPalm : leftPalm, right ? 1 : -1, .41);
    fit(tools.lamp, right ? leftPalm : rightPalm, right ? -1 : 1, .24);
    tools.leftGlove = !right;
    tools.aim.set(...ray);
    return tools;
  };
}
