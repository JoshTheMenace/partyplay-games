/**
 * The seeker as the mice see them on a phone: a giant looming over the house. A head in glasses, shoulders, two hands, the
 * cone of the gaze coming down to its pool on the floor, and the pointing ray. Everything is placed from the mirrored pose,
 * which is already in the house's measure; the pieces are a person's size times how much smaller the wearer shows the house.
 */
import { AdditiveBlending, BoxGeometry, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { buildWearer } from '../../../party-xr/src/wearer';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { XrPose } from '../../../party-xr/src/pose';
import { GAZE, gazeSpot, type Gaze } from './model';
import { SKY } from './house';

const FORWARD = new Vector3(0, 0, -1);
export type Giant = ReturnType<typeof buildGiant>;
export function buildGiant(scope: ResourceScope) {
  const group = new Group(), head = new Group(), wearer = buildWearer(scope, group, head);
  // The gaze: a faint cone from the eyes to the pool it makes on the floor. The pointing ray is a thin line of light.
  const cone = new Mesh(scope.own(new ConeGeometry(1, 1, 28, 1, true).translate(0, -.5, 0).rotateX(Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: .16, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, toneMapped: false })));
  const ray = new Mesh(scope.own(new BoxGeometry(.012, .012, 1).translate(0, 0, -.5)), scope.own(new MeshBasicMaterial({ color: SKY, transparent: true, opacity: .5, depthWrite: false, toneMapped: false })));
  group.add(cone, ray); group.visible = false; scope.defer(() => group.removeFromParent());
  const aim = new Vector3(), to = new Quaternion(), at = new Vector3(); let seen = false;
  return {
    group,
    /** Where the head is drawn (smoothed), for a camera that wants to look up at it. */
    head: head.position,
    /** `pose` is in the house's measure; `scale` is how large the wearer shows the house, so the giant is 1 / scale of a person. `loom` draws the head and shoulders larger than life: a phone is small. */
    show(pose: XrPose | null, scale: number, color: string, dt: number, watching = false, loom = 1, gaze: Gaze = GAZE) {
      group.visible = !!pose; if (!pose) { seen = false; return; }
      const k = 1 / scale, ease = seen ? 1 - Math.exp(-dt / .1) : 1, spot = gazeSpot(pose.head); seen = true;
      head.position.lerp(at.set(...pose.head.p), ease); head.quaternion.slerp(to.set(...pose.head.q), ease);
      wearer.cloth.color.set(color); wearer.follow(pose, k * loom);
      cone.visible = !!spot; wearer.lens.color.set(watching ? '#ff5748' : SKY);
      if (spot) { const far = Math.hypot(spot[0] - pose.head.p[0], pose.head.p[1], spot[1] - pose.head.p[2]), wide = far * Math.tan(Math.min(gaze.watch, Math.atan(gaze.pool / far))); cone.position.copy(head.position); cone.quaternion.copy(head.quaternion); cone.scale.set(wide, wide, far); (cone.material as MeshBasicMaterial).opacity = watching ? .3 : .16; (cone.material as MeshBasicMaterial).color.set(watching ? '#ff8f7d' : '#fff3c4'); }
      // The pointing ray, down to the floor.
      const d = pose.ray.d, reach = d[1] < -.05 ? Math.min(9, -pose.ray.o[1] / d[1]) : 1.2 * k; ray.position.set(...pose.ray.o); ray.quaternion.setFromUnitVectors(FORWARD, aim.set(...d)); ray.scale.set(k * (pose.select ? 2.2 : 1), k * (pose.select ? 2.2 : 1), reach); (ray.material as MeshBasicMaterial).opacity = pose.select ? .95 : .45;
    },
  };
}
