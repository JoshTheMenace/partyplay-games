/** Moonwick's four leaded-glass skies share an atlas and a single mesh. */
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { random, wallSpot, type House, type P2 } from './house';

// Keep every window well clear of the vents, doorways, and the mounted specimens.
export const WINDOWS: readonly [string, P2, number][] = [
  ['shed', [1, 21.82], 0], ['shed', [5.98, 17], 1], ['shed', [2.16, 23], 3],
  ['fern', [1, 12.95], 1], ['fern', [2.07, 9], 0], ['fern', [5.93, 15], 3],
  ['orchid', [1, 2.08], 2], ['orchid', [5.95, 1], 0],
  ['mist', [13.96, 1], 3], ['mist', [10.08, 7], 1],
  ['hive', [21.95, 1], 2], ['hive', [23, 5.94], 3],
  ['moth', [23, 10.1], 0], ['moth', [23, 13.95], 2],
  ['pond', [10, 17], 1], ['pond', [14, 23], 3],
  ['dawn', [18.05, 17], 2], ['dawn', [23, 21.93], 0],
];
export const WINDOW_W = 1.28, WINDOW_H = 1.98, SILL = 1.01;

const W = 320, H = 496, lead = '#17203e', gilt = '#ebb65c';
const skies = [
  ['#172248', '#6557aa', '#ea92ac', '#383465', '#ffb474'],
  ['#143552', '#228597', '#ffda9d', '#15516a', '#8bf3ba'],
  ['#282055', '#955295', '#ff9b65', '#532e67', '#fc9fba'],
  ['#141e49', '#4a77b2', '#95e1e4', '#21396a', '#83e7fe'],
];
function paint(c: CanvasRenderingContext2D, index: number) {
  const [night, dusk, day, hill, petal] = skies[index], rand = random(89 + index);
  const arch = new Path2D('M8 488V162A152 152 0 0 1 312 162V488Z');
  const fill = (path: Path2D, colour: string, line = 0) => {
    c.fillStyle = colour; c.fill(path);
    if (line) { c.strokeStyle = lead; c.lineWidth = line; c.stroke(path); }
  };
  const oval = (x: number, y: number, r: number, colour: string, line = 0, ry = r, roll = 0) => {
    const path = new Path2D(); path.ellipse(x, y, r, ry, roll, 0, Math.PI * 2); fill(path, colour, line);
  };
  c.save(); c.clip(arch);
  const sky = c.createLinearGradient(0, 0, 0, H * .8);
  sky.addColorStop(0, night); sky.addColorStop(.63, dusk); sky.addColorStop(1, day);
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 49; i++) oval(rand() * W, 40 + rand() * 255, 1.5 + rand() * 1.9, '#ffeaba');
  // The moon sits in a rose window. Alternate its phase from one room to the next.
  c.save(); c.translate(160, 159);
  for (let i = 0; i < 12; i++) {
    c.rotate(Math.PI / 6);
    fill(new Path2D('M0 66Q-64 110 0 129Q64 110 0 66Z'), i % 2 ? dusk : hill, 4);
    fill(new Path2D('M0 82L9 104L0 117L-9 104Z'), i % 2 ? gilt : petal);
  }
  oval(0, 0, 75, gilt, 5); oval(0, 0, 66, night, 3); oval(0, 0, 51, '#fff0bd');
  if (index !== 2) oval(index ? 22 : -22, -9, index === 3 ? 49 : 44, night);
  c.restore();
  for (let i = 0; i < 3; i++) {
    const y = 316 + i * 57;
    const rise = new Path2D(); rise.moveTo(-2, H);
    for (let x = 0; x <= W; x += 16) rise.lineTo(x, y - 26 * Math.sin(.019 * x + i * 1.8 + index) - rand() * 6);
    rise.lineTo(W, H); fill(rise, [hill, night, lead][i], 5);
  }
  // Ferns curl over the hills. Small gold highlights trace the solder.
  for (const side of [-1, 1]) {
    c.save(); c.translate(160, 0); c.scale(side, 1);
    fill(new Path2D('M127 491Q34 380 123 295Q48 388 138 491Z'), gilt, 4);
    for (let i = 0; i < 5; i++) {
      const t = i / 4, x = 107 - 25 * Math.sin(t * Math.PI), y = 326 + 107 * t;
      oval(x + 24, y, 14, i % 2 ? petal : dusk, 4, 33, .85);
      oval(x - 24, y + 6, 12, i % 2 ? dusk : petal, 4, 30, -.83);
    }
    c.restore();
  }
  c.restore();
  for (const [width, ink] of [[15, lead], [6, gilt]] as const) { c.lineWidth = width; c.strokeStyle = ink; c.stroke(arch); }
}
export function gardenGlass(scope: ResourceScope, house: House) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = W * 2; canvas.height = H * 2;
  for (let i = 0; i < 4; i++) {
    c.save(); c.translate((i % 2) * W, (i >> 1) * H); paint(c, i); c.restore();
  }
  const map = scope.own(new CanvasTexture(canvas)); map.colorSpace = SRGBColorSpace;
  const vertices: number[] = [], uvs: number[] = [];
  for (const [id, at, i] of WINDOWS) {
    const room = house.room[id], { x, z, nx, nz } = wallSpot(room, at);
    for (const p of [0, 1, 3, 0, 3, 2]) {
      const u = p % 2, v = p >> 1, dx = (u - .5) * WINDOW_W;
      vertices.push(x + nz * dx + nx * .022, room.y + SILL + v * WINDOW_H, z - nx * dx + nz * .022);
      uvs.push((i % 2 + u) * .5, (1 - (i >> 1) + v) * .5);
    }
  }
  const mesh = scope.own(new BufferGeometry());
  mesh.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  mesh.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return new Mesh(mesh, scope.own(new MeshBasicMaterial({ map, alphaTest: .5, toneMapped: false })));
}
