/** Where the pen is. Pure, so tests cover both ways of drawing. Vectors are `[x, y, z]` in metres. */
type V = readonly [number, number, number];
export type PenInput = { head: { p: V }; ray: { o: V; d: V }; selectHand: 'left' | 'right' | null; hands: { left?: { pinch: V }; right?: { pinch: V } } };
/** Radius of the invisible canvas for ray drawing: just past arm's length, so a hand ray always starts inside it. */
export const CANVAS_REACH = .8;
/**
 * The pinch point of a tracked hand (the pinching one, else right, else left). With no tracked hand, the point where the
 * pointing ray leaves a sphere of `reach` around the head: a curved canvas at arm's length that also works for head gaze.
 */
export function penPoint(input: PenInput, reach = CANVAS_REACH): [number, number, number] {
  const hand = (input.selectHand && input.hands[input.selectHand]) ?? input.hands.right ?? input.hands.left;
  if (hand) return [hand.pinch[0], hand.pinch[1], hand.pinch[2]];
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
    if (!this.at) return this.at = [raw[0], raw[1], raw[2]];
    const k = 1 - Math.exp(-Math.max(0, dtSeconds) / tau);
    for (let a = 0; a < 3; a++) this.at[a] += (raw[a] - this.at[a]) * k;
    return this.at;
  }
  reset() { this.at = null; }
}
