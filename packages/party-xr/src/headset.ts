/**
 * The wearer's side: one mount that draws a three.js scene for the headset seat and feeds the game the same `XrInput`
 * whether the device is in an immersive session or standing in on an ordinary screen. It also packs the pose the TV mirrors.
 */
import { Group, Matrix4, PerspectiveCamera, Quaternion, Vector3, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { ResourceScope } from '../../party-runtime/src/resources';
import { xrQuality } from './quality';
import { mountThreeScene, type Quality, type SceneMetrics } from '../../party-3d/src/index';
import { HeadMotion } from './flinch';
import { XrSessionInput, type XrHand, type XrInput } from './input';
import { XR_LAYERS, setLayer } from './layers';
import { forward, packPose, yawOf, type Quat, type Vec3, type XrPose } from './pose';
import { XrLink, type XrLinkState, type XrStartOptions, type XrSupport } from './session';
import { StandInInput, type StandInApi } from './standin';
import { XrHud, XrUi, type XrBlend, type XrButton } from './ui';

export type XrView = {
  nowMs: number; dtSeconds: number;
  /** Input in world space: the rig's transform is applied to head, ray and hands. Use this for aiming and hit tests. */
  input: XrInput;
  /** The same input in the rig's own space (the session's floor-level tracking space). */
  local: XrInput;
  /** An immersive session is drawing. False for the 2D preview and the stand-in. */
  presenting: boolean;
  /** First tracked frame on entering, after a visibility or reference-space reset, or after a prolonged tracking loss. */
  resumed: boolean;
  blend: XrBlend;
  /** See-through session: the real room is visible and the backdrop layer is hidden. */
  passthrough: boolean;
  /** The in-world button under the ray, and whether it consumed this frame's press. */
  hover: XrButton | null; uiUsed: boolean;
  /** The session's frame, for a game that reads hit tests or anchors itself. */
  xrFrame: XRFrame | null;
};
export type XrHeadsetState = {
  link: XrLinkState; support: XrSupport;
  /** The session a tap on Enter would open, or null. */
  enters: 'vr' | 'ar' | null;
  /** This screen is playing the wearer's seat without a session and counts as worn. */
  standIn: boolean;
};
export type XrHeadsetOptions = {
  signal: AbortSignal; scene: Scene; quality?: Quality;
  session: XrStartOptions;
  /** The seat chose "stand-in" in the lobby: never offer a session, and count the open page as worn. */
  standIn: boolean;
  /** Vertical field of view of the 2D preview and stand-in, in degrees (a session uses the device's own). Default 70. */
  fov?: number; near?: number; far?: number;
  /** The pose is sent relative to this object. Default: the rig (VR, the game moves the rig). An AR game passes its stage. */
  frameOf?: Object3D;
  /** Every frame, before drawing. Move the rig, update the scene, place the cursor with `headset.ui.point`. */
  frame(view: XrView): void;
  /**
   * After placement, send the pose and update any local hands. A release outside the frame loop has no view.
   * `sampledAtMs` is when the pose was read, on
   * `clock` (pass `props.serverNowMs` to get server time, for `PoseHistory`); without a clock it is the frame time.
   */
  onPose(packed: number[], pose: XrPose, sampledAtMs: number, view?: XrView): void;
  clock?(): number;
  configure?(renderer: WebGLRenderer): void;
  onReady(): void; onError(error: unknown): void; onMetrics?(metrics: SceneMetrics): void;
};
export type XrHeadset = {
  /** The wearer's origin on the floor. The camera is its child: moving the rig moves the wearer (teleport). */
  readonly rig: Group;
  readonly camera: PerspectiveCamera;
  readonly ui: XrUi; readonly hud: XrHud;
  readonly link: XrLink;
  /** The stand-in's controls, for a game that wants a starting view (an AR table game: `standIn.look(0, -.5)`). No effect inside a session. */
  readonly standIn: StandInApi;
  /** From a click or tap on the 2D page. */
  enter(): Promise<boolean>;
  exit(): void;
  /** After the game moved the rig: the HUD jumps with it and the jolt meter forgets the move. */
  teleported(): void;
  /**
   * Set false while the wearer is not ready to play although the glasses are on (an AR game: still choosing where the stage
   * goes). The outgoing pose then says `worn: false`, so the turn director keeps waiting. Default true.
   */
  ready: boolean;
  subscribe(listener: () => void): () => void;
  getState(): XrHeadsetState;
};

const point = new Vector3(), turn = new Quaternion(), spin = new Quaternion(), inverse = new Matrix4(), rotation = new Matrix4();
/** Convert the current frame to a model's coordinates before judging a press. Uniform scale affects positions only. */
export function inputInFrame(input: XrInput, model: Object3D): XrInput {
  model.updateWorldMatrix(true, false);
  return transform(input, inverse.copy(model.matrixWorld).invert());
}
function transform(input: XrInput, matrix: Matrix4): XrInput {
  const at = (p: Vec3): Vec3 => { point.set(p[0], p[1], p[2]).applyMatrix4(matrix); return [point.x, point.y, point.z]; };
  const along = (d: Vec3): Vec3 => { point.set(d[0], d[1], d[2]).transformDirection(matrix); return [point.x, point.y, point.z]; };
  const hand = (value?: XrHand) => value && { ...value, tip: at(value.tip), pinch: at(value.pinch), palm: at(value.palm) };
  turn.setFromRotationMatrix(rotation.extractRotation(matrix)).multiply(spin.set(input.head.q[0], input.head.q[1], input.head.q[2], input.head.q[3]));
  const left = hand(input.hands.left), right = hand(input.hands.right);
  return { ...input, head: { p: at(input.head.p), q: [turn.x, turn.y, turn.z, turn.w] as Quat }, ray: { o: at(input.ray.o), d: along(input.ray.d) }, hands: { ...(left ? { left } : {}), ...(right ? { right } : {}) } };
}

declare global { interface Window { /** Read-only peek for QA scripts: the wearer's latest state, input and outgoing pose. */ __partyXrHeadset?: { readonly state: XrHeadsetState; /** World space. */ readonly input: XrInput | null; /** The rig's tracking space: what the device reported. */ readonly local: XrInput | null; readonly pose: XrPose | null; readonly frames: number } } }
export function mountXrHeadset(canvas: HTMLCanvasElement, options: XrHeadsetOptions): XrHeadset {
  const scope = new ResourceScope(options.signal), listeners = new Set<() => void>();
  const rig = new Group(), camera = new PerspectiveCamera(options.fov ?? 70, 1, options.near ?? .05, options.far ?? 80), ui = new XrUi(scope), hud = new XrHud(), motion = new HeadMotion(), standIn = new StandInInput(canvas, scope);
  rig.add(camera); options.scene.add(rig, ui.root); ui.setLayer(XR_LAYERS.wearer); ui.root.add(hud.group); setLayer(camera, 'wearer', true); setLayer(camera, 'backdrop', true);
  scope.defer(() => { rig.removeFromParent(); ui.root.removeFromParent(); reader?.dispose(); listeners.clear(); });
  // Filled in at the end; `frame` only runs after that.
  const handle = { ready: true } as XrHeadset, quality = options.quality ?? xrQuality();
  const sessionOptions = quality === 'low'
    ? { ...options.session, framebufferScale: Math.min(.72, options.session.framebufferScale ?? .85) }
    : options.session;
  let space: XRReferenceSpace | null = null, resume = true, lastWorn = 0;
  const reset = () => { resume = true; };
  scope.defer(() => space?.removeEventListener('reset', reset));
  let renderer: WebGLRenderer | null = null, link!: XrLink, reader: XrSessionInput | null = null, readerSession: XRSession | null = null, snap = true, state: XrHeadsetState, seen: XrInput | null = null, seenLocal: XrInput | null = null, sentPose: XrPose | null = null, frames = 0;
  const peek = { get state() { return state; }, get input() { return seen; }, get local() { return seenLocal; }, get pose() { return sentPose; }, get frames() { return frames; } };
  window.__partyXrHeadset = peek; scope.defer(() => { if (window.__partyXrHeadset === peek) delete window.__partyXrHeadset; });
  const compute = (): XrHeadsetState => ({ link: link.state, support: link.support, enters: options.standIn ? null : link.mode, standIn: options.standIn || link.checked && link.state.status === 'idle' && !link.mode });
  const notify = () => {
    // Hidden sessions can stop requesting frames altogether. Replace the held pose before its last press is resent.
    if (state?.link.visible && !link.state.visible && sentPose) {
      reset();
      sentPose = { worn: false, mode: sentPose.mode, head: sentPose.head, ray: sentPose.ray, select: false, selects: sentPose.selects, jolt: { turn: 0, move: 0 } };
      options.onPose(packPose(sentPose), sentPose, options.clock?.() ?? performance.now());
      motion.reset();
    }
    state = compute(); for (const listener of listeners) listener();
  };
  mountThreeScene(canvas, {
    signal: scope.signal, scene: options.scene, camera, quality,
    minFrameIntervalMs: () => !state.standIn && state.link.status === 'idle' ? 100 : 0,
    configure(created) { renderer = created; link = new XrLink(created, sessionOptions, scope.signal); link.subscribe(notify); options.configure?.(created); },
    resize(aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); },
    frame(nowMs, dtSeconds) {
      const session = renderer!.xr.isPresenting ? link.session : null, xrFrame = session ? renderer!.xr.getFrame() as XRFrame | null : null;
      if (session !== readerSession || space !== link.space) {
        space?.removeEventListener('reset', reset);
        space = link.space;
        space?.addEventListener('reset', reset);
        reader?.dispose();
        reader = session && space ? new XrSessionInput(session, space, link.state.mode ?? 'vr', sentPose?.selects) : null;
        readerSession = session;
        reset();
      }
      let local: XrInput | null; const sampledAt = options.clock ? options.clock() : nowMs;
      if (reader && xrFrame) local = reader.read(xrFrame, nowMs, link.state.visible);
      else {
        // The 2D page: a stand-in plays from here; a real headset only previews until its wearer enters.
        local = standIn.read(dtSeconds, camera.fov, camera.aspect); camera.position.set(...local.head.p); camera.quaternion.set(...local.head.q);
        if (!state.standIn) local = { ...local, worn: false, pressed: false, select: false, selectHand: null, selects: sentPose?.selects ?? 0, hands: {} };
      }
      if (!local) return;
      // A missed tracking sample releases a grip without making the playfield chase a moving head.
      if (local.worn) lastWorn = nowMs;
      else if (!reader || nowMs - lastWorn >= 650) reset();
      const resumed = resume && local.worn;
      if (resumed) { resume = false; snap = true; motion.reset(); }
      const presenting = !!reader, blend: XrBlend = presenting ? link.state.blend : 'opaque', passthrough = presenting && blend !== 'opaque';
      rig.updateWorldMatrix(true, false);
      const input = transform(local, rig.matrixWorld);
      ui.setBlend(blend); setLayer(camera, 'backdrop', !passthrough);
      const { hover, used } = ui.update(input.ray, input.pressed, input.rayFrom === 'hand');
      hud.update(input.head.p, yawOf(input.head.q), dtSeconds, snap, Math.asin(Math.max(-1, Math.min(1, forward(input.head.q)[1])))); snap = false;
      const view: XrView = { nowMs, dtSeconds, input, local, presenting, resumed, blend, passthrough, hover, uiUsed: used, xrFrame };
      options.frame(view);
      // The game may have moved the rig or its stage in `frame`: express the pose in the mirror frame as it is now.
      rig.updateWorldMatrix(true, false);
      const frameOf = options.frameOf ?? rig; let sent = local;
      if (frameOf !== rig) { frameOf.updateWorldMatrix(true, false); sent = transform(local, inverse.copy(frameOf.matrixWorld).invert().multiply(rig.matrixWorld)); }
      const jolt = motion.sample(nowMs, local.head.p, local.head.q), { left, right } = sent.hands;
      const sides = <T,>(pick: (hand: XrHand) => T) => ({ ...(left ? { left: pick(left) } : {}), ...(right ? { right: pick(right) } : {}) });
      const pose: XrPose = { worn: local.worn && handle.ready, mode: local.mode, head: sent.head, ray: sent.ray, select: local.select, selects: local.selects, jolt, ...(local.selectHand ? { selectHand: local.selectHand } : {}), ...(left || right ? { hands: sides(hand => hand.tip), palms: sides(hand => hand.palm), open: sides(hand => hand.open) } : {}) };
      seen = input; seenLocal = local; sentPose = pose; frames++;
      options.onPose(packPose(pose), pose, sampledAt, view);
    },
    onReady: options.onReady, onError: options.onError, onMetrics: options.onMetrics,
  });
  // A failed renderer has already reported through onError; give callers an inert link so they need no null checks.
  link ??= new XrLink({ xr: {} } as WebGLRenderer, sessionOptions, scope.signal);
  state = compute();
  Object.assign(handle, { rig, camera, ui, hud, link, standIn: standIn.api, ready: true, enter: () => link.start(), exit: () => void link.end(), teleported: () => { snap = true; motion.reset(); }, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getState: () => state });
  return handle;
}
