/**
 * The giant's hands as every screen draws them (cartoon gloves, a shadow that reaches the ground before the hand does),
 * and the giant as the town and the helicopter see them, with a laughing face and articulated arms.
 */
import { AdditiveBlending, CanvasTexture, CircleGeometry, CylinderGeometry, Group, Line3, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RingGeometry, Vector3, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { XR_LAYERS } from '../../../../party-xr/src/layers';
import { bendArm } from '../../../../party-xr/src/wearer';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import { CHAIN, D, HAND, MEGA, RAY, STARE, W, type View } from '../model';
import { fadeMaterial, modelOf, type Kit } from './kit';

const SIDES = ['left', 'right'] as const, ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), ROLL = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0);
/** A three.js layer for the giant's head and body: cameras that look at the giant enable it; the giant's own view does not, so it sees sleeves and hands and no chin. */
export const FAR_LAYER = 7;
function blob() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64; const c = canvas.getContext('2d')!, fade = c.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(.55, 'rgba(255,255,255,.7)'); fade.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = fade; c.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}
export function buildGiant(scope: ResourceScope, kit: Kit, parent: Object3D, options: { body: boolean; wearer: boolean }) {
  const root = new Group(), soft = scope.own(blob()), flat = scope.own(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)); parent.add(root); scope.defer(() => root.removeFromParent());
  const hands = SIDES.map((_side, index) => {
    const glove = new Group(), open = new Group(), closed = new Group(); open.add(...modelOf(kit, 'hand_open')); closed.add(...modelOf(kit, 'hand_pinch')); glove.add(open, closed); glove.scale.x = index ? 1 : -1; glove.visible = false;
    const shadow = new Mesh(flat, scope.own(new MeshBasicMaterial({ map: soft, color: '#141644', transparent: true, depthWrite: false, fog: false }))); shadow.renderOrder = 2; shadow.visible = false;
    // The wearer's own aid: a bright ring on the ground the size of a squash. It shows on see-through glasses, where a shadow cannot.
    const ring = new Mesh(scope.own(new RingGeometry(.88, 1, 40).rotateX(-Math.PI / 2)), scope.own(new MeshBasicMaterial({ color: '#fff6e5', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false })));
    ring.renderOrder = 3; ring.visible = false; ring.layers.set(XR_LAYERS.wearer); root.add(glove, shadow); if (options.wearer) root.add(ring);
    return { glove, open, closed, shadow, ring, wrist: new Vector3(), seen: false };
  });
  const spot = new Mesh(flat, scope.own(new MeshBasicMaterial({ map: soft, color: '#ffffff', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }))); spot.renderOrder = 3; spot.visible = false; root.add(spot);
  const beam = new Mesh(scope.own(new CylinderGeometry(1, .5, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5)), scope.own(new MeshBasicMaterial({ color: '#ffe14a', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }))); beam.visible = false; beam.renderOrder = 6; root.add(beam);
  const halo = new Mesh(scope.own(new CircleGeometry(1, 20)), scope.own(new MeshBasicMaterial({ map: soft, color: '#ffe14a', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }))); halo.visible = false; halo.renderOrder = 6; root.add(halo);
  // The body. Built only where it is drawn: the wearer never sees their own head.
  const avatar = new Group(), head = new Group(), eyes = new Group(), grin = new Group(), laugh = new Group(), body = new Group(), feet = new Group(), headAt = new Vector3(), headTurn = new Quaternion(), shake = new Quaternion();
  const suit = options.body ? scope.own(kit.paint.clone()) : null;
  const sleeves = (options.body ? SIDES : []).map(() => {
    const paint = scope.own(kit.paint.clone()), upper = new Group(), lower = new Group();
    upper.add(...modelOf(kit, 'giant_upper', undefined, paint));
    lower.add(...modelOf(kit, 'giant_lower', undefined, paint));
    avatar.add(upper, lower);
    return { upper, lower, paint, fade: 1 };
  });
  if (suit) {
    const part = (name: string) => modelOf(kit, 'giant_' + name, undefined, suit);
    head.add(...part('head'), eyes, grin, laugh);
    eyes.add(...part('eyes')); eyes.position.set(0, .016, -.158);
    grin.add(...part('grin')); laugh.add(...part('laugh'));
    body.add(...part('body')); feet.add(...part('feet'));
    for (const piece of [head, body, feet]) piece.traverse(child => child.layers.set(FAR_LAYER));
    avatar.add(head, body, feet); avatar.visible = false; root.add(avatar);
  }
  const a = new Vector3(), b = new Vector3(), shoulder = new Vector3(), elbow = new Vector3(), arm = new Line3(), level = new Quaternion();
  const gap = (p: Vector3, q: Vector3, eye: Vector3) => arm.set(p, q).closestPointToPoint(eye, true, a).distanceTo(eye);
  const stretch = (segment: Group, p: Vector3, q: Vector3) => {
    segment.position.copy(p);
    segment.lookAt(root.localToWorld(a.copy(p).multiplyScalar(2).sub(q)));
    segment.scale.z = Math.max(.02, p.distanceTo(q));
  };
  let turn = 0, known = false;

  return {
    root, avatar,
    /** The smoothed head, in the town's space: the TV's giant-cam sits just in front of it. */
    head: { at: headAt, turn: headTurn },
    /** Fade either sleeve passing close to the driver's lens. */
    clear(eye: Vector3, dt: number) {
      if (suit) {
        const opacity = Math.min(1, Math.max(.07, (gap(headAt, feet.position, eye) - .18) / .16));
        fadeMaterial(suit, suit.opacity + (opacity - suit.opacity) * ease(dt, .065));
      }
      sleeves.forEach((worn, index) => {
        const distance = Math.min(gap(worn.upper.position, worn.lower.position, eye), gap(worn.lower.position, hands[index].wrist, eye));
        worn.fade += (Math.min(1, Math.max(.06, (distance - .1) / .16)) - worn.fade) * ease(dt, .1);
        fadeMaterial(worn.paint, worn.fade);
      });
    },
    /** `pose` is in the town's space. `gloves` false leaves real hands bare (see-through glasses). `zapAge` is seconds since the ray last fired. */
    update(pose: XrPose | null, limp: number, gaze: View['gaze'], zapAge: number, seconds: number, dt: number, gloves = true, chain = 0) {
      const tickled = limp !== 0; root.updateWorldMatrix(true, false);
      hands.forEach((hand, index) => {
        const side = SIDES[index], palm = pose?.palms?.[side] ?? pose?.hands?.[side], tip = pose?.hands?.[side] ?? palm, over = !!palm && Math.abs(palm[0]) < W / 2 + .06 && Math.abs(palm[2]) < D / 2 + .06 && palm[1] < .55 && palm[1] > -.02;
        hand.glove.visible = !!palm && gloves; hand.shadow.visible = over; hand.ring.visible = over; hand.seen = !!palm;
        if (!palm || !tip) return;
        const floppy = !!(limp & index + 1), shut = pose!.select && pose!.selectHand === side || pose!.open?.[side] === false;
        // Fingers run from the palm to the fingertip; a tickled hand flops about.
        hand.glove.position.set(...palm); a.set(palm[0] * 2 - tip[0], palm[1] * 2 - tip[1], palm[2] * 2 - tip[2]); if (a.distanceToSquared(hand.glove.position) < 1e-8) a.z += .1;
        hand.glove.lookAt(root.localToWorld(a)); if (floppy) { hand.glove.rotateZ(Math.sin(seconds * 23 + index * 2) * .55); hand.glove.rotateX(Math.sin(seconds * 17 + index) * .35 - .3); }
        hand.open.visible = !shut; hand.closed.visible = shut;
        hand.wrist.set(...palm).addScaledVector(b.set(tip[0] - palm[0], tip[1] - palm[1], tip[2] - palm[2]).normalize(), -.075);
        const height = Math.max(0, palm[1]), near = 1 - height / .55, size = .1 + height * .34;
        hand.shadow.position.set(palm[0], .003, palm[2]); hand.shadow.scale.set(size, 1, size * 1.15); hand.shadow.material.opacity = .58 * near + .12;
        hand.ring.position.set(palm[0], .0045, palm[2]); hand.ring.scale.setScalar(HAND.squash * (chain >= CHAIN ? MEGA : 1)); hand.ring.material.color.set(floppy ? '#ff5748' : chain >= CHAIN ? '#ffbc21' : '#fff6e5').multiplyScalar(.35 + near * .65);
      });
      // Where the giant looks. Everyone sees the stare; the giant sees it only once it bites.
      const staring = !!gaze?.[2]; spot.visible = !!gaze && (staring || !options.wearer);
      if (gaze) { const size = STARE.radius * (staring ? 2.5 + Math.sin(seconds * 9) * .12 : 2.1); spot.position.set(gaze[0] / 1000, .0035, gaze[1] / 1000); spot.scale.set(size, 1, size); spot.material.color.set(staring ? '#ffd24a' : '#ffffff').multiplyScalar(staring ? .75 : .2); }
      // The ray fires: a beam from the dish to just under the giant's chin.
      beam.visible = halo.visible = zapAge < 1.2 && !!pose;
      if (beam.visible) { const flicker = (1 - zapAge / 1.2) * (.9 + Math.sin(seconds * 9) * .1); beam.position.set(RAY.x, .2, RAY.z); a.set(pose!.head.p[0], pose!.head.p[1] - .2, pose!.head.p[2]); const reach = a.distanceTo(beam.position); beam.lookAt(root.localToWorld(b.copy(a))); beam.scale.set(.03 * flicker + .004, .03 * flicker + .004, reach); beam.material.opacity = .85; halo.position.copy(beam.position); halo.rotation.x = -Math.PI / 2; halo.scale.setScalar(.09 * flicker + .03); }
      if (!options.body) return;
      avatar.visible = !!pose; if (!pose) { known = false; return; }
      const k = known ? ease(dt, .07) : 1, yaw = yawOf(pose.head.q); turn += Math.atan2(Math.sin(yaw - turn), Math.cos(yaw - turn)) * (known ? ease(dt, .4) : 1);
      headAt.lerp(a.set(...pose.head.p), k); headTurn.slerp(shake.set(...pose.head.q), k);
      // Tickled: the head rocks with laughter.
      // Drawn with a little over half its real nod: the rest is eyes, and the helicopter keeps a face to look at.
      head.position.copy(headAt); head.quaternion.copy(level.setFromAxisAngle(UP, turn)).slerp(headTurn, .55); if (tickled) { head.quaternion.multiply(shake.setFromAxisAngle(ROLL, Math.sin(seconds * 21) * .13)); head.position.y += Math.abs(Math.sin(seconds * 21)) * .012; }
      grin.visible = !tickled; laugh.visible = tickled;
      eyes.scale.y = tickled ? .17 : Math.max(.08, Math.min(1, Math.abs((seconds + 1.5) % 3.9 - 2) * 10));
      eyes.position.x = Math.sin(seconds * 1.3) * .009;
      // Bend at the waist when peering over town. The hip stays behind the shoulders and the shoes stay vertical.
      body.rotation.set(-Math.min(.93, Math.max(0, .53 - headAt.z) * 2.1), turn, 0, 'YXZ');
      body.position.set(headAt.x + Math.sin(turn) * .062, headAt.y - .126 + Math.sin(seconds * 2.4) * .005, headAt.z + Math.cos(turn) * .062);
      body.position.addScaledVector(a.copy(UP).applyQuaternion(body.quaternion), -.201);
      feet.position.copy(body.position).addScaledVector(a, -.22); feet.rotation.y = turn;
      sleeves.forEach((sleeve, index) => {
        const hand = hands[index], out = index ? 1 : -1;
        shoulder.set(.18 * out, .056, 0).applyQuaternion(body.quaternion).add(body.position);
        // An arm the cameras cannot see hangs at the giant's side.
        if (!hand.seen) hand.wrist.lerp(a.set(shoulder.x + Math.cos(turn) * .07 * out - Math.sin(turn) * .12, shoulder.y - .52, shoulder.z - Math.sin(turn) * .07 * out - Math.cos(turn) * .12), known ? ease(dt, .15) : 1);
        bendArm(elbow, shoulder, hand.wrist, out, turn);
        stretch(sleeve.upper, shoulder, elbow);
        stretch(sleeve.lower, elbow, hand.wrist);
        if (!hand.seen) {
          hand.glove.visible = hand.open.visible = true; hand.closed.visible = false;
          hand.glove.position.copy(hand.wrist).addScaledVector(a.subVectors(hand.wrist, elbow).normalize(), .066);
          hand.glove.quaternion.copy(sleeve.lower.quaternion); hand.glove.rotateZ(.85 * out);
        }
      });
      known = true;
    },
  };
}
export type Giant = ReturnType<typeof buildGiant>;
