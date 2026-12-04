/**
 * The giant's hands as every screen draws them (cartoon gloves, a shadow that reaches the ground before the hand does),
 * and the giant as the town and the helicopter see them: a head in goggles, a pyjama top, two sleeves that follow the hands.
 */
import { AdditiveBlending, CanvasTexture, CircleGeometry, CylinderGeometry, Group, Line3, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RingGeometry, Vector3, type Object3D } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { XR_LAYERS } from '../../../../party-xr/src/layers';
import { yawOf, type XrPose } from '../../../../party-xr/src/pose';
import { D, HAND, RAY, STARE, W, type View } from '../model';
import { modelOf, type Kit } from './kit';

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
  const avatar = new Group(), head = new Group(), grin = new Group(), laugh = new Group(), body = new Group(), sleeves = [new Group(), new Group()], headAt = new Vector3(), headTurn = new Quaternion(), shake = new Quaternion();
  // Each sleeve has its own cloth, so one can fade without the other.
  const cloth = sleeves.map(() => ({ tint: scope.own(kit.white.clone()), paint: scope.own(kit.paint.clone()), fade: 1 })), arm = new Line3();
  if (options.body) { head.add(...modelOf(kit, 'giant_head'), grin, laugh); grin.add(...modelOf(kit, 'giant_grin')); laugh.add(...modelOf(kit, 'giant_laugh')); body.add(...modelOf(kit, 'giant_body')); sleeves.forEach((sleeve, index) => sleeve.add(...modelOf(kit, 'giant_sleeve', cloth[index].tint, cloth[index].paint))); for (const part of [head, body]) part.traverse(child => child.layers.set(FAR_LAYER)); avatar.add(head, body, ...sleeves); avatar.visible = false; root.add(avatar); }
  const a = new Vector3(), b = new Vector3(), shoulder = new Vector3(), level = new Quaternion(); let turn = 0, known = false;

  return {
    root, avatar,
    /** The smoothed head, in the town's space: the TV's giant-cam sits just in front of it. */
    head: { at: headAt, turn: headTurn },
    /** Phones: a sleeve passing close to the lens fades, so a squashed driver looks up at the hand and the face, not into pyjamas. */
    clear(eye: Vector3, dt: number) {
      sleeves.forEach((sleeve, index) => {
        const worn = cloth[index], gap = arm.set(sleeve.position, hands[index].wrist).closestPointToPoint(eye, true, a).distanceTo(eye);
        worn.fade += (Math.min(1, Math.max(.06, (gap - .1) / .16)) - worn.fade) * ease(dt, .1);
        for (const material of [worn.tint, worn.paint]) { material.opacity = worn.fade > .985 ? 1 : worn.fade; material.transparent = material.opacity < 1; }
      });
    },
    /** `pose` is in the town's space. `gloves` false leaves real hands bare (see-through glasses). `zapAge` is seconds since the ray last fired. */
    update(pose: XrPose | null, limp: number, gaze: View['gaze'], zapAge: number, seconds: number, dt: number, gloves = true) {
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
        hand.ring.position.set(palm[0], .0045, palm[2]); hand.ring.scale.setScalar(HAND.squash); hand.ring.material.color.set(floppy ? '#ff5748' : '#fff6e5').multiplyScalar(.35 + near * .65);
      });
      // Where the giant looks. Everyone sees the stare; the giant sees it only once it bites.
      const staring = !!gaze?.[2]; spot.visible = !!gaze && (staring || !options.wearer);
      if (gaze) { const size = STARE.radius * (staring ? 2.5 + Math.sin(seconds * 9) * .12 : 2.1); spot.position.set(gaze[0] / 1000, .0035, gaze[1] / 1000); spot.scale.set(size, 1, size); spot.material.color.set(staring ? '#ffd24a' : '#ffffff').multiplyScalar(staring ? .75 : .2); }
      // The ray fires: a beam from the dish to just under the giant's chin.
      beam.visible = halo.visible = zapAge < 1.2 && !!pose;
      if (beam.visible) { const flicker = (1 - zapAge / 1.2) * (.7 + Math.sin(seconds * 60) * .3); beam.position.set(RAY.x, .2, RAY.z); a.set(pose!.head.p[0], pose!.head.p[1] - .2, pose!.head.p[2]); const reach = a.distanceTo(beam.position); beam.lookAt(root.localToWorld(b.copy(a))); beam.scale.set(.03 * flicker + .004, .03 * flicker + .004, reach); beam.material.opacity = .85; halo.position.copy(beam.position); halo.rotation.x = -Math.PI / 2; halo.scale.setScalar(.09 * flicker + .03); }
      if (!options.body) return;
      avatar.visible = !!pose; if (!pose) { known = false; return; }
      const k = known ? ease(dt, .07) : 1, yaw = yawOf(pose.head.q); turn += Math.atan2(Math.sin(yaw - turn), Math.cos(yaw - turn)) * (known ? ease(dt, .4) : 1); known = true;
      headAt.lerp(a.set(...pose.head.p), k); headTurn.slerp(shake.set(...pose.head.q), k);
      // Tickled: the head rocks with laughter.
      // Drawn with a little over half its real nod: the rest is eyes, and the helicopter keeps a face to look at.
      head.position.copy(headAt); head.quaternion.copy(level.setFromAxisAngle(UP, turn)).slerp(headTurn, .55); if (tickled) { head.quaternion.multiply(shake.setFromAxisAngle(ROLL, Math.sin(seconds * 21) * .13)); head.position.y += Math.abs(Math.sin(seconds * 21)) * .012; }
      grin.visible = !tickled; laugh.visible = tickled;
      body.position.set(headAt.x + Math.sin(turn) * .075, headAt.y - .25, headAt.z + Math.cos(turn) * .075); body.rotation.y = turn;
      sleeves.forEach((sleeve, index) => {
        const hand = hands[index], out = index ? 1 : -1;
        shoulder.set(body.position.x + Math.cos(turn) * .2 * out, body.position.y - .02, body.position.z - Math.sin(turn) * .2 * out);
        // An arm the cameras cannot see hangs at the giant's side.
        if (!hand.seen) hand.wrist.lerp(a.set(shoulder.x + Math.cos(turn) * .07 * out - Math.sin(turn) * .12, shoulder.y - .46, shoulder.z - Math.sin(turn) * .07 * out - Math.cos(turn) * .12), ease(dt, .15));
        sleeve.position.copy(shoulder); sleeve.lookAt(root.localToWorld(a.copy(shoulder).multiplyScalar(2).sub(hand.wrist))); sleeve.scale.set(1, 1, Math.max(.05, shoulder.distanceTo(hand.wrist)));
      });
    },
  };
}
export type Giant = ReturnType<typeof buildGiant>;
