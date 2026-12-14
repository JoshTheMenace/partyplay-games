import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { heldToys } from '../src/hands';

test('the glove stays clear of the face in both eyes and on a delayed TV camera', () => {
  const camera = new PerspectiveCamera(66, 16 / 9, .05, 80), fit = heldToys();
  for (const yaw of [-2, 0, .8]) for (const pitch of [-1, 0, 1]) for (const side of ['left', 'right'] as const) {
    camera.position.set(1, 1.65, 5);
    camera.rotation.set(pitch, yaw, .1, 'YXZ'); camera.updateMatrixWorld();
    const q = camera.quaternion, ray = new Vector3(0, 0, -1).applyQuaternion(q);
    for (const at of [new Vector3(0, 0, -.01), new Vector3(4, -2, 5), new Vector3(0, 3, 0), null]) {
      const palm = at?.applyQuaternion(q).add(camera.position).toArray();
      const { hand, lamp, aim, leftGlove } = fit(camera.position, q, ray.toArray(), at ? side : null, palm, palm);
      assert.deepEqual(aim, ray);
      assert.equal(leftGlove, side === 'left');
      for (const [held, sign] of [[hand, 1], [lamp, -1]] as const) {
        const projected = held.clone().project(camera);
        assert.ok(projected.x * sign * (side === 'right' ? 1 : -1) > .3);
        assert.ok(projected.y < -.2 && projected.y > -1);
        assert.ok(held.clone().applyMatrix4(camera.matrixWorldInverse).z <= -.539);
      }
    }
  }
});
