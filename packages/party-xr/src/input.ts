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
  /** Wrapping press count, as sent in the pose. */
  selects: number;
  /** The tracked hand doing the select, if it is a hand. */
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
  private selects = 0;
  private was = false;
  /** Joint-pinch fallback for a browser that tracks hands but never fires `select` for them. Off after the first real event. */
  private jointSelect = true;
  private jointPinch: { hand: 'left' | 'right'; since: number } | null = null;
  private pinching: Record<string, boolean> = {};
  private open: Record<string, boolean> = {};
  private last: XrInput | null = null;
  private off: () => void;
  constructor(private session: XRSession, private space: XRReferenceSpace, private mode: XrMode) {
    const start = (event: XRInputSourceEvent) => { this.jointSelect = false; this.jointPinch = null; if (!this.selecting) { this.selecting = event.inputSource; this.selects = this.selects + 1 & 255; } };
    const end = (event: XRInputSourceEvent) => { if (this.selecting === event.inputSource) this.selecting = null; };
    const sources = () => { if (this.selecting && ![...session.inputSources].includes(this.selecting)) this.selecting = null; };
    session.addEventListener('selectstart', start); session.addEventListener('selectend', end); session.addEventListener('inputsourceschange', sources);
    this.off = () => { session.removeEventListener('selectstart', start); session.removeEventListener('selectend', end); session.removeEventListener('inputsourceschange', sources); };
  }
  dispose() { this.off(); }
  read(frame: XRFrame, nowMs: number, visible: boolean): XrInput | null {
    const viewer = frame.getViewerPose(this.space);
    if (!viewer) return this.last ? { ...this.last, worn: false, pressed: false, released: this.last.select, select: false } : null;
    const head = { p: vec(viewer.transform.position), q: quat(viewer.transform.orientation) }, hands: XrInput['hands'] = {};
    let pointer: XRInputSource | null = this.selecting;
    for (const source of this.session.inputSources) {
      const side = source.handedness === 'left' || source.handedness === 'right' ? source.handedness : null;
      // Prefer the right hand's ray while nothing is pinching.
      if (!this.selecting && source.targetRayMode === 'tracked-pointer' && (!pointer || side === 'right')) pointer = source;
      if (!source.hand || !side) continue;
      try {
        const tip = source.hand.get('index-finger-tip'), thumb = source.hand.get('thumb-tip');
        const a = tip && frame.getJointPose?.(tip, this.space), b = thumb && frame.getJointPose?.(thumb, this.space);
        if (!a) continue;
        const at = vec(a.transform.position), gap = b ? Math.hypot(at[0] - b.transform.position.x, at[1] - b.transform.position.y, at[2] - b.transform.position.z) : Infinity;
        const pinching = this.pinching[side] = gap < (this.pinching[side] ? PINCH_OFF : PINCH_ON);
        // Palm and openness from the wrist, the middle knuckle and three fingertips; a hand without them counts as open unless it pinches.
        const joint = (name: XRHandJoint) => { const space = source.hand!.get(name), pose = space && frame.getJointPose?.(space, this.space); return pose ? vec(pose.transform.position) : null; };
        const wrist = joint('wrist'), knuckle = joint('middle-finger-phalanx-proximal'), tips = (['middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'] as const).map(joint);
        const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        let open = !pinching;
        if (wrist && knuckle && tips.every(Boolean)) { const reach = tips.reduce((sum, tipAt) => sum + far(tipAt!, wrist), 0) / 3 / Math.max(.01, far(knuckle, wrist)); open = this.open[side] = reach > (this.open[side] ? OPEN_OFF : OPEN_ON); }
        hands[side] = { tip: at, pinch: b ? scale(add(at, vec(b.transform.position)), .5) : at, pinching, palm: wrist && knuckle ? scale(add(wrist, knuckle), .5) : at, open };
      } catch { /* A hand without joint poses this frame is simply absent. */ }
    }
    let select = !!this.selecting, selectHand = this.selecting?.hand && (this.selecting.handedness === 'left' || this.selecting.handedness === 'right') ? this.selecting.handedness : null;
    if (this.jointSelect && !this.selecting) {
      const side = hands.right?.pinching ? 'right' : hands.left?.pinching ? 'left' : null;
      if (!side) this.jointPinch = null;
      else if (this.jointPinch?.hand !== side) this.jointPinch = { hand: side, since: nowMs };
      // Wait a moment for the session's own select, so one pinch is never counted twice.
      if (this.jointPinch && nowMs - this.jointPinch.since >= 120) { if (!this.was) this.selects = this.selects + 1 & 255; select = true; selectHand = this.jointPinch.hand; }
    }
    let ray = gazeRay(head), rayFrom: XrInput['rayFrom'] = 'gaze';
    const aim = pointer && pointer.targetRayMode !== 'gaze' ? frame.getPose(pointer.targetRaySpace, this.space) : null;
    if (aim) { ray = { o: vec(aim.transform.position), d: forward(quat(aim.transform.orientation)) }; rayFrom = 'hand'; }
    const input: XrInput = { mode: this.mode, worn: visible, head, ray, rayFrom, select, pressed: select && !this.was, released: !select && this.was, selects: this.selects, selectHand, hands };
    this.was = select; return this.last = input;
  }
}
