/**
 * The Blender kit (tools/build-assets.py): one GLB, every model as two geometries. `tint` is the model's pure-white parts,
 * which take a wall or driver colour; `fixed` is everything else, coloured per vertex. No textures, two shared materials.
 */
import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, Mesh, MeshLambertMaterial, Object3D, type Matrix4, type MeshStandardMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceScope } from '../../../../party-runtime/src/resources';

export type Part = { tint: BufferGeometry | null; fixed: BufferGeometry | null };
export type Kit = { part(name: string): Part; paint: MeshLambertMaterial; white: MeshLambertMaterial };

let base = '/games/tiny-town-tantrum/';
export function setAssetBase(value: string) { base = value.endsWith('/') ? value : `${value}/`; }

export async function loadKit(scope: ResourceScope): Promise<Kit> {
  const response = await fetch(`${base}models/town.glb`, { signal: scope.signal });
  if (!response.ok) throw new Error(`The town's models did not load (${response.status}).`);
  const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), ''), parts = new Map<string, Part>();
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const tint: BufferGeometry[] = [], fixed: BufferGeometry[] = [];
    node.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const color = (object.material as MeshStandardMaterial).color, plain = Math.min(color.r, color.g, color.b) > .98;
      let geometry = (object.geometry as BufferGeometry).clone().applyMatrix4(object.matrixWorld);
      for (const key of Object.keys(geometry.attributes)) if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
      if (geometry.index) { const flat = geometry.toNonIndexed(); geometry.dispose(); geometry = flat; }
      if (!plain) { const count = geometry.attributes.position.count, rgb = new Float32Array(count * 3); for (let i = 0; i < count; i++) rgb.set([color.r, color.g, color.b], i * 3); geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3)); }
      (plain ? tint : fixed).push(geometry);
    });
    const merge = (list: BufferGeometry[]) => { if (!list.length) return null; const merged = list.length > 1 ? mergeGeometries(list) : list[0]; if (list.length > 1) for (const item of list) item.dispose(); return scope.own(merged); };
    parts.set(node.name, { tint: merge(tint), fixed: merge(fixed) });
  }
  gltf.scene.traverse(object => { if (object instanceof Mesh) { object.geometry.dispose(); (object.material as MeshStandardMaterial).dispose(); } });
  return {
    part(name) { const part = parts.get(name); if (!part) throw new Error(`The town kit has no "${name}".`); return part; },
    paint: scope.own(new MeshLambertMaterial({ vertexColors: true })), white: scope.own(new MeshLambertMaterial({ color: '#ffffff' })),
  };
}
/** One model as a pair of meshes under a group. `color` tints its white parts. */
export function modelOf(kit: Kit, name: string, color?: MeshLambertMaterial, paint = kit.paint) {
  const part = kit.part(name), meshes: Mesh[] = [];
  if (part.tint) meshes.push(new Mesh(part.tint, color ?? kit.white)); if (part.fixed) meshes.push(new Mesh(part.fixed, paint));
  return meshes;
}
/** A model drawn many times: its tinted and fixed halves share one set of instance matrices. */
export class Flock {
  private meshes: InstancedMesh[] = [];
  private tinted: InstancedMesh | null = null;
  constructor(scope: ResourceScope, kit: Kit, name: string, readonly max: number, parent: Object3D) {
    const part = kit.part(name), white = new Color('#ffffff');
    for (const geometry of [part.tint, part.fixed]) {
      if (!geometry) continue;
      const mesh = new InstancedMesh(geometry, geometry === part.tint ? kit.white : kit.paint, max);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
      if (geometry === part.tint) { this.tinted = mesh; for (let i = 0; i < max; i++) mesh.setColorAt(i, white); }
      this.meshes.push(mesh); parent.add(mesh); scope.defer(() => { mesh.removeFromParent(); mesh.dispose(); });
    }
  }
  put(index: number, matrix: Matrix4, color?: Color) { for (const mesh of this.meshes) mesh.setMatrixAt(index, matrix); if (color) this.tinted?.setColorAt(index, color); }
  show(count: number) { for (const mesh of this.meshes) { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; } }
  layer(layer: number) { for (const mesh of this.meshes) mesh.layers.set(layer); }
}
const dummy = new Object3D();
/** Compose a matrix from a position, a heading, a scale and (for tumbling things) pitch and roll. The result is shared: use it at once. */
export function place(x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx, pitch = 0, roll = 0): Matrix4 { dummy.position.set(x, y, z); dummy.rotation.set(pitch, yaw, roll, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); return dummy.matrix; }
export type Spring = { x: number; v: number };
/** A bouncy follow: overshoots a little, settles in about a third of a second. Stable at any frame rate. */
export function spring(s: Spring, target: number, dt: number, stiffness = 220, damping = 13) { for (let left = Math.min(dt, .25); left > 1e-6; left -= 1 / 120) { const h = Math.min(left, 1 / 120); s.v += ((target - s.x) * stiffness - s.v * damping) * h; s.x += s.v * h; } return s.x; }
