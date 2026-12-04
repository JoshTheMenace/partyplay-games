/**
 * Cream on the wearer's visor. Pure and shared: the server owns the blobs, and the glasses run the same wipe on their own copy
 * so cream leaves under the hand without waiting for a round trip. Positions are tangents of the view angle.
 */
import type { Vec3 } from '../../../party-xr/src/pose';
import { VISOR, type Kind } from './model';

export type Blob = { id: number; x: number; y: number; rx: number; ry: number; /** 1 fresh … 0 gone. */ left: number };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** Half sizes of the splat each kind leaves: a pizza smears wide, a baguette tall, a balloon is three drops, the cake is everything. */
const SIZE: Record<Kind, [number, number]> = { pie: [.3, .28], tomato: [.19, .18], pizza: [.44, .2], baguette: [.17, .42], balloon: [.11, .12], can: [.1, .1], cake: [.5, .46] };
/** The kind a blob came from, read back from its size: the wire carries no more than it needs. */
export const blobKind = (blob: Pick<Blob, 'rx' | 'ry'>): Kind => (Object.keys(SIZE) as Kind[]).find(kind => Math.abs(SIZE[kind][0] - blob.rx) < 1e-6 && Math.abs(SIZE[kind][1] - blob.ry) < 1e-6) ?? 'pie';
/** New blobs for something that struck at `p` (right, up, back of the eyes, metres). `seed` spreads a balloon's drops and the cake's dollops. */
export function splat(kind: Kind, p: Vec3, firstId: number, seed: number): Blob[] {
  // Contact is a hand's width from the eyes, where a true projection would throw every splat to the edge, and a lob always
  // arrives from above: fixed scales keep a pie in the face in the middle of the view and one that clipped an ear off to that side.
  const [rx, ry] = SIZE[kind], x = clamp(p[0] / .35, -.5, .5), y = clamp(p[1] / .7, -.32, .32);
  const spots: [number, number, number][] = kind === 'cake' ? [[-.42, .2, 1], [.44, .22, 1], [-.38, -.24, 1], [.4, -.2, 1], [0, 0, 1]]
    : kind === 'balloon' ? [0, 1, 2].map(i => { const angle = seed + i * 2.1; return [x + Math.cos(angle) * .24, y + Math.sin(angle) * .18, .7] as [number, number, number]; })
    : [[x, y, 1]];
  return spots.map(([sx, sy, left], index) => ({ id: firstId + index, x: Math.round(sx * 1000) / 1000, y: Math.round(sy * 1000) / 1000, rx, ry, left }));
}
/** A palm in the head's own axes (right, up, back), or null where a hand is too near, too far or behind: where on the visor it is. */
export function palmOnVisor(palm: Vec3): [number, number] | null {
  const depth = -palm[2]; return depth >= VISOR.near && depth <= VISOR.far ? [palm[0] / depth, palm[1] / depth] : null;
}
/** One hand's wipe over `seconds`: `from` and `to` are the palm in the head's axes at the start and end. Returns true if anything was wiped. */
export function wipe(blobs: Blob[], from: Vec3 | null, to: Vec3, seconds: number): boolean {
  const at = palmOnVisor(to); if (!at || !from || seconds <= 0 || Math.hypot(to[0] - from[0], to[1] - from[1]) / seconds < VISOR.speed) return false;
  let wiped = false;
  for (const blob of blobs) if (((at[0] - blob.x) / (blob.rx + VISOR.reach)) ** 2 + ((at[1] - blob.y) / (blob.ry + VISOR.reach)) ** 2 < 1) { blob.left -= Math.min(seconds, .1) / VISOR.rub; wiped = true; }
  return wiped;
}
/** Cream left alone slides off slowly, so a wearer whose hands are not tracked is never blind for long. Drops what is gone. */
export function drip(blobs: Blob[], seconds: number) {
  for (const blob of blobs) blob.left -= seconds / VISOR.drip;
  for (let i = blobs.length - 1; i >= 0; i--) if (blobs[i].left <= 0) blobs.splice(i, 1);
  while (blobs.length > VISOR.max) blobs.shift();
}
/** How much of the middle of the view is covered, 0–1: a rough number for the HUD and the tests. */
export const coverage = (blobs: readonly Blob[]) => Math.min(1, blobs.reduce((sum, blob) => sum + Math.PI * blob.rx * blob.ry * Math.min(1, blob.left * 2), 0) / (Math.PI * .6 * .42));
export const packBlobs = (blobs: readonly Blob[]) => blobs.flatMap(blob => [blob.id, Math.round(blob.x * 1000), Math.round(blob.y * 1000), Math.round(blob.rx * 1000), Math.round(blob.ry * 1000), Math.max(1, Math.round(blob.left * 100))]);
export function unpackBlobs(packed: readonly number[]): Blob[] { const blobs: Blob[] = []; for (let i = 0; i + 5 < packed.length; i += 6) blobs.push({ id: packed[i], x: packed[i + 1] / 1000, y: packed[i + 2] / 1000, rx: packed[i + 3] / 1000, ry: packed[i + 4] / 1000, left: packed[i + 5] / 100 }); return blobs; }
/**
 * Nothing arrives unannounced: where on the edge of a view to point at something at `at` (the head's axes: right, up, back),
 * or null while it is in view. `tanX` and `tanY` are the tangents of half the field of view. `x`, `y` are tangents too.
 */
export function edgeCue(at: ArrayLike<number>, tanX: number, tanY: number): { x: number; y: number; turn: number } | null {
  const depth = -at[2], ahead = depth > .05, x = ahead ? at[0] / depth : at[0] * 1e3, y = ahead ? at[1] / depth : at[1] * 1e3;
  if (ahead && Math.abs(x) < tanX * .94 && Math.abs(y) < tanY * .94) return null;
  // Slide it to the edge of the view along the line from the middle to the thing.
  const k = Math.min(tanX * .8 / (Math.abs(x) || 1e-6), tanY * .78 / (Math.abs(y) || 1e-6));
  return { x: x * k, y: y * k, turn: Math.atan2(y, x) };
}
