/** Where the pen is and whether it is down. Pure, so tests cover every way of drawing. Vectors are `[x, y, z]` in metres. */
type V = readonly [number, number, number];
type Side = 'left' | 'right';
export type PenInput = { head: { p: V }; ray: { o: V; d: V }; selectHand: Side | null; hands: { left?: { pinch: V }; right?: { pinch: V } } };
/** Radius of the invisible canvas for ray drawing: just past arm's length, so a hand ray always starts inside it. */
export const CANVAS_REACH = .8;
/** The hand a new stroke belongs to: the hand aiming or pinching, else right, else left; null when no hand is tracked and the ray draws. */
export const penHand = (input: PenInput): Side | null => input.selectHand && input.hands[input.selectHand] ? input.selectHand : input.hands.right ? 'right' : input.hands.left ? 'left' : null;
/**
 * The pinch point of a tracked hand. With no tracked hand, the point where the pointing ray leaves a sphere of `reach`
 * around the head: a curved canvas at arm's length that also works for head gaze. A stroke that began with a hand passes
 * that hand as `only`: if tracking has lost it the answer is null, and the line waits instead of leaping to the gaze ray.
 */
export function penPoint(input: PenInput, reach?: number): [number, number, number];
export function penPoint(input: PenInput, reach: number, only: Side | null): [number, number, number] | null;
export function penPoint(input: PenInput, reach = CANVAS_REACH, only?: Side | null): [number, number, number] | null {
  const hand = only ? input.hands[only] : input.hands[penHand(input) ?? 'right'];
  if (hand) return [hand.pinch[0], hand.pinch[1], hand.pinch[2]];
  if (only) return null;
  const { o, d } = input.ray, c = input.head.p, x = o[0] - c[0], y = o[1] - c[1], z = o[2] - c[2];
  const along = x * d[0] + y * d[1] + z * d[2], inside = reach * reach - (x * x + y * y + z * z);
  // A ray that starts outside the canvas (an arm at full stretch) draws a hand's width ahead of itself instead.
  const t = inside > 0 ? -along + Math.sqrt(along * along + inside) : .1;
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}
/** Steadies a jittery fingertip: a low-pass with a `tau`-second time constant that snaps on its first sample. */
export class PenFilter {
  private at: [number, number, number] | null = null;
  next(raw: V, dtSeconds: number, tau = .035): [number, number, number] {
    if (!this.at || tau <= 0) return this.at = [raw[0], raw[1], raw[2]];
    const k = 1 - Math.exp(-Math.max(0, dtSeconds) / tau);
    for (let a = 0; a < 3; a++) this.at[a] += (raw[a] - this.at[a]) * k;
    return this.at;
  }
  reset() { this.at = null; }
}
/**
 * A pinch that survives tracking hiccups. On real hand tracking the pinch flickers off for a frame or two, and a hand that
 * leaves the cameras' view takes its pinch with it; neither should end the line. Each frame `step` says what the pen does:
 *   down  a new stroke begins                    hold  the stroke goes on: keep this frame's point
 *   wait  the pinch dropped but may come back: keep the stroke open and set this frame's point aside
 *   up    it did not come back: the stroke ended where it dropped       idle  nothing
 * `tracked` is false while the drawing hand is out of sight; it is then given `lostMs` to return instead of `releaseMs`.
 */
export type PenPhase = 'idle' | 'down' | 'hold' | 'wait' | 'up';
export class PinchLatch {
  private on = false; private droppedAt = -1;
  step(pinch: boolean, tracked: boolean, nowMs: number, releaseMs: number, lostMs: number): PenPhase {
    if (pinch && tracked) { const began = !this.on; this.on = true; this.droppedAt = -1; return began ? 'down' : 'hold'; }
    if (!this.on) return 'idle';
    if (this.droppedAt < 0) this.droppedAt = nowMs;
    if (nowMs - this.droppedAt < (tracked ? releaseMs : lostMs)) return 'wait';
    this.reset(); return 'up';
  }
  reset() { this.on = false; this.droppedAt = -1; }
}
/** A hand cannot move this fast: the sample is a tracking glitch (or the other hand), and drawing through it would leave a spike. */
export const tooFast = (from: V, to: V, dtSeconds: number, metresPerSecond: number) => Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) > metresPerSecond * Math.max(dtSeconds, 1 / 120);
