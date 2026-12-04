/**
 * What only the wearer's eyes see, glued to a first-person camera: cream on the visor, and an arrow at the edge of the view
 * for anything coming from outside it. The glasses' field of view is narrow, so nothing is allowed to arrive unannounced.
 */
import { Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Camera, type Vector3 } from 'three';
import type { ResourceScope } from '../../../../party-runtime/src/resources';
import { VISOR, type Kind } from '../model';
import { blobKind, edgeCue, type Blob } from '../visor';
import { SPLAT_TINT, type Kit } from './kit';

/** Drawn only by a first-person camera (the glasses, the TV's inset). Free in party-xr's layer table. */
export const VISOR_LAYER = 7;
const DEPTH = .6, CUES = 6;
export function buildEyes(scope: ResourceScope, kit: Kit) {
  const group = new Group(), square = scope.own(new PlaneGeometry(1, 1)), flat = (map = false) => scope.own(new MeshBasicMaterial({ ...(map ? { map: kit.splat, alphaTest: .5 } : {}), depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  const blobs = Array.from({ length: VISOR.max }, () => { const mesh = new Mesh(square, flat(true)); mesh.renderOrder = 800; return mesh; });
  const cues = Array.from({ length: CUES }, () => { const mesh = new Mesh(kit.triangle, flat()); mesh.renderOrder = 810; return mesh; });
  group.add(...blobs, ...cues); for (const child of group.children) { child.layers.set(VISOR_LAYER); child.visible = false; }
  scope.defer(() => group.removeFromParent());
  let used = 0, tanX = .7, tanY = .45; const tint = new Color();
  return {
    group,
    /** Glue the layer to a first-person camera and let that camera draw it. */
    wear(camera: Camera) { camera.add(group); camera.layers.enable(VISOR_LAYER); },
    /** Half the field of view as tangents, across and up: read from the camera's projection, so real glasses report their own. */
    see(camera: Camera) { const e = camera.projectionMatrix.elements; if (e[0] > 0 && e[5] > 0) { tanX = 1 / e[0]; tanY = 1 / e[5]; } },
    cream(list: readonly Blob[]) {
      blobs.forEach((mesh, index) => {
        const blob = list[index]; mesh.visible = !!blob; if (!blob) return;
        // Wiped or dripping away, a blob shrinks and slides rather than fading: no blending this close to the eyes.
        const left = Math.max(0, Math.min(1, blob.left)), s = (.35 + .65 * Math.sqrt(left)) * 2.4 * DEPTH;
        mesh.position.set(blob.x * DEPTH, (blob.y - (1 - left) * .08) * DEPTH, -DEPTH); mesh.scale.set(blob.rx * s, blob.ry * s * (1.25 - .25 * left), 1); mesh.rotation.z = (blob.id % 7 - 3) * .16;
        mesh.material.color.set(SPLAT_TINT[blobKind(blob)]);
      });
    },
    begin() { used = 0; },
    /** Warn of something at `at` (head axes: right, up, back) if it is outside the view. `urgency` 0–1 sizes the arrow. */
    cue(at: Vector3, color: string | Kind, urgency: number) {
      const edge = used < CUES ? edgeCue([at.x, at.y, at.z], tanX, tanY) : null; if (!edge) return;
      const mesh = cues[used++]; mesh.visible = true; mesh.position.set(edge.x, edge.y, -1); mesh.rotation.z = edge.turn; mesh.scale.setScalar(.022 + .03 * Math.max(0, Math.min(1, urgency)));
      mesh.material.color.copy(tint.set(color in SPLAT_TINT ? SPLAT_TINT[color as Kind] : color));
    },
    end() { for (let i = used; i < CUES; i++) cues[i].visible = false; },
  };
}
export type Eyes = ReturnType<typeof buildEyes>;
