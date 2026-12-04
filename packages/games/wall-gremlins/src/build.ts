/**
 * Turns the plan in `house.ts` into the shell of the house: walls with doorways cut in them, floors, ceilings, stairs and
 * pits, in six textured materials. Light is baked into the vertices here, once, from a list of lamps; the only light that
 * moves is the wearer's lantern, which the shader adds per vertex. No lights, no shadows, no per-pixel lighting: the whole
 * shell is half a dozen draw calls in each eye.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Matrix3, Matrix4, Quaternion, RepeatWrapping, SRGBColorSpace, ShaderMaterial, ShapeUtils, SphereGeometry, UniformsLib, UniformsUtils, Vector2, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/index';
import { CHASM, DOORS, DUCTS, PLAN, PORTALS, ROOM, ROOMS, TRAPDOOR, onSegment, wallFrame, type P2, type P3, type Room, type RoomId } from './house';

export type Kind = 'paper' | 'wood' | 'tile' | 'stone' | 'books' | 'plain';
export const KINDS: readonly Kind[] = ['paper', 'wood', 'tile', 'stone', 'books', 'plain'];
type Rgb = readonly [number, number, number];
/** A colour as linear RGB, the space the baked light is summed in. */
export const rgb = (hex: string): Rgb => { const color = new Color(hex); return [color.r, color.g, color.b]; };

/** A lamp that exists only at build time: its light is baked into the vertices of its own room. `glow` draws a halo there. */
export type Lamp = { room: RoomId; at: P3; color: string; power: number; reach: number; glow?: number };
export const LAMPS: readonly Lamp[] = [
  { room: 'foyer', at: [4.4, 2.75, 14.7], color: '#ffc27a', power: 2.3, reach: 3, glow: 1.5 },
  { room: 'foyer', at: [1.1, 1.85, 14.2], color: '#ffc27a', power: 1.2, reach: 1.7, glow: .8 },
  { room: 'gallery', at: [2.78, 1.95, 8.9], color: '#ffb060', power: 1.5, reach: 2 , glow: .9 },
  { room: 'gallery', at: [5.1, 1.95, 5.18], color: '#ffb060', power: 1.5, reach: 2, glow: .9 },
  { room: 'gallery', at: [9.5, 1.95, 7.22], color: '#ffb060', power: 1.5, reach: 2, glow: .9 },
  { room: 'gallery', at: [8, -2.2, 6.2], color: '#58ff8a', power: 1.6, reach: 2.4 },
  { room: 'library', at: [2.3, 1.1, 3.4], color: '#8dffa0', power: 1.5, reach: 1.7, glow: .7 },
  { room: 'library', at: [4.6, 1.05, 2.3], color: '#c58cff', power: 1.3, reach: 1.6 },
  { room: 'library', at: [5.4, 2.5, 1.2], color: '#8fb4ff', power: 2, reach: 3.4 },
  { room: 'library', at: [7.6, 2.9, 2.6], color: '#ffc98a', power: 1.5, reach: 2.6, glow: 1 },
  { room: 'passage', at: [11.4, 1.68, 1.76], color: '#ffd27a', power: 1.5, reach: 1.9, glow: .8 },
  { room: 'rotunda', at: [14.2, 4.1, 6], color: '#8fc8ff', power: 1.5, reach: 4 },
  { room: 'rotunda', at: [13.72, 2.42, 6], color: '#ffd27a', power: 1.2, reach: 2.3, glow: 1.1 },
  { room: 'boiler', at: [13, -.25, 15.55], color: '#ff7a1e', power: 3, reach: 3, glow: 1.6 },
  { room: 'boiler', at: [11.6, 1.5, 12.7], color: '#ffc27a', power: 1.4, reach: 2.6, glow: 1 },
  { room: 'boiler', at: [16.6, 1.3, 16.6], color: '#ff5a3a', power: 1.1, reach: 2, glow: .7 },
  { room: 'gap', at: [22.1, -2.6, 13.9], color: '#4dff86', power: .8, reach: 2.8 },
  { room: 'gap', at: [25, 2.05, 13.95], color: '#ffa94a', power: 1.7, reach: 2.4, glow: 1.1 },
  { room: 'gap', at: [25.05, 2.05, 17.25], color: '#ffa94a', power: 1.7, reach: 2.4, glow: 1.1 },
  { room: 'gap', at: [19.45, 2.1, 17], color: '#ffc27a', power: 1.2, reach: 2.2, glow: .8 },
  { room: 'attic', at: [20.8, 3.1, 1.6], color: '#9fc0ff', power: 2.4, reach: 4.2 },
  { room: 'attic', at: [24.7, 2.35, 7.3], color: '#ffc27a', power: 1.3, reach: 2.2, glow: .9 },
];
const AMBIENT: Record<RoomId, Rgb> = { foyer: rgb('#6a5a80'), gallery: rgb('#70505a'), library: rgb('#506a62'), passage: rgb('#5a5450'), rotunda: rgb('#4a6a78'), boiler: rgb('#6c5444'), gap: rgb('#4e5674'), attic: rgb('#525c86') };
const lampLight = LAMPS.map(lamp => rgb(lamp.color)), AMBIENT_GAIN = .42;
/** The baked light on a surface point: the room's dim ambient plus each of the room's lamps, wrapped a little round corners. */
function lightAt(rooms: readonly RoomId[], x: number, y: number, z: number, nx: number, ny: number, nz: number, out: number[]) {
  out[0] = out[1] = out[2] = 0;
  for (const room of rooms) { out[0] += AMBIENT[room][0] / rooms.length; out[1] += AMBIENT[room][1] / rooms.length; out[2] += AMBIENT[room][2] / rooms.length; }
  // A little sky from above so floors read lighter than ceilings.
  const sky = (.8 + ny * .2) * AMBIENT_GAIN; out[0] *= sky; out[1] *= sky; out[2] *= sky;
  LAMPS.forEach((lamp, index) => {
    if (!rooms.includes(lamp.room)) return;
    const dx = lamp.at[0] - x, dy = lamp.at[1] - y, dz = lamp.at[2] - z, d = Math.max(.5, Math.hypot(dx, dy, dz)), facing = Math.max(0, ((dx * nx + dy * ny + dz * nz) / d + .35) / 1.35), k = lamp.power * facing / (1 + (d / lamp.reach) ** 2 * 1.3);
    out[0] += lampLight[index][0] * k; out[1] += lampLight[index][1] * k; out[2] += lampLight[index][2] * k;
  });
  return out;
}

type Bucket = { position: number[]; normal: number[]; uv: number[]; tint: number[]; baked: number[] };
const matrix3 = new Matrix3(), point = new Vector3(), lit = [0, 0, 0];
/** Collects triangles per material, baking light into each vertex as it goes. */
export class Mesher {
  private buckets = new Map<Kind, Bucket>();
  private bucket(kind: Kind) { let bucket = this.buckets.get(kind); if (!bucket) this.buckets.set(kind, bucket = { position: [], normal: [], uv: [], tint: [], baked: [] }); return bucket; }
  /** `rooms` null leaves the vertex unlit by lamps: its baked light is `shade`, a little brighter on top (the TV's cutaway base and ducts). */
  vertex(kind: Kind, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, tint: Rgb, rooms: readonly RoomId[] | null, shade = 1) {
    const bucket = this.bucket(kind);
    bucket.position.push(x, y, z); bucket.normal.push(nx, ny, nz); bucket.uv.push(u, v); bucket.tint.push(tint[0], tint[1], tint[2]);
    if (rooms) { lightAt(rooms, x, y, z, nx, ny, nz, lit); bucket.baked.push(lit[0] * shade, lit[1] * shade, lit[2] * shade); } else { const top = shade * (.7 + .3 * ny); bucket.baked.push(top, top, top); }
  }
  /** Four corners in order round the quad, the way its visible side faces, a uv per corner and an optional shade per corner. */
  quad(kind: Kind, p: readonly [P3, P3, P3, P3], n: P3, uv: readonly [P2, P2, P2, P2], tint: Rgb, rooms: readonly RoomId[] | null, shade: readonly number[] = [1, 1, 1, 1]) {
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[3][0] - p[0][0], by = p[3][1] - p[0][1], bz = p[3][2] - p[0][2];
    const front = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2] >= 0;
    for (const i of front ? [0, 1, 2, 0, 2, 3] : [0, 3, 2, 0, 2, 1]) this.vertex(kind, p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], uv[i][0], uv[i][1], tint, rooms, shade[i]);
  }
  /** Merge a ready-made geometry (a box, a cylinder, a lathe), moved by `matrix`. */
  add(kind: Kind, geometry: BufferGeometry, matrix: Matrix4, tint: Rgb, rooms: readonly RoomId[] | null, shade = 1) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry, position = source.getAttribute('position'), normal = source.getAttribute('normal'), uv = source.getAttribute('uv');
    matrix3.getNormalMatrix(matrix);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix); const x = point.x, y = point.y, z = point.z;
      point.fromBufferAttribute(normal, i).applyMatrix3(matrix3).normalize();
      this.vertex(kind, x, y, z, point.x, point.y, point.z, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, tint, rooms, shade);
    }
    if (source !== geometry) source.dispose(); geometry.dispose();
  }
  geometry(kind: Kind): BufferGeometry | null {
    const bucket = this.buckets.get(kind); if (!bucket || !bucket.position.length) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(bucket.position), 3)); geometry.setAttribute('normal', new BufferAttribute(new Float32Array(bucket.normal), 3)); geometry.setAttribute('uv', new BufferAttribute(new Float32Array(bucket.uv), 2));
    geometry.setAttribute('tint', new BufferAttribute(new Float32Array(bucket.tint), 3)); geometry.setAttribute('baked', new BufferAttribute(new Float32Array(bucket.baked), 3));
    return geometry;
  }
  get triangles() { let count = 0; for (const bucket of this.buckets.values()) count += bucket.position.length / 9; return count; }
}

/** What every house material shares: where the lantern is, how bright the house lights are, and the mood they are tinted. */
export type HouseUniforms = { lantern: { value: Vector3 }; lanternColor: { value: Color }; house: { value: number }; mood: { value: Color } };
const VERTEX = /* glsl */`
attribute vec3 tint; attribute vec3 baked;
uniform vec3 lantern; uniform vec3 lanternColor; uniform float house; uniform vec3 mood;
varying vec2 vUv; varying vec3 vShade;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  #ifdef USE_INSTANCING
    mat4 placed = modelMatrix * instanceMatrix;
  #else
    mat4 placed = modelMatrix;
  #endif
  vec4 world = placed * vec4(position, 1.0);
  vec3 n = normalize(mat3(placed) * normal);
  vec3 toLamp = lantern - world.xyz; float d = max(length(toLamp), .001);
  float lam = max(dot(n, toLamp / d), 0.0) * .75 + .25;
  float fall = smoothstep(7.5, 2.5, d) / (1.0 + d * d * .2);
  vec3 colour = tint;
  #ifdef USE_INSTANCING_COLOR
    colour *= instanceColor;
  #endif
  vShade = colour * (baked * house * mood + lanternColor * lam * fall);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAGMENT = /* glsl */`
uniform sampler2D map;
varying vec2 vUv; varying vec3 vShade;
#include <common>
#include <fog_pars_fragment>
void main() {
  // A soft shoulder: lamps may be as bright as they like without bleaching the wallpaper next to them.
  gl_FragColor = vec4(1.0 - exp(-texture2D(map, vUv).rgb * vShade * 1.15), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
function texture(scope: ResourceScope, size: number, draw: (c: CanvasRenderingContext2D, s: number, random: () => number) => void) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  let seed = size * 7919 + 13; draw(canvas.getContext('2d')!, size, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; });
  const map = scope.own(new CanvasTexture(canvas)); map.colorSpace = SRGBColorSpace; map.wrapS = map.wrapT = RepeatWrapping; map.anisotropy = 4; return map;
}
/** The six house materials and the uniforms they share. Textures are pale, so a vertex tint gives each room its own colour. */
export function houseMaterials(scope: ResourceScope) {
  const shared: HouseUniforms = { lantern: { value: new Vector3(0, -50, 0) }, lanternColor: { value: new Color('#ffb46a').multiplyScalar(.8) }, house: { value: 1 }, mood: { value: new Color(1, 1, 1) } };
  const maps: Record<Kind, CanvasTexture> = {
    // Wallpaper: broad stripes with a small diamond in each.
    paper: texture(scope, 256, (c, s) => {
      c.fillStyle = '#f3ead8'; c.fillRect(0, 0, s, s);
      for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? 'rgba(120,90,70,.16)' : 'rgba(255,255,255,.2)'; c.fillRect(i * s / 4 + s / 16, 0, s / 8, s); }
      c.fillStyle = 'rgba(90,60,50,.3)'; for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) { const x = (col + (row % 2 ? .5 : 0)) * s / 4 + s / 8, y = row * s / 4 + s / 8; c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x + 6, y); c.lineTo(x, y + 9); c.lineTo(x - 6, y); c.fill(); }
      c.fillStyle = 'rgba(70,40,40,.5)'; c.fillRect(0, 0, s, 5);
    }),
    // Boards running along u, four to a tile, with grain and nails.
    wood: texture(scope, 256, (c, s, random) => {
      for (let board = 0; board < 4; board++) {
        const y = board * s / 4, tone = 205 + Math.floor(random() * 34); c.fillStyle = `rgb(${tone},${Math.round(tone * .84)},${Math.round(tone * .66)})`; c.fillRect(0, y, s, s / 4);
        c.strokeStyle = 'rgba(90,55,30,.22)'; c.lineWidth = 1; for (let i = 0; i < 7; i++) { const gy = y + 4 + random() * (s / 4 - 8); c.beginPath(); c.moveTo(0, gy); c.bezierCurveTo(s / 3, gy + random() * 6 - 3, s * 2 / 3, gy + random() * 6 - 3, s, gy); c.stroke(); }
        c.fillStyle = 'rgba(40,20,10,.75)'; c.fillRect(0, y, s, 3); const joint = Math.floor(random() * s); c.fillRect(joint, y, 3, s / 4);
        c.fillStyle = 'rgba(30,20,10,.6)'; for (const nail of [joint + 9, joint - 9]) { c.beginPath(); c.arc((nail + s) % s, y + s / 8, 2.4, 0, 7); c.fill(); }
      }
    }),
    tile: texture(scope, 256, (c, s) => {
      for (let i = 0; i < 4; i++) { const x = i % 2 * s / 2, y = Math.floor(i / 2) * s / 2, light = i === 0 || i === 3; c.fillStyle = light ? '#f6ecd9' : '#4a3d5c'; c.fillRect(x, y, s / 2, s / 2); c.fillStyle = light ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.1)'; c.fillRect(x + 6, y + 6, s / 2 - 12, 5); c.strokeStyle = 'rgba(20,12,30,.7)'; c.lineWidth = 4; c.strokeRect(x, y, s / 2, s / 2); }
    }),
    // Brick: four courses, staggered, each brick a slightly different clay.
    stone: texture(scope, 256, (c, s, random) => {
      c.fillStyle = '#4a4038'; c.fillRect(0, 0, s, s);
      for (let row = 0; row < 4; row++) for (let col = -1; col < 2; col++) { const x = (col + (row % 2 ? .5 : 0)) * s / 2, y = row * s / 4, tone = 178 + Math.floor(random() * 56); c.fillStyle = `rgb(${tone},${Math.round(tone * .93)},${Math.round(tone * .86)})`; c.beginPath(); c.roundRect(x + 4, y + 4, s / 2 - 8, s / 4 - 8, 6); c.fill(); c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x + 8, y + 7, s / 2 - 18, 4); }
    }),
    // Two shelves of book spines.
    books: texture(scope, 256, (c, s, random) => {
      c.fillStyle = '#1c120c'; c.fillRect(0, 0, s, s); const spines = ['#c0503e', '#d9a441', '#4f8f6a', '#4a6fb0', '#8d5aa8', '#d8cbb0', '#7a3c2e', '#3e7f8c', '#b8763a'];
      for (let shelf = 0; shelf < 2; shelf++) {
        const base = (shelf + 1) * s / 2 - 10; c.fillStyle = '#7a5434'; c.fillRect(0, base, s, 10); c.fillStyle = 'rgba(255,220,170,.25)'; c.fillRect(0, base, s, 2);
        for (let x = 2; x < s - 4;) { const w = 9 + Math.floor(random() * 12), h = s / 2 - 26 - Math.floor(random() * 26), lean = random() < .08; c.fillStyle = spines[Math.floor(random() * spines.length)]; if (!lean) { c.fillRect(x, base - h, w - 1, h); c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(x + 1, base - h + 6, w - 3, 3); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x + w - 3, base - h, 2, h); } x += w; }
      }
    }),
    plain: texture(scope, 4, (c, s) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, s, s); }),
  };
  const materials = Object.fromEntries(KINDS.map(kind => {
    const material = scope.own(new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, uniforms: UniformsUtils.merge([UniformsLib.fog, { map: { value: null } }]) }));
    material.uniforms.map.value = maps[kind]; Object.assign(material.uniforms, shared); return [kind, material];
  })) as Record<Kind, ShaderMaterial>;
  return { shared, materials };
}

type Style = { wall: Kind; wallTint: Rgb; dado: Kind; dadoTint: Rgb; rail: number; floor: Kind; floorTint: Rgb; ceiling: Rgb; books?: number };
const style = (wall: Kind, wallTint: string, dado: Kind, dadoTint: string, rail: number, floor: Kind, floorTint: string, ceiling: string, books?: number): Style => ({ wall, wallTint: rgb(wallTint), dado, dadoTint: rgb(dadoTint), rail, floor, floorTint: rgb(floorTint), ceiling: rgb(ceiling), ...(books ? { books } : {}) });
export const STYLE: Record<RoomId, Style> = {
  foyer: style('paper', '#a98be0', 'wood', '#6a4a44', .95, 'tile', '#e6dcf4', '#4a3a66'),
  gallery: style('paper', '#c8506a', 'wood', '#5c3c34', .95, 'wood', '#a87860', '#4a2c38'),
  library: style('paper', '#7fc49c', 'wood', '#5c4230', .5, 'wood', '#a2764e', '#33483e', 3),
  passage: style('stone', '#b09a8c', 'stone', '#8a766a', .95, 'stone', '#7c6c62', '#3a302c'),
  rotunda: style('paper', '#6fcadc', 'stone', '#c6dce0', 1.05, 'tile', '#d6f2f6', '#2c5060'),
  boiler: style('stone', '#c88a5e', 'stone', '#94603f', .95, 'stone', '#6c666e', '#3a261c'),
  gap: style('stone', '#8e9ac8', 'stone', '#646e9a', .95, 'stone', '#70789c', '#22283e'),
  attic: style('wood', '#8c9ad4', 'wood', '#5a6294', .95, 'wood', '#a8947e', '#2a3052'),
};
const TILE: Record<Kind, P2> = { paper: [1.3, 1.3], wood: [1.9, .95], tile: [1.4, 1.4], stone: [1.1, 1.1], books: [2, 1.25], plain: [1, 1] };
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Split a span at fixed marks and then into pieces no longer than `step`. */
function cuts(length: number, marks: readonly number[], step: number) {
  const fixed = [...new Set([0, length, ...marks.filter(mark => mark > .01 && mark < length - .01)])].sort((a, b) => a - b), out = [0];
  for (let i = 1; i < fixed.length; i++) { const from = fixed[i - 1], pieces = Math.max(1, Math.ceil((fixed[i] - from) / step - .001)); for (let k = 1; k <= pieces; k++) out.push(from + (fixed[i] - from) * k / pieces); }
  return out;
}
const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** A doorway as built: its four floor corners (a-left, a-right, b-right, b-left), both floor heights and the soffit height. */
export type Passage = { door: number; a: [P2, P2]; b: [P2, P2]; ya: number; yb: number; top: number; rooms: RoomId[] };
export const PASSAGES: readonly Passage[] = PORTALS.map((portal, door) => {
  const half = DOORS[door].w / 2, corner = (side: typeof portal.a, sign: number): P2 => [side.x + side.ux * half * sign, side.z + side.uz * half * sign];
  const a: [P2, P2] = [corner(portal.a, -1), corner(portal.a, 1)], b1 = corner(portal.b, -1), b2 = corner(portal.b, 1), straight = Math.hypot(b1[0] - a[0][0], b1[1] - a[0][1]) < Math.hypot(b2[0] - a[0][0], b2[1] - a[0][1]);
  const other = DOORS[door].b;
  return { door, a, b: straight ? [b1, b2] : [b2, b1], ya: portal.ya, yb: portal.yb, top: Math.max(portal.ya, portal.yb) + DOORS[door].h, rooms: other === 'out' ? [DOORS[door].a] : [DOORS[door].a, other] };
});
/** The height of a doorway's opening above the floor of `room`, and where along wall `edge` it is, or nothing. */
function openings(room: Room, edge: number) {
  return PASSAGES.flatMap(passage => {
    const door = DOORS[passage.door], portal = PORTALS[passage.door], side = door.a === room.id && portal.a.edge === edge ? portal.a : door.b === room.id && portal.b.edge === edge ? portal.b : null;
    return side ? [{ from: side.along - door.w / 2, to: side.along + door.w / 2, h: passage.top - room.y }] : [];
  });
}
/** A flat polygon, cut into triangles small enough for the baked light to show its pools. */
function surface(m: Mesher, kind: Kind, poly: readonly P2[], y: number, up: boolean, tint: Rgb, rooms: readonly RoomId[] | null, grain: number, shade: (x: number, z: number) => number = () => 1) {
  const triangles = ShapeUtils.triangulateShape(poly.map(p => new Vector2(p[0], p[1])), []).map(face => face.map(index => poly[index]) as [P2, P2, P2]);
  let longest = 0; for (const [a, b, c] of triangles) longest = Math.max(longest, Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
  // One level of subdivision for the whole polygon keeps shared edges split the same way: no cracks.
  const levels = Math.max(0, Math.ceil(Math.log2(longest / grain))), ny = up ? 1 : -1, [tu, tv] = TILE[kind];
  const emit = (a: P2, b: P2, c: P2, level: number) => {
    if (level > 0) { const ab = lerp2(a, b, .5), bc = lerp2(b, c, .5), ca = lerp2(c, a, .5); emit(a, ab, ca, level - 1); emit(ab, b, bc, level - 1); emit(ca, bc, c, level - 1); emit(ab, bc, ca, level - 1); return; }
    const flip = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) === up;
    for (const p of flip ? [a, c, b] : [a, b, c]) m.vertex(kind, p[0], y, p[1], 0, ny, 0, p[0] / tu, p[1] / tv, tint, rooms, shade(p[0], p[1]));
  };
  for (const [a, b, c] of triangles) emit(a, b, c, levels);
}
/** The four walls of a hole in a floor, facing into it and fading to black at the bottom. */
function pit(m: Mesher, corners: readonly P2[], y: number, depth: number, tint: Rgb, rooms: readonly RoomId[]) {
  const cx = corners.reduce((sum, p) => sum + p[0], 0) / corners.length, cz = corners.reduce((sum, p) => sum + p[1], 0) / corners.length;
  corners.forEach((a, index) => {
    const b = corners[(index + 1) % corners.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / length, nz = (b[0] - a[0]) / length, inward = (cx - a[0]) * nx + (cz - a[1]) * nz > 0 ? 1 : -1, across = cuts(length, [], 1.2), down = cuts(depth, [.5], 1.3);
    for (let i = 1; i < across.length; i++) for (let j = 1; j < down.length; j++) {
      const p0 = lerp2(a, b, across[i - 1] / length), p1 = lerp2(a, b, across[i] / length), top = y - down[j - 1], bottom = y - down[j], dark = (h: number) => 1 - .55 * smooth(0, depth, y - h);
      m.quad('stone', [[p0[0], bottom, p0[1]], [p1[0], bottom, p1[1]], [p1[0], top, p1[1]], [p0[0], top, p0[1]]], [nx * inward, 0, nz * inward], [[across[i - 1] / 1.5, -down[j] / 1.5], [across[i] / 1.5, -down[j] / 1.5], [across[i] / 1.5, -down[j - 1] / 1.5], [across[i - 1] / 1.5, -down[j - 1] / 1.5]], tint, rooms, [dark(bottom), dark(bottom), dark(top), dark(top)]);
    }
  });
}
/** Walls, floors, ceilings, doorways, stairs and pits of the whole house. */
export function buildShell(m: Mesher) {
  for (const room of ROOMS) {
    const look = STYLE[room.id], rooms = [room.id];
    room.poly.forEach((_, edge) => {
      const wall = wallFrame(room, edge), holes = openings(room, edge), n: P3 = [wall.nx, 0, wall.nz];
      const columns = cuts(wall.length, holes.flatMap(hole => [hole.from, hole.to]), .85), rows = cuts(room.h, [look.rail, ...(look.books ? [look.books] : []), ...holes.map(hole => hole.h)], 1.05);
      for (let i = 1; i < columns.length; i++) for (let j = 1; j < rows.length; j++) {
        const s0 = columns[i - 1], s1 = columns[i], h0 = rows[j - 1], h1 = rows[j], mid = (s0 + s1) / 2;
        if (holes.some(hole => mid > hole.from && mid < hole.to && h1 <= hole.h + .001)) continue;
        const low = h1 <= look.rail + .001, shelf = !low && !!look.books && h1 <= look.books + .001, kind = low ? look.dado : shelf ? 'books' : look.wall, [tu, tv] = TILE[kind], tint = low ? look.dadoTint : shelf ? WHITE : look.wallTint;
        // Darker in the corners, at the skirting and under the ceiling: the cheapest depth cue there is.
        const shade = (s: number, h: number) => (.72 + .28 * smooth(0, .55, h)) * (1 - .24 * smooth(room.h - .9, room.h, h)) * (.86 + .14 * smooth(0, .5, Math.min(s, wall.length - s)));
        const at = (s: number, h: number): P3 => [wall.x + wall.ux * s, room.y + h, wall.z + wall.uz * s], base = low ? 0 : shelf ? look.rail : look.books ?? look.rail;
        m.quad(kind, [at(s0, h0), at(s1, h0), at(s1, h1), at(s0, h1)], n, [[s0 / tu, (h0 - base) / tv], [s1 / tu, (h0 - base) / tv], [s1 / tu, (h1 - base) / tv], [s0 / tu, (h1 - base) / tv]], tint, rooms, [shade(s0, h0), shade(s1, h0), shade(s1, h1), shade(s0, h1)]);
      }
    });
    const nearWall = (x: number, z: number) => { let d = Infinity; room.poly.forEach((a, i) => { d = Math.min(d, onSegment(x, z, a, room.poly[(i + 1) % room.poly.length]).d); }); return .7 + .3 * smooth(0, .7, d); };
    for (const floor of room.floors ?? [room.poly]) surface(m, look.floor, floor, room.y, true, look.floorTint, rooms, 1.15, nearWall);
    surface(m, 'plain', room.poly, room.y + room.h, false, look.ceiling, rooms, 2.4);
  }
  for (const passage of PASSAGES) {
    const { a, b, ya, yb, top, rooms } = passage, look = STYLE[rooms[0]], stone = STYLE[rooms[rooms.length - 1]], run = (Math.hypot(b[0][0] - a[0][0], b[0][1] - a[0][1]) + Math.hypot(b[1][0] - a[1][0], b[1][1] - a[1][1])) / 2;
    const cx = (a[0][0] + a[1][0] + b[0][0] + b[1][0]) / 4, cz = (a[0][1] + a[1][1] + b[0][1] + b[1][1]) / 4, low = Math.min(ya, yb);
    const strip = (t0: number, t1: number, y: number) => { const p0 = lerp2(a[0], b[0], t0), p1 = lerp2(a[1], b[1], t0), p2 = lerp2(a[1], b[1], t1), p3 = lerp2(a[0], b[0], t1); m.quad(Math.abs(ya - yb) > .01 ? 'stone' : look.floor, [[p0[0], y, p0[1]], [p1[0], y, p1[1]], [p2[0], y, p2[1]], [p3[0], y, p3[1]]], [0, 1, 0], [[p0[0] / 1.5, p0[1] / 1.5], [p1[0] / 1.5, p1[1] / 1.5], [p2[0] / 1.5, p2[1] / 1.5], [p3[0] / 1.5, p3[1] / 1.5]], Math.abs(ya - yb) > .01 ? stone.floorTint : look.floorTint, rooms, [.8, .8, .8, .8]); };
    if (Math.abs(ya - yb) < .01) { const pieces = Math.max(1, Math.round(run / .9)); for (let i = 0; i < pieces; i++) strip(i / pieces, (i + 1) / pieces, ya); }
    else {
      // Stairs: treads from the lower floor to the upper, a riser in front of each.
      const steps = Math.max(2, Math.round(Math.abs(yb - ya) / .19)), rise = (yb - ya) / steps, upward = yb > ya;
      for (let k = 0; k < steps; k++) {
        const t0 = k / steps, t1 = (k + 1) / steps, y = upward ? ya + rise * (k + 1) : ya + rise * k, edgeT = upward ? t0 : t1, from = upward ? y - rise : y + rise;
        strip(t0, t1, y);
        const r0 = lerp2(a[0], b[0], edgeT), r1 = lerp2(a[1], b[1], edgeT), sign = upward ? -1 : 1, nx = (b[0][0] - a[0][0]) / run * sign, nz = (b[0][1] - a[0][1]) / run * sign;
        m.quad('stone', [[r0[0], Math.min(y, from), r0[1]], [r1[0], Math.min(y, from), r1[1]], [r1[0], Math.max(y, from), r1[1]], [r0[0], Math.max(y, from), r0[1]]], [nx, 0, nz], [[0, 0], [1, 0], [1, .12], [0, .12]], stone.dadoTint, rooms, [.55, .55, .7, .7]);
      }
    }
    // Jambs on both sides and the soffit overhead.
    for (const side of [0, 1] as const) {
      const from = a[side], to = b[side], length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, nx0 = -(to[1] - from[1]) / length, nz0 = (to[0] - from[0]) / length, inward = (cx - from[0]) * nx0 + (cz - from[1]) * nz0 > 0 ? 1 : -1, across = cuts(length, [], 1), up = cuts(top - low, [], 1.2);
      for (let i = 1; i < across.length; i++) for (let j = 1; j < up.length; j++) {
        const p0 = lerp2(from, to, across[i - 1] / length), p1 = lerp2(from, to, across[i] / length), y0 = low + up[j - 1], y1 = low + up[j];
        m.quad(look.dado, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], [nx0 * inward, 0, nz0 * inward], [[across[i - 1] / 1.9, y0 / .95], [across[i] / 1.9, y0 / .95], [across[i] / 1.9, y1 / .95], [across[i - 1] / 1.9, y1 / .95]], look.dadoTint, rooms, [.62, .62, .7, .7]);
      }
    }
    m.quad('plain', [[a[0][0], top, a[0][1]], [a[1][0], top, a[1][1]], [b[1][0], top, b[1][1]], [b[0][0], top, b[0][1]]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], look.ceiling, rooms, [.6, .6, .6, .6]);
  }
  const gap = ROOM.gap.poly, at = (x: number, a: P2, b: P2): P2 => [x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])];
  pit(m, [at(CHASM.x0, gap[0], gap[1]), at(CHASM.x1, gap[0], gap[1]), at(CHASM.x1, gap[3], gap[2]), at(CHASM.x0, gap[3], gap[2])], 0, CHASM.depth, STYLE.gap.dadoTint, ['gap']);
  pit(m, [[TRAPDOOR.x0, TRAPDOOR.z0], [TRAPDOOR.x1, TRAPDOOR.z0], [TRAPDOOR.x1, TRAPDOOR.z1], [TRAPDOOR.x0, TRAPDOOR.z1]], 0, TRAPDOOR.depth, STYLE.passage.dadoTint, ['gallery']);
}
const WHITE: Rgb = [1, 1, 1];

/**
 * What only the TV's cutaway sees: the dark block the rooms are cut out of, the tops of the walls, and the brass ducts the
 * gremlins run through. Walls are drawn from inside only, so a camera outside the house looks straight in.
 */
export function buildCutaway(m: Mesher) {
  const slab = rgb('#221c30'), brass = rgb('#c08c3c'), up = new Vector3(0, 1, 0), along = new Vector3(), turn = new Quaternion(), matrix = new Matrix4(), one = new Vector3(1, 1, 1), mid = new Vector3();
  const shrink = (corners: readonly P2[]): P2[] => { const cx = corners.reduce((sum, p) => sum + p[0], 0) / corners.length, cz = corners.reduce((sum, p) => sum + p[1], 0) / corners.length; return corners.map(p => [cx + (p[0] - cx) * .96, cz + (p[1] - cz) * .96]); };
  const gap = ROOM.gap.poly, across = (x: number, a: P2, b: P2): P2 => [x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])];
  // The block: the whole plan, with holes where something goes below the ground floor.
  const outer: P2[] = [[PLAN.x0, PLAN.z0], [PLAN.x1, PLAN.z0], [PLAN.x1, PLAN.z1], [PLAN.x0, PLAN.z1]];
  const holes: P2[][] = [[...ROOM.boiler.poly], shrink([across(CHASM.x0, gap[0], gap[1]), across(CHASM.x1, gap[0], gap[1]), across(CHASM.x1, gap[3], gap[2]), across(CHASM.x0, gap[3], gap[2])]), shrink([[TRAPDOOR.x0, TRAPDOOR.z0], [TRAPDOOR.x1, TRAPDOOR.z0], [TRAPDOOR.x1, TRAPDOOR.z1], [TRAPDOOR.x0, TRAPDOOR.z1]]), ...PASSAGES.filter(passage => passage.rooms.includes('boiler')).map(passage => shrink([passage.a[0], passage.a[1], passage.b[1], passage.b[0]]))];
  const all = [...outer, ...holes.flat()];
  for (const face of ShapeUtils.triangulateShape(outer.map(p => new Vector2(p[0], p[1])), holes.map(hole => hole.map(p => new Vector2(p[0], p[1]))))) {
    const [a, b, c] = face.map(index => all[index]), flip = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    for (const p of flip ? [a, c, b] : [a, b, c]) m.vertex('plain', p[0], -.06, p[1], 0, 1, 0, 0, 0, slab, null, .55);
  }
  for (const room of ROOMS) room.poly.forEach((_, edge) => {
    const wall = wallFrame(room, edge), tone = rgb(room.tone), top = room.y + room.h, out = .26;
    // The top of each wall, except the ones nearest the camera: those would draw a bar across the room they belong to.
    if (wall.nz > -.5) { const x1 = wall.x + wall.ux * wall.length, z1 = wall.z + wall.uz * wall.length; m.quad('plain', [[wall.x, top, wall.z], [x1, top, z1], [x1 - wall.nx * out, top, z1 - wall.nz * out], [wall.x - wall.nx * out, top, wall.z - wall.nz * out]], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], [tone[0] * .5, tone[1] * .5, tone[2] * .5], null); }
    // A raised room stands on a plinth.
    if (room.y > .1) { const x1 = wall.x + wall.ux * wall.length, z1 = wall.z + wall.uz * wall.length; m.quad('plain', [[wall.x, 0, wall.z], [x1, 0, z1], [x1, room.y, z1], [wall.x, room.y, wall.z]], [-wall.nx, 0, -wall.nz], [[0, 0], [0, 0], [0, 0], [0, 0]], slab, null, [1.6, 1.6, 1.6, 1.6]); }
  });
  for (const duct of DUCTS) {
    along.set(duct.b[0] - duct.a[0], duct.b[1] - duct.a[1], duct.b[2] - duct.a[2]); const length = along.length();
    m.add('plain', new CylinderGeometry(.15, .15, length, 7, 1, true), matrix.compose(mid.set((duct.a[0] + duct.b[0]) / 2, (duct.a[1] + duct.b[1]) / 2, (duct.a[2] + duct.b[2]) / 2), turn.setFromUnitVectors(up, along.divideScalar(length)), one), brass, null, 1.15);
    m.add('plain', new SphereGeometry(.2, 7, 5), matrix.makeTranslation(duct.a[0], duct.a[1], duct.a[2]), brass, null, 1.15);
  }
}
