import assert from 'node:assert/strict';
import test from 'node:test';
import { Group } from 'three';
import { rayOnPanel } from '../../../party-xr/src/ui';
import { HZ, SCALES, TALL, placement, shortTurn, signHeight, tuned, twoHands } from '../src/model';
import { sizeHint } from '../src/hud';
import { normalize, sub, type Vec3 } from '../../../party-xr/src/pose';

test('place on a reachable horizontal surface or fall back to the floor, only while looking down', () => {
  const o: Vec3 = [1, 1.65, 1], settings = { size: 44, near: 130 };
  const { accepts, down, floor } = placement(o, { o, d: [0, -.8, -.6] }, settings);
  assert(down); assert(Math.abs(floor[2] + .2375) < 1e-6);
  assert(accepts([1, 0, -.3], 1)); assert(accepts([1, .77, -.3], .99));
  assert(!accepts([1, .95, -.3], 0)); assert(!accepts([1, 1.5, -.3], 1));
  assert(!accepts([1, 0, -4], 1)); assert(!accepts([1, 0, .8], 1));
  assert(!placement(o, { o, d: [0, 0, -1] }, settings).down);
  for (const d of [[0, -1, 0], [1, -.3, 0]] as Vec3[]) {
    const { floor: [x, , z] } = placement(o, { o, d }, { size: 28, near: 220 });
    assert(Math.hypot(x - 1, 1.65, z - 1) / .28 < 9);
  }
});

test('one-hand hints name the controls and a pinch at a far bunny clears the buttons', () => {
  assert.match(sizeHint(false), /TURN OR SIZE/);
  assert.match(sizeHint(true), /BOTH HANDS/);
  const tune = tuned(), sign = new Group();
  for (const scale of SCALES) for (const eye of [1.6, 1.15, .85]) {
    const z = tune.near / 100;
    sign.position.set(0, signHeight(tune.sign, scale, true, false), -Math.max(.8, HZ * scale + .15));
    sign.lookAt(0, eye, z);
    for (const x of [-.108, 0, .108]) {
      const o: Vec3 = x ? [x, eye - .28, z - .33] : [0, eye, z];
      const d = normalize(sub([0, (TALL.sheet + TALL.bunny / 2) * scale, (-HZ + .3) * scale], o));
      const hit = rayOnPanel({ o, d }, sign)!;
      // The row is 27 cm below the sign centre, with 10 cm half-height and the shared pinch margin.
      assert(hit.y < -.27 - .1 - hit.distance * .07);
    }
  }
});

test('two pinches crossing the angle boundary turn the house by the small angle, even while easing', () => {
  const hold = { yaw: 0, scale: .44, x: 0, z: 0 };
  const grip = { ...hold, wide: .25, held: [0, 0] as const, turn: Math.PI - .04 };
  twoHands(hold, grip, [0, 0], .25, .04 - Math.PI);
  assert(Math.abs(hold.yaw - .08) < 1e-7);
  assert(Math.abs(shortTurn(.04 - Math.PI - grip.turn) - .08) < 1e-7);
  const old = { ...hold };
  twoHands(hold, { ...grip, wide: 0 }, [0, 0], 0, 1);
  assert.deepEqual(hold, old);
});
