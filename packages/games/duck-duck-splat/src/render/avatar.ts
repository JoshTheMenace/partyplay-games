/**
 * The wearer as the room sees them: the TV's main view and every phone. Head and hands go where the glasses say; the rest is
 * worked out from them, with feet that never leave the spot, so a lean reads as a lean and a duck as a squat. Every splat
 * taken stays on the face and the shirt until the turn ends. Drawn only by cameras on the `outside` layer.
 */
import { BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { XR_LAYERS } from '../../../../party-xr/src/layers';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import { ARENA, KINDS, type Kind } from '../model';
import { CREAM, INK, SPLAT_TINT, dyed, merged, part, type Kit } from './kit';

const UP = new Vector3(0, 1, 0), OUT = new Vector3(0, 0, 1), t = new Vector3(), neck = new Vector3(), hip = new Vector3(), shoulder = new Vector3(), joint = new Vector3(), foot = new Vector3(), knee = new Vector3(), q = new Quaternion(), m = new Matrix4(), size = new Vector3(), shade = new Color();
/** How big a mark each kind leaves on a face, across and up, in metres. */
const MARK: Record<Kind, [number, number]> = { pie: [.085, .08], tomato: [.05, .05], pizza: [.11, .05], baguette: [.04, .1], balloon: [.035, .045], can: [.04, .04], cake: [.17, .15] };
const MARKS = 36;

export type Avatar = {
  readonly group: Group;
  /** The smoothed eyes: a first-person camera copies these. */
  readonly eye: Vector3; readonly turn: Quaternion;
  /** The middle of the head and the tracked hands, for effects. */
  readonly head: Vector3; readonly hands: { left: Vector3 | null; right: Vector3 | null };
  /** Whose turn it is: hair and shirt take their colour. */
  dye(color: string): void;
  /** `marks` as in the public view; only those from before `untilTenths` into the turn are drawn (a replay shows the face as it was). */
  update(pose: XrPose | null, dtSeconds: number, stand: number, marks: readonly number[], untilTenths?: number): void;
};

export function buildAvatar(scope: ResourceScope, kit: Kit): Avatar {
  const group = new Group(), skull = new Group(), eye = new Vector3(0, 1.6, 0), turn = new Quaternion(), head = new Vector3(0, 1.6, 0), hands: Avatar['hands'] = { left: null, right: null };
  const lit = (color: string) => scope.own(new MeshLambertMaterial({ color })), shirt = lit('#ffd24a'), denim = lit('#31429c'), glove = lit('#ffffff'), tinted = scope.own(new MeshLambertMaterial({ vertexColors: true }));
  const limb = scope.own(new CylinderGeometry(1, 1, 1, 10).translate(0, .5, 0)), trunk = scope.own(new CapsuleGeometry(1, 1.4, 4, 12).translate(0, 1.7, 0).scale(1, 1 / 3.4, 1)), ball = scope.own(new SphereGeometry(1, 12, 8));
  const face = new Mesh(kit.head, tinted), torso = new Mesh(trunk, shirt), arms = [new Mesh(limb, shirt), new Mesh(limb, shirt)], mitts = [new Mesh(ball, glove), new Mesh(ball, glove)], thighs = [new Mesh(limb, denim), new Mesh(limb, denim)], shins = [new Mesh(limb, denim), new Mesh(limb, denim)];
  const shoes = new Mesh(merged(scope, [-1, 1].flatMap(side => [part(new BoxGeometry(.12, .09, .24), INK, side * .13, .045, -.02), part(new SphereGeometry(.06, 8, 6), INK, side * .13, .05, -.14, 1, .8, 1.2)])), tinted);
  // Splats on the face: one instanced blob each, so thirty of them are still one draw.
  const mess = new InstancedMesh(ball, scope.own(new MeshLambertMaterial({ color: '#ffffff' })), MARKS); mess.count = 0; mess.frustumCulled = false;
  skull.add(face, mess); group.add(skull, torso, ...arms, ...mitts, ...thighs, ...shins, shoes); group.traverse(child => child.layers.set(XR_LAYERS.outside)); group.visible = false;
  scope.defer(() => { mess.dispose(); group.removeFromParent(); });
  const heads = new Map<string, BufferGeometry>(), palms = [new Vector3(), new Vector3()], base = new Color('#ffd24a');
  let seen = false, drawn = -1;
  const stretch = (mesh: Mesh, from: Vector3, to: Vector3, radius: number) => { const length = t.copy(to).sub(from).length() || .001; mesh.position.copy(from); mesh.quaternion.setFromUnitVectors(UP, t.divideScalar(length)); mesh.scale.set(radius, length, radius); };
  return {
    group, eye, turn, head, hands,
    dye(color) { let geometry = heads.get(color); if (!geometry) heads.set(color, geometry = dyed(scope, kit.head, color)); face.geometry = geometry; base.set(color); drawn = -1; },
    update(pose, dt, stand, marks, until = Infinity) {
      group.visible = !!pose; if (!pose) { seen = false; return; }
      const first = !seen, k = first ? 1 : 1 - Math.exp(-dt / .05); seen = true;
      eye.lerp(t.set(...pose.head.p), k); turn.slerp(q.set(...pose.head.q), k);
      head.copy(eye).add(t.set(0, 0, ARENA.headBack).applyQuaternion(turn)); skull.position.copy(head); skull.quaternion.copy(turn);
      // The body turns half as far as the head, bends from hips that stay over the feet, and squats when the head comes down.
      const yaw = yawOf([turn.x, turn.y, turn.z, turn.w]) * .5, rx = Math.cos(yaw), rz = -Math.sin(yaw), top = stand * .58, leg = (top - .09) / 2 + .012;
      neck.set(head.x, head.y - .15, head.z); hip.set(head.x * .35, Math.max(.32, Math.min(top, head.y - .68)), head.z * .35 + .02);
      stretch(torso, hip, neck, 1); torso.scale.set(.2, torso.scale.y + .06, .15); torso.rotateY(yaw);
      for (const side of [0, 1]) {
        const sign = side ? 1 : -1, key = side ? 'right' : 'left', tracked = pose.palms?.[key] ?? pose.hands?.[key], palm = palms[side];
        shoulder.set(neck.x + rx * sign * .21, neck.y - .04, neck.z + rz * sign * .21);
        // An untracked hand hangs by the hip rather than vanishing: the cameras lose hands all the time.
        if (tracked) t.set(tracked[0], tracked[1], tracked[2]); else t.set(shoulder.x + rx * sign * .07 + rz * .08, shoulder.y - .5, shoulder.z + rz * sign * .07 - rx * .08);
        palm.lerp(t, first ? 1 : 1 - Math.exp(-dt / (tracked ? .03 : .12))); hands[key] = tracked ? palm : null;
        stretch(arms[side], shoulder, palm, .055); mitts[side].position.copy(palm); mitts[side].scale.setScalar(tracked && pose.open?.[key] !== false ? .085 : .07);
        // Legs: two segments each, the knee pushed forward and out as far as the bend needs.
        joint.set(hip.x + rx * sign * .1, hip.y, hip.z + rz * sign * .1); foot.set(sign * .13, .09, 0);
        const half = joint.distanceTo(foot) / 2, bend = Math.sqrt(Math.max(0, leg * leg - half * half));
        knee.copy(joint).add(foot).multiplyScalar(.5).addScaledVector(t.set(rx * sign * .3 + rz, .15, rz * sign * .3 - rx).normalize(), bend);
        stretch(thighs[side], joint, knee, .075); stretch(shins[side], knee, foot, .06);
      }
      // The mess: every mark is a blob on the face where it struck; the shirt takes the rest.
      let count = 0; for (let i = 0; i + 3 < marks.length && count < MARKS; i += 4) if (marks[i + 3] <= until) count++;
      if (count === drawn) return; drawn = count;
      for (let i = 0, n = 0; i + 3 < marks.length && n < count; i += 4) {
        if (marks[i + 3] > until) continue;
        const kind = KINDS[marks[i]] ?? 'pie', whole = marks[i + 1] === 127, [w, h] = MARK[kind];
        // The cake sits on top of the head; everything else is on the face, which looks down −Z.
        if (whole) t.set(0, .11, -.02); else { const x = marks[i + 1] / 100, y = marks[i + 2] / 100; t.set(x, y * 1.05 - .02, -Math.sqrt(Math.max(.05, 1 - x * x - y * y))).normalize().multiplyScalar(.125); }
        q.setFromUnitVectors(OUT, size.copy(t).normalize()); m.compose(t, q, size.set(w, h, whole ? .12 : .035)); mess.setMatrixAt(n, m); mess.setColorAt(n, shade.set(SPLAT_TINT[kind])); n++;
      }
      mess.count = count; mess.instanceMatrix.needsUpdate = true; if (mess.instanceColor) mess.instanceColor.needsUpdate = true;
      shirt.color.copy(base).lerp(shade.set(CREAM), Math.min(.7, count / 16));
    },
  };
}
