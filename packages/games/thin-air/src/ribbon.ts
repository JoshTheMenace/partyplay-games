/**
 * Ink meshes. A stroke is a five-sided tube in world space, so it is correct in both eyes with no per-eye work. One
 * geometry holds every stroke of a layer and is drawn twice: a core that is white-hot where it faces the eye and the
 * stroke's colour at its edge, and a larger additive shell for the glow. Two draw calls a layer at any amount of ink.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';
import type { P3 } from './ink';
import { COLORS } from './types';

const SIDES = 5, TINTS = COLORS.map(color => new Color(color));
export type Line = { c: number; pts: readonly P3[] };

const VERTEX = `
attribute vec3 tint; uniform float uGrow; varying vec3 vTint; varying vec3 vNormal; varying vec3 vView;
void main() {
  vec4 at = modelViewMatrix * vec4(position + normal * uGrow, 1.0);
  vTint = tint; vNormal = normalMatrix * normal; vView = -at.xyz; gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = `
uniform float uGlow; uniform float uFocus; uniform float uDepth; varying vec3 vTint; varying vec3 vNormal; varying vec3 vView;
void main() {
  float facing = max(dot(normalize(vNormal), normalize(vView)), 0.0);
  // Depth cue for a flat screen: ink in front of the focus distance is brighter, ink behind it dimmer.
  float depth = 1.0 - uDepth * clamp((length(vView) - uFocus) / 0.6, -1.0, 1.0);
  if (uGlow > 0.0) gl_FragColor = vec4(vTint * depth, facing * facing * uGlow);
  else gl_FragColor = vec4(mix(vTint, vec3(1.0), pow(facing, 2.5) * 0.6) * (0.5 + 0.5 * facing) * depth, 1.0);
  #include <colorspace_fragment>
}`;
/** The two materials every ribbon of a scene shares. `depth` is the strength of the distance cue (0 in the glasses). */
export function inkMaterials(scope: ResourceScope, depth: number) {
  const make = (grow: number, glow: number) => scope.own(new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uGrow: { value: grow }, uGlow: { value: glow }, uFocus: { value: 1 }, uDepth: { value: depth } },
    ...(glow ? { transparent: true, blending: AdditiveBlending, depthWrite: false } : {}),
  }));
  const core = make(0, 0), glow = make(.011, .42);
  return { core, glow, focus(distance: number) { core.uniforms.uFocus.value = glow.uniforms.uFocus.value = distance; } };
}
export type InkMaterials = ReturnType<typeof inkMaterials>;

export class Ribbon {
  readonly group = new Group();
  /** Middle and half-diagonal of the ink's bounding box, for framing a camera. `points` is 0 when there is no ink. */
  readonly center = new Vector3(); radius = 0; points = 0;
  private geometry = new BufferGeometry();
  private position: Float32Array; private normal: Float32Array; private tint: Float32Array;
  constructor(scope: ResourceScope, materials: InkMaterials, private maxPoints: number, private width = .0055) {
    const vertices = (maxPoints + 2) * SIDES;
    this.position = new Float32Array(vertices * 3); this.normal = new Float32Array(vertices * 3); this.tint = new Float32Array(vertices * 3);
    for (const [name, array] of [['position', this.position], ['normal', this.normal], ['tint', this.tint]] as const) this.geometry.setAttribute(name, new BufferAttribute(array, 3));
    this.geometry.setIndex(new BufferAttribute(new (vertices > 65535 ? Uint32Array : Uint16Array)(maxPoints * SIDES * 6), 1)); this.geometry.setDrawRange(0, 0);
    scope.own(this.geometry);
    const core = new Mesh(this.geometry, materials.core), glow = new Mesh(this.geometry, materials.glow);
    // The bounding sphere is not kept up to date; the ink is always in view anyway.
    core.frustumCulled = glow.frustumCulled = false; glow.renderOrder = 2; this.group.add(core, glow);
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
        const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, taper = this.width * (i === 0 || i === count - 1 ? .45 : 1);
        for (let side = 0; side < SIDES; side++) {
          const angle = side / SIDES * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), ox = nx * c + bx * s, oy = ny * c + by * s, oz = nz * c + bz * s, at = vertex * 3;
          position[at] = p[0] + ox * taper; position[at + 1] = p[1] + oy * taper; position[at + 2] = p[2] + oz * taper;
          normal[at] = ox; normal[at + 1] = oy; normal[at + 2] = oz; tint[at] = color.r; tint[at + 1] = color.g; tint[at + 2] = color.b;
          if (i) { const next = (side + 1) % SIDES, low = vertex - side - SIDES, high = vertex - side; index[element++] = low + side; index[element++] = low + next; index[element++] = high + side; index[element++] = low + next; index[element++] = high + next; index[element++] = high + side; }
          vertex++;
        }
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
      used += count;
    }
    for (const name of ['position', 'normal', 'tint']) { const attribute = this.geometry.getAttribute(name) as BufferAttribute; attribute.needsUpdate = true; }
    this.geometry.index!.needsUpdate = true; this.geometry.setDrawRange(0, element); this.points = used;
    if (used) { this.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2); this.radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2; } else this.radius = 0;
  }
}
