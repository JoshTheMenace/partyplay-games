/**
 * Sparks: one additive point cloud for everything small and bright (the trail behind the pen, the burst at the reveal,
 * the motes that give the TV's empty air some depth). One draw call, a fixed pool, nothing allocated while it runs.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector4, type Color } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/resources';

const VERTEX = `
attribute vec3 tint; attribute float fade; uniform float uSize; varying vec3 vTint; varying float vFade;
void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); vTint = tint; vFade = fade; gl_PointSize = uSize * (0.4 + 0.6 * fade) * projectionMatrix[1][1] / max(0.05, -at.z); gl_Position = projectionMatrix * at; }`;
const FRAGMENT = `
varying vec3 vTint; varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(vTint, (1.0 - d * d) * vFade);
  #include <colorspace_fragment>
}`;

export class Sparks {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private position: Float32Array; private tint: Float32Array; private fade: Float32Array; private velocity: Float32Array; private life: Float32Array; private span: Float32Array;
  private next = 0; private seed = 9;
  /** `size` is a spark's height in pixels on a 1000-pixel-high view at one metre. `drag` slows them; `rise` lifts them (m/s²). */
  constructor(scope: ResourceScope, private count: number, size: number, private drag = 2.5, private rise = 0) {
    const geometry = scope.own(new BufferGeometry());
    this.position = new Float32Array(count * 3); this.tint = new Float32Array(count * 3); this.fade = new Float32Array(count); this.velocity = new Float32Array(count * 3); this.life = new Float32Array(count); this.span = new Float32Array(count).fill(1);
    geometry.setAttribute('position', new BufferAttribute(this.position, 3)); geometry.setAttribute('tint', new BufferAttribute(this.tint, 3)); geometry.setAttribute('fade', new BufferAttribute(this.fade, 1));
    this.points = new Points(geometry, scope.own(new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uSize: { value: size } }, transparent: true, blending: AdditiveBlending, depthWrite: false })));
    // Sized against the height of whatever is being drawn into (an eye, the TV, its corner view), so sparks look the same on each.
    const viewport = new Vector4(), uniform = this.points.material.uniforms.uSize;
    this.points.onBeforeRender = renderer => { uniform.value = size * renderer.getCurrentViewport(viewport).w / 1000; };
    this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
  private random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296 - .5; }
  /** `n` sparks from a point, flying up to `speed` m/s in every direction and living `seconds`. */
  emit(x: number, y: number, z: number, color: Color, speed: number, seconds: number, n = 1, spread = 0) {
    for (let i = 0; i < n; i++) {
      const at = this.next = (this.next + 1) % this.count, a = at * 3;
      this.position[a] = x + this.random() * spread; this.position[a + 1] = y + this.random() * spread; this.position[a + 2] = z + this.random() * spread;
      this.velocity[a] = this.random() * 2 * speed; this.velocity[a + 1] = this.random() * 2 * speed; this.velocity[a + 2] = this.random() * 2 * speed;
      this.tint[a] = color.r; this.tint[a + 1] = color.g; this.tint[a + 2] = color.b; this.life[at] = this.span[at] = seconds * (.6 + (this.random() + .5) * .4);
    }
  }
  update(dtSeconds: number) {
    const slow = Math.exp(-this.drag * dtSeconds); let alive = false;
    for (let at = 0; at < this.count; at++) {
      if (this.life[at] <= 0) { if (this.fade[at]) { this.fade[at] = 0; alive = true; } continue; }
      const a = at * 3; alive = true; this.life[at] -= dtSeconds;
      this.velocity[a] *= slow; this.velocity[a + 1] = this.velocity[a + 1] * slow + this.rise * dtSeconds; this.velocity[a + 2] *= slow;
      this.position[a] += this.velocity[a] * dtSeconds; this.position[a + 1] += this.velocity[a + 1] * dtSeconds; this.position[a + 2] += this.velocity[a + 2] * dtSeconds;
      // In quickly, out slowly.
      const age = 1 - Math.max(0, this.life[at]) / this.span[at]; this.fade[at] = Math.min(1, age * 8) * (1 - age);
    }
    if (!alive) return;
    const geometry = this.points.geometry; geometry.getAttribute('position').needsUpdate = geometry.getAttribute('tint').needsUpdate = geometry.getAttribute('fade').needsUpdate = true;
  }
}
