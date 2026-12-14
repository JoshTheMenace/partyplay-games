/** Read the same public strokes on the TV and on phones. A rejoining player may start partway through a line. */
import { INK, addTail, unpackPoints, type Growing, type P3 } from './ink';
import type { PublicView } from './types';

export type Line = { c: number; pts: readonly P3[] };
export const lines = (ink: readonly string[]): Line[] => ink.map(stroke => ({ c: Number(stroke[0]), pts: unpackPoints(stroke.slice(1)) }));

export class LiveLine {
  private stroke: (Growing & { t: number; k: number }) | undefined;
  private current: Line | null = null;
  read(pen: PublicView['pen']) {
    if (!pen) { this.stroke = undefined; return this.current = null; }
    if (this.stroke?.t !== pen.t || this.stroke.k !== pen.k) {
      this.current = null;
      this.stroke = { t: pen.t, k: pen.k, d: '', lost: pen.i };
    }
    const before = this.stroke.d;
    addTail(this.stroke, pen.i, pen.d, INK.strokePoints);
    if (!this.current || before !== this.stroke.d || pen.c !== this.current.c) this.current = { c: pen.c, pts: unpackPoints(this.stroke.d) };
    return this.current;
  }
}

/** Perspective from the artist's side. Rotate about the ink, keeping the whole sketch in frame at any angle. */
export function frameSketch(strokes: readonly Line[], width: number, height: number, degrees: number) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, count = 0;
  for (const { pts } of strokes) for (const [x, y, z] of pts) {
    count++;
    x0 = Math.min(x, x0); y0 = Math.min(y, y0); z0 = Math.min(z, z0);
    x1 = Math.max(x, x1); y1 = Math.max(y, y1); z1 = Math.max(z, z1);
  }
  if (!count) return null;
  const x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2;
  const angle = (Math.hypot(x, z) > .05 ? Math.atan2(-x, -z) : 0) - degrees * Math.PI / 180;
  const cs = Math.cos(angle), sn = Math.sin(angle), diameter = Math.max(.18, Math.hypot(x1 - x0, z1 - z0));
  const scale = Math.min(width * .86 / diameter, height * .78 / Math.max(.16, y1 - y0));
  return {
    count,
    project([a, b, c]: P3): P3 {
      const across = (a - x) * cs - (c - z) * sn, depth = ((a - x) * sn + (c - z) * cs) / diameter;
      const zoom = scale / (1 - depth * .3);
      return [width / 2 + across * zoom, height / 2 - (b - y) * zoom, depth];
    },
  };
}
