/**
 * The TV's side. The TV receives no video: it draws the same scene from the wearer's mirrored head pose, as a first-person
 * view, and can add a small outside view with an avatar of the wearer so the room can follow where they are.
 * Pair it with `PoseTrack` (interpolation) and `XrMirrorFrame` (the visor frame and inset border, in DOM).
 */
import { BoxGeometry, CapsuleGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Quaternion, SphereGeometry, Vector2, Vector3, type Scene, type WebGLRenderer } from 'three';
import { ResourceScope } from '../../party-runtime/src/resources';
import { mountThreeScene, type Quality, type SceneMetrics } from '../../party-3d/src/index';
import { XR_INSET, setLayer, showOnlyTo } from './layers';
import type { XrPose } from './pose';

export type XrMirrorOptions = {
  signal: AbortSignal; scene: Scene; quality?: Quality;
  /** Vertical field of view of the first-person view. Default 62: a little narrower than the eye reads calmer on a TV. */
  fov?: number; near?: number; far?: number;
  /** Seconds of smoothing on the mirrored head. Default .08: raw head motion is tiring to watch. */
  smoothing?: number;
  /**
   * Draw the outside view. Default true. `place` positions its camera each frame from the wearer's world head position and
   * heading. `clearFog` draws that view without the scene's fog (a darkness the wearer is in should not blind the room).
   */
  outside?: boolean | {
    place?(camera: PerspectiveCamera, head: Vector3, yaw: number): void; clearFog?: boolean;
    /** Where the outside view goes, as fractions of the canvas like `XR_INSET` (the default). Read every frame, so a game may move or grow it; draw its border yourself and pass `inset={false}` to `XrMirrorFrame`. */
    rect?: { right: number; bottom: number; width: number; aspect: number };
  };
  /**
   * Replace the first-person main view with a camera the game places each frame (a steady view of an air drawing, a wide
   * shot of a dodge). The avatar still follows the mirrored pose and is drawn in this view too. `head` is the wearer's
   * smoothed world head position.
   */
  view?: { place(camera: PerspectiveCamera, head: Vector3, yaw: number): void };
  /** Every frame, before drawing: set `rig` from game state, then call `show` with the interpolated pose. */
  frame(nowMs: number, dtSeconds: number): void;
  configure?(renderer: WebGLRenderer): void;
  onReady(): void; onError(error: unknown): void; onMetrics?(metrics: SceneMetrics): void;
};
export type XrMirror = {
  /** The frame the pose is relative to: put it where the wearer's rig (VR) or stage (AR, usually the origin) is. */
  readonly rig: Group;
  readonly camera: PerspectiveCamera;
  readonly outside: PerspectiveCamera;
  /** The wearer as the outside view sees them: head with glasses, shoulders, tracked fingertips, pointing beam. */
  readonly avatar: Group;
  /** The avatar's pieces by name: hide the beam in a game with no pointing (`parts.beam.visible = false`), stick something to the head. */
  readonly parts: { head: Group; body: Mesh; hands: [Mesh, Mesh]; beam: Mesh };
  /** Draw from this pose; `null` (no headset yet) leaves the last view and hides the avatar. */
  show(pose: XrPose | null, dtSeconds: number): void;
  /** Turn the outside view on or off at run time. */
  inset: boolean;
};

declare global { interface Window { /** Read-only peek for QA scripts: the pose the TV last drew. */ __partyXrMirror?: { readonly pose: XrPose | null; readonly frames: number } } }
const UP = new Vector3(0, 1, 0), FORWARD = new Vector3(0, 0, -1);
export function mountXrMirror(canvas: HTMLCanvasElement, options: XrMirrorOptions): XrMirror {
  const scope = new ResourceScope(options.signal), rig = new Group(), avatar = new Group();
  const camera = new PerspectiveCamera(options.fov ?? 62, 1, options.near ?? .05, options.far ?? 80), outside = new PerspectiveCamera(50, XR_INSET.aspect, .1, options.far ?? 80);
  for (const item of [camera, outside]) { setLayer(item, 'room', true); setLayer(item, 'backdrop', true); } setLayer(outside, 'outside', true); if (options.view) setLayer(camera, 'outside', true);
  // The avatar: five small meshes, two materials, seen only by the outside camera.
  const skin = scope.own(new MeshLambertMaterial({ color: '#ffd24a' })), dark = scope.own(new MeshBasicMaterial({ color: '#05071a' })), glow = scope.own(new MeshBasicMaterial({ color: '#28c6e7', transparent: true, opacity: .7 }));
  const head = new Group(), skull = new Mesh(scope.own(new SphereGeometry(.13, 16, 12)), skin), visor = new Mesh(scope.own(new BoxGeometry(.25, .075, .1)), dark);
  visor.position.set(0, .02, -.09); head.add(skull, visor);
  const body = new Mesh(scope.own(new CapsuleGeometry(.17, .5, 4, 10)), skin), tip = scope.own(new SphereGeometry(.045, 10, 8)), hands = [new Mesh(tip, skin), new Mesh(tip, skin)];
  const beam = new Mesh(scope.own(new BoxGeometry(.02, .02, 1).translate(0, 0, -.5)), glow);
  avatar.add(head, body, ...hands, beam); rig.add(camera, avatar); options.scene.add(rig, outside); showOnlyTo(avatar, 'outside'); avatar.visible = false;
  scope.defer(() => { rig.removeFromParent(); outside.removeFromParent(); });
  const target = new Quaternion(), world = new Vector3(), aim = new Vector3(), size = new Vector2(), place = typeof options.outside === 'object' ? options.outside.place : null, clearFog = typeof options.outside === 'object' && !!options.outside.clearFog, rect = typeof options.outside === 'object' && options.outside.rect || XR_INSET;
  let shown: XrPose | null = null, frames = 0, seen = false;
  const peek = { get pose() { return shown; }, get frames() { return frames; } };
  window.__partyXrMirror = peek; scope.defer(() => { if (window.__partyXrMirror === peek) delete window.__partyXrMirror; });
  const mirror: XrMirror = {
    rig, camera, outside, avatar, parts: { head, body, hands: [hands[0], hands[1]], beam }, inset: options.outside !== false,
    show(pose, dtSeconds) {
      shown = pose; avatar.visible = !!pose; if (!pose) return;
      const k = 1 - Math.exp(-dtSeconds / Math.max(.001, options.smoothing ?? .08)), [x, y, z] = pose.head.p;
      // The smoothed head lives on the avatar; the main camera copies it unless the game places that camera itself.
      head.position.lerp(world.set(x, y, z), seen ? k : 1); head.quaternion.slerp(target.set(...pose.head.q), seen ? k : 1); seen = true;
      if (!options.view) { camera.position.copy(head.position); camera.quaternion.copy(head.quaternion); }
      body.position.set(head.position.x, Math.max(.35, head.position.y - .52), head.position.z);
      hands.forEach((mesh, index) => { const side = index ? 'right' : 'left', at = pose.palms?.[side] ?? pose.hands?.[side]; mesh.visible = !!at; if (at) { mesh.position.set(...at); mesh.scale.setScalar(pose.open?.[side] ? 1.5 : 1); } });
      beam.position.set(...pose.ray.o); beam.quaternion.setFromUnitVectors(FORWARD, aim.set(...pose.ray.d)); beam.scale.z = pose.select ? 3 : 1.2; glow.opacity = pose.select ? .95 : .45;
    },
  };
  mountThreeScene(canvas, {
    signal: scope.signal, scene: options.scene, camera, quality: options.quality, configure: options.configure,
    resize(aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); },
    frame(nowMs, dtSeconds) {
      options.frame(nowMs, dtSeconds); frames++;
      if (!mirror.inset && !options.view) return;
      rig.updateWorldMatrix(true, true); head.getWorldPosition(world); head.getWorldDirection(aim).negate();
      const yaw = Math.atan2(-aim.x, -aim.z);
      options.view?.place(camera, world, yaw);
      if (!mirror.inset) return;
      if (place) place(outside, world, yaw);
      // Default: over the wearer's shoulder, high enough to see what they are facing.
      else { outside.position.set(0, 1.5, 2.6).applyAxisAngle(UP, yaw).add(world); outside.lookAt(aim.multiplyScalar(1.2).add(world)); }
    },
    render(renderer, scene, main) {
      renderer.getSize(size); renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y); renderer.render(scene, main);
      if (!mirror.inset) return;
      const width = size.x * rect.width, height = width / rect.aspect, x = size.x * (1 - rect.right) - width, y = size.y * rect.bottom;
      if (outside.aspect !== rect.aspect) { outside.aspect = rect.aspect; outside.updateProjectionMatrix(); }
      // Linear fog is two uniforms: pushing them out of range for this pass costs nothing and compiles nothing.
      const fog = clearFog ? scene.fog as { near?: number; far?: number } | null : null, near = fog?.near, far = fog?.far;
      if (fog && near !== undefined && far !== undefined) { fog.near = 1e5; fog.far = 1e6; }
      renderer.setScissorTest(true); renderer.setScissor(x, y, width, height); renderer.setViewport(x, y, width, height); renderer.render(scene, outside);
      if (fog && near !== undefined && far !== undefined) { fog.near = near; fog.far = far; }
      renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y);
    },
    onReady: options.onReady, onError: options.onError, onMetrics: options.onMetrics,
  });
  return mirror;
}
