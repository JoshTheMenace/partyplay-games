/** A small vinyl figure for the mirror and for games where a phone can look up at the wearer. WebXR units are metres. */
import { BufferAttribute, CapsuleGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../party-runtime/src/resources';
import type { XrPose } from './pose';

const INK = '#191536', HAIR = '#482037', SKIN = '#f9ae79', WHITE = '#fff6e5', UP = new Vector3(0, 1, 0);
const axis = new Vector3(), pole = new Vector3();
/** Equal length upper and lower arms. Project an outward, downward elbow guide onto the plane normal to the reach. */
export function bendArm(elbow: Vector3, shoulder: Vector3, palm: Vector3, side: number, yaw: number, length = .31) {
  axis.subVectors(palm, shoulder);
  const reach = axis.length();
  axis.normalize();
  pole.set(side * .75, -1, .45).applyAxisAngle(UP, yaw);
  pole.addScaledVector(axis, -pole.dot(axis));
  if (pole.lengthSq() < 1e-6) pole.crossVectors(axis, UP);
  elbow.lerpVectors(shoulder, palm, .5).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, length * length - reach * reach * .25)));
}

export function buildWearer(scope: ResourceScope, group: Group, head: Group) {
  const cream = scope.own(new MeshLambertMaterial({ vertexColors: true })), cloth = scope.own(new MeshLambertMaterial({ color: '#ffb72b' }));
  const lens = scope.own(new MeshBasicMaterial({ color: '#40edf0', toneMapped: false }));
  // Batch all stationary details of each moving part. The face, hood and gloves need no texture fetches.
  const bits: BufferGeometry[] = [];
  function add(shape: BufferGeometry, color: string, x: number, y: number, z: number) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.deleteAttribute('uv'); geo.translate(x, y, z);
    const tint = new Color(color), colors = new BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    bits.push(geo.setAttribute('color', colors));
  }
  const ball = (c: string, x: number, y: number, z: number, w: number, h = w, d = w) => add(new SphereGeometry(1, 12, 8).scale(w, h, d), c, x, y, z);
  const batch = () => {
    const geometry = scope.own(mergeGeometries(bits)!);
    for (const piece of bits) piece.dispose();
    bits.length = 0;
    return new Mesh(geometry, cream);
  };
  ball(SKIN, 0, -.02, .012, .145, .15, .137);
  ball(HAIR, 0, .051, .059, .16, .134, .13);
  for (let i = -3; i <= 3; i++) {
    const a = i * .47;
    ball(i % 2 ? '#63283b' : HAIR, .12 * Math.sin(a), .109 + .034 * Math.cos(a) + .008 * (i % 3), -.068 * Math.cos(a), .06, .062, .069);
  }
  ball(INK, 0, .008, .028, .166, .046, .17);
  for (const side of [-1, 1]) {
    ball(SKIN, side * .14, -.035, .018, .035, .044, .031);
    ball('#fa735a', side * .081, -.073, -.097, .032, .016, .012);
    ball(WHITE, side * .157, .012, -.018, .023, .063, .056);
    ball('#387093', side * .171, .013, -.018, .013, .04, .035);
    ball('#3de8ec', side * .18, .013, -.018, .006, .023, .02);
  }
  add(new TorusGeometry(.032, .006, 5, 12, Math.PI).rotateZ(Math.PI), INK, 0, -.085, -.107);
  add(new RoundedBoxGeometry(.33, .146, .117, 2, .043), INK, 0, .01, -.097);
  add(new RoundedBoxGeometry(.304, .115, .072, 2, .035), '#196183', 0, .013, -.127);
  add(new RoundedBoxGeometry(.286, .1, .062, 2, .03), '#122642', 0, .013, -.14);
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(.052, .012, .006, 1, .003).rotateZ(.2), '#7dcadd', side * .088, .042, -.171);
  }
  const eyes = new Mesh(scope.own(new CapsuleGeometry(.012, .024, 3, 8)), lens);
  eyes.position.set(-.062, .005, -.172);
  const other = eyes.clone(); other.position.x *= -1;
  head.add(batch(), eyes, other);
  const body = new Mesh(scope.own(new CapsuleGeometry(.205, .19, 5, 16).scale(1.05, 1, .78)), cloth);
  ball('#d9514b', 0, .18, .064, .228, .107, .147);
  ball('#ff7553', 0, .21, .03, .209, .083, .161);
  ball(INK, 0, -.16, .005, .209, .086, .16);
  ball('#263351', 0, -.2, .01, .205, .108, .153);
  for (const side of [-1, 1]) {
    add(new CapsuleGeometry(.009, .1, 2, 6).rotateZ(side * -.12), WHITE, side * .045, .12, -.155);
    ball(INK, side * .052, .064, -.16, .013);
  }
  add(new RoundedBoxGeometry(.187, .095, .03, 1, .015), '#e6574a', 0, -.05, -.15);
  body.add(batch());
  const sleeve = scope.own(new CapsuleGeometry(.067, .22, 3, 10).scale(1, 1 / .354, 1));
  const upper = [new Mesh(sleeve, cloth), new Mesh(sleeve, cloth)];
  add(new CapsuleGeometry(.055, .218, 3, 10), '#e7584d', 0, 0, 0);
  ball(WHITE, 0, .075, 0, .059, .024, .059);
  ball(INK, 0, .108, 0, .058, .026, .058);
  const arm = batch(); arm.geometry.scale(1, 1 / .328, 1);
  const lower = [arm, arm.clone()];
  ball(WHITE, 0, 0, 0, .068, .081, .049);
  ball('#ffdbb0', -.047, .013, -.023, .032, .048, .032);
  const glove = batch(), hands: [Mesh, Mesh] = [glove, glove.clone()];
  group.add(head, body, ...upper, ...lower, ...hands);
  const shoulder = new Vector3(), elbow = new Vector3(), direction = new Vector3();
  const join = (mesh: Mesh, a: Vector3, b: Vector3, size: number) => {
    mesh.position.lerpVectors(a, b, .5);
    const reach = direction.subVectors(b, a).length();
    mesh.scale.set(size, reach + size * .084, size);
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  };
  return {
    body, hands, cloth, lens,
    /** The caller smooths head position and orientation. Hand targets stay in the same frame as the pose. */
    follow(pose: XrPose, size = 1) {
      const forward = direction.set(0, 0, 1).applyQuaternion(head.quaternion), yaw = Math.atan2(forward.x, forward.z);
      head.scale.setScalar(size);
      body.position.copy(head.position); body.position.y -= .395 * size;
      body.rotation.y = yaw; body.scale.setScalar(size);
      for (let i = 0; i < 2; i++) {
        const side = i ? 'right' : 'left', sign = i ? 1 : -1;
        const hand = hands[i], at = pose.palms?.[side] ?? pose.hands?.[side];
        shoulder.set(sign * .185, .135, 0).applyAxisAngle(UP, yaw).multiplyScalar(size).add(body.position);
        if (at) hand.position.set(...at);
        else hand.position.set(sign * .25, -.275, -.12).applyAxisAngle(UP, yaw).multiplyScalar(size).add(body.position);
        bendArm(elbow, shoulder, hand.position, sign, yaw, .29 * size);
        join(upper[i], shoulder, elbow, size); join(lower[i], elbow, hand.position, size);
        hand.quaternion.copy(lower[i].quaternion);
        const open = pose.open?.[side] && !(pose.select && pose.selectHand === side);
        hand.scale.set(size * sign, size * (open ? 1.28 : .95), size);
      }
    },
  };
}
