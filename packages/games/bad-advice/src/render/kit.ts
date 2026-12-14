/**
 * The modelling kit. Everything in the workshop is made here in code from a few primitives, merged into vertex-coloured
 * geometries so a whole contraption is a handful of draw calls sharing one material. Nothing is downloaded.
 */
import { BoxGeometry, BufferAttribute, CanvasTexture, Color, ConeGeometry, CylinderGeometry, Euler, ExtrudeGeometry, LatheGeometry, Matrix4, Quaternion, SRGBColorSpace, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3, BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];
/** A primitive and its colour. */
export type Part = [BufferGeometry, string];
export const PI = Math.PI;
const M4 = new Matrix4(), E = new Euler(), Q = new Quaternion(), V = new Vector3(), S = new Vector3(), C = new Color();
/** Scale, then turn, then move a primitive. */
export function at<G extends BufferGeometry>(geometry: G, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: number | V3 = 1): G {
  geometry.applyMatrix4(M4.compose(V.set(...p), Q.setFromEuler(E.set(...r)), typeof s === 'number' ? S.setScalar(s) : S.set(...s))); return geometry;
}
export const box = (w: number, h = w, d = w) => new BoxGeometry(w, h, d), cyl = (top: number, bottom: number, h: number, seg = 14) => new CylinderGeometry(top, bottom, h, seg);
export const ball = (r: number, seg = 12) => new SphereGeometry(r, seg, Math.max(6, Math.round(seg * .7))), dome = (r: number, seg = 14) => new SphereGeometry(r, seg, 7, 0, PI * 2, 0, PI / 2);
export const cone = (r: number, h: number, seg = 12) => new ConeGeometry(r, h, seg), ring = (R: number, r: number, arc = PI * 2, seg = 18) => new TorusGeometry(R, r, 8, Math.max(8, Math.round(seg * arc / (PI * 2))), arc);
export const lathe = (points: [number, number][], seg = 16) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), seg);
export const flat = (points: [number, number][]) => { const shape = new Shape(); points.forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y)); return new ShapeGeometry(shape.closePath() as Shape); };
/** A slice of a flat ring lying on y = 0 (or a slab `thick` tall standing on it), from yaw `from` to `to` (yaw 0 is −Z, positive to the wearer's left). */
export function arc(inner: number, outer: number, from: number, to: number, seg = 24, thick = 0): BufferGeometry {
  const shape = new Shape(), a = (yaw: number) => PI / 2 + yaw;
  shape.absarc(0, 0, outer, a(from), a(to), false); shape.absarc(0, 0, inner, a(to), a(from), true);
  return (thick ? new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: seg }) : new ShapeGeometry(shape, seg)).rotateX(-PI / 2);
}
/** A flat ribbon along an arc at height `y`, its triangles in order from `from` to `to`, so a draw range shortens it from the far end. */
export function strip(inner: number, outer: number, from: number, to: number, seg: number, y: number): BufferGeometry {
  const points: number[] = [], spot = (yaw: number, r: number) => [-Math.sin(yaw) * r, y, -Math.cos(yaw) * r];
  for (let i = 0; i < seg; i++) { const a = from + (to - from) * i / seg, b = from + (to - from) * (i + 1) / seg; points.push(...spot(a, inner), ...spot(a, outer), ...spot(b, outer), ...spot(a, inner), ...spot(b, outer), ...spot(b, inner)); }
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); return geometry;
}
/** Merge primitives into one vertex-coloured geometry. The inputs are used up. */
export function merge(parts: readonly Part[]): BufferGeometry {
  const list = parts.map(([geometry, paint]) => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry, count = plain.attributes.position.count, colors = new Float32Array(count * 3); C.set(paint);
    // Paint a cool rim and a narrow softbox highlight onto the brass. No additional light or shader.
    const n = plain.attributes.normal, metal = paint === BRASS || paint === STEEL || paint === DARK_BRASS;
    for (let i = 0; i < count; i++) {
      const x = n.getX(i), y = n.getY(i), z = n.getZ(i), edge = Math.max(0, -x * .88 + y * .32 - z * .33);
      const shine = metal ? .62 * Math.max(0, x * .49 + y * .22 + z * .84) ** 14 + .3 * edge ** 12 : 0;
      const k = metal ? .82 + .25 * y - .2 * Math.max(0, -x * .52 + z * .85) ** 8 : .91 + .2 * y;
      colors[i * 3] = C.r * k + shine + edge * .018;
      colors[i * 3 + 1] = C.g * k + shine * .8 + edge * .07;
      colors[i * 3 + 2] = C.b * k + shine * .46 + edge * .1;
    }
    plain.setAttribute('color', new BufferAttribute(colors, 3)); plain.deleteAttribute('uv'); if (plain !== geometry) geometry.dispose(); return plain;
  });
  const merged = mergeGeometries(list)!; for (const geometry of list) geometry.dispose(); return merged;
}
export const BRASS = '#ffb547', DARK_BRASS = '#b26b29', IRON = '#20314a', STEEL = '#a3d8e6', WOOD = '#96533c', DARK_WOOD = '#5c3541', INK = '#1a1730', CREAM = '#fff6e5', LEAF = '#58b848', DARK_LEAF = '#3a8a36', CUSTARD = '#ffd95a', SOOT = '#2a2433', LIME = '#78d955', CORAL = '#ff5748', SUN = '#ffd24a', GRAPE = '#b58aff';
export const shade = (hex: string, k: number) => `#${C.set(hex).multiplyScalar(k).getHexString()}`, tint = (hex: string, k: number) => `#${C.set(hex).lerp(new Color('#ffffff'), k).getHexString()}`;

/** The three badges, as flat outlines about `r` across, facing +Z. */
const star = (r: number): [number, number][] => Array.from({ length: 10 }, (_, i) => { const a = i / 10 * PI * 2 + PI / 2, k = i % 2 ? r * .45 : r; return [Math.cos(a) * k, Math.sin(a) * k]; });
const bolt = (r: number): [number, number][] => ([[.15, 1], [-.55, -.1], [-.08, -.1], [-.3, -1], [.55, .2], [.08, .2], [.45, 1]] as [number, number][]).map(([x, y]) => [x * r, y * r]);
function moon(r: number): ShapeGeometry { const shape = new Shape(); shape.absarc(0, 0, r, PI * .3, PI * 1.7, false); shape.absarc(r * .55, 0, r * .78, PI * 1.38, PI * .62, true); return new ShapeGeometry(shape, 14); }
export const symbol = (index: number, r: number) => index === 0 ? flat(star(r)) : index === 1 ? at(moon(r * .95), [-r * .12, 0, 0]) : flat(bolt(r));
/** A round plate in a paint with its badge on it in ink: lies in the XY plane facing +Z. */
export const badge = (paint: string, index: number, r: number, ink = INK): Part[] => [[at(cyl(r, r, r * .16, 20), [0, 0, 0], [PI / 2, 0, 0]), paint], [at(ring(r, r * .09, PI * 2, 24), [0, 0, r * .05]), CREAM], [at(symbol(index, r * .62), [0, 0, r * .1]), ink]];

/** A canvas texture drawn once. */
export function paintTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; draw(canvas.getContext('2d')!, width, height);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4; return texture;
}
/** A soft contact patch for a standing object. A 64px texture, no shadow pass. */
export function contactPatch() {
  return paintTexture(64, 64, g => {
    const shadow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    shadow.addColorStop(0, 'rgba(7,4,20,.8)'); shadow.addColorStop(.52, 'rgba(7,4,20,.59)'); shadow.addColorStop(1, 'rgba(7,4,20,0)');
    g.fillStyle = shadow; g.fillRect(0, 0, 64, 64);
  });
}
export const FONT = '"Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif';
/** Draw a badge on a 2D canvas (the phone's chips and the cards use the DOM; this is for textures). */
export function drawSymbol(g: CanvasRenderingContext2D, index: number, x: number, y: number, r: number) {
  g.beginPath();
  if (index === 1) { g.arc(x - r * .1, y, r * .95, PI * .3, PI * 1.7, false); g.arc(x - r * .1 + r * .52, y, r * .74, PI * 1.38, PI * .62, true); }
  else (index === 0 ? star(r) : bolt(r)).forEach(([px, py], i) => g[i ? 'lineTo' : 'moveTo'](x + px, y - py));
  g.closePath(); g.fill();
}
export const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau), clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n)), smooth = (t: number) => { const k = clamp(t); return k * k * (3 - 2 * k); };
/** Overshoot and settle: for things that pop. */
export const pop = (t: number) => { const k = clamp(t); return 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2; };
