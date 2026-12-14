/**
 * One input abstraction for every way the wearer's seat is played. A game reads an `XrInput` each frame and never asks
 * which device produced it: head pose, a pointing ray, one select, and fingertips when the device tracks hands.
 * Hands are the only real input on the target glasses: `select` is a pinch, the ray comes from the pinching hand, and
 * head gaze is the fallback when no hand ray exists. Controllers are not required; one that appears works as a select.
 */
import { add, forward, scale, type Quat, type Vec3, type XrMode } from './pose';

export type XrHand = {
  /** Index fingertip. */
  tip: Vec3;
  /** Midpoint of thumb tip and index tip: where a pinch "holds" something, and where air-drawing ink comes from. */
  pinch: Vec3;
  /** Thumb and index are touching (from the joints, independent of the session's select). */
  pinching: boolean;
  /** Palm centre: between the wrist and the middle knuckle. */
  palm: Vec3;
  /** Fingers extended: an open hand, as for a swat or a wave. */
  open: boolean;
};
export type XrInput = {
  mode: XrMode;
  /** On a head and tracking. False while the session is hidden or the pose is lost. */
  worn: boolean;
  head: { p: Vec3; q: Quat };
  /** `hand`: a tracked hand or controller. `gaze`: head forward. `pointer`: the stand-in's mouse or finger. */
  ray: { o: Vec3; d: Vec3 };
  rayFrom: 'hand' | 'gaze' | 'pointer';
  /** Select is held. */
  select: boolean;
  /** Select went down / came up since the previous frame. */
  pressed: boolean; released: boolean;
  /** A release caused by interruption. Drop the hold without committing a release action. */
  cancelled?: boolean;
  /** Wrapping press count, as sent in the pose. */
  selects: number;
  /** The hand aiming or pressing. Use select to test whether it is held. */
  selectHand: 'left' | 'right' | null;
  hands: { left?: XrHand; right?: XrHand };
};
const PINCH_ON = .022, PINCH_OFF = .04, OPEN_ON = 1.6, OPEN_OFF = 1.35;
const vec = (p: DOMPointReadOnly): Vec3 => [p.x, p.y, p.z];
const quat = (q: DOMPointReadOnly): Quat => [q.x, q.y, q.z, q.w];
/** Gaze ray from a head pose. */
export const gazeRay = (head: { p: Vec3; q: Quat }) => ({ o: head.p, d: forward(head.q) });

/** Reads an immersive session. Create one per session; `read` once per XR frame. */
export class XrSessionInput {
  private selecting: XRInputSource | null = null;
  private pending: XRInputSource | null = null;
  private heldSource: XRInputSource | null = null;
  private preferred: XRInputSource | null = null;
  private readonly tracked = new WeakSet<XRInputSource>();
  private selects = 0;
  private was = false;
  /** Joint-pinch fallback for a browser that tracks hands but never fires `select` for them. Off after the first real event. */
  private jointSelect = true;
  private jointPinch: { hand: 'left' | 'right'; since: number } | null = null;
  // A hand that disappears mid-pinch must be seen open before the joint fallback can click again.
  private interrupted = new Set<'left' | 'right'>();
  private pinching: Record<string, boolean> = {};
  private open: Record<string, boolean> = {};
  private last: XrInput | null = null;
  private off: () => void;
  constructor(private session: XRSession, private space: XRReferenceSpace, private mode: XrMode, selects = 0) {
    this.selects = selects;
    const start = ({ inputSource }: XRInputSourceEvent) => {
      if (this.selecting || session.visibilityState !== 'visible') return;
      // selectstart and selectend can arrive between two frames. Latch the source, including its ray, for one read.
      if (!(this.was && this.jointPinch?.hand === inputSource.handedness)) this.pending = inputSource;
      if (inputSource.hand) this.jointSelect = false;
      this.jointPinch = null; this.selecting = inputSource;
    };
    const end = (event: XRInputSourceEvent) => { if (this.selecting === event.inputSource) this.selecting = null; };
    const sources = () => {
      const active = this.selecting ?? this.heldSource;
      if (active && ![...session.inputSources].includes(active)) this.cancel();
    };
    const visibility = () => { if (session.visibilityState !== 'visible') this.cancel(); };
    session.addEventListener('selectstart', start); session.addEventListener('selectend', end);
    session.addEventListener('inputsourceschange', sources); session.addEventListener('visibilitychange', visibility);
    this.off = () => {
      session.removeEventListener('selectstart', start); session.removeEventListener('selectend', end);
      session.removeEventListener('inputsourceschange', sources); session.removeEventListener('visibilitychange', visibility);
    };
  }
  private cancel() {
    if (this.was && this.jointPinch) this.interrupted.add(this.jointPinch.hand);
    this.selecting = this.pending = this.heldSource = this.preferred = this.jointPinch = null;
    this.pinching = {}; this.open = {};
  }
  private rayPose(frame: XRFrame, source: XRInputSource) {
    if (source.targetRayMode === 'gaze') return null;
    try { return frame.getPose(source.targetRaySpace, this.space); } catch { return null; }
  }
  dispose() { this.off(); }
  read(frame: XRFrame, nowMs: number, visible: boolean): XrInput | null {
    const viewer = frame.getViewerPose(this.space);
    if (!viewer || !visible) {
      this.cancel();
      const released = this.was; this.was = false;
      return this.last ? { ...this.last, hands: {}, worn: false, pressed: false, released, cancelled: released, select: false, selectHand: null } : null;
    }
    const head = { p: vec(viewer.transform.position), q: quat(viewer.transform.orientation) }, hands: XrInput['hands'] = {};
    const active = this.selecting ?? this.pending;
    let pointer: XRInputSource | null = active, lostThumb = false;
    for (const source of this.session.inputSources) {
      const side = source.handedness === 'left' || source.handedness === 'right' ? source.handedness : null;
      if (!source.hand || !side) continue;
      try {
        const tip = source.hand.get('index-finger-tip'), thumb = source.hand.get('thumb-tip');
        const a = tip && frame.getJointPose?.(tip, this.space), b = thumb && frame.getJointPose?.(thumb, this.space);
        if (!a) continue;
        if (!b && this.jointPinch?.hand === side) lostThumb = true;
        this.tracked.add(source);
        const at = vec(a.transform.position), gap = b ? Math.hypot(at[0] - b.transform.position.x, at[1] - b.transform.position.y, at[2] - b.transform.position.z) : Infinity;
        if (b && gap >= PINCH_OFF) this.interrupted.delete(side);
        const pinching = this.pinching[side] = !(this.jointSelect && this.interrupted.has(side)) && gap < (this.pinching[side] ? PINCH_OFF : PINCH_ON);
        // Palm and openness from the wrist, the middle knuckle and three fingertips; a hand without them counts as open unless it pinches.
        const joint = (name: XRHandJoint) => { const space = source.hand!.get(name), pose = space && frame.getJointPose?.(space, this.space); return pose ? vec(pose.transform.position) : null; };
        const wrist = joint('wrist'), knuckle = joint('middle-finger-phalanx-proximal'), tips = (['middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'] as const).map(joint);
        const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        let open = !pinching;
        if (wrist && knuckle && tips.every(Boolean)) { const reach = tips.reduce((sum, tipAt) => sum + far(tipAt!, wrist), 0) / 3 / Math.max(.01, far(knuckle, wrist)); open = this.open[side] = reach > (this.open[side] ? OPEN_OFF : OPEN_ON); }
        hands[side] = { tip: at, pinch: b ? scale(add(at, vec(b.transform.position)), .5) : at, pinching, palm: wrist && knuckle ? scale(add(wrist, knuckle), .5) : at, open };
      } catch { /* A hand without joint poses this frame is simply absent. */ }
    }
    let select = !!active, selectHand = active?.hand && (active.handedness === 'left' || active.handedness === 'right') ? active.handedness : null;
    if (this.jointSelect && !active) {
      const held = this.jointPinch?.hand;
      if (held && this.was && (lostThumb || !hands[held])) this.interrupted.add(held);
      const side = held && hands[held]?.pinching ? held : hands.right?.pinching ? 'right' : hands.left?.pinching ? 'left' : null;
      if (!side) this.jointPinch = null;
      else if (this.jointPinch?.hand !== side) this.jointPinch = { hand: side, since: nowMs };
      // Wait a moment for the session's own select, so one pinch is never counted twice.
      if (side) for (const source of this.session.inputSources) if (source.hand && source.handedness === side) { pointer = source; break; }
      if (this.jointPinch && nowMs - this.jointPinch.since >= 120) { select = true; selectHand = this.jointPinch.hand; }
    }
    // Keep the initiating ray through release. While idle, prefer the last pinching hand, then any usable ray.
    if (!select && this.was) pointer = this.heldSource;
    let aim = pointer && this.rayPose(frame, pointer);
    if (!pointer && !this.was) {
      let priority = 0;
      for (const source of this.session.inputSources) {
        const rank = source === this.preferred ? 3 : source.handedness === 'right' ? 2 : 1;
        if (rank <= priority || source.targetRayMode !== 'tracked-pointer') continue;
        const pose = this.rayPose(frame, source);
        if (pose) { pointer = source; aim = pose; priority = rank; }
      }
    }
    if (pointer && aim) {
      this.tracked.add(pointer);
      // A quick pinch can be released before its first network update. Keep the ray and its hand together.
      const side = pointer.handedness;
      if (!select && pointer.hand && (side === 'left' || side === 'right') && hands[side]) selectHand = side;
    }
    // A native select can outlive hand tracking. A source that never supplied poses still works with gaze.
    if (active && active.targetRayMode !== 'gaze' && !aim && !(selectHand && hands[selectHand]) && this.tracked.has(active)) {
      this.cancel(); select = false; selectHand = pointer = null;
    }
    const pressed = !!this.pending || select && !this.was;
    if (pressed) this.selects = this.selects + 1 & 255;
    this.pending = null;
    const released = !select && this.was;
    this.heldSource = select ? pointer : null;
    if (select) this.preferred = pointer;
    let ray = gazeRay(head), rayFrom: XrInput['rayFrom'] = 'gaze';
    if (aim) { ray = { o: vec(aim.transform.position), d: forward(quat(aim.transform.orientation)) }; rayFrom = 'hand'; }
    const cancelled = released && (!pointer || lostThumb || !aim && this.last?.rayFrom === 'hand' ||
      this.jointSelect && this.last?.selectHand && !hands[this.last.selectHand]);
    const input: XrInput = { mode: this.mode, worn: visible, head, ray, rayFrom, select, pressed, released, cancelled: !!cancelled, selects: this.selects, selectHand, hands };
    this.was = select; return this.last = input;
  }
}
