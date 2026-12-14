/** Read the same public strokes on the TV and on phones. A rejoining player may start partway through a line. */
import { INK, addTail, unpackPoints, type Growing, type P3 } from './ink';
import type { PublicView } from './types';
import { galleryProgress, type FinaleBeat } from './show';

export type Line = { c: number; pts: readonly P3[] };
export const lines = (ink: readonly string[]): Line[] => ink.map(stroke => ({ c: Number(stroke[0]), pts: unpackPoints(stroke.slice(1)) }));

/** Replay the same pen strokes on the TV and in the glasses. Each view borrows its existing ink buffers. */
export class GalleryInk {
  private item: number | null = null;
  private full: Line[] = [];
  private total = 0;
  private shown = -1;
  constructor(private inGlasses: boolean) {}
  reset() { this.item = null; this.full = []; }

  /** A null return keeps the current picture. An empty list clears it between drawings. */
  read(view: Pick<PublicView, 'gallery'>, beat: FinaleBeat): Line[] | null {
    const item = beat.part === 'gallery' ? beat.item : -1;
    if (item !== this.item) {
      this.item = item; this.shown = -1;
      this.full = item < 0 ? [] : lines(view.gallery[item].ink);
      const frame = this.inGlasses && frameSketch(this.full, .76, .46, 0);
      if (frame) this.full = this.full.map(({ c, pts }) => ({ c, pts: pts.map(frame.place) }));
      this.total = this.full.reduce((n, line) => n + line.pts.length, 0);
    }
    const count = Math.ceil(galleryProgress(beat) * this.total);
    if (this.shown === count) return null;
    this.shown = count;
    if (count === this.total) return this.full;
    let left = count;
    const part: Line[] = [];
    for (const line of this.full) {
      if (left <= 0) break;
      part.push(left >= line.pts.length ? line : { c: line.c, pts: line.pts.slice(0, left) });
      left -= line.pts.length;
    }
    return part;
  }
}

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
    // Preserve depth and the original angle, with one stable centre as strokes arrive.
    place([a, b, c]: P3): P3 {
      return [((a - x) * cs - (c - z) * sn) * scale, (b - y) * scale, ((a - x) * sn + (c - z) * cs) * scale];
    },
    project([a, b, c]: P3): P3 {
      const across = (a - x) * cs - (c - z) * sn, depth = ((a - x) * sn + (c - z) * cs) / diameter;
      const zoom = scale / (1 - depth * .3);
      return [width / 2 + across * zoom, height / 2 - (b - y) * zoom, depth];
    },
  };
}
