/** Orthographic catalogue of our own models for phones. From the project root:
 * node --import tsx packages/games/somethings-off/tools/curios.mjs
 * Requires only the checked-in Three recipes and ffmpeg with WebP. No browser, GPU or room. */
import { spawnSync } from 'node:child_process';
import { Color, Vector3 } from 'three';
import { PALETTE, THINGS } from '../src/model.ts';
import { thingShape } from '../src/render/things.ts';

const columns = 24, rows = Math.ceil(THINGS.length * PALETTE.length / columns), tile = 96, ss = 2, size = tile * ss;
const image = Buffer.alloc(columns * rows * size * size * 4);
const light = new Vector3(-.4, .75, .7).normalize(), normal = new Vector3(), pigment = new Color();
const output = 'public/games/somethings-off/curios.webp';
for (const [index] of THINGS.entries()) for (const [paint] of PALETTE.entries()) {
  const sprite = index * PALETTE.length + paint, x0 = sprite % columns * size, y0 = Math.floor(sprite / columns) * size;
  const geometry = thingShape(index, paint).geometry.clone().rotateY(.18).rotateX(.19).center();
  const bounds = geometry.boundingBox.getSize(new Vector3());
  const scale = size * .91 / Math.max(bounds.x, bounds.y);
  const { position: p, normal: n, color: c } = geometry.attributes, depth = new Float32Array(size * size).fill(-Infinity);
  const vertex = i => {
    const diffuse = Math.max(0, normal.fromBufferAttribute(n, i).dot(light));
    const rim = .07 * (1 - Math.abs(normal.z)) ** 4;
    pigment.fromBufferAttribute(c, i).multiplyScalar(.43 + diffuse * .83).addScalar(rim).convertLinearToSRGB();
    return { x: size / 2 + p.getX(i) * scale, y: size / 2 - p.getY(i) * scale, z: p.getZ(i), r: pigment.r, g: pigment.g, b: pigment.b };
  };
  for (let i = 0; i < p.count; i += 3) {
    const a = vertex(i), b = vertex(i + 1), d = vertex(i + 2);
    const det = (b.y - d.y) * (a.x - d.x) + (d.x - b.x) * (a.y - d.y);
    if (Math.abs(det) < 1e-6) continue;
    const maxY = Math.max(a.y, b.y, d.y), maxX = Math.max(a.x, b.x, d.x);
    for (let y = Math.ceil(Math.min(a.y, b.y, d.y)); y <= maxY; y++) for (let x = Math.ceil(Math.min(a.x, b.x, d.x)); x <= maxX; x++) {
      const u = ((b.y - d.y) * (x - d.x) + (d.x - b.x) * (y - d.y)) / det;
      const v = ((d.y - a.y) * (x - d.x) + (a.x - d.x) * (y - d.y)) / det, w = 1 - u - v;
      const z = a.z * u + b.z * v + d.z * w, k = y * size + x;
      if (u < 0 || v < 0 || w < 0 || z <= depth[k]) continue;
      depth[k] = z;
      const pixel = 4 * ((y0 + y) * size * columns + x0 + x);
      const channel = key => Math.min(255, Math.round(255 * (u * a[key] + v * b[key] + w * d[key])));
      image[pixel] = channel('r'); image[pixel + 1] = channel('g'); image[pixel + 2] = channel('b'); image[pixel + 3] = 255;
    }
  }
  geometry.dispose();
}
const result = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${size * columns}x${size * rows}`, '-i', '-', '-vf', `scale=${tile * columns}:${tile * rows}:flags=lanczos`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '94', output], { input: image });
if (result.status !== 0) throw new Error(String(result.stderr));
