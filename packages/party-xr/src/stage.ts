/**
 * A stage for AR games: a group the game parents its content to, placed on a real surface (or just ahead of the wearer),
 * and a neutral backdrop for every screen that cannot see the real room. The wearer's pose is sent relative to the stage
 * (`frameOf: stage.group`), so the TV draws the stage at its origin and the mirror needs no knowledge of the real room.
 */
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { ResourceScope } from '../../party-runtime/src/resources';
import { showOnlyTo } from './layers';
import { forward, yawOf, type Quat, type Vec3 } from './pose';
import type { XrLink } from './session';

export class XrStage {
  /** Parent stage content here. Metres; +Y up; the stage's −Z points away from where the wearer stood when it was placed. */
  readonly group = new Group();
  placed = false;
  private source: XRHitTestSource | null = null;
  private asked: XRSession | null = null;
  private anchor: XRAnchor | null = null;
  private placement = 0;
  constructor(scope: ResourceScope) { scope.defer(() => { this.asked = null; this.releaseAnchor(); this.source?.cancel(); this.group.removeFromParent(); }); }
  private releaseAnchor() { this.placement++; this.anchor?.delete(); this.anchor = null; }
  /** Put the stage at a point, turned to `yaw`. All values are in the parent's space (the rig's tracking space). */
  placeAt(p: Vec3, yaw: number) { this.releaseAnchor(); this.group.position.set(...p); this.group.rotation.set(0, yaw, 0); this.placed = true; }
  /** No surface needed: `distance` ahead of the head along the floor, at `height`, facing the same way as the wearer. */
  placeAhead(head: { p: Vec3; q: Quat }, distance = .8, height = .75) {
    const yaw = yawOf(head.q); this.placeAt([head.p[0] - Math.sin(yaw) * distance, height, head.p[2] - Math.cos(yaw) * distance], yaw);
  }
  /**
   * Where the wearer's gaze meets a real surface, when the session granted `hit-test`; otherwise null (use `placeAhead`).
   * Call every XR frame while placing. Filter by position and the surface normal's vertical component if needed.
   */
  surface(link: XrLink, frame: XRFrame | null, accepts?: (p: Vec3, up: number) => boolean): { p: Vec3; hit: XRHitTestResult } | null {
    const session = link.session, space = link.space;
    if (!session || !space || !frame || !link.state.features.includes('hit-test') && !session.requestHitTestSource) return null;
    if (this.asked !== session) {
      this.source?.cancel(); this.asked = session; this.source = null;
      void session.requestReferenceSpace('viewer').then(viewer => session.requestHitTestSource?.({ space: viewer })).then(source => {
        if (this.asked === session) this.source = source ?? null;
        else source?.cancel();
      }).catch(() => {});
    }
    if (this.source) for (const hit of frame.getHitTestResults(this.source)) {
      const pose = hit.getPose(space); if (!pose) continue;
      const { position, orientation: q } = pose.transform, p: Vec3 = [position.x, position.y, position.z];
      if (!accepts || accepts(p, 1 - 2 * (q.x * q.x + q.z * q.z))) return { p, hit };
    }
    return null;
  }
  /** Place on a hit-test result and, where the session has anchors, pin it there so tracking corrections do not slide it. */
  placeOn(found: { p: Vec3; hit: XRHitTestResult }, head: { p: Vec3; q: Quat }) {
    const away = forward(head.q); this.placeAt(found.p, Math.atan2(-away[0], -away[2]));
    const placement = this.placement;
    void found.hit.createAnchor?.()?.then(anchor => {
      if (this.placed && placement === this.placement) this.anchor = anchor;
      else anchor.delete();
    }).catch(() => {});
  }
  /** Follow the anchor, if there is one. Call every XR frame. */
  track(link: XrLink, frame: XRFrame | null) {
    if (!this.placed || !this.anchor || !frame || !link.space) return;
    try { const pose = frame.getPose(this.anchor.anchorSpace, link.space); if (pose) this.group.position.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z); } catch { this.anchor = null; }
  }
}
/**
 * A soft round floor under the stage, on the backdrop layer: drawn on the TV, on a stand-in and in VR, hidden in see-through
 * AR where the real table is the floor. Add it to the stage group (or the scene) and set `scene.background` to `color`.
 */
export function neutralStage(scope: ResourceScope, radius = 2, tone = '#28c6e7', color = '#0b1030') {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512; const context = canvas.getContext('2d')!;
  const fade = context.createRadialGradient(256, 256, 20, 256, 256, 256); fade.addColorStop(0, '#263a86'); fade.addColorStop(.75, '#141c52'); fade.addColorStop(1, color);
  context.fillStyle = fade; context.fillRect(0, 0, 512, 512); context.strokeStyle = tone; context.globalAlpha = .28; context.lineWidth = 2;
  for (let ring = 1; ring <= 4; ring++) { context.beginPath(); context.arc(256, 256, ring * 60, 0, Math.PI * 2); context.stroke(); }
  for (let spoke = 0; spoke < 12; spoke++) { context.beginPath(); context.moveTo(256, 256); context.lineTo(256 + Math.cos(spoke * Math.PI / 6) * 240, 256 + Math.sin(spoke * Math.PI / 6) * 240); context.stroke(); }
  const texture = scope.own(new CanvasTexture(canvas)); texture.colorSpace = SRGBColorSpace;
  // A square whose corners are the background colour, not a disc: a disc has a vertex at its centre, and a wearer standing
  // there and looking level puts that vertex on the camera plane, which software WebGL draws as a sheet across the screen.
  const floor = new Mesh(scope.own(new PlaneGeometry(radius * 2, radius * 2)), scope.own(new MeshBasicMaterial({ map: texture, fog: false })));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.002;
  return { floor: showOnlyTo(floor, 'backdrop'), color };
}
