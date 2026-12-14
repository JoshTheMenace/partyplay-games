/**
 * The wearer as the room sees them: the TV's main view and every phone. Head and hands go where the glasses say; the rest is
 * worked out from them, with feet that never leave the spot, so a lean reads as a lean and a duck as a squat. Every splat
 * taken stays where it struck until the turn ends: a blob and a drip on the face, a splash on the shirt, and after a few a
 * cap of cream that keeps growing, so the picture gets funnier the worse the turn goes. Drawn only by cameras on the
 * `outside` layer; the face, the shirt and the mess are three instanced draws however bad it gets.
 */
import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, SphereGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bendArm } from '../../../../party-xr/src/wearer';
import { XR_LAYERS } from '../../../../party-xr/src/layers';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import { AMMO, ARENA, KINDS, type Kind } from '../model';
import { CORAL, CREAM, INK, LIME, SKY, SPLAT_TINT, SUN, dyed, merged, part, type Kit } from './kit';

const UP = new Vector3(0, 1, 0), OUT = new Vector3(0, 0, 1), t = new Vector3(), neck = new Vector3(), hip = new Vector3(), shoulder = new Vector3(), joint = new Vector3(), foot = new Vector3(), knee = new Vector3(), elbow = new Vector3(), q = new Quaternion(), m = new Matrix4(), size = new Vector3(), shade = new Color();
/** How big a mark each kind leaves on a face, across and up, in metres: what is wide smears wide, what is tall smears tall. */
const mark = (kind: Kind): [number, number] => kind === 'cake' ? [.17, .15] : AMMO[kind].shape === 'disc' ? [.11, .05] : AMMO[kind].shape === 'stick' ? [.04, .1] : AMMO[kind].shape === 'ring' ? [.03, .03] : [AMMO[kind].rx * .6, AMMO[kind].ry * .57];
const FACE = 96, BODY = 44, hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export type Avatar = {
  readonly group: Group;
  /** The smoothed eyes: a first-person camera copies these. */
  readonly eye: Vector3; readonly turn: Quaternion;
  /** The middle of the head and the tracked hands, for effects. */
  readonly head: Vector3; readonly hands: { left: Vector3 | null; right: Vector3 | null };
  /** Whose turn it is: headband and jacket take their colour. */
  dye(color: string): void;
  /** `marks` as in the public view; only those from before `untilTenths` into the turn are drawn (a replay shows the face as it was). `state`: each hand gummed up, and a chili burning. */
  update(pose: XrPose | null, dtSeconds: number, stand: number, marks: readonly number[], untilTenths?: number, state?: { stuck: readonly [boolean, boolean]; fire: boolean }): void;
};

export function buildAvatar(scope: ResourceScope, kit: Pick<Kit, 'head'>): Avatar {
  const group = new Group(), skull = new Group(), eye = new Vector3(0, 1.6, 0), turn = new Quaternion(), head = new Vector3(0, 1.6, 0), hands: Avatar['hands'] = { left: null, right: null };
  const lit = (color: string) => scope.own(new MeshLambertMaterial({ color })), shirt = lit('#ffd24a'), denim = lit('#31429c'), gloves = [lit('#ffffff'), lit('#ffffff')], tinted = scope.own(new MeshLambertMaterial({ vertexColors: true })), skin = scope.own(new MeshLambertMaterial({ vertexColors: true }));
  // All lengths run from 0 to 1 in local Y, so the cuffs and the jacket trim follow the same joints as the cloth.
  const tube = (end: number, start = 1) => new CylinderGeometry(end, start, 1, 12).translate(0, .5, 0);
  const ball = scope.own(new SphereGeometry(1, 12, 8)), limb = scope.own(tube(.91)), round = (color: string, x: number, y: number, z: number, w: number, h: number, d: number) => part(new SphereGeometry(1, 10, 7), color, x, y, z, w, h, d);
  // A soft-sided zip hoodie. Sweep its seams around the same profile as the cloth so they stay flush in a crouch.
  const spin = (profile: number[][], color: string, arc = Math.PI, centre = Math.PI) =>
    part(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), Math.ceil(8 * arc / Math.PI) * 2, centre - arc, 2 * arc), color);
  const front = [[1, .09], [1.035, .15], [.97, .44], [1.045, .72], [1.08, .83], [1.02, .91]];
  const strip = (color: string, w: number, extra: number) => spin(front.map(([r, y]) => [r + extra, y]), color, w);
  shirt.vertexColors = true;
  const trunk = merged(scope, [
    spin([[0, -.055], [.9, -.025], ...front, [.84, .98], [.42, 1], [0, 1]], '#ffffff'),
    round('#dadcf6', 0, .86, .65, .98, .21, .94), round('#ffffff', 0, .97, .52, .98, .14, .92),
    ...[-1, 1].map(s => spin([[1.05, .15], [1.065, .18], [1.03, .32], [.995, .35]], '#e4e6f4', .345, Math.PI + s * .43)),
  ]);
  const trim = new Mesh(merged(scope, [
    spin([[.91, -.024], [1.01, .015], [1.02, .1], [1, .107]], '#23224c'), spin([[1.019, .042], [1.023, .069]], CREAM),
    strip('#242145', .061, .016), strip('#959dc1', .016, .02),
    round(SUN, 0, .78, -1.11, .076, .042, .055), round('#242145', 0, .982, .06, .74, .095, .89),
    ...[-1, 1].flatMap(s => [
      spin([[1.08, .17], [1.045, .3], [1.01, .35]], CREAM, .042, Math.PI + s * .75),
      part(new BoxGeometry(.04, .257, .056).rotateZ(s * .23), CREAM, s * .335, .808, -1.022),
      round(SUN, s * .367, .68, -1.016, .052, .027, .049),
    ]),
  ]), tinted);
  const sleeve = merged(scope, [
    spin([[0, -.276], [.66, -.205], [.97, -.096], [1.07, .065], [.93, .54], [.98, .65], [.84, .76], [.82, .87], [.68, .9], [0, .9]], '#ffffff'),
    spin([[.87, .755], [.86, .844]], '#c7ceeb'),
  ]);
  const cuff = merged(scope, [
    spin([[0, -.234], [.65, -.205], [.98, -.118], [1.075, .015], [.99, .33], [.8, 1.015], [0, 1.02]], '#343461'),
    spin([[.94, .61], [1.084, .644], [1.096, .82], [.95, .88]], CREAM), spin([[1.10, .715], [1.10, .82]], SKY),
  ]);
  const glove = merged(scope, [round(CREAM, 0, 0, 0, .98, 1.18, .8), round(CREAM, -.77, -.09, -.18, .49, .6, .54),
    ...[-1, 0, 1].map(n => round(CREAM, n * .51, .67, 0, .45, .58 - Math.abs(n) * .08, .65))]);
  const face = new Mesh(kit.head, skin), torso = new Mesh(trunk, shirt);
  const pair = (geometry: BufferGeometry, paint: MeshLambertMaterial) => [new Mesh(geometry, paint), new Mesh(geometry, paint)];
  const arms = pair(sleeve, shirt), lower = pair(cuff, tinted), mitts = gloves.map(paint => new Mesh(glove, paint));
  const thighs = pair(limb, denim), shins = pair(limb, denim), knees = pair(ball, denim);
  const shoes = new Mesh(merged(scope, [-1, 1].flatMap(side => [
    part(new RoundedBoxGeometry(.17, .068, .307, 2, .034), CREAM, side * .13, .045, -.043),
    part(new RoundedBoxGeometry(.16, .104, .29, 2, .045), CORAL, side * .13, .093, -.04),
    round(CREAM, side * .13, .084, -.141, .081, .049, .056),
    part(new BoxGeometry(.105, .02, .033), CREAM, side * .13, .137, -.076),
    part(new BoxGeometry(.025, .015, .104).rotateX(.21), SUN, side * .21, .088, -.026),
  ])), tinted);
  const shadow = new Mesh(merged(scope, [0,1,2,3].map(i => part(new CircleGeometry(.27 + i*.07, 24).rotateX(-Math.PI/2), INK, .03, .014, -.04, 1, 1, .71))), scope.own(new MeshBasicMaterial({ color: INK, transparent: true, opacity: .16, depthWrite: false })));
  // The mess: instanced blobs on the head (it turns with the head) and on the shirt (it bends with the body).
  const white = scope.own(new MeshLambertMaterial({ color: '#ffffff' })), mess = new InstancedMesh(ball, white, FACE), spill = new InstancedMesh(ball, white, BODY);
  for (const mesh of [mess, spill]) { mesh.count = 0; mesh.frustumCulled = false; }
  skull.add(face, mess); torso.add(spill); group.add(skull, torso, trim, ...arms, ...lower, ...mitts, ...thighs, ...knees, ...shins, shoes, shadow); group.traverse(child => child.layers.set(XR_LAYERS.outside)); group.visible = false;
  scope.defer(() => { mess.dispose(); spill.dispose(); group.removeFromParent(); });
  const heads = new Map<string, BufferGeometry>(), palms = [new Vector3(), new Vector3()], base = new Color('#ffd24a');
  let seen = false, drawn = -1, heat = 0, impact = 0;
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
      // A quick squash for a fresh hit only. The tracked eyes (and the TV inset) never move with it.
      impact = !first && drawn >= 0 && marks.length / 4 > drawn && until === Infinity ? 1 : Math.max(0, impact - dt * 4.5);
      const bounce = Math.sin(impact * Math.PI) * .095;
      skull.scale.set(1.10 + bounce, 1.1 - bounce, 1.1 + bounce);
      // Follow a turn with the shoulders and pivot a little on the spot, keeping both feet planted.
      const yaw = yawOf([turn.x, turn.y, turn.z, turn.w]) * .73, rx = Math.cos(yaw), rz = -Math.sin(yaw), top = stand * .53, leg = (top - .09) / 2 + .012;
      shoes.rotation.y = yaw * .5;
      neck.set(head.x, head.y - .16, head.z); hip.set(head.x * .35, Math.max(.32, Math.min(top, head.y - .68)), head.z * .35 + .02);
      stretch(torso, hip, neck, 1); torso.scale.set(.193, torso.scale.y, .148); torso.rotateY(yaw);
      trim.position.copy(torso.position); trim.quaternion.copy(torso.quaternion); trim.scale.copy(torso.scale);
      for (const side of [0, 1]) {
        const sign = side ? 1 : -1, key = side ? 'right' : 'left', tracked = pose.palms?.[key] ?? pose.hands?.[key], palm = palms[side];
        shoulder.set(sign * .184, torso.scale.y * .885, 0).applyQuaternion(torso.quaternion).add(hip);
        // An untracked hand hangs by the hip rather than vanishing: the cameras lose hands all the time.
        if (tracked) t.set(tracked[0], tracked[1], tracked[2]); else t.set(shoulder.x + rx * sign * .07 + rz * .08, shoulder.y - .5, shoulder.z + rz * sign * .07 - rx * .08);
        palm.lerp(t, first ? 1 : 1 - Math.exp(-dt / (tracked ? .03 : .12))); hands[key] = tracked ? palm : null;
        // A hand a jelly has stuck to is a green lump until it lets go.
        const stuck = !!state?.stuck[side]; gloves[side].color.set(stuck ? LIME : '#ffffff');
        // Roll the shoulder into a punch. Keep some flex even when the stand-in reaches beyond an arm's length.
        shoulder.lerp(palm, Math.min(.09, Math.max(0, shoulder.distanceTo(palm) - .55) * .5));
        bendArm(elbow, shoulder, palm, sign, yaw, Math.max(.31, shoulder.distanceTo(palm) * .513));
        stretch(arms[side], shoulder, elbow, .085);
        stretch(lower[side], elbow, palm, .064);
        const mitt = mitts[side], radius = stuck ? .108 + Math.sin(performance.now() / 90) * .01 : .077;
        mitt.position.copy(palm); mitt.quaternion.copy(lower[side].quaternion);
        mitt.scale.set(sign * radius, radius * (tracked && pose.open?.[key] !== false ? 1.1 : .83), radius);
        // Legs: two segments each, the knee pushed forward and out as far as the bend needs.
        joint.set(hip.x + rx * sign * .1, hip.y, hip.z + rz * sign * .1); foot.set(sign * .13, .09, 0).applyQuaternion(shoes.quaternion);
        const half = joint.distanceTo(foot) / 2, bend = Math.sqrt(Math.max(0, leg * leg - half * half));
        knee.copy(joint).add(foot).multiplyScalar(.5).addScaledVector(t.set(rx * sign * .3 + rz, .15, rz * sign * .3 - rx).normalize(), bend);
        stretch(thighs[side], joint, knee, .092); stretch(shins[side], knee, foot, .082);
        knees[side].position.copy(knee); knees[side].scale.setScalar(.084);
      }
      // A chili: the face goes red while it burns.
      heat += ((state?.fire ? 1 : 0) - heat) * (1 - Math.exp(-dt / .15)); skin.color.setRGB(1, 1 - heat * .45, 1 - heat * .5);
      let count = 0; for (let i = 0; i + 3 < marks.length; i += 4) if (marks[i + 3] <= until) count++;
      if (count === drawn) return; drawn = count; spill.count = 0;
      let n = 0, soaked = 0, whole = false;
      for (let i = 0, c = 0; i + 3 < marks.length && c < count; i += 4) {
        if (marks[i + 3] > until) continue; c++;
        const kind = KINDS[marks[i]] ?? 'pie', [w, h] = mark(kind); if (AMMO[kind].splash) soaked++;
        if (marks[i + 1] === 127) whole = true;
        else if (n < FACE - 12) {
          // On the face, which looks down −Z, where it struck; and a drip under anything creamy.
          const x = marks[i + 1] / 100, y = marks[i + 2] / 100; t.set(x, y * 1.05 - .02, -Math.sqrt(Math.max(.05, 1 - x * x - y * y))).normalize().multiplyScalar(.16);
          q.setFromUnitVectors(OUT, size.copy(t).normalize()); m.compose(t, q, size.set(w, h, .035)); put(mess, n++, SPLAT_TINT[kind]);
          if (AMMO[kind].shape === 'ball' && !AMMO[kind].splash) { t.y -= h * .9 + .012; t.multiplyScalar(1.02); m.compose(t, q, size.set(w * .3, h * .75, .02)); put(mess, n++, SPLAT_TINT[kind]); }
        }
        // Shirt-local, so each splash turns, leans and squashes with the jacket, even on an exact replay seek.
        if (spill.count < BODY) {
          const a = (hash(i + marks[i + 3]) - .5) * 2.4, y = .12 + hash(i * 3 + 1) * .74, s = .04 + hash(i + 7) * .035;
          const r = 1.005 + Math.abs(y - .44) * .15;
          t.set(Math.sin(a) * r, y, -Math.cos(a) * r); q.setFromAxisAngle(UP, -a);
          m.compose(t, q, size.set(s / .193, s * (AMMO[kind].splash ? 1.5 : 1.15) / .55, .19)); put(spill, spill.count++, SPLAT_TINT[kind]);
        }
      }
      if (spill.count) { spill.instanceMatrix.needsUpdate = true; if (spill.instanceColor) spill.instanceColor.needsUpdate = true; }
      // After a few, cream piles up on the head and the shoulders, and keeps piling; the big one buries the lot.
      const pile = whole ? 1.6 : Math.max(0, Math.min(1, (count - 2) / 9));
      if (pile > 0) {
        m.compose(t.set(0, .155 + pile * .035, .01), q.identity(), size.set(.125 + pile * .05, .054 + pile * .07, .125 + pile * .05)); put(mess, n++, CREAM);
        for (let d = 0; d < 6 && pile > d * .14; d++) { const a = d * 1.05 + .4; m.compose(t.set(Math.cos(a) * (.131 + pile * .02), .119 - (d % 2) * .03, Math.sin(a) * (.131 + pile * .02) + .01), q.identity(), size.set(.04, .035 + pile * .03, .04)); put(mess, n++, CREAM); }
        if (pile > .4) { m.compose(t.set(0, .22 + pile * .1, .01), q.identity(), size.setScalar(.03 + pile * .012)); put(mess, n++, '#ff5748'); }
        if (whole) for (let d = 0; d < 5; d++) { const a = d * 1.26; m.compose(t.set(Math.cos(a) * .1, -.02 - (d % 2) * .04, -Math.abs(Math.sin(a)) * .11 - .02), q.identity(), size.set(.06, .075, .045)); put(mess, n++, d % 2 ? CREAM : SPLAT_TINT.cake); }
      }
      mess.count = n; mess.instanceMatrix.needsUpdate = true; if (mess.instanceColor) mess.instanceColor.needsUpdate = true;
      // The shirt gives up its colour to the cream, and darkens when it is soaked.
      shirt.color.copy(base).lerp(shade.set(CREAM), Math.min(.6, count / 18)).lerp(shade.set('#2a6fb0'), Math.min(.45, soaked * .22));
    },
  };
}
