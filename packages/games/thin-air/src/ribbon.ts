/**
 * Ink meshes. A stroke is a five-sided tube in world space, so it is correct in both eyes with no per-eye work. One
 * geometry holds every stroke of a layer and is drawn twice: a core that is white-hot where it faces the eye and the
 * stroke's colour at its edge, and a larger additive shell for the glow. Two draw calls a layer at any amount of ink
 * (three on the TV, which also draws the light the ink casts on the floor).
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import { INK, type P3 } from './ink';
import type { Line } from './sketch';
export type { Line } from './sketch';
import { COLORS } from './types';

const SIDES = 5, TINTS = COLORS.map(color => new Color(color));


const VERTEX = `
attribute vec3 tint; uniform float uWidth; uniform float uGrow; uniform float uFloor; varying vec3 vTint; varying vec3 vNormal; varying vec3 vView;
void main() {
  // The normal's length carries the taper at a stroke's ends; the width is a uniform, so it can be tuned while drawing.
  vec3 p = position + normal * (uWidth * uGrow);
  if (uFloor > -100.0) p.y = uFloor;
  vec4 at = modelViewMatrix * vec4(p, 1.0);
  vTint = tint; vNormal = normalMatrix * normal; vView = -at.xyz; gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = `
uniform float uGlow; uniform float uFocus; uniform float uDepth; uniform float uPulse; uniform float uFloor; varying vec3 vTint; varying vec3 vNormal; varying vec3 vView;
void main() {
  float facing = max(dot(normalize(vNormal), normalize(vView)), 0.0);
  // Depth cue for a flat screen: ink in front of the focus distance is brighter and warmer, ink behind it dimmer and cooler.
  float near = clamp((uFocus - length(vView)) / 0.45, -1.0, 1.0);
  vec3 lit = mix(vTint, near > 0.0 ? vec3(1.0) : vTint * vec3(0.55, 0.7, 1.0), abs(near) * uDepth) * (1.0 + near * uDepth * 0.6);
  if (uFloor > -100.0) gl_FragColor = vec4(vTint, uGlow * (1.0 + uPulse));
  else if (uGlow > 0.0) gl_FragColor = vec4(lit, facing * facing * uGlow * (1.0 + uPulse * 2.0));
  else gl_FragColor = vec4(mix(lit, vec3(1.0), pow(facing, 2.5) * 0.6 + uPulse * 0.5) * (0.5 + 0.5 * facing), 1.0);
  #include <colorspace_fragment>
}`;
/**
 * The materials every ribbon of a scene shares. `depth` is the strength of the distance cue (0 in the glasses, where two
 * eyes do that job). `pool` adds the light the ink casts on the floor under it: on a flat screen that is what says how far
 * away a line is. The glasses do not draw it (the real floor is somewhere else).
 */
export function inkMaterials(scope: ResourceScope, depth: number, pool = false) {
  const make = (grow: number, glow: number, floor = -1000) => scope.own(new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uWidth: { value: .0055 }, uGrow: { value: grow }, uGlow: { value: glow }, uFocus: { value: 1 }, uDepth: { value: depth }, uPulse: { value: 0 }, uFloor: { value: floor } },
    ...(glow ? { transparent: true, blending: AdditiveBlending, depthWrite: false } : {}),
  }));
  const core = make(1, 0), glow = make(3, .4), floor = pool ? make(5, .09, .003) : null, all = [core, glow, ...(floor ? [floor] : [])];
  return {
    core, glow, floor,
    focus(distance: number) { for (const material of all) material.uniforms.uFocus.value = distance; },
    /** Line radius in metres and glow strength 0–1: the tuning panel's ink width and glow. */
    style(width: number, strength: number) { for (const material of all) material.uniforms.uWidth.value = width; glow.uniforms.uGlow.value = strength; },
    /** Height of the surface the pool is cast on, in the ribbons' own space. */
    ground(y: number) { if (floor) floor.uniforms.uFloor.value = y; },
    /** 0–1: the reveal flares the whole drawing and lets it settle. */
    pulse(amount: number) { for (const material of all) material.uniforms.uPulse.value = amount; },
  };
}
export type InkMaterials = ReturnType<typeof inkMaterials>;

export class Ribbon {
  readonly group = new Group();
  /** Middle, half-diagonal and lowest point of the ink's bounding box, for framing a camera. `points` is 0 when there is no ink. */
  readonly center = new Vector3(); radius = 0; low = 0; points = 0;
  private geometry = new BufferGeometry();
  private position: Float32Array; private normal: Float32Array; private tint: Float32Array;
  // A one-point stroke needs a second ring to draw its dot. Reserve one spare per stroke.
  constructor(scope: ResourceScope, materials: InkMaterials, private maxPoints = INK.points + INK.strokes) {
    const vertices = (maxPoints + 2) * SIDES;
    this.position = new Float32Array(vertices * 3); this.normal = new Float32Array(vertices * 3); this.tint = new Float32Array(vertices * 3);
    for (const [name, array] of [['position', this.position], ['normal', this.normal], ['tint', this.tint]] as const) this.geometry.setAttribute(name, new BufferAttribute(array, 3));
    this.geometry.setIndex(new BufferAttribute(new (vertices > 65535 ? Uint32Array : Uint16Array)(maxPoints * SIDES * 6), 1)); this.geometry.setDrawRange(0, 0);
    scope.own(this.geometry);
    const core = new Mesh(this.geometry, materials.core), glow = new Mesh(this.geometry, materials.glow);
    // The bounding sphere is not kept up to date; the ink is always in view anyway.
    core.frustumCulled = glow.frustumCulled = false; glow.renderOrder = 2; this.group.add(core, glow);
    if (materials.floor) { const pool = new Mesh(this.geometry, materials.floor); pool.frustumCulled = false; pool.renderOrder = 1; this.group.add(pool); }
  }
  /** Rebuild from lines. Call when the ink changed, not every frame. */
  set(lines: readonly Line[]) {
    const { position, normal, tint } = this, index = this.geometry.index!.array as Uint16Array;
    let vertex = 0, element = 0, used = 0, minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const line of lines) {
      // A dot is a short upright stub.
      const pts = line.pts.length === 1 ? [line.pts[0], [line.pts[0][0], line.pts[0][1] + .004, line.pts[0][2]] as P3] : line.pts, count = Math.min(pts.length, this.maxPoints - used);
      if (count < 2) continue;
      const color = TINTS[line.c] ?? TINTS[0];
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < count; i++) {
        const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(count - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const length = Math.hypot(tx, ty, tz) || 1; tx /= length; ty /= length; tz /= length;
        // Carry the previous normal along the line (parallel transport) so the tube does not twist; restart it when it degenerates.
        let dot = nx * tx + ny * ty + nz * tz; nx -= tx * dot; ny -= ty * dot; nz -= tz * dot; let size = Math.hypot(nx, ny, nz);
        if (size < 1e-4) { if (Math.abs(ty) < .9) { nx = -tz; ny = 0; nz = tx; } else { nx = 0; ny = tz; nz = -ty; } dot = nx * tx + ny * ty + nz * tz; nx -= tx * dot; ny -= ty * dot; nz -= tz * dot; size = Math.hypot(nx, ny, nz) || 1; }
        nx /= size; ny /= size; nz /= size;
        const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, taper = i === 0 || i === count - 1 ? .45 : 1;
        for (let side = 0; side < SIDES; side++) {
          const angle = side / SIDES * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), ox = nx * c + bx * s, oy = ny * c + by * s, oz = nz * c + bz * s, at = vertex * 3;
          position[at] = p[0]; position[at + 1] = p[1]; position[at + 2] = p[2];
          normal[at] = ox * taper; normal[at + 1] = oy * taper; normal[at + 2] = oz * taper; tint[at] = color.r; tint[at + 1] = color.g; tint[at + 2] = color.b;
          if (i) { const next = (side + 1) % SIDES, low = vertex - side - SIDES, high = vertex - side; index[element++] = low + side; index[element++] = low + next; index[element++] = high + side; index[element++] = low + next; index[element++] = high + next; index[element++] = high + side; }
          vertex++;
        }
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
      used += count;
    }
    for (const name of ['position', 'normal', 'tint']) { const attribute = this.geometry.getAttribute(name) as BufferAttribute; attribute.needsUpdate = true; }
    this.geometry.index!.needsUpdate = true; this.geometry.setDrawRange(0, element); this.points = used;
    if (used) { this.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2); this.radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2; this.low = minY; } else this.radius = 0;
  }
}
