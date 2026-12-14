import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { framePhoto } from '../src/photo';

test('Splat Cam keeps the face in every shot and stays clear of the largest flying cake', () => {
  const camera = new PerspectiveCamera(46, 1, .05, 60), head = new Vector3(), pt = new Vector3();
  for (const aspect of [.52, .78, 1, 1.33, 1.9, 2.7]) for (const big of [false, true]) for (let angle = 0; angle < 3; angle++) {
    camera.aspect = aspect;
    for (const y of [.5, .85, 1.6, 2.1]) for (let i = 0; i < 12; i++) {
      head.set(.6 * Math.sin(i * Math.PI / 6), y, .07 + .6 * Math.cos(i * Math.PI / 6));
      framePhoto(camera, head, angle, big);
      camera.updateMatrixWorld();
      const check = () => {
        pt.project(camera);
        assert(Math.max(Math.abs(pt.x), Math.abs(pt.y), Math.abs(pt.z)) < 1, JSON.stringify({ aspect, angle, big, head, pt }));
      };
      for (const sign of [-1, 1]) {
        pt.copy(head); pt.x += sign * .18; check();
        pt.copy(head); pt.y += sign * .2; check();
      }
      if (big) assert(Math.abs(camera.position.x) > .95);
      if (angle === 1) { pt.set(0, 1.42, -1.62); check(); }
    }
  }
});
