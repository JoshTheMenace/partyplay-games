import type { PerspectiveCamera, Vector3 } from 'three';

/** Frame the wearer in the picture itself. Keep both close cameras outside the return flight of a four-tier cake. */
export function framePhoto(camera: PerspectiveCamera, head: Vector3, angle: number, big: boolean) {
  let width: number, height: number;
  if (angle === 0) {
    // A three-quarter reaction shot, looking across the last arm's length of flight.
    camera.position.set(head.x + (big ? 2.24 : 1.33), head.y + .16, head.z - (big ? 1.24 : 1.48));
    camera.lookAt(head.x, head.y - .2, head.z - (big ? .48 : .19));
    width = big ? 1.02 : .83; height = big ? .84 : .72;
  } else if (angle === 1) {
    // A full-body wide shot, from the opposite side of the kitchen.
    camera.position.set(-4.25, 2.06, -1.18);
    camera.lookAt(0, 1.24, -1.25 + .22 * head.z);
    width = 1.08; height = .74;
  } else {
    // High over the curved counter, looking between the chef hats and down the lane.
    camera.position.set(2.81, 3.64, -4.38);
    camera.lookAt(0, 1.24, -.77);
    width = .91; height = .85;
  }
  // These are the minimum spans at unit distance. Keep both, even when a phone is turned mid-shot.
  const fov = 360 / Math.PI * Math.atan(.5 * Math.max(height, width / camera.aspect));
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
