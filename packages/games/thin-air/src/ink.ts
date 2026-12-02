/**
 * Ink as data. A point is three coordinates in the world frame (WebXR local-floor: metres, +Y up, −Z forward), quantised
 * to 2 mm in ±4.096 m and packed as six base64url characters. Pure: the rules, the screens and the tests share it.
 */
export const INK = {
  quantum: .002,
  /** Points of the open stroke resent with every held input and snapshot. */
  tail: 32,
  /** Caps. 2400 points pack to 14.4 KB, under half of the 32 KiB message cap. */
  strokePoints: 320, points: 2400, strokes: 120,
  /** Simplification tolerance for a closed stroke, and the pen's minimum step while drawing. */
  tolerance: .003, spacing: .006,
} as const;
export type P3 = [number, number, number];
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', CODE = new Map([...B64].map((char, index) => [char, index]));
const quantise = (n: number) => Math.max(0, Math.min(4095, Math.round(n / INK.quantum) + 2048));
export const packPoint = (p: readonly number[]) => { let out = ''; for (let a = 0; a < 3; a++) { const v = quantise(p[a]); out += B64[v >> 6] + B64[v & 63]; } return out; };
export const packPoints = (points: readonly (readonly number[])[]) => points.map(packPoint).join('');
export const pointCount = (d: string) => d.length / 6;
/** True for a packed run of at most `max` points. Use on anything untrusted before `unpackPoints`. */
export const isPacked = (d: unknown, max: number): d is string => typeof d === 'string' && d.length % 6 === 0 && d.length <= max * 6 && /^[\w-]*$/.test(d);
export function unpackPoints(d: string): P3[] {
  const points: P3[] = [];
  for (let i = 0; i + 6 <= d.length; i += 6) {
    const p: P3 = [0, 0, 0];
    for (let a = 0; a < 3; a++) p[a] = ((CODE.get(d[i + a * 2]) ?? 0) * 64 + (CODE.get(d[i + a * 2 + 1]) ?? 0) - 2048) * INK.quantum;
    points.push(p);
  }
  return points;
}
/** The last `size` points of a stroke with the index of the first one. */
export function tailOf(d: string, size: number = INK.tail) { const i = Math.max(0, pointCount(d) - size); return { i, d: d.slice(i * 6) }; }
/** A stroke being assembled from overlapping tails. `lost` counts points a gap skipped, so later tails still line up. */
export type Growing = { d: string; lost: number };
/** Add a tail whose first point has index `i`. Points already held are skipped, at most `room` are added, and a gap is joined with a straight run. */
export function addTail(stroke: Growing, i: number, tail: string, room: number) {
  const have = stroke.lost + pointCount(stroke.d);
  if (i > have) stroke.lost += i - have;
  const skip = Math.max(0, have - i);
  stroke.d += tail.slice(skip * 6, (skip + Math.max(0, room)) * 6);
}
/** Ramer–Douglas–Peucker in 3D: drops points closer than `tolerance` to the line through their kept neighbours. Ends are kept. */
export function simplify(d: string, tolerance: number = INK.tolerance): string {
  const points = unpackPoints(d), n = points.length;
  if (n < 3) return d;
  const keep = new Uint8Array(n), stack: [number, number][] = [[0, n - 1]]; keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const [from, to] = stack.pop()!, a = points[from], b = points[to];
    const ab: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], length2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    let worst = -1, far = tolerance * tolerance;
    for (let i = from + 1; i < to; i++) {
      const p = points[i], ap: P3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
      const t = length2 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / length2)) : 0;
      const distance2 = (ap[0] - ab[0] * t) ** 2 + (ap[1] - ab[1] * t) ** 2 + (ap[2] - ab[2] * t) ** 2;
      if (distance2 > far) { far = distance2; worst = i; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([from, worst], [worst, to]); }
  }
  let out = '';
  for (let i = 0; i < n; i++) if (keep[i]) out += d.slice(i * 6, i * 6 + 6);
  return out;
}
