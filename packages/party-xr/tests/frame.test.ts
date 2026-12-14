import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Vector3 } from 'three';
import { inputInFrame } from '../src/headset';
import type { XrInput } from '../src/input';

test('a current left pinch and head pose agree in a moved, turned and resized board', () => {
  const stage = new Group(), board = new Group();
  stage.position.set(.4, .6, -.2); stage.rotation.y = Math.PI / 3;
  stage.add(board); board.rotation.y = Math.PI / 6; board.scale.setScalar(1.7);
  const local = (x: number) => board.localToWorld(new Vector3(x, 1, 0)).toArray();
  const input: XrInput = {
    mode: 'ar', worn: true, hands: {}, head: { p: local(0), q: [0, Math.SQRT1_2, 0, Math.SQRT1_2] },
    ray: { o: local(.5), d: [-1, 0, 0] }, rayFrom: 'hand',
    selectHand: null, select: false, pressed: false, released: false, selects: 0,
  };
  const hover = inputInFrame(input, board);
  const pinch = inputInFrame({ ...input, ray: { ...input.ray, o: local(-.5) }, selectHand: 'left', pressed: true, select: true, selects: 1 }, board);
  assert(hover.ray.o[0] > .49 && pinch.ray.o[0] < -.49);
  assert.equal(pinch.selectHand, 'left');
  assert(new Vector3(...pinch.head.p).distanceTo(new Vector3(0, 1, 0)) < 1e-6);
  assert(Math.abs(pinch.head.q[3] - 1) < 1e-6);
  assert(new Vector3(...pinch.ray.d).distanceTo(new Vector3(0, 0, -1)) < 1e-6);
});
