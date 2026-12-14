/**
 * Cream on the wearer's visor. Pure and shared: the server owns the blobs, and the glasses run the same wipe on their own copy
 * so cream leaves under the hand without waiting for a round trip. Positions are tangents of the view angle.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { KINDS, TUNE_SPEC, VISOR, type Kind } from './model';

export type Blob = { id: number; x: number; y: number; rx: number; ry: number; /** 1 fresh … 0 gone. */ left: number; /** KINDS index of what made it. */ kind: number };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** Half sizes of the splat each kind leaves: what is wide smears wide, what is tall smears tall, a balloon is three drops, sprinkles are a scatter, the big one is everything. */
const SIZE: Record<Kind, [number, number]> = {
  pie: [.3, .28], tomato: [.19, .18], pizza: [.44, .2], baguette: [.17, .42], balloon: [.11, .12],
  bao: [.28, .26], chili: [.17, .16], plate: [.44, .2], leek: [.17, .42], prawn: [.24, .2],
  scoop: [.28, .27], cherry: [.16, .16], waffle: [.42, .22], sprinkles: [.09, .09], jelly: [.34, .3],
  can: [.1, .1], wok: [.1, .1], bell: [.1, .1], cake: [.5, .46],
};
/** New blobs for something that struck at `p` (right, up, back of the eyes, metres). `seed` spreads drops, sprinkles and the big one's dollops. */
export function splat(kind: Kind, p: Vec3, firstId: number, seed: number): Blob[] {
  // Contact is a hand's width from the eyes, where a true projection would throw every splat to the edge, and a lob always
  // arrives from above: fixed scales keep a pie in the face in the middle of the view and one that clipped an ear off to that side.
  const [rx, ry] = SIZE[kind], x = clamp(p[0] / .35, -.5, .5), y = clamp(p[1] / .7, -.32, .32), ring = (count: number, far: number, left: number) => Array.from({ length: count }, (_, i) => { const angle = seed + i * 6.283 / count; return [x + Math.cos(angle) * far, y + Math.sin(angle) * far * .75, left] as [number, number, number]; });
  const spots: [number, number, number][] = kind === 'cake' ? [[-.42, .2, 1], [.44, .22, 1], [-.38, -.24, 1], [.4, -.2, 1], [0, 0, 1]] : kind === 'balloon' ? ring(3, .24, .7) : kind === 'sprinkles' ? ring(5, .26, .8) : [[x, y, 1]];
  return spots.map(([sx, sy, left], index) => ({ id: firstId + index, x: Math.round(sx * 1000) / 1000, y: Math.round(sy * 1000) / 1000, rx, ry, left, kind: KINDS.indexOf(kind) }));
}
/** A palm in the head's own axes (right, up, back), or null where a hand is too near, too far or behind: where on the visor it is. */
export function palmOnVisor(palm: Vec3, far = TUNE_SPEC.wipeFar.def / 100): [number, number] | null {
  const depth = -palm[2]; return depth >= VISOR.near && depth <= far ? [palm[0] / depth, palm[1] / depth] : null;
}
/**
 * One hand's wipe over `seconds`: `from` and `to` are the palm in the head's axes at the start and end. Returns 0 when the
 * hand is not wiping, 1 when it is fanning in front of the face (which puts out a chili), 2 when it took cream with it.
 */
export function wipe(blobs: Blob[], from: Vec3 | null, to: Vec3, seconds: number, far = TUNE_SPEC.wipeFar.def / 100, speed: number = TUNE_SPEC.wipeSpeed.def): 0 | 1 | 2 {
  const at = palmOnVisor(to, far); if (!at || !from || seconds <= 0 || Math.hypot(to[0] - from[0], to[1] - from[1]) / seconds < speed) return 0;
  let wiped: 1 | 2 = 1;
  for (const blob of blobs) if (((at[0] - blob.x) / (blob.rx + VISOR.reach)) ** 2 + ((at[1] - blob.y) / (blob.ry + VISOR.reach)) ** 2 < 1) { blob.left -= Math.min(seconds, .1) / VISOR.rub; wiped = 2; }
  return wiped;
}
/** Cream left alone slides off in `over` seconds, so a wearer whose hands are not tracked is never blind for long. Drops what is gone. */
export function drip(blobs: Blob[], seconds: number, over: number = TUNE_SPEC.drip.def) {
  for (const blob of blobs) blob.left -= seconds / Math.min(over, TUNE_SPEC.drip.max);
  for (let i = blobs.length - 1; i >= 0; i--) if (blobs[i].left <= 0) blobs.splice(i, 1);
  while (blobs.length > VISOR.max) blobs.shift();
}
/**
 * How many times faster than its tuned time cream slides off: faster the more of the view is under it (twice as fast at half
 * covered, six times with everything covered), and two and a half times again for a wearer whose hands have not been seen
 * all turn and so cannot wipe. Nobody is blind for long, even under constant fire.
 */
export const dripRate = (covered: number, handsSeen: boolean) => (1 + 8 * Math.max(0, covered - .35)) * (handsSeen ? 1 : 2.5);
/** How much of the middle of the view is covered, 0–1: a rough number for the HUD and the tests. */
export const coverage = (blobs: readonly Blob[]) => Math.min(1, blobs.reduce((sum, blob) => sum + Math.PI * blob.rx * blob.ry * Math.min(1, blob.left * 2), 0) / (Math.PI * .6 * .42));
export const packBlobs = (blobs: readonly Blob[]) => blobs.flatMap(blob => [blob.id, Math.round(blob.x * 1000), Math.round(blob.y * 1000), Math.round(blob.rx * 1000), Math.round(blob.ry * 1000), Math.max(1, Math.round(blob.left * 100)), blob.kind]);
export function unpackBlobs(packed: readonly number[]): Blob[] { const blobs: Blob[] = []; for (let i = 0; i + 6 < packed.length; i += 7) blobs.push({ id: packed[i], x: packed[i + 1] / 1000, y: packed[i + 2] / 1000, rx: packed[i + 3] / 1000, ry: packed[i + 4] / 1000, left: packed[i + 5] / 100, kind: packed[i + 6] }); return blobs; }
/**
 * Nothing arrives unannounced: where on the edge of a view to point at something at `at` (the head's axes: right, up, back),
 * or null while it is in view. `tanX` and `tanY` are the tangents of half the field of view; `inset` is how far out from the
 * middle the arrow sits (tuned: a narrow display wants it further in). `x`, `y` are tangents too.
 */
export function edgeCue(at: ArrayLike<number>, tanX: number, tanY: number, inset: number = TUNE_SPEC.arrow.def / 100): { x: number; y: number; turn: number } | null {
  const depth = -at[2], ahead = depth > .05, x = ahead ? at[0] / depth : at[0] * 1e3, y = ahead ? at[1] / depth : at[1] * 1e3;
  if (ahead && Math.abs(x) < tanX * .94 && Math.abs(y) < tanY * .94) return null;
  // Slide it to the edge of the view along the line from the middle to the thing.
  const k = Math.min(tanX * inset / (Math.abs(x) || 1e-6), tanY * (inset - .02) / (Math.abs(y) || 1e-6));
  return { x: x * k, y: y * k, turn: Math.atan2(y, x) };
}
