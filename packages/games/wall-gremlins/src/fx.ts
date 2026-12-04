/**
 * Things that give off their own light. `Glow` is one unlit mesh for bulbs, flames, window panes and eyes; `Sprites` is one
 * instanced mesh of soft additive discs that always face the eye: lamp halos, hop wisps, sparks, steam, stars. Both flicker
 * in the vertex shader from a shared clock, and both dim with the house lights where they are told to.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { ResourceScope } from '../../../party-runtime/src/index';

export type FxUniforms = { time: { value: number }; lamps: { value: number } };
type Rgb = readonly [number, number, number];
/** flick = (phase 0–1, how deep the flicker goes 0–1, how much it obeys the house lights 0–1). */
const FLICKER = /* glsl */`
uniform float time; uniform float lamps;
float flicker(vec3 f) { return (1.0 - f.y * (.5 + .5 * sin(time * (7.0 + f.x * 5.0) + f.x * 40.0) * sin(time * 2.3 + f.x * 17.0))) * mix(1.0, lamps, f.z); }`;
const FADE = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
#else
  float fogFactor = 0.0;
#endif`;

const point = new Vector3();
export class Glow {
  private position: number[] = []; private glow: number[] = []; private flick: number[] = []; private parts = 0;
  /** `lamp` 1 goes out with the house lights; 0 (a window, a fire, an eye) does not. */
  add(geometry: BufferGeometry, matrix: Matrix4, color: Rgb, flicker = 0, lamp = 0) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry, position = source.getAttribute('position'), phase = (this.parts++ * .618) % 1;
    for (let i = 0; i < position.count; i++) { point.fromBufferAttribute(position, i).applyMatrix4(matrix); this.position.push(point.x, point.y, point.z); this.glow.push(color[0], color[1], color[2]); this.flick.push(phase, flicker, lamp); }
    if (source !== geometry) source.dispose(); geometry.dispose();
  }
  get empty() { return !this.position.length; }
  geometry() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3)); geometry.setAttribute('glow', new BufferAttribute(new Float32Array(this.glow), 3)); geometry.setAttribute('flick', new BufferAttribute(new Float32Array(this.flick), 3));
    return geometry;
  }
}
/** The unlit material for `Glow` geometry. Instanced meshes may tint it per instance. */
export function glowMaterial(scope: ResourceScope, shared: FxUniforms) {
  const material = scope.own(new ShaderMaterial({
    fog: true, uniforms: UniformsUtils.merge([UniformsLib.fog]),
    vertexShader: /* glsl */`
attribute vec3 glow; attribute vec3 flick;
varying vec3 vGlow;
#include <common>
#include <fog_pars_vertex>
${FLICKER}
void main() {
  vGlow = glow * flicker(flick);
  #ifdef USE_INSTANCING_COLOR
    vGlow *= instanceColor;
  #endif
  #ifdef USE_INSTANCING
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  #else
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  #endif
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
    fragmentShader: /* glsl */`
varying vec3 vGlow;
#include <common>
#include <fog_pars_fragment>
void main() {
  ${FADE}
  gl_FragColor = vec4(vGlow * (1.0 - fogFactor * .6), 1.0);
  #include <colorspace_fragment>
}`,
  }));
  Object.assign(material.uniforms, shared); return material;
}

/** Up to `capacity` soft discs. Set them, then `commit(count)`. */
export class Sprites {
  readonly mesh: Mesh;
  private centre: InstancedBufferAttribute; private tone: InstancedBufferAttribute; private flick: InstancedBufferAttribute; private geometry: InstancedBufferGeometry;
  constructor(scope: ResourceScope, capacity: number, shared: FxUniforms) {
    const geometry = this.geometry = scope.own(new InstancedBufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.centre = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3); this.tone = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4); this.flick = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    for (const attribute of [this.centre, this.tone, this.flick]) attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('centre', this.centre); geometry.setAttribute('tone', this.tone); geometry.setAttribute('flick', this.flick); geometry.instanceCount = 0;
    const material = scope.own(new ShaderMaterial({
      fog: true, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: UniformsUtils.merge([UniformsLib.fog]),
      vertexShader: /* glsl */`
attribute vec3 centre; attribute vec4 tone; attribute vec3 flick;
varying vec2 vAt; varying vec3 vTone;
#include <common>
#include <fog_pars_vertex>
${FLICKER}
void main() {
  vAt = position.xy * 2.0; vTone = tone.rgb * flicker(flick);
  vec4 mvPosition = modelViewMatrix * vec4(centre, 1.0);
  // Pull the disc a little toward the eye so a wall right behind a lamp does not slice its halo in half.
  float away = length(mvPosition.xyz); mvPosition.xyz *= 1.0 - min(tone.a * .45, away * .5) / max(away, .001);
  mvPosition.xy += position.xy * tone.a;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: /* glsl */`
varying vec2 vAt; varying vec3 vTone;
#include <common>
#include <fog_pars_fragment>
void main() {
  float soft = max(0.0, 1.0 - dot(vAt, vAt)); soft *= soft;
  ${FADE}
  gl_FragColor = vec4(vTone * soft * (1.0 - fogFactor), 1.0);
  #include <colorspace_fragment>
}`,
    }));
    Object.assign(material.uniforms, shared);
    this.mesh = new Mesh(geometry, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  set(index: number, x: number, y: number, z: number, size: number, color: Rgb, gain = 1, flicker = 0, lamp = 0) {
    this.centre.setXYZ(index, x, y, z); this.tone.setXYZW(index, color[0] * gain, color[1] * gain, color[2] * gain, size); this.flick.setXYZ(index, (index * .618) % 1, flicker, lamp);
  }
  commit(count: number) { this.geometry.instanceCount = count; this.centre.needsUpdate = this.tone.needsUpdate = this.flick.needsUpdate = true; }
}
