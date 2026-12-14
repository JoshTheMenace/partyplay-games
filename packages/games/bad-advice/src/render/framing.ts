import type { Vector3 } from 'three';
import type { Shot } from './world';

/** Allow for the adviser's list and the wearer inset on either side of the main TV view. */
export function tvFov(shot: Shot, aspect: number) {
  const fov = shot === 'over' ? 44 : shot === 'cards' ? 39 : 48;
  return aspect >= 1.82 ? fov : 360 / Math.PI * Math.atan(1.82 / aspect * Math.tan(fov * Math.PI / 360));
}

const lean = (head: Vector3) => Math.min(.38, Math.max(0, -head.z * 1.6 + (head.y - 1.6) * .75));

/** Clear the inventor's hair, even as they lean over the parts. Only the TV follows them. */
export function overBench(eye: Vector3, look: Vector3, head: Vector3, drift: number) {
  eye.set(.2 + drift * .2, 3.12, .37 - lean(head));
  look.set(0, 1.14, -1.02);
}

/** During a grip, favour the chosen side while keeping the other flags above the pointing hand. */
export function gripView(eye: Vector3, look: Vector3, focus: Vector3, head: Vector3) {
  eye.set(focus.x * .5 + (focus.x < -.05 ? -.7 : .7), 2.92, .28 - Math.min(.24, lean(head)));
  look.set(focus.x * .55, .57 + focus.y * .4, -.56 + focus.z * .35);
}

/** Face all cards squarely, then move in for the reveal along each card's normal. */
export function cardView(eye: Vector3, look: Vector3, focus: Vector3, tight: boolean, count: number) {
  if (tight) {
    eye.set(focus.x * .16, focus.y + .1, focus.z * .16); look.copy(focus);
  } else {
    eye.set(0, 1.58, count <= 3 ? .56 : 1.21); look.set(0, 1.27, -1.2);
  }
}
