/**
 * The wearer as the room sees them: the TV's main view and every phone. Head and hands go where the glasses say; the rest is
 * worked out from them, with feet that never leave the spot, so a lean reads as a lean and a duck as a squat. Every splat
 * taken stays where it struck until the turn ends: a blob and a drip on the face, a splash on the shirt, and after a few a
 * cap of cream that keeps growing, so the picture gets funnier the worse the turn goes. Drawn only by cameras on the
 * `outside` layer; the face, the shirt and the mess are three instanced draws however bad it gets.
 */
import { BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { XR_LAYERS } from '../../../../party-xr/src/layers';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import { AMMO, ARENA, KINDS, type Kind } from '../model';
import { CREAM, INK, LIME, SPLAT_TINT, dyed, merged, part, type Kit } from './kit';

const UP = new Vector3(0, 1, 0), OUT = new Vector3(0, 0, 1), t = new Vector3(), neck = new Vector3(), hip = new Vector3(), shoulder = new Vector3(), joint = new Vector3(), foot = new Vector3(), knee = new Vector3(), q = new Quaternion(), m = new Matrix4(), size = new Vector3(), shade = new Color();
/** How big a mark each kind leaves on a face, across and up, in metres: what is wide smears wide, what is tall smears tall. */
const mark = (kind: Kind): [number, number] => kind === 'cake' ? [.17, .15] : AMMO[kind].shape === 'disc' ? [.11, .05] : AMMO[kind].shape === 'stick' ? [.04, .1] : AMMO[kind].shape === 'ring' ? [.03, .03] : [AMMO[kind].rx * .6, AMMO[kind].ry * .57];
const FACE = 96, BODY = 44, hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export type Avatar = {
  readonly group: Group;
  /** The smoothed eyes: a first-person camera copies these. */
  readonly eye: Vector3; readonly turn: Quaternion;
  /** The middle of the head and the tracked hands, for effects. */
  readonly head: Vector3; readonly hands: { left: Vector3 | null; right: Vector3 | null };
  /** Whose turn it is: hair and shirt take their colour. */
  dye(color: string): void;
  /** `marks` as in the public view; only those from before `untilTenths` into the turn are drawn (a replay shows the face as it was). `state`: each hand gummed up, and a chili burning. */
  update(pose: XrPose | null, dtSeconds: number, stand: number, marks: readonly number[], untilTenths?: number, state?: { stuck: readonly [boolean, boolean]; fire: boolean }): void;
};

export function buildAvatar(scope: ResourceScope, kit: Kit): Avatar {
  const group = new Group(), skull = new Group(), eye = new Vector3(0, 1.6, 0), turn = new Quaternion(), head = new Vector3(0, 1.6, 0), hands: Avatar['hands'] = { left: null, right: null };
  const lit = (color: string) => scope.own(new MeshLambertMaterial({ color })), shirt = lit('#ffd24a'), denim = lit('#31429c'), gloves = [lit('#ffffff'), lit('#ffffff')], tinted = scope.own(new MeshLambertMaterial({ vertexColors: true })), skin = scope.own(new MeshLambertMaterial({ vertexColors: true }));
  const limb = scope.own(new CylinderGeometry(1, 1, 1, 10).translate(0, .5, 0)), trunk = scope.own(new CapsuleGeometry(1, 1.4, 4, 12).translate(0, 1.7, 0).scale(1, 1 / 3.4, 1)), ball = scope.own(new SphereGeometry(1, 12, 8));
  const face = new Mesh(kit.head, skin), torso = new Mesh(trunk, shirt), arms = [new Mesh(limb, shirt), new Mesh(limb, shirt)], mitts = [new Mesh(ball, gloves[0]), new Mesh(ball, gloves[1])], thighs = [new Mesh(limb, denim), new Mesh(limb, denim)], shins = [new Mesh(limb, denim), new Mesh(limb, denim)];
  const shoes = new Mesh(merged(scope, [-1, 1].flatMap(side => [part(new BoxGeometry(.12, .09, .24), INK, side * .13, .045, -.02), part(new SphereGeometry(.06, 8, 6), INK, side * .13, .05, -.14, 1, .8, 1.2)])), tinted);
  // The mess: instanced blobs on the head (it turns with the head) and on the shirt (it bends with the body).
  const white = scope.own(new MeshLambertMaterial({ color: '#ffffff' })), mess = new InstancedMesh(ball, white, FACE), spill = new InstancedMesh(ball, white, BODY);
  for (const mesh of [mess, spill]) { mesh.count = 0; mesh.frustumCulled = false; }
  skull.add(face, mess); group.add(skull, torso, spill, ...arms, ...mitts, ...thighs, ...shins, shoes); group.traverse(child => child.layers.set(XR_LAYERS.outside)); group.visible = false;
  scope.defer(() => { mess.dispose(); spill.dispose(); group.removeFromParent(); });
  const heads = new Map<string, BufferGeometry>(), palms = [new Vector3(), new Vector3()], base = new Color('#ffd24a'), spots: { kind: Kind; a: number; y: number; s: number }[] = [];
  let seen = false, drawn = -1, heat = 0;
  const stretch = (mesh: Mesh, from: Vector3, to: Vector3, radius: number) => { const length = t.copy(to).sub(from).length() || .001; mesh.position.copy(from); mesh.quaternion.setFromUnitVectors(UP, t.divideScalar(length)); mesh.scale.set(radius, length, radius); };
  const put = (mesh: InstancedMesh, n: number, color: string) => { mesh.setMatrixAt(n, m); mesh.setColorAt(n, shade.set(color)); };
  return {
    group, eye, turn, head, hands,
    dye(color) { let geometry = heads.get(color); if (!geometry) heads.set(color, geometry = dyed(scope, kit.head, color)); face.geometry = geometry; base.set(color); drawn = -1; },
    update(pose, dt, stand, marks, until = Infinity, state) {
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
        // A hand a jelly has stuck to is a green lump until it lets go.
        const stuck = !!state?.stuck[side]; gloves[side].color.set(stuck ? LIME : '#ffffff');
        stretch(arms[side], shoulder, palm, .055); mitts[side].position.copy(palm); mitts[side].scale.setScalar(stuck ? .12 + Math.sin(performance.now() / 90) * .012 : tracked && pose.open?.[key] !== false ? .085 : .07);
        // Legs: two segments each, the knee pushed forward and out as far as the bend needs.
        joint.set(hip.x + rx * sign * .1, hip.y, hip.z + rz * sign * .1); foot.set(sign * .13, .09, 0);
        const half = joint.distanceTo(foot) / 2, bend = Math.sqrt(Math.max(0, leg * leg - half * half));
        knee.copy(joint).add(foot).multiplyScalar(.5).addScaledVector(t.set(rx * sign * .3 + rz, .15, rz * sign * .3 - rx).normalize(), bend);
        stretch(thighs[side], joint, knee, .075); stretch(shins[side], knee, foot, .06);
      }
      // A chili: the face goes red while it burns.
      heat += ((state?.fire ? 1 : 0) - heat) * (1 - Math.exp(-dt / .15)); skin.color.setRGB(1, 1 - heat * .45, 1 - heat * .5);
      // The splashes on the shirt ride the body every frame: round the front of the trunk, between hip and neck. Only what has
      // been placed is drawn: a splash that is counted before it is placed is a metre-wide ball on the spot for a frame.
      spots.forEach((spot, n) => {
        const a = yaw + spot.a; t.copy(hip).lerp(neck, spot.y); t.x += Math.sin(a) * .19 * (1 - Math.abs(spot.a) * .12); t.z -= Math.cos(a) * .145;
        q.setFromAxisAngle(UP, -a); m.compose(t, q, size.set(spot.s, spot.s * (AMMO[spot.kind].splash ? 1.5 : 1.15), .03)); put(spill, n, SPLAT_TINT[spot.kind]);
      });
      spill.count = spots.length; if (spots.length) { spill.instanceMatrix.needsUpdate = true; if (spill.instanceColor) spill.instanceColor.needsUpdate = true; }
      let count = 0; for (let i = 0; i + 3 < marks.length; i += 4) if (marks[i + 3] <= until) count++;
      if (count === drawn) return; drawn = count; spots.length = 0;
      let n = 0, soaked = 0, whole = false;
      for (let i = 0, c = 0; i + 3 < marks.length && c < count; i += 4) {
        if (marks[i + 3] > until) continue; c++;
        const kind = KINDS[marks[i]] ?? 'pie', [w, h] = mark(kind); if (AMMO[kind].splash) soaked++;
        if (marks[i + 1] === 127) whole = true;
        else if (n < FACE - 12) {
          // On the face, which looks down −Z, where it struck; and a drip under anything creamy.
          const x = marks[i + 1] / 100, y = marks[i + 2] / 100; t.set(x, y * 1.05 - .02, -Math.sqrt(Math.max(.05, 1 - x * x - y * y))).normalize().multiplyScalar(.125);
          q.setFromUnitVectors(OUT, size.copy(t).normalize()); m.compose(t, q, size.set(w, h, .035)); put(mess, n++, SPLAT_TINT[kind]);
          if (AMMO[kind].shape === 'ball' && !AMMO[kind].splash) { t.y -= h * .9 + .012; t.multiplyScalar(1.02); m.compose(t, q, size.set(w * .3, h * .75, .02)); put(mess, n++, SPLAT_TINT[kind]); }
        }
        if (spots.length < BODY) spots.push({ kind, a: (hash(i + marks[i + 3]) - .5) * 2.4, y: .12 + hash(i * 3 + 1) * .74, s: .04 + hash(i + 7) * .035 });
      }
      // After a few, cream piles up on the head and the shoulders, and keeps piling; the big one buries the lot.
      const pile = whole ? 1.6 : Math.max(0, Math.min(1, (count - 2) / 9));
      if (pile > 0) {
        m.compose(t.set(0, .1 + pile * .035, .01), q.identity(), size.set(.085 + pile * .05, .045 + pile * .07, .085 + pile * .05)); put(mess, n++, CREAM);
        for (let d = 0; d < 6 && pile > d * .14; d++) { const a = d * 1.05 + .4; m.compose(t.set(Math.cos(a) * (.085 + pile * .02), .075 - (d % 2) * .03, Math.sin(a) * (.085 + pile * .02) + .01), q.identity(), size.set(.04, .035 + pile * .03, .04)); put(mess, n++, CREAM); }
        if (pile > .4) { m.compose(t.set(0, .15 + pile * .1, .01), q.identity(), size.setScalar(.03 + pile * .012)); put(mess, n++, '#ff5748'); }
        if (whole) for (let d = 0; d < 5; d++) { const a = d * 1.26; m.compose(t.set(Math.cos(a) * .1, -.02 - (d % 2) * .04, -Math.abs(Math.sin(a)) * .11 - .02), q.identity(), size.set(.06, .075, .045)); put(mess, n++, d % 2 ? CREAM : SPLAT_TINT.cake); }
      }
      mess.count = n; mess.instanceMatrix.needsUpdate = true; if (mess.instanceColor) mess.instanceColor.needsUpdate = true;
      // The shirt gives up its colour to the cream, and darkens when it is soaked.
      shirt.color.copy(base).lerp(shade.set(CREAM), Math.min(.6, count / 18)).lerp(shade.set('#2a6fb0'), Math.min(.45, soaked * .22));
    },
  };
}
