import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, InstancedMesh, Matrix4, Vector3 } from 'three';
import { ResourceScope } from '../../../party-runtime/src/resources';
import { restPose } from '../../../party-xr/src/pose';
import { buildAvatar } from '../src/render/avatar';

test('Splat Cam attaches marks to the turning jacket on the contact frame and removes them on rewind', t => {
  const scope = new ResourceScope();
  t.after(scope.dispose);
  const avatar = buildAvatar(scope, { head: scope.own(new BufferGeometry()) });
  const pose = restPose(), marks = [0, 0, 0, 26], blobs: InstancedMesh[] = [];
  avatar.group.traverse(o => { if (o instanceof InstancedMesh) blobs.push(o); });
  assert.equal(blobs.length, 2);
  const seek = (at: number) => {
    avatar.update(pose, 1, 1.6, marks, at);
    avatar.group.updateMatrixWorld();
    return blobs.every(mesh => at >= 26 ? mesh.count > 0 : mesh.count === 0);
  };
  assert(seek(25));
  assert(seek(26));
  const spill = blobs.find(o => o.parent?.type === 'Mesh')!;
  const local = new Matrix4(), next = new Matrix4();
  spill.getMatrixAt(0, local);
  const position = () => new Vector3().setFromMatrixPosition(local).applyMatrix4(spill.matrixWorld);
  const before = position();
  pose.head.q = [0, Math.sin(.73), 0, Math.cos(.73)];
  assert(seek(36));
  spill.getMatrixAt(0, next);
  assert(next.equals(local));
  assert(before.distanceTo(position()) > .05);
  assert(seek(25));
});
