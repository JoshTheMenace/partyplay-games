/**
 * The seeker as the mice see them on a phone: a giant looming over the house. A head in glasses, shoulders, two hands, the
 * cone of the gaze coming down to its pool on the floor, and the pointing ray. Everything is placed from the mirrored pose,
 * which is already in the house's measure; the pieces are a person's size times how much smaller the wearer shows the house.
 */
import { AdditiveBlending, BoxGeometry, BufferAttribute, CapsuleGeometry, Color, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { XrPose } from '../../../party-xr/src/pose';
import { GAZE, gazeSpot, type Gaze } from './model';
import { INK, SKY, SUN } from './house';

const FORWARD = new Vector3(0, 0, -1);
const paint = (geometry: BufferGeometry, color: string) => { const c = new Color(color), data = new Float32Array(geometry.attributes.position.count * 3); for (let i = 0; i < data.length; i += 3) data.set([c.r, c.g, c.b], i); return geometry.setAttribute('color', new BufferAttribute(data, 3)); };
export type Giant = ReturnType<typeof buildGiant>;
export function buildGiant(scope: ResourceScope) {
  const group = new Group(), head = new Group(), clothes = scope.own(new MeshLambertMaterial({ color: SUN })), glow = scope.own(new MeshBasicMaterial({ color: SKY, toneMapped: false }));
  // Head: a face, a cap and shoulders in the wearer's colour, and dark glasses with lit lenses.
  const face = scope.own(mergeGeometries([paint(new SphereGeometry(.12, 20, 14), '#ffe1c4'), paint(new BoxGeometry(.27, .085, .1).translate(0, .02, -.085), INK), paint(new SphereGeometry(.03, 8, 6).translate(.125, 0, 0), '#ffe1c4'), paint(new SphereGeometry(.03, 8, 6).translate(-.125, 0, 0), '#ffe1c4'), paint(new SphereGeometry(.02, 8, 6).translate(0, -.03, -.125), '#ffc9a8'), paint(new BoxGeometry(.07, .012, .02).translate(0, -.07, -.105), '#d9584a')]));
  const cap = new Mesh(scope.own(new SphereGeometry(.127, 20, 8, 0, Math.PI * 2, 0, Math.PI * .42).rotateX(.25)), clothes), lenses = new Mesh(scope.own(mergeGeometries([new BoxGeometry(.095, .055, .01).translate(.062, .02, -.137), new BoxGeometry(.095, .055, .01).translate(-.062, .02, -.137)])), glow);
  head.add(new Mesh(face, scope.own(new MeshLambertMaterial({ vertexColors: true }))), cap, lenses);
  const body = new Mesh(scope.own(new CapsuleGeometry(.19, .42, 4, 12)), clothes), palm = scope.own(mergeGeometries([paint(new SphereGeometry(.05, 12, 8).scale(1, .55, 1.15), '#ffe1c4'), paint(new SphereGeometry(.022, 8, 6).translate(.05, 0, -.01), '#ffe1c4')])), skin = scope.own(new MeshLambertMaterial({ vertexColors: true })), hands = [new Mesh(palm, skin), new Mesh(palm, skin)];
  // The gaze: a faint cone from the eyes to the pool it makes on the floor. The pointing ray is a thin line of light.
  const cone = new Mesh(scope.own(new ConeGeometry(1, 1, 28, 1, true).translate(0, -.5, 0).rotateX(Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: .16, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, toneMapped: false })));
  const ray = new Mesh(scope.own(new BoxGeometry(.012, .012, 1).translate(0, 0, -.5)), scope.own(new MeshBasicMaterial({ color: SKY, transparent: true, opacity: .5, depthWrite: false, toneMapped: false })));
  group.add(head, body, ...hands, cone, ray); group.visible = false; scope.defer(() => group.removeFromParent());
  const aim = new Vector3(), to = new Quaternion(), at = new Vector3(); let seen = false;
  return {
    group,
    /** Where the head is drawn (smoothed), for a camera that wants to look up at it. */
    head: head.position,
    /** `pose` is in the house's measure; `scale` is how large the wearer shows the house, so the giant is 1 / scale of a person. `loom` draws the head and shoulders larger than life: a phone is small. */
    show(pose: XrPose | null, scale: number, color: string, dt: number, watching = false, loom = 1, gaze: Gaze = GAZE) {
      group.visible = !!pose; if (!pose) { seen = false; return; }
      const k = 1 / scale, ease = seen ? 1 - Math.exp(-dt / .1) : 1, spot = gazeSpot(pose.head); seen = true;
      head.position.lerp(at.set(...pose.head.p), ease); head.quaternion.slerp(to.set(...pose.head.q), ease); head.scale.setScalar(k * loom); clothes.color.set(color);
      body.position.set(head.position.x, head.position.y - .5 * k * loom, head.position.z); body.scale.setScalar(k * loom);
      hands.forEach((mesh, index) => { const side = index ? 'right' : 'left', palm = pose.palms?.[side] ?? pose.hands?.[side]; mesh.visible = !!palm; if (palm) { mesh.position.set(...palm); mesh.scale.setScalar(k * (pose.select && pose.selectHand === side ? .8 : 1)); mesh.quaternion.copy(head.quaternion); } });
      cone.visible = !!spot; glow.color.set(watching ? '#ff5748' : SKY);
      if (spot) { const far = Math.hypot(spot[0] - pose.head.p[0], pose.head.p[1], spot[1] - pose.head.p[2]), wide = far * Math.tan(Math.min(gaze.watch, Math.atan(gaze.pool / far))); cone.position.copy(head.position); cone.quaternion.copy(head.quaternion); cone.scale.set(wide, wide, far); (cone.material as MeshBasicMaterial).opacity = watching ? .3 : .16; (cone.material as MeshBasicMaterial).color.set(watching ? '#ff8f7d' : '#fff3c4'); }
      // The pointing ray, down to the floor.
      const d = pose.ray.d, reach = d[1] < -.05 ? Math.min(9, -pose.ray.o[1] / d[1]) : 1.2 * k; ray.position.set(...pose.ray.o); ray.quaternion.setFromUnitVectors(FORWARD, aim.set(...d)); ray.scale.set(k * (pose.select ? 2.2 : 1), k * (pose.select ? 2.2 : 1), reach); (ray.material as MeshBasicMaterial).opacity = pose.select ? .95 : .45;
    },
  };
}
