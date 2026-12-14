import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, Vector3 } from 'three';
import { ResourceScope } from '../../party-runtime/src/resources';
import { bendArm, buildWearer } from '../src/wearer';
import { restPose } from '../src/pose';

test('elbows keep a consistent reach through rotation, folded arms, and tracked hands beyond reach', () => {
  const shoulder = new Vector3(.8, 1.7, -.1), elbow = new Vector3();
  for (const side of [-1, 1]) for (const yaw of [0, Math.PI / 2, Math.PI]) {
    for (const delta of [[0, 0, 0], [0, .6, 0], [side * .15, -.2, .09], [-.3, .2, -.25], [0, 0, -1.5]]) {
      const palm = shoulder.clone().add(new Vector3(...delta));
      bendArm(elbow, shoulder, palm, side, yaw);
      const expected = Math.max(.31, shoulder.distanceTo(palm) / 2);
      for (const end of [shoulder, palm]) assert(Math.abs(elbow.distanceTo(end) - expected) < 1e-7);
    }
  }
});

test('the mirror figure follows palms, falls back to fingertips, and rests the arms when tracking stops', () => {
  const scope = new ResourceScope(), root = new Group(), head = new Group();
  head.position.set(0, 1.6, 0);
  const figure = buildWearer(scope, root, head);
  figure.follow({ ...restPose(), hands: { left: [-.2, 1.3, -.35], right: [.2, 1.3, -.35] }, palms: { left: [-.2, 1.2, -.25] } });
  assert.deepEqual(figure.hands.map(hand => hand.position.toArray()), [[-.2, 1.2, -.25], [.2, 1.3, -.35]]);
  figure.follow(restPose(), 2);
  assert.equal(head.parent, root); assert.equal(figure.hands[0].position.x, -.5);
  root.updateMatrixWorld(true);
  let draws = 0;
  root.traverse(node => { if (node instanceof Mesh) { draws++; assert(node.matrixWorld.elements.every(Number.isFinite)); } });
  assert(draws <= 12 && draws >= 8);
  scope.dispose();
});
